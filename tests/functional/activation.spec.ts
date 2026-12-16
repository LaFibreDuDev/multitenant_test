import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import type { ApiClient } from '@japa/api-client'
import { DateTime } from 'luxon'
import type Customer from '#models/customer'
import Tenant from '#models/tenant'
import { activateSite } from '#services/tenant_service'
import env from '#start/env'
import {
  createAdmin,
  createCustomer,
  createSite,
  fakeDns,
  fakeDokploy,
  SERVER_IP_DE_TEST,
  subscribe,
} from '#tests/helpers'

const MESSAGE_GENERIQUE =
  "L'opération a échoué à cause d'un problème technique de notre côté. Réessayez plus tard."

function activer(client: ApiClient, customer: Customer, site: Tenant) {
  return client
    .post(`/sites/${site.id}/activate`)
    .withGuard('customer')
    .loginAs(customer)
    .withCsrfToken()
    .redirects(0)
}

async function activerEnAdmin(client: ApiClient, site: Tenant) {
  const admin = await createAdmin()
  return client.post(`/tenants/${site.id}/activate`).loginAs(admin).withCsrfToken().redirects(0)
}

/**
 * Un client, son site en attente, un faux DNS correctement configuré et un faux
 * Dokploy.
 */
async function preparer(cleanup: (callback: () => void) => void, options: { fail?: boolean } = {}) {
  const customer = await createCustomer()
  await subscribe(customer, 'pro')
  const site = await createSite({ host: 'a.fr', customerId: customer.id })
  const dns = fakeDns({ a: [SERVER_IP_DE_TEST], txt: [[customer.domainToken]] })
  const dokploy = fakeDokploy(options)
  cleanup(dns.restore)
  cleanup(dokploy.restore)
  return { customer, site, dns, dokploy }
}

test.group("Activation d'un site par son client", (group) => {
  group.each.setup(() => testUtils.db().truncate())

  test('active le site quand TXT et A sont bons', async ({ client, assert, cleanup }) => {
    const { customer, site, dns, dokploy } = await preparer(cleanup)

    const res = await activer(client, customer, site)

    await site.refresh()
    assert.equal(site.status, 'active')
    assert.equal(site.dokployDomainId, 'dom_test')
    assert.deepEqual(
      dokploy.calls.map((call) => call.procedure),
      ['domain.create']
    )
    assert.deepInclude(dns.queries, { type: 'txt', name: '_site-verification.a.fr' })
    assert.equal(res.header('location'), `/sites/${site.id}`)
    assert.equal(res.flashMessage('success'), 'Le site a.fr a été activé.')
  })

  test("reconnaît un TXT découpé parmi d'autres", async ({ client, assert, cleanup }) => {
    const { customer, site, dns } = await preparer(cleanup)
    const token = customer.domainToken
    dns.records.txt = [['v=spf1'], [token.slice(0, 10), token.slice(10)]]

    await activer(client, customer, site)

    await site.refresh()
    assert.equal(site.status, 'active')
  })

  test('refuse sans TXT', async ({ client, assert, cleanup }) => {
    const { customer, site, dns, dokploy } = await preparer(cleanup)
    dns.records.txt = []

    const res = await activer(client, customer, site)

    await site.refresh()
    assert.equal(site.status, 'pending')
    assert.lengthOf(dokploy.calls, 0)
    assert.equal(
      res.flashMessage('error'),
      'Enregistrement TXT introuvable : créez « _site-verification.a.fr » avec la valeur indiquée sur cette page.'
    )
  })

  test("refuse le TXT d'un autre client", async ({ client, assert, cleanup }) => {
    const { customer, site, dns, dokploy } = await preparer(cleanup)
    const autre = await createCustomer()
    dns.records.txt = [[autre.domainToken]]

    const res = await activer(client, customer, site)

    await site.refresh()
    assert.equal(site.status, 'pending')
    assert.lengthOf(dokploy.calls, 0)
    assert.equal(
      res.flashMessage('error'),
      "L'enregistrement TXT « _site-verification.a.fr » ne contient pas la valeur attendue."
    )
  })

  test('refuse si le A est faux', async ({ client, assert, cleanup }) => {
    const { customer, site, dns, dokploy } = await preparer(cleanup)
    dns.records.a = ['198.51.100.1']

    const res = await activer(client, customer, site)

    await site.refresh()
    assert.equal(site.status, 'pending')
    assert.lengthOf(dokploy.calls, 0)
    assert.equal(
      res.flashMessage('error'),
      `L'enregistrement A de a.fr ne pointe pas encore vers ${SERVER_IP_DE_TEST} (trouvé : 198.51.100.1).`
    )
  })

  test('refuse un domaine déjà actif ailleurs', async ({ client, assert, cleanup }) => {
    const { customer, site, dokploy } = await preparer(cleanup)
    await createSite({ host: 'a.fr', status: 'active' })

    const res = await activer(client, customer, site)

    await site.refresh()
    assert.equal(site.status, 'pending')
    assert.lengthOf(dokploy.calls, 0)
    assert.equal(res.flashMessage('error'), 'Le domaine a.fr est déjà actif sur un autre site.')
  })

  test('ne réactive pas un site actif', async ({ client, assert, cleanup }) => {
    const { customer, dokploy } = await preparer(cleanup)
    const actif = await createSite({ host: 'b.fr', customerId: customer.id, status: 'active' })

    const res = await activer(client, customer, actif)

    assert.lengthOf(dokploy.calls, 0)
    assert.equal(res.flashMessage('error'), 'Le site b.fr est déjà actif.')
  })

  test('une tentative par minute', async ({ client, assert, cleanup }) => {
    const { customer, site, dns, dokploy } = await preparer(cleanup)
    dns.records.txt = []
    await activer(client, customer, site)
    dns.records.txt = [[customer.domainToken]]

    const res = await activer(client, customer, site)

    await site.refresh()
    assert.equal(site.status, 'pending')
    assert.lengthOf(dokploy.calls, 0)
    assert.equal(
      res.flashMessage('error'),
      "Une tentative d'activation a eu lieu il y a moins d'une minute. Patientez avant de réessayer."
    )
  })

  test('une nouvelle tentative est acceptée après une minute', async ({
    client,
    assert,
    cleanup,
  }) => {
    const { customer, site } = await preparer(cleanup)
    site.lastActivationAttemptAt = DateTime.now().minus({ seconds: 61 })
    await site.save()

    await activer(client, customer, site)

    await site.refresh()
    assert.equal(site.status, 'active')
  })

  test('deux activations simultanées', async ({ assert, cleanup }) => {
    const { customer, site, dokploy } = await preparer(cleanup)
    const options = { requireOwnershipToken: customer.domainToken }
    const copie = await Tenant.findOrFail(site.id)

    const results = await Promise.allSettled([
      activateSite(site, options),
      activateSite(copie, options),
    ])

    assert.lengthOf(dokploy.calls, 1)
    assert.sameMembers(
      results.map((result) => result.status),
      ['fulfilled', 'rejected']
    )
  })

  test('deux sites du même domaine activés ensemble : un seul reste', async ({
    assert,
    cleanup,
  }) => {
    const { site, dokploy } = await preparer(cleanup)
    const rival = await createSite({ host: 'a.fr' })
    const options = { requireOwnershipToken: null }

    const results = await Promise.allSettled([
      activateSite(site, options),
      activateSite(rival, options),
    ])

    const refus = results.filter((result) => result.status === 'rejected')
    assert.lengthOf(refus, 1)
    assert.equal(refus[0].reason.message, 'Le domaine a.fr est déjà actif sur un autre site.')
    assert.deepEqual(
      dokploy.calls.map((call) => call.procedure),
      ['domain.create', 'domain.create', 'domain.delete']
    )
    assert.lengthOf(await Tenant.query().where('status', 'active'), 1)
  })

  test("404 pour le site d'un autre", async ({ client, assert, cleanup }) => {
    const { site, dokploy } = await preparer(cleanup)
    const intrus = await createCustomer()

    const res = await activer(client, intrus, site)

    res.assertStatus(404)
    assert.lengthOf(dokploy.calls, 0)
  })

  test('la page d’un site en attente propose l’activation', async ({ client }) => {
    const customer = await createCustomer()
    await subscribe(customer, 'solo')
    const site = await createSite({ host: 'a.fr', customerId: customer.id })

    const res = await client.get(`/sites/${site.id}`).withGuard('customer').loginAs(customer)

    res.assertTextIncludes(`action="/sites/${site.id}/activate"`)
    res.assertTextIncludes('Vérifier et activer')
  })
})

