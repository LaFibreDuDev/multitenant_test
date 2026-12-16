import TenantsPurge from '../../commands/tenants_purge.js'
import Customer from '#models/customer'
import Tenant from '#models/tenant'
import { createCustomer, createSite, fakeDokploy } from '#tests/helpers'
import ace from '@adonisjs/core/services/ace'
import testUtils from '@adonisjs/core/services/test_utils'
import { test } from '@japa/runner'

async function purge(args: string[] = [], answer?: boolean) {
  ace.ui.switchMode('raw')
  const command = await ace.create(TenantsPurge, args)
  if (answer !== undefined) {
    const trap = command.prompt.trap('confirmation')
    if (answer) trap.accept()
    else trap.reject()
  }
  await command.exec()
  return command
}

test.group('tenants:purge', (group) => {
  group.each.setup(() => testUtils.db().truncate())
  group.each.teardown(() => ace.ui.switchMode('normal'))

  test('supprime tous les sites et leurs domaines, mais garde les clients', async ({
    assert,
    cleanup,
  }) => {
    const dokploy = fakeDokploy()
    cleanup(() => dokploy.restore())
    const customer = await createCustomer()
    await createSite({ host: 'a.example.com', customerId: customer.id, status: 'active' })
    await createSite({ host: 'b.example.com' })

    const command = await purge([], true)

    command.assertSucceeded()
    assert.lengthOf(await Tenant.all(), 0)
    assert.lengthOf(await Customer.all(), 1)
    assert.deepEqual(dokploy.calls, [
      { procedure: 'domain.delete', body: { domainId: 'dom_test' } },
    ])
  })

  test('ne supprime rien sans confirmation', async ({ assert }) => {
    await createSite({ host: 'a.example.com' })

    const command = await purge([], false)

    command.assertSucceeded()
    assert.lengthOf(await Tenant.all(), 1)
  })

  test('--force supprime sans poser de question', async ({ assert }) => {
    await createSite({ host: 'a.example.com' })

    const command = await purge(['--force'])

    command.assertSucceeded()
    assert.lengthOf(await Tenant.all(), 0)
  })

  test('conserve un site dont le domaine ne peut pas être retiré de Dokploy', async ({
    assert,
    cleanup,
  }) => {
    const dokploy = fakeDokploy({ fail: true })
    cleanup(() => dokploy.restore())
    await createSite({ host: 'a.example.com', status: 'active' })
    await createSite({ host: 'b.example.com' })

    const command = await purge(['--force'])

    command.assertFailed()
    const remaining = await Tenant.all()
    assert.deepEqual(
      remaining.map((tenant) => tenant.host),
      ['a.example.com']
    )
  })

  test('--skip-dokploy vide la base sans appeler Dokploy', async ({ assert, cleanup }) => {
    const dokploy = fakeDokploy({ fail: true })
    cleanup(() => dokploy.restore())
    await createSite({ host: 'a.example.com', status: 'active' })
    await createSite({ host: 'b.example.com' })

    const command = await purge(['--skip-dokploy'], true)

    command.assertSucceeded()
    assert.lengthOf(await Tenant.all(), 0)
    assert.lengthOf(dokploy.calls, 0)
    command.assertLogMatches(/a\.example\.com.*dom_test/)
  })
})
