import type Customer from '#models/customer'
import Tenant from '#models/tenant'
import {
  createAdmin,
  createCustomer,
  createDefaultPlans,
  createSite,
  fakeDns,
  fakeDokploy,
  SERVER_IP_DE_TEST,
  subscribe,
} from '#tests/helpers'
import testUtils from '@adonisjs/core/services/test_utils'
import type { ApiClient } from '@japa/api-client'
import { test } from '@japa/runner'

function activate(client: ApiClient, customer: Customer, site: Tenant) {
  return client
    .post(`/sites/${site.id}/activate`)
    .withGuard('customer')
    .loginAs(customer)
    .withCsrfToken()
    .redirects(0)
}

function fakeNetwork(customer: Customer, cleanup: (callback: () => void) => void) {
  const dns = fakeDns({ a: [SERVER_IP_DE_TEST], txt: [[customer.domainToken]] })
  const dokploy = fakeDokploy()
  cleanup(dns.restore)
  cleanup(dokploy.restore)
  return dokploy
}

const activeSites = async (customer: Customer) => {
  const sites = await Tenant.query().where('customerId', customer.id).where('status', 'active')
  return sites.length
}

test.group('Limite de sites selon l’offre', (group) => {
  group.each.setup(() => testUtils.db().truncate())
  group.each.setup(async () => {
    await createDefaultPlans()
  })

  test('l’offre Découverte ne met aucun site en ligne', async ({ client, assert, cleanup }) => {
    const customer = await createCustomer()
    const site = await createSite({ host: 'a.fr', customerId: customer.id })
    const dokploy = fakeNetwork(customer, cleanup)

    const response = await activate(client, customer, site)

    assert.include(response.flashMessage('error'), 'Découverte')
    assert.lengthOf(dokploy.calls, 0)
    assert.equal(await activeSites(customer), 0)
  })

  test('Solo met un seul site en ligne', async ({ client, assert, cleanup }) => {
    const customer = await createCustomer()
    await subscribe(customer, 'solo')
    const first = await createSite({ host: 'a.fr', customerId: customer.id })
    const second = await createSite({ host: 'b.fr', customerId: customer.id })
    fakeNetwork(customer, cleanup)

    await activate(client, customer, first)
    const response = await activate(client, customer, second)

    assert.include(response.flashMessage('error'), 'Votre offre Solo permet 1 site en ligne')
    assert.equal(await activeSites(customer), 1)
  })

  test('deux activations simultanées ne dépassent pas la limite', async ({
    client,
    assert,
    cleanup,
  }) => {
    const customer = await createCustomer()
    await subscribe(customer, 'solo')
    const first = await createSite({ host: 'a.fr', customerId: customer.id })
    const second = await createSite({ host: 'b.fr', customerId: customer.id })
    const dokploy = fakeNetwork(customer, cleanup)

    await Promise.all([activate(client, customer, first), activate(client, customer, second)])

    assert.equal(await activeSites(customer), 1)
    assert.lengthOf(dokploy.calls, 1)
  })

  test('les droits suivent l’état de l’abonnement', async ({ client, assert, cleanup }) => {
    for (const [status, expected] of [
      ['trialing', 1],
      ['past_due', 1],
      ['unpaid', 0],
      ['paused', 0],
      ['canceled', 0],
      ['incomplete', 0],
    ] as const) {
      const customer = await createCustomer()
      await subscribe(customer, 'solo', status)
      const site = await createSite({ host: `${status}.fr`, customerId: customer.id })
      fakeNetwork(customer, cleanup)

      await activate(client, customer, site)

      assert.equal(await activeSites(customer), expected, status)
    }
  })

  test('les sites en ligne le restent après la fin de l’abonnement', async ({ client, assert }) => {
    const customer = await createCustomer()
    await subscribe(customer, 'solo', 'canceled')
    await createSite({ host: 'a.fr', customerId: customer.id, status: 'active' })

    const response = await client.get('/sites').withGuard('customer').loginAs(customer)

    assert.equal(await activeSites(customer), 1)
    response.assertTextIncludes('Offre Découverte')
  })

  test('l’administrateur n’est pas limité', async ({ client, assert, cleanup }) => {
    const customer = await createCustomer()
    const site = await createSite({ host: 'a.fr', customerId: customer.id })
    fakeNetwork(customer, cleanup)
    const admin = await createAdmin()

    await client.post(`/tenants/${site.id}/activate`).loginAs(admin).withCsrfToken().redirects(0)

    assert.equal(await activeSites(customer), 1)
  })

  test('les pages annoncent la limite et proposent les tarifs', async ({ client, assert }) => {
    const customer = await createCustomer()
    const site = await createSite({ host: 'a.fr', customerId: customer.id })
    const page = (path: string) => client.get(path).withGuard('customer').loginAs(customer)

    const list = await page('/sites')
    list.assertTextIncludes('Offre Découverte : 0 site en ligne sur 0')

    const show = await page(`/sites/${site.id}`)
    show.assertTextIncludes('_site-verification.a.fr')
    show.assertTextIncludes('href="/tarifs"')
    assert.notInclude(show.text(), 'Vérifier et activer')

    await subscribe(customer, 'pro')
    const allowed = await page(`/sites/${site.id}`)
    allowed.assertTextIncludes('Vérifier et activer')
  })
})
