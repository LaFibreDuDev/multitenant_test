import type Customer from '#models/customer'
import Plan from '#models/plan'
import { stripe as stripeService, StripeConfigError } from '#services/stripe_service'
import Subscription from '#models/subscription'
import { createCustomer, createDefaultPlans, fakeStripe } from '#tests/helpers'
import testUtils from '@adonisjs/core/services/test_utils'
import type { ApiClient } from '@japa/api-client'
import { test } from '@japa/runner'
import Stripe from 'stripe'

const PERIOD_END = 1_830_000_000

async function syncedPlans() {
  await createDefaultPlans()
  for (const slug of ['solo', 'pro']) {
    await Plan.query()
      .where('slug', slug)
      .update({
        stripeProductId: `multitenant_${slug}`,
        stripePriceMonthlyId: `price_${slug}_mois`,
        stripePriceYearlyId: `price_${slug}_an`,
      })
  }
}

function stripeSubscription(overrides: Record<string, unknown> = {}) {
  return {
    id: 'sub_1',
    customer: 'cus_1',
    status: 'active',
    cancel_at_period_end: false,
    cancel_at: null,
    items: {
      data: [
        {
          current_period_end: PERIOD_END,
          price: {
            id: 'price_solo_mois',
            product: 'multitenant_solo',
            recurring: { interval: 'month' },
          },
        },
      ],
    },
    ...overrides,
  }
}

function webhook(client: ApiClient, type: string, object: object, secret = 'whsec_factice') {
  const payload = JSON.stringify({ id: 'evt_1', object: 'event', type, data: { object } })
  const signature = Stripe.webhooks.generateTestHeaderString({ payload, secret })
  return client
    .post('/webhooks/stripe')
    .header('content-type', 'application/json')
    .header('stripe-signature', signature)
    .json(JSON.parse(payload))
}

test.group('Abonnement : paiement', (group) => {
  group.each.setup(() => testUtils.db().truncate())
  group.each.setup(() => syncedPlans())

  const choose = (client: ApiClient, customer: Customer, plan: string, periode: string) =>
    client
      .post('/abonnement')
      .form({ plan, periode })
      .withGuard('customer')
      .loginAs(customer)
      .withCsrfToken()
      .redirects(0)

  test('redirige vers Stripe Checkout avec le prix de la période choisie', async ({
    client,
    assert,
    cleanup,
  }) => {
    const stripe = fakeStripe()
    cleanup(() => stripe.restore())
    const customer = await createCustomer()

    const response = await choose(client, customer, 'solo', 'annuel')

    response.assertStatus(302)
    response.assertHeader('location', 'https://checkout.stripe.com/c/pay/cs_test_1')
    const [session] = stripe.checkouts
    assert.equal(session.mode, 'subscription')
    assert.equal(session.customer, 'cus_1')
    assert.deepEqual(session.line_items, [{ price: 'price_solo_an', quantity: 1 }])
    assert.match(session.success_url, /\/abonnement\?retour=1$/)
    assert.match(session.cancel_url, /\/tarifs$/)
    assert.notProperty(session, 'payment_method_types')
    await customer.refresh()
    assert.equal(customer.stripeCustomerId, 'cus_1')
    assert.equal(
      stripe.customers[0].invoice_settings.footer,
      'TVA non applicable, art. 293 B du CGI'
    )
  })

  test('ne recrée pas le client Stripe', async ({ client, assert, cleanup }) => {
    const stripe = fakeStripe()
    cleanup(() => stripe.restore())
    const customer = await createCustomer()

    await choose(client, customer, 'solo', 'mensuel')
    await choose(client, customer, 'pro', 'mensuel')

    assert.lengthOf(stripe.customers, 1)
    assert.lengthOf(stripe.checkouts, 2)
  })

  test('refuse un second abonnement, même avant l’arrivée du webhook', async ({
    client,
    assert,
    cleanup,
  }) => {
    const stripe = fakeStripe()
    cleanup(() => stripe.restore())
    const customer = await createCustomer({ stripeCustomerId: 'cus_1' })
    stripe.subscriptions.set('sub_1', stripeSubscription())

    const response = await choose(client, customer, 'pro', 'mensuel')

    response.assertHeader('location', '/abonnement')
    assert.include(response.flashMessage('error'), 'déjà un abonnement')
    assert.lengthOf(stripe.checkouts, 0)
  })

  test('refuse une offre gratuite ou inconnue', async ({ client, assert, cleanup }) => {
    const stripe = fakeStripe()
    cleanup(() => stripe.restore())
    const customer = await createCustomer()

    for (const plan of ['decouverte', 'inconnue']) {
      const response = await choose(client, customer, plan, 'mensuel')
      response.assertHeader('location', '/tarifs')
    }
    assert.lengthOf(stripe.checkouts, 0)
  })

  test('n’affiche aucun prix hors taxes', async ({ client, assert }) => {
    const response = await client.get('/tarifs')

    response.assertTextIncludes('TVA non applicable, art. 293 B du CGI')
    assert.notMatch(response.text(), /\bHT\b|hors taxes/i)
  })

  test('propose le paiement à un client connecté', async ({ client, assert }) => {
    const customer = await createCustomer()

    const response = await client.get('/tarifs').withGuard('customer').loginAs(customer)

    const forms = response.text().match(/<form[^>]*action="\/abonnement"/g) ?? []
    assert.lengthOf(forms, 2)
  })
})

