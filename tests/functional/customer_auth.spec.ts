import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import Customer from '#models/customer'
import User from '#models/user'
import { createAdmin, createCustomer } from '#tests/helpers'

const inscription = {
  fullName: 'Ada Lovelace',
  email: 'ada@example.com',
  password: 'motdepasse123',
  passwordConfirmation: 'motdepasse123',
}

test.group('Inscription et connexion des clients', (group) => {
  group.each.setup(() => testUtils.db().truncate())

  test("l'inscription crée un client et jamais un administrateur", async ({ client, assert }) => {
    const res = await client.post('/signup').form(inscription).withCsrfToken().redirects(0)
    assert.equal(res.header('location'), '/sites')
    assert.lengthOf(await Customer.all(), 1)
    assert.lengthOf(await User.all(), 0)
    res.assertSession('auth_customer')
    res.assertSessionMissing('auth_web')
  })

  test("la casse et les espaces de l'email sont ignorés", async ({ client, assert }) => {
    await client
      .post('/signup')
      .form({ ...inscription, email: '  Ada@Example.com ' })
      .withCsrfToken()
      .redirects(0)
    const res = await client
      .post('/login')
      .form({ email: 'ADA@example.com', password: inscription.password })
      .withCsrfToken()
      .redirects(0)
    assert.equal(res.header('location'), '/sites')
  })

  test('un email déjà pris est refusé, quelle que soit sa casse', async ({ client, assert }) => {
    await createCustomer({ email: 'ada@example.com' })
    const res = await client
      .post('/signup')
      .form({ ...inscription, email: 'ADA@Example.com' })
      .withCsrfToken()
      .redirects(0)
    res.assertSessionMissing('auth_customer')
    assert.lengthOf(await Customer.all(), 1)
  })

  test('un administrateur et un client peuvent partager le même email', async ({
    client,
    assert,
  }) => {
    await createAdmin({ email: 'ada@example.com' })
    const res = await client.post('/signup').form(inscription).withCsrfToken().redirects(0)
    assert.equal(res.header('location'), '/sites')
    assert.lengthOf(await Customer.all(), 1)
  })

  test('les identifiants d’un administrateur ne connectent pas un client', async ({ client }) => {
    await createAdmin({ email: 'admin@example.com' })
    const res = await client
      .post('/login')
      .form({ email: 'admin@example.com', password: 'motdepasse123' })
      .withCsrfToken()
      .redirects(0)
    res.assertSessionMissing('auth_customer')
    res.assertSessionMissing('auth_web')
  })

  test("la déconnexion client ne ferme pas la session d'administration", async ({
    client,
    assert,
  }) => {
    const admin = await createAdmin()
    const customer = await createCustomer()
    const res = await client
      .post('/logout')
      .withSession({ auth_web: admin.id, auth_customer: customer.id })
      .withCsrfToken()
      .redirects(0)
    assert.equal(res.header('location'), '/login')
    res.assertSession('auth_web')
    res.assertSessionMissing('auth_customer')
  })
})

test.group('Accès à l’espace client', (group) => {
  group.each.setup(() => testUtils.db().truncate())

  test('un visiteur est renvoyé de ses sites vers la connexion', async ({ client, assert }) => {
    const res = await client.get('/sites').redirects(0)
    res.assertStatus(302)
    assert.equal(res.header('location'), '/login')
  })

  test("un administrateur n'accède pas à l'espace client", async ({ client, assert }) => {
    const res = await client
      .get('/sites')
      .loginAs(await createAdmin())
      .redirects(0)
    res.assertStatus(302)
    assert.equal(res.header('location'), '/login')
  })

  test('un client sans site voit l’état vide', async ({ client }) => {
    const customer = await createCustomer()
    const res = await client.get('/sites').withGuard('customer').loginAs(customer)
    res.assertStatus(200)
    res.assertTextIncludes("Vous n'avez pas encore de site.")
    res.assertTextIncludes('action="/logout"')
  })

  test('un client connecté ne revoit ni l’inscription ni la connexion', async ({
    client,
    assert,
  }) => {
    const customer = await createCustomer()
    for (const url of ['/signup', '/login']) {
      const res = await client.get(url).withGuard('customer').loginAs(customer).redirects(0)
      res.assertStatus(302)
      assert.equal(res.header('location'), '/sites')
    }
  })

  test("un administrateur connecté peut ouvrir l'inscription client", async ({ client }) => {
    const res = await client
      .get('/signup')
      .loginAs(await createAdmin())
      .redirects(0)
    res.assertStatus(200)
  })
})

test.group('Liens de la page d’accueil', (group) => {
  group.each.setup(() => testUtils.db().truncate())

  test('un visiteur voit la connexion et l’inscription', async ({ client, assert }) => {
    const res = await client.get('/')
    res.assertTextIncludes('href="/login"')
    res.assertTextIncludes('href="/signup"')
    assert.notInclude(res.text(), 'href="/sites"')
  })

  test('un client connecté voit « Mes sites »', async ({ client, assert }) => {
    const customer = await createCustomer()
    const res = await client.get('/').withGuard('customer').loginAs(customer)
    res.assertTextIncludes('href="/sites"')
    assert.notInclude(res.text(), 'href="/login"')
    assert.notInclude(res.text(), 'href="/dashboard"')
  })

  test('un administrateur connecté voit « Tableau de bord »', async ({ client, assert }) => {
    const res = await client.get('/').loginAs(await createAdmin())
    res.assertTextIncludes('href="/dashboard"')
    res.assertTextIncludes('Tableau de bord')
    assert.notInclude(res.text(), 'href="/sites"')
  })
})
