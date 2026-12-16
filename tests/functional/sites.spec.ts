import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import type { ApiClient } from '@japa/api-client'
import type { Assert } from '@japa/assert'
import type Customer from '#models/customer'
import Tenant from '#models/tenant'
import { createSite as createSiteService } from '#services/tenant_service'
import { createAdmin, createCustomer, createSite, fakeDokploy } from '#tests/helpers'

function declarer(client: ApiClient, customer: Customer, host: string) {
  return client
    .post('/sites')
    .form({ host })
    .withGuard('customer')
    .loginAs(customer)
    .withCsrfToken()
    .redirects(0)
}

async function createSiteCountIs(assert: Assert, n: number) {
  assert.lengthOf(await Tenant.all(), n)
}

test.group('Sites des clients : création', (group) => {
  group.each.setup(() => testUtils.db().truncate())

  test('le domaine est nettoyé avant enregistrement', async ({ client, assert }) => {
    const customer = await createCustomer()
    const res = await declarer(client, customer, '  Client.FR ')
    const site = await Tenant.findByOrFail('customerId', customer.id)
    assert.equal(site.host, 'client.fr')
    assert.equal(site.status, 'pending')
    assert.equal(site.tenantId, site.id)
    assert.equal(res.header('location'), `/sites/${site.id}`)
  })

  test('le domaine de la plateforme est refusé', async ({ client, assert }) => {
    const customer = await createCustomer()
    const res = await declarer(client, customer, 'sous.localhost')
    assert.property(res.flashMessage('inputErrorsBag'), 'host')
    await createSiteCountIs(assert, 0)
  })

  test('au plus 5 sites par client', async ({ client, assert }) => {
    const customer = await createCustomer()
    for (let i = 1; i <= 5; i++) await declarer(client, customer, `site${i}.fr`)
    const res = await declarer(client, customer, 'site6.fr')
    assert.equal(res.flashMessage('error'), 'Vous avez atteint la limite de 5 sites.')
    assert.lengthOf(await Tenant.query().where('customerId', customer.id), 5)
  })

  test('un client ne déclare pas deux fois le même domaine', async ({ client, assert }) => {
    const customer = await createCustomer()
    await createSite({ host: 'a.fr', customerId: customer.id })
    const res = await declarer(client, customer, 'A.fr')
    assert.property(res.flashMessage('inputErrorsBag'), 'host')
    await createSiteCountIs(assert, 1)
  })

  test('un domaine attendu par un autre client reste déclarable', async ({ client, assert }) => {
    const premier = await createCustomer()
    await createSite({ host: 'a.fr', customerId: premier.id })
    const second = await createCustomer()
    await declarer(client, second, 'a.fr')
    await createSiteCountIs(assert, 2)
  })

  test('un domaine déjà actif est refusé', async ({ client, assert }) => {
    await createSite({ host: 'a.fr', status: 'active' })
    const customer = await createCustomer()
    const res = await declarer(client, customer, 'a.fr')
    assert.property(res.flashMessage('inputErrorsBag'), 'host')
    await createSiteCountIs(assert, 1)
  })

  test('deux créations simultanées réussissent', async ({ assert }) => {
    await Promise.all([createSiteService('a.fr', null), createSiteService('b.fr', null)])
    assert.lengthOf(await Tenant.all(), 2)
  })
})