test.group('Abonnement : webhook Stripe', (group) => {
  group.each.setup(() => testUtils.db().truncate())
  group.each.setup(() => syncedPlans())

  test('enregistre l’abonnement après le paiement', async ({ client, assert, cleanup }) => {
    const stripe = fakeStripe()
    cleanup(() => stripe.restore())
    const customer = await createCustomer({ stripeCustomerId: 'cus_1' })
    stripe.subscriptions.set('sub_1', stripeSubscription())

    const response = await webhook(client, 'checkout.session.completed', { subscription: 'sub_1' })

    response.assertStatus(200)
    const subscription = await Subscription.query().preload('plan').firstOrFail()
    assert.equal(subscription.customerId, customer.id)
    assert.equal(subscription.plan?.slug, 'solo')
    assert.equal(subscription.status, 'active')
    assert.equal(subscription.billingInterval, 'month')
    assert.equal(subscription.currentPeriodEnd?.toSeconds(), PERIOD_END)
  })

  test('suit les changements sans créer de doublon', async ({ client, assert, cleanup }) => {
    const stripe = fakeStripe()
    cleanup(() => stripe.restore())
    await createCustomer({ stripeCustomerId: 'cus_1' })
    stripe.subscriptions.set('sub_1', stripeSubscription())
    await webhook(client, 'customer.subscription.created', { id: 'sub_1' })

    stripe.subscriptions.set('sub_1', stripeSubscription({ status: 'past_due' }))
    await webhook(client, 'invoice.payment_failed', {
      parent: { subscription_details: { subscription: 'sub_1' } },
    })
    const unpaid = await Subscription.query().firstOrFail()
    assert.equal(unpaid.status, 'past_due')

    stripe.subscriptions.set('sub_1', stripeSubscription({ status: 'canceled' }))
    await webhook(client, 'customer.subscription.deleted', { id: 'sub_1' })

    const all = await Subscription.all()
    assert.lengthOf(all, 1)
    assert.equal(all[0].status, 'canceled')
  })

  test('suit un changement d’offre fait depuis le portail', async ({ client, assert, cleanup }) => {
    const stripe = fakeStripe()
    cleanup(() => stripe.restore())
    await createCustomer({ stripeCustomerId: 'cus_1' })
    stripe.subscriptions.set('sub_1', stripeSubscription())
    await webhook(client, 'customer.subscription.created', { id: 'sub_1' })

    const item = {
      current_period_end: PERIOD_END,
      price: { id: 'price_pro_an', product: 'multitenant_pro', recurring: { interval: 'year' } },
    }
    stripe.subscriptions.set('sub_1', stripeSubscription({ items: { data: [item] } }))
    await webhook(client, 'customer.subscription.updated', { id: 'sub_1' })

    const subscription = await Subscription.query().preload('plan').firstOrFail()
    assert.equal(subscription.plan?.slug, 'pro')
    assert.equal(subscription.billingInterval, 'year')
  })

  test('ouvre l’offre au retour du paiement, sans attendre le webhook', async ({
    client,
    assert,
    cleanup,
  }) => {
    const stripe = fakeStripe()
    cleanup(() => stripe.restore())
    const customer = await createCustomer({ stripeCustomerId: 'cus_1' })
    stripe.subscriptions.set('sub_1', stripeSubscription())
    stripe.subscriptions.set('sub_2', stripeSubscription({ id: 'sub_2', customer: 'cus_2' }))
    const page = (path: string) => client.get(path).withGuard('customer').loginAs(customer)

    // Une simple visite n'interroge pas Stripe
    await page('/abonnement')
    assert.lengthOf(await Subscription.all(), 0)

    const response = await page('/abonnement?retour=1')

    response.assertTextIncludes('Offre Solo')
    const all = await Subscription.all()
    assert.lengthOf(all, 1)
    assert.equal(all[0].customerId, customer.id)
  })

  test('affiche la page de retour même si Stripe ne répond pas', async ({ client, cleanup }) => {
    const stripe = fakeStripe()
    cleanup(() => stripe.restore())
    stripeService.client = () => {
      throw new StripeConfigError('Stripe indisponible')
    }
    const customer = await createCustomer({ stripeCustomerId: 'cus_1' })

    const response = await client
      .get('/abonnement?retour=1')
      .withGuard('customer')
      .loginAs(customer)

    response.assertStatus(200)
    response.assertTextIncludes('en cours de confirmation')
  })

  test('enregistre la date de fin effective d’une résiliation immédiate', async ({
    client,
    assert,
    cleanup,
  }) => {
    const stripe = fakeStripe()
    cleanup(() => stripe.restore())
    await createCustomer({ stripeCustomerId: 'cus_1' })
    const endedAt = PERIOD_END - 86_400
    stripe.subscriptions.set('sub_1', stripeSubscription({ status: 'canceled', ended_at: endedAt }))

    await webhook(client, 'customer.subscription.deleted', { id: 'sub_1' })

    const subscription = await Subscription.query().firstOrFail()
    assert.equal(subscription.endsAt?.toSeconds(), endedAt)
  })

  test('refuse une signature invalide', async ({ client, assert, cleanup }) => {
    const stripe = fakeStripe()
    cleanup(() => stripe.restore())
    await createCustomer({ stripeCustomerId: 'cus_1' })
    stripe.subscriptions.set('sub_1', stripeSubscription())

    const response = await webhook(
      client,
      'customer.subscription.created',
      { id: 'sub_1' },
      'whsec_autre'
    )

    response.assertStatus(400)
    assert.lengthOf(await Subscription.all(), 0)
  })

  test('accepte sans rien faire un client ou un événement inconnu', async ({
    client,
    assert,
    cleanup,
  }) => {
    const stripe = fakeStripe()
    cleanup(() => stripe.restore())
    stripe.subscriptions.set('sub_1', stripeSubscription({ customer: 'cus_inconnu' }))

    const unknown = await webhook(client, 'customer.subscription.created', { id: 'sub_1' })
    const other = await webhook(client, 'charge.succeeded', { id: 'ch_1' })

    unknown.assertStatus(200)
    other.assertStatus(200)
    assert.lengthOf(await Subscription.all(), 0)
  })

  test('affiche l’offre en cours dans l’espace client', async ({ client, cleanup, assert }) => {
    const stripe = fakeStripe()
    cleanup(() => stripe.restore())
    const customer = await createCustomer({ stripeCustomerId: 'cus_1' })
    const page = (path: string) => client.get(path).withGuard('customer').loginAs(customer)

    const before = await page('/abonnement?retour=1')
    before.assertTextIncludes('en cours de confirmation')

    stripe.subscriptions.set('sub_1', stripeSubscription({ cancel_at_period_end: true }))
    await webhook(client, 'customer.subscription.updated', { id: 'sub_1' })

    const after = await page('/abonnement')
    after.assertTextIncludes('Offre Solo')
    after.assertTextIncludes('Se termine le')
    assert.notInclude(after.text(), 'en cours de confirmation')

    const pricing = await page('/tarifs')
    pricing.assertTextIncludes('Votre offre actuelle')
  })
})
