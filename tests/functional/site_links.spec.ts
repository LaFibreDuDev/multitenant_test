import { createAdmin, createCustomer, createSite } from '#tests/helpers'
import testUtils from '@adonisjs/core/services/test_utils'
import { test } from '@japa/runner'

test.group('Lien « Voir le site »', (group) => {
  group.each.setup(() => testUtils.db().truncate())

  for (const path of ['/sites', '/tenants']) {
    test(`${path} : ouvre le domaine d'un site actif, l'aperçu sinon`, async ({
      client,
      assert,
    }) => {
      const customer = await createCustomer()
      await createSite({ host: 'actif.example.com', customerId: customer.id, status: 'active' })
      const pending = await createSite({ host: 'attente.example.com', customerId: customer.id })

      const request = client.get(path)
      const response =
        path === '/sites'
          ? await request.withGuard('customer').loginAs(customer)
          : await request.loginAs(await createAdmin())

      response.assertStatus(200)
      const links = [
        ...response.text().matchAll(/<a\s[^>]*>(?:(?!<\/a>)[\s\S])*?Voir le site/g),
      ].map(([link]) => link)
      assert.lengthOf(links, 2)
      assert.include(links[0], 'href="https://actif.example.com"')
      assert.include(links[1], `href="/${pending.id}"`)
      for (const link of links) assert.include(link, 'target="_blank"')
    })
  }
})