test.group('Sites des clients : consultation et suppression', (group) => {
  group.each.setup(() => testUtils.db().truncate())

  test("le site d'un autre client répond 404", async ({ client }) => {
    const proprietaire = await createCustomer()
    const site = await createSite({ host: 'a.fr', customerId: proprietaire.id })
    const intrus = await createCustomer()

    const lecture = await client.get(`/sites/${site.id}`).withGuard('customer').loginAs(intrus)
    lecture.assertStatus(404)
    const suppression = await client
      .delete(`/sites/${site.id}`)
      .withGuard('customer')
      .loginAs(intrus)
      .withCsrfToken()
    suppression.assertStatus(404)
  })

  test('la liste ne montre que les sites du client', async ({ client, assert }) => {
    const customer = await createCustomer()
    await createSite({ host: 'mien.fr', customerId: customer.id })
    const voisin = await createCustomer()
    await createSite({ host: 'autre.fr', customerId: voisin.id })
    const res = await client.get('/sites').withGuard('customer').loginAs(customer)
    res.assertTextIncludes('mien.fr')
    assert.notInclude(res.text(), 'autre.fr')
  })

  test('le formulaire de création s’affiche', async ({ client }) => {
    const customer = await createCustomer()
    const res = await client.get('/sites/new').withGuard('customer').loginAs(customer)
    res.assertStatus(200)
    res.assertTextIncludes('action="/sites"')
  })

  test('un site en attente affiche les enregistrements DNS', async ({ client }) => {
    const customer = await createCustomer()
    const site = await createSite({ host: 'a.fr', customerId: customer.id })
    const res = await client.get(`/sites/${site.id}`).withGuard('customer').loginAs(customer)
    res.assertStatus(200)
    res.assertTextIncludes('_site-verification.a.fr')
    res.assertTextIncludes(customer.domainToken)
  })

  test('un site actif n’affiche plus le jeton', async ({ client, assert }) => {
    const customer = await createCustomer()
    const site = await createSite({ host: 'a.fr', customerId: customer.id, status: 'active' })
    const res = await client.get(`/sites/${site.id}`).withGuard('customer').loginAs(customer)
    res.assertStatus(200)
    assert.notInclude(res.text(), customer.domainToken)
  })

  test('la suppression retire le domaine de Dokploy puis le site', async ({
    client,
    assert,
    cleanup,
  }) => {
    const customer = await createCustomer()
    const site = await createSite({ host: 'a.fr', customerId: customer.id, status: 'active' })
    const dokploy = fakeDokploy()
    cleanup(dokploy.restore)
    const res = await client
      .delete(`/sites/${site.id}`)
      .withGuard('customer')
      .loginAs(customer)
      .withCsrfToken()
      .redirects(0)
    assert.equal(res.header('location'), '/sites')
    assert.deepEqual(dokploy.calls, [
      { procedure: 'domain.delete', body: { domainId: 'dom_test' } },
    ])
    assert.isNull(await Tenant.find(site.id))
  })

  test('la suppression est annulée si Dokploy échoue', async ({ client, assert, cleanup }) => {
    const customer = await createCustomer()
    const site = await createSite({ host: 'a.fr', customerId: customer.id, status: 'active' })
    const dokploy = fakeDokploy({ fail: true })
    cleanup(dokploy.restore)
    const res = await client
      .delete(`/sites/${site.id}`)
      .withGuard('customer')
      .loginAs(customer)
      .withCsrfToken()
      .redirects(0)
    assert.lengthOf(dokploy.calls, 1)
    assert.include(res.flashMessage('error'), 'Suppression annulée')
    assert.isNotNull(await Tenant.find(site.id))
  })
})

test.group('Sites : administration', (group) => {
  group.each.setup(() => testUtils.db().truncate())

  async function creer(client: ApiClient, host: string) {
    const admin = await createAdmin()
    return client.post('/tenants').form({ host }).loginAs(admin).withCsrfToken().redirects(0)
  }

  test('le domaine de la plateforme est refusé', async ({ client, assert }) => {
    const res = await creer(client, 'localhost.localhost')
    assert.property(res.flashMessage('inputErrorsBag'), 'host')
    await createSiteCountIs(assert, 0)
  })

  test('un domaine déjà actif ou déjà sans propriétaire est refusé', async ({ client, assert }) => {
    const customer = await createCustomer()
    await createSite({ host: 'actif.fr', customerId: customer.id, status: 'active' })
    await createSite({ host: 'libre.fr' })
    for (const host of ['actif.fr', 'libre.fr']) {
      const res = await creer(client, host)
      assert.property(res.flashMessage('inputErrorsBag'), 'host')
    }
    await createSiteCountIs(assert, 2)
  })

  test('un domaine attendu par un client reste déclarable', async ({ client, assert }) => {
    const customer = await createCustomer()
    await createSite({ host: 'a.fr', customerId: customer.id })
    await creer(client, 'a.fr')
    await createSiteCountIs(assert, 2)
  })

  test('la liste affiche le propriétaire de chaque site', async ({ client }) => {
    const customer = await createCustomer({ email: 'proprio@example.com' })
    await createSite({ host: 'a.fr', customerId: customer.id })
    await createSite({ host: 'b.fr' })
    const res = await client.get('/tenants').loginAs(await createAdmin())
    res.assertTextIncludes('Propriétaire')
    res.assertTextIncludes('proprio@example.com')
  })
})