test.group('Erreurs Dokploy : rien de technique pour le client', (group) => {
  group.each.setup(() => testUtils.db().truncate())

  test("la réponse de Dokploy n'est pas montrée à l'activation", async ({
    client,
    assert,
    cleanup,
  }) => {
    const { customer, site } = await preparer(cleanup, { fail: true })

    const res = await activer(client, customer, site)

    assert.equal(res.flashMessage('error'), MESSAGE_GENERIQUE)
    await site.refresh()
    assert.equal(site.status, 'pending')
  })

  test("le nom d'une variable manquante n'est pas montré", async ({ client, assert, cleanup }) => {
    const { customer, site } = await preparer(cleanup)
    // `fakeDokploy.restore` remet la valeur d'origine
    env.set('DOKPLOY_APP_ID', '')

    const res = await activer(client, customer, site)

    assert.equal(res.flashMessage('error'), MESSAGE_GENERIQUE)
  })

  test("la réponse de Dokploy n'est pas montrée à la suppression", async ({
    client,
    assert,
    cleanup,
  }) => {
    const { customer } = await preparer(cleanup, { fail: true })
    const actif = await createSite({ host: 'b.fr', customerId: customer.id, status: 'active' })

    const res = await client
      .delete(`/sites/${actif.id}`)
      .withGuard('customer')
      .loginAs(customer)
      .withCsrfToken()
      .redirects(0)

    assert.equal(res.flashMessage('error'), `Suppression annulée. ${MESSAGE_GENERIQUE}`)
    assert.isNotNull(await Tenant.find(actif.id))
  })
})

test.group("Activation par l'administrateur", (group) => {
  group.each.setup(() => testUtils.db().truncate())

  test("l'administrateur active sans TXT", async ({ client, assert, cleanup }) => {
    const { site, dns } = await preparer(cleanup)
    dns.records.txt = []

    const res = await activerEnAdmin(client, site)

    await site.refresh()
    assert.equal(site.status, 'active')
    assert.equal(res.header('location'), '/tenants')
    assert.equal(res.flashMessage('success'), 'Le domaine a.fr a été activé.')
  })

  test("l'administrateur voit le détail d'une erreur Dokploy", async ({
    client,
    assert,
    cleanup,
  }) => {
    const { site } = await preparer(cleanup, { fail: true })

    const res = await activerEnAdmin(client, site)

    assert.include(res.flashMessage('error'), 'panne simulée')
  })
})
