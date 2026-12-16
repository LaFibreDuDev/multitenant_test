import { createAdmin, createCustomer, createSite } from '#tests/helpers'
import testUtils from '@adonisjs/core/services/test_utils'
import edge from 'edge.js'
import { test } from '@japa/runner'

/**
 * Restes du starter kit et anglicismes qui ne doivent plus apparaître.
 */
const ENGLISH =
  /AdonisJS|Sign in|Log out|Welcome back|Create your|Password|Full name|New here|Not found|Something broke|Feature packs|Switch to|Dashboard|\b[Tt]enants?\b|en-us/

/**
 * Texte lisible d'une page : contenu et attributs affichés, sans les adresses
 * ni les noms techniques (classes, routes).
 */
function visibleText(html: string) {
  const attributes = [
    ...html.matchAll(
      /(?:title|aria-label|placeholder|x-text|x-bind:title|x-bind:aria-label|x-on:submit|lang)="([^"]*)"/g
    ),
  ]
  const content = html.replace(/<(script|style|svg)[\s\S]*?<\/\1>/g, '').replace(/<[^>]*>/g, ' ')
  return [content, ...attributes.map(([, value]) => value)].join('\n')
}

test.group('Textes en français', (group) => {
  group.each.setup(() => testUtils.db().truncate())

  test('pages publiques : {$self}')
    .with(['/', '/tarifs', '/login', '/signup', '/admin/login'])
    .run(async ({ client, assert }, path) => {
      const response = await client.get(path)

      response.assertStatus(200)
      assert.notMatch(visibleText(response.text()), ENGLISH)
    })

  test('espace client', async ({ client, assert }) => {
    const customer = await createCustomer()
    const site = await createSite({ host: 'a.example.com', customerId: customer.id })

    for (const path of ['/sites', '/sites/new', `/sites/${site.id}`, '/abonnement']) {
      const response = await client.get(path).withGuard('customer').loginAs(customer)
      response.assertStatus(200)
      assert.notMatch(visibleText(response.text()), ENGLISH, path)
    }
  })

  test('administration', async ({ client, assert }) => {
    const admin = await createAdmin()
    await createSite({ host: 'a.example.com' })

    for (const path of ['/dashboard', '/tenants', '/tenants/new']) {
      const response = await client.get(path).loginAs(admin)
      response.assertStatus(200)
      assert.notMatch(visibleText(response.text()), ENGLISH, path)
    }
  })

  test('site public : le statut est traduit', async ({ client, assert }) => {
    const site = await createSite({ host: 'a.example.com' })

    for (const path of [`/${site.id}`, `/${site.id}/contact`]) {
      const response = await client.get(path)
      assert.notMatch(visibleText(response.text()), ENGLISH, path)
      assert.notMatch(visibleText(response.text()), /\bpending\b/, path)
    }
  })

  test('pages d’erreur', async ({ assert }) => {
    for (const view of ['pages/errors/not_found', 'pages/errors/server_error']) {
      // Les mises en page lisent le thème dans la requête, absente ici.
      const html = await edge
        .createRenderer()
        .share({ request: { plainCookie: () => 'light', url: () => '/' } })
        .render(view, { error: {} })
      assert.notMatch(visibleText(html), ENGLISH, view)
    }
  })

  test('erreurs de saisie à l’inscription', async ({ client, assert }) => {
    const existing = await createCustomer()
    const post = (body: Record<string, string>) =>
      client.post('/signup').form(body).withCsrfToken().redirects(0)

    const invalid = await post({ email: 'pasunemail', password: 'court' })
    assert.deepEqual(invalid.flashMessage('inputErrorsBag'), {
      fullName: ['Le champ « nom complet » est obligatoire.'],
      email: ['Saisissez une adresse e-mail valide.'],
      password: ['Le champ « mot de passe » doit contenir au moins 8 caractères.'],
      passwordConfirmation: ['Le champ « confirmation du mot de passe » est obligatoire.'],
    })

    const taken = await post({
      fullName: 'Ada',
      email: existing.email,
      password: 'motdepasse123',
      passwordConfirmation: 'autrechose123',
    })
    assert.deepEqual(taken.flashMessage('inputErrorsBag'), {
      email: ['Cette adresse e-mail est déjà utilisée.'],
      passwordConfirmation: ['Les deux mots de passe ne correspondent pas.'],
    })
  })

  test('identifiants incorrects : {$self}')
    .with(['/login', '/admin/login'])
    .run(async ({ client, assert }, path) => {
      const response = await client
        .post(path)
        .form({ email: 'inconnu@example.com', password: 'motdepasse123' })
        .withCsrfToken()
        .redirects(0)

      assert.equal(response.flashMessage('error'), 'Adresse e-mail ou mot de passe incorrect.')
    })

  test('page réservée aux personnes connectées', async ({ client, assert }) => {
    const response = await client.get('/sites').redirects(0)

    assert.equal(response.flashMessage('error'), 'Connectez-vous pour accéder à cette page.')
  })

  test('formulaire expiré', async ({ client, assert }) => {
    const response = await client.post('/login').form({}).redirects(0)

    assert.equal(response.flashMessage('error'), 'La page a expiré. Rechargez-la puis recommencez.')
  })
})
