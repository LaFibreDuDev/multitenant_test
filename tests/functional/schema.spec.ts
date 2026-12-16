import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import Customer from '#models/customer'
import Tenant from '#models/tenant'
import { createCustomer, createSite } from '#tests/helpers'

test.group('Schéma des comptes clients', (group) => {
  group.each.setup(() => testUtils.db().truncate())

  test('deux clients peuvent attendre le même domaine', async ({ assert }) => {
    const a = await createCustomer()
    const b = await createCustomer()
    await createSite({ host: 'client.fr', customerId: a.id })
    await createSite({ host: 'client.fr', customerId: b.id })
    assert.lengthOf(await Tenant.query().where('host', 'client.fr'), 2)
  })

  test('un seul site actif par domaine', async ({ assert }) => {
    await createSite({ host: 'client.fr', status: 'active' })
    await assert.rejects(
      () => createSite({ host: 'client.fr', status: 'active' }),
      /UNIQUE constraint failed: tenants.host/
    )
  })

  test('un client ne déclare pas deux fois le même domaine', async ({ assert }) => {
    const a = await createCustomer()
    await createSite({ host: 'client.fr', customerId: a.id })
    await assert.rejects(
      () => createSite({ host: 'client.fr', customerId: a.id }),
      /UNIQUE constraint failed: tenants.customer_id, tenants.host/
    )
  })

  test('un client qui possède un site ne peut pas être supprimé', async ({ assert }) => {
    const customer = await createCustomer()
    await createSite({ host: 'client.fr', customerId: customer.id })
    await assert.rejects(() => customer.delete(), /FOREIGN KEY constraint failed/)
  })

  test('le client reçoit un jeton de domaine qui n’est pas sérialisé', async ({ assert }) => {
    const a = await createCustomer()
    const b = await createCustomer()
    assert.match(a.domainToken, /^[0-9a-f]{32}$/)
    assert.notEqual(a.domainToken, b.domainToken)
    assert.notProperty(a.serialize(), 'domainToken')
    assert.notProperty(a.serialize(), 'password')
  })

  test('les identifiants d’un client sont vérifiés', async ({ assert }) => {
    const customer = await createCustomer({ email: 'jeanne@example.com' })
    const found = await Customer.verifyCredentials('jeanne@example.com', 'motdepasse123')
    assert.equal(found.id, customer.id)
    await assert.rejects(() => Customer.verifyCredentials('jeanne@example.com', 'mauvais'))
  })
})
