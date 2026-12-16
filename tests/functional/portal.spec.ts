import type Customer from '#models/customer'
import { createCustomer, createDefaultPlans, fakeStripe, subscribe } from '#tests/helpers'
import testUtils from '@adonisjs/core/services/test_utils'
import type { ApiClient } from '@japa/api-client'
import { test } from '@japa/runner'

const openPortal = (client: ApiClient, customer: Customer) =>
  client
    .post('/abonnement/portail')
    .withGuard('customer')
    .loginAs(customer)
    .withCsrfToken()
    .redirects(0)

test.group('Abonnement : portail client Stripe', (group) => {
  group.each.setup(() => testUtils.db().truncate())
  group.each.setup(async () => {
    await createDefaultPlans()
  })

  test('envoie le client sur son portail', async ({ client, assert, cleanup }) => {
    const stripe = fakeStripe()
    cleanup(() => stripe.restore())
    stripe.portalConfigurations.push(
      { id: 'bpc_autre', metadata: {} },
      { id: 'bpc_nous', metadata: { app: 'multitenant' } }
    )
    const customer = await createCustomer({ stripeCustomerId: 'cus_1' })

    const response = await openPortal(client, customer)

    response.assertStatus(302)
    response.assertHeader('location', 'https://billing.stripe.com/p/session/test_1')
    const [session] = stripe.portalSessions
    assert.equal(session.customer, 'cus_1')
    assert.equal(session.configuration, 'bpc_nous')
    assert.equal(session.locale, 'fr')
    assert.match(session.return_url, /\/abonnement$/)
  })

  test('refuse un client qui n’a jamais payé', async ({ client, assert, cleanup }) => {
    const stripe = fakeStripe()
    cleanup(() => stripe.restore())
    const customer = await createCustomer()

    const response = await openPortal(client, customer)

    response.assertHeader('location', '/abonnement')
    assert.exists(response.flashMessage('error'))
    assert.lengthOf(stripe.portalSessions, 0)
  })

  test('prévient quand le portail n’est pas configuré', async ({ client, assert, cleanup }) => {
    const stripe = fakeStripe()
    cleanup(() => stripe.restore())
    const customer = await createCustomer({ stripeCustomerId: 'cus_1' })

    const response = await openPortal(client, customer)

    response.assertHeader('location', '/abonnement')
    assert.include(response.flashMessage('error'), 'pas disponible')
    assert.lengthOf(stripe.portalSessions, 0)
  })

  test('propose le portail aux clients passés par le paiement', async ({ client, assert }) => {
    const page = (customer: Customer) =>
      client.get('/abonnement').withGuard('customer').loginAs(customer)

    const never = await page(await createCustomer())
    assert.notInclude(never.text(), 'action="/abonnement/portail"')

    const subscriber = await createCustomer({ stripeCustomerId: 'cus_1' })
    await subscribe(subscriber, 'solo')
    const current = await page(subscriber)
    current.assertTextIncludes('action="/abonnement/portail"')
    current.assertTextIncludes('Gérer mon abonnement')

    // Après une résiliation, les factures restent accessibles
    const former = await createCustomer({ stripeCustomerId: 'cus_2' })
    await subscribe(former, 'solo', 'canceled')
    const ended = await page(former)
    ended.assertTextIncludes('Voir mes factures')
  })
})
