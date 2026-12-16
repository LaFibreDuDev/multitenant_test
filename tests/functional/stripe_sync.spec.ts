import StripeSync from '../../commands/stripe_sync.js'
import Plan from '#models/plan'
import env from '#start/env'
import { createDefaultPlans, fakeStripe } from '#tests/helpers'
import { Secret } from '@adonisjs/core/helpers'
import ace from '@adonisjs/core/services/ace'
import testUtils from '@adonisjs/core/services/test_utils'
import { test } from '@japa/runner'

async function sync(answer?: boolean) {
  ace.ui.switchMode('raw')
  const command = await ace.create(StripeSync, [])
  if (answer !== undefined) {
    const trap = command.prompt.trap('confirmation')
    if (answer) trap.accept()
    else trap.reject()
  }
  await command.exec()
  return command
}

const plan = (slug: string) => Plan.findByOrFail('slug', slug)

test.group('stripe:sync', (group) => {
  group.each.setup(() => testUtils.db().truncate())
  group.each.setup(async () => {
    await createDefaultPlans()
  })
  group.each.teardown(() => ace.ui.switchMode('normal'))

  test('crée un produit et deux prix par offre payante', async ({ assert, cleanup }) => {
    const stripe = fakeStripe()
    cleanup(() => stripe.restore())

    const command = await sync()

    command.assertSucceeded()
    assert.sameMembers([...stripe.products.keys()], ['multitenant_solo', 'multitenant_pro'])
    assert.equal(stripe.products.get('multitenant_solo')!.name, 'Solo')
    assert.lengthOf(stripe.prices, 4)

    const solo = await plan('solo')
    assert.equal(solo.stripeProductId, 'multitenant_solo')
    const yearly = stripe.prices.find((price) => price.id === solo.stripePriceYearlyId)!
    assert.deepInclude(yearly, {
      product: 'multitenant_solo',
      currency: 'eur',
      unit_amount: 9000,
      tax_behavior: 'exclusive',
      lookup_key: 'multitenant_solo_annuel',
      active: true,
    })
    assert.equal(yearly.recurring.interval, 'year')

    const free = await plan('decouverte')
    assert.isNull(free.stripeProductId)
  })

  test('ne recrée rien quand on relance, même après une base neuve', async ({
    assert,
    cleanup,
  }) => {
    const stripe = fakeStripe()
    cleanup(() => stripe.restore())
    await sync()
    const { stripePriceMonthlyId: first } = await plan('pro')

    await Plan.query().update({ stripeProductId: null, stripePriceMonthlyId: null })
    const command = await sync()

    command.assertSucceeded()
    assert.lengthOf(stripe.products, 2)
    assert.lengthOf(stripe.prices, 4)
    const pro = await plan('pro')
    assert.equal(pro.stripePriceMonthlyId, first)
  })

  test('un tarif modifié crée un nouveau prix et archive l’ancien', async ({ assert, cleanup }) => {
    const stripe = fakeStripe()
    cleanup(() => stripe.restore())
    await sync()
    const { stripePriceMonthlyId: before } = await plan('solo')

    await Plan.query().where('slug', 'solo').update({ monthlyPriceCents: 1200, name: 'Artisan' })
    await sync()

    const { stripePriceMonthlyId: after } = await plan('solo')
    assert.notEqual(after, before)
    assert.lengthOf(stripe.prices, 5)
    assert.isFalse(stripe.prices.find((price) => price.id === before)!.active)
    assert.deepInclude(
      stripe.prices.find((price) => price.id === after)!,
      {
        unit_amount: 1200,
        lookup_key: 'multitenant_solo_mensuel',
      }
    )
    assert.equal(stripe.products.get('multitenant_solo')!.name, 'Artisan')
  })

  test('configure le portail client sans le dupliquer', async ({ assert, cleanup }) => {
    const stripe = fakeStripe()
    cleanup(() => stripe.restore())

    await sync()
    const command = await sync()

    command.assertSucceeded()
    assert.lengthOf(stripe.portalConfigurations, 1)
    const [{ features, metadata }] = stripe.portalConfigurations
    assert.equal(metadata.app, 'multitenant')
    assert.equal(features.subscription_cancel.mode, 'at_period_end')
    assert.equal(features.subscription_update.proration_behavior, 'always_invoice')
    assert.notInclude(features.customer_update.allowed_updates, 'email')

    const solo = await plan('solo')
    const pro = await plan('pro')
    assert.deepEqual(features.subscription_update.products, [
      {
        product: solo.stripeProductId,
        prices: [solo.stripePriceMonthlyId, solo.stripePriceYearlyId],
      },
      { product: pro.stripeProductId, prices: [pro.stripePriceMonthlyId, pro.stripePriceYearlyId] },
    ])
  })

  test('demande confirmation avec une clé de production', async ({ assert, cleanup }) => {
    const stripe = fakeStripe()
    cleanup(() => stripe.restore())
    const previous = env.get('STRIPE_SECRET_KEY')
    env.set('STRIPE_SECRET_KEY', new Secret('rk_live_factice') as any)
    cleanup(() => env.set('STRIPE_SECRET_KEY', previous as any))

    const command = await sync(false)

    command.assertSucceeded()
    assert.lengthOf(stripe.products, 0)
  })

  test('échoue clairement sans clé', async ({ assert, cleanup }) => {
    const stripe = fakeStripe()
    cleanup(() => stripe.restore())
    const previous = env.get('STRIPE_SECRET_KEY')
    // Une clé vide vaut une clé absente
    env.set('STRIPE_SECRET_KEY', new Secret('') as any)
    cleanup(() => env.set('STRIPE_SECRET_KEY', previous as any))

    const command = await sync()

    command.assertFailed()
    command.assertLogMatches(/STRIPE_SECRET_KEY/)
    assert.lengthOf(stripe.products, 0)
  })
})
