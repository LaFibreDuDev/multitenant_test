import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import ace from '@adonisjs/core/services/ace'
import hash from '@adonisjs/core/services/hash'
import type { HttpContext } from '@adonisjs/core/http'
import AuthMiddleware from '#middleware/auth_middleware'
import GuestMiddleware from '#middleware/guest_middleware'
import User from '#models/user'
import { createAdmin, createCustomer } from '#tests/helpers'

test.group('Connexion administrateur', (group) => {
  group.each.setup(() => testUtils.db().truncate())

  test('un visiteur est renvoyé vers la connexion administrateur', async ({ client, assert }) => {
    const res = await client.get('/tenants').redirects(0)
    res.assertStatus(302)
    assert.equal(res.header('location'), '/admin/login')
  })

  test("un client n'accède pas à l'administration", async ({ client, assert }) => {
    const customer = await createCustomer()
    for (const url of ['/tenants', '/dashboard']) {
      const res = await client.get(url).withGuard('customer').loginAs(customer).redirects(0)
      res.assertStatus(302)
      assert.equal(res.header('location'), '/admin/login')
    }
  })

  test('la page de connexion administrateur ne propose pas d’inscription', async ({ client }) => {
    const res = await client.get('/admin/login')
    res.assertStatus(200)
    res.assertTextIncludes('Administration')
    res.assertTextIncludes('action="/admin/login"')
  })

  test('un administrateur se connecte et arrive sur le tableau de bord', async ({
    client,
    assert,
  }) => {
    await createAdmin({ email: 'admin@example.com', password: 'motdepasse123' })
    const res = await client
      .post('/admin/login')
      .form({ email: 'admin@example.com', password: 'motdepasse123' })
      .withCsrfToken()
      .redirects(0)
    assert.equal(res.header('location'), '/dashboard')
  })

  test("l'email administrateur n'est pas mis en minuscules", async ({ client, assert }) => {
    await createAdmin({ email: 'Admin.Chef@example.com', password: 'motdepasse123' })
    const res = await client
      .post('/admin/login')
      .form({ email: 'Admin.Chef@example.com', password: 'motdepasse123' })
      .withCsrfToken()
      .redirects(0)
    assert.equal(res.header('location'), '/dashboard')
  })

  test('les identifiants d’un client ne connectent pas à l’administration', async ({
    client,
    assert,
  }) => {
    await createCustomer({ email: 'jeanne@example.com' })
    const res = await client
      .post('/admin/login')
      .form({ email: 'jeanne@example.com', password: 'motdepasse123' })
      .withCsrfToken()
      .redirects(0)
    assert.notEqual(res.header('location'), '/dashboard')
    assert.notProperty(res.session(), 'auth_web')
  })

  test('un administrateur connecté ne revoit pas la page de connexion', async ({
    client,
    assert,
  }) => {
    const admin = await createAdmin()
    const res = await client.get('/admin/login').loginAs(admin).redirects(0)
    res.assertStatus(302)
    assert.equal(res.header('location'), '/dashboard')
  })

  test('un administrateur se déconnecte', async ({ client, assert }) => {
    const admin = await createAdmin()
    const res = await client.post('/admin/logout').loginAs(admin).withCsrfToken().redirects(0)
    res.assertStatus(302)
    assert.equal(res.header('location'), '/admin/login')
    assert.notProperty(res.session(), 'auth_web')
  })

  test("il n'y a pas d'inscription administrateur", async ({ client }) => {
    const res = await client.get('/admin/signup')
    res.assertStatus(404)
  })
})

test.group('Redirections par guard', () => {
  test('sans connexion, chaque guard a sa page de connexion', async ({ assert }) => {
    const loginRoutes: string[] = []
    const ctx = {
      auth: {
        authenticateUsing: async (_: unknown, options: { loginRoute: string }) => {
          loginRoutes.push(options.loginRoute)
        },
      },
    } as unknown as HttpContext

    for (const guard of ['customer', 'web'] as const) {
      await new AuthMiddleware().handle(ctx, async () => {}, { guards: [guard] })
    }
    assert.deepEqual(loginRoutes, ['/login', '/admin/login'])
  })

  test('une fois connecté, chaque guard a sa page d’accueil', async ({ assert }) => {
    const redirects: string[] = []
    const ctx = {
      auth: { use: () => ({ check: async () => true }) },
      session: { reflash: () => {} },
      response: { redirect: (url: string) => redirects.push(url) },
    } as unknown as HttpContext

    for (const guard of ['customer', 'web'] as const) {
      await new GuestMiddleware().handle(ctx, async () => {}, { guards: [guard] })
    }
    assert.deepEqual(redirects, ['/sites', '/dashboard'])
  })
})

test.group('Commande admin:create', (group) => {
  group.each.setup(() => testUtils.db().truncate())
  group.each.setup(() => {
    ace.ui.switchMode('raw')
    return () => ace.ui.switchMode('normal')
  })

  async function runCommand(email: string, password: string) {
    // Import différé : un import statique introuvable bloquerait toute la suite
    const { default: AdminCreate } = await import('../../commands/admin_create.js')
    const command = await ace.create(AdminCreate, [])
    command.prompt.trap('Adresse e-mail').replyWith(email)
    command.prompt.trap('Mot de passe').replyWith(password)
    await command.exec()
    return command
  }

  test('crée un administrateur avec un mot de passe haché', async ({ assert }) => {
    const command = await runCommand('chef@example.com', 'motdepasse123')
    command.assertSucceeded()

    const user = await User.findByOrFail('email', 'chef@example.com')
    assert.notEqual(user.password, 'motdepasse123')
    assert.isTrue(await hash.verify(user.password, 'motdepasse123'))
  })

  test('refuse un email déjà pris ou un mot de passe trop court', async ({ assert }) => {
    await createAdmin({ email: 'chef@example.com' })

    const duplicate = await runCommand('chef@example.com', 'motdepasse123')
    duplicate.assertFailed()
    const tooShort = await runCommand('autre@example.com', 'court')
    tooShort.assertFailed()

    assert.lengthOf(await User.all(), 1)
  })

  test('mesure la longueur du mot de passe après avoir rogné les espaces', async ({ assert }) => {
    const padded = await runCommand('chef@example.com', '   abc   ')
    padded.assertFailed()
    const blank = await runCommand('autre@example.com', '        ')
    blank.assertFailed()

    assert.lengthOf(await User.all(), 0)
  })

  test('rogne les espaces de l’email avant de le vérifier', async ({ assert }) => {
    const command = await runCommand('  chef@example.com  ', 'motdepasse123')
    command.assertSucceeded()

    const user = await User.firstOrFail()
    assert.equal(user.email, 'chef@example.com')
  })
})
