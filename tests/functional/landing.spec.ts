import { createCustomer } from '#tests/helpers'
import testUtils from '@adonisjs/core/services/test_utils'
import { test } from '@japa/runner'

test.group('Page d’accueil', (group) => {
  group.each.setup(() => testUtils.db().truncate())

  test('explique la mise en ligne et mène à l’inscription', async ({ client }) => {
    const response = await client.get('/')

    response.assertStatus(200)
    response.assertTextIncludes('Votre site, à&nbsp;votre adresse.')
    response.assertTextIncludes('_site-verification.')
    response.assertTextIncludes('href="/signup"')
    response.assertTextIncludes('href="/tarifs"')
  })

  test('annonce que la mise en ligne demande une offre payante', async ({ client }) => {
    const response = await client.get('/')

    response.assertTextIncludes('Essayer gratuitement')
    response.assertTextIncludes('avec l’offre Solo ou Pro')
    // La clé des tests est une clé de test
    response.assertTextIncludes('Les paiements sont fictifs')
  })

  test('mène un client connecté à ses sites', async ({ client, assert }) => {
    const customer = await createCustomer()

    const response = await client.get('/').withGuard('customer').loginAs(customer)

    response.assertStatus(200)
    response.assertTextIncludes('href="/sites"')
    assert.notInclude(response.text(), 'href="/signup"')
  })
})
