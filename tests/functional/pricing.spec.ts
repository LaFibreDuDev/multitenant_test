import Plan from '#models/plan'
import { createCustomer, createDefaultPlans } from '#tests/helpers'
import testUtils from '@adonisjs/core/services/test_utils'
import { test } from '@japa/runner'

test.group('Page des tarifs', (group) => {
  group.each.setup(() => testUtils.db().truncate())
  group.each.setup(async () => {
    await createDefaultPlans()
  })

  test('affiche les offres enregistrées en base', async ({ client, assert }) => {
    await Plan.query().where('slug', 'solo').update({ name: 'Artisan', monthlyPriceCents: 1250 })
    await Plan.query().where('slug', 'pro').delete()

    const response = await client.get('/tarifs')

    response.assertTextIncludes('Artisan')
    response.assertTextIncludes('12,50 €')
    response.assertTextIncludes('Choisir Artisan')
    assert.notInclude(response.text(), 'Choisir Pro')
  })

  test('présente les trois offres et mène à l’inscription', async ({ client }) => {
    const response = await client.get('/tarifs')

    response.assertStatus(200)
    for (const text of ['Découverte', 'Solo', 'Pro', '0 €', '9 €', '24 €', '90 €', '240 €']) {
      response.assertTextIncludes(text)
    }
    response.assertTextIncludes('href="/signup"')
  })

  test('permet de choisir entre les prix mensuels et annuels', async ({ client, assert }) => {
    const response = await client.get('/tarifs')

    const radios = response.text().match(/<input[^>]*type="radio"[^>]*>/g) ?? []
    assert.lengthOf(radios, 2)
    assert.include(radios[0], 'value="mensuel"')
    assert.include(radios[0], 'checked')
    assert.include(radios[1], 'value="annuel"')
    // 90 € et 240 € par an, ramenés au mois
    response.assertTextIncludes('7,50 €')
    response.assertTextIncludes('20 €')
  })

  test('mène un client connecté à ses sites', async ({ client, assert }) => {
    const customer = await createCustomer()

    const response = await client.get('/tarifs').withGuard('customer').loginAs(customer)

    response.assertStatus(200)
    response.assertTextIncludes('href="/sites"')
    assert.notInclude(response.text(), 'href="/signup"')
  })
})
