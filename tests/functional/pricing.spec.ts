import { createCustomer } from '#tests/helpers'
import testUtils from '@adonisjs/core/services/test_utils'
import { test } from '@japa/runner'

test.group('Page des tarifs', (group) => {
  group.each.setup(() => testUtils.db().truncate())

  test('présente les trois offres et mène à l’inscription', async ({ client }) => {
    const response = await client.get('/tarifs')

    response.assertStatus(200)
    for (const text of ['Découverte', 'Solo', 'Pro', '0 €', '9 €', '24 €', '90 €', '240 €']) {
      response.assertTextIncludes(text)
    }
    response.assertTextIncludes('href="/signup"')
  })

  test('mène un client connecté à ses sites', async ({ client, assert }) => {
    const customer = await createCustomer()

    const response = await client.get('/tarifs').withGuard('customer').loginAs(customer)

    response.assertStatus(200)
    response.assertTextIncludes('href="/sites"')
    assert.notInclude(response.text(), 'href="/signup"')
  })
})
