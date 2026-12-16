# Comptes clients : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Un client s'inscrit, déclare son domaine et active son site seul ; les administrateurs ont une connexion à part.

**Architecture:** Table `customers` et guard de session `customer` à côté du guard `web` (`users`). Les routes actuelles `/signup` et `/login` passent aux clients, l'administration se connecte sur `/admin/login`. L'activation et la suppression d'un site sont sorties du contrôleur dans un service partagé.

**Tech Stack:** AdonisJS 7, Lucid (SQLite / better-sqlite3), @adonisjs/auth 10, VineJS 4, Edge, Japa.

**Spec:** `docs/superpowers/specs/2026-12-16-comptes-clients-design.md`

## Global Constraints

- Node >= 24. Aucune nouvelle dépendance de production. Une dépendance de développement : `@japa/api-client`.
- Code, commentaires et textes des nouveaux écrans en français, commits `type: description` en français.
- Les vues `signup` et `login` existantes gardent leurs textes actuels.
- Au plus 5 sites par client. Au plus une tentative d'activation par minute et par site.
- TXT : `_site-verification.<domaine>` contenant exactement `customers.domain_token`.
- `appDomain` est refusé comme domaine de site. Un site d'un autre client répond 404.
- Toutes les routes de compte et d'administration restent dans le groupe `.domain(appDomain)`.
- Les tests n'appellent jamais le vrai DNS ni le vrai Dokploy.
- `database/schema.ts` et `.adonisjs/` sont générés : ne pas les éditer à la main.

## Review Focus

1. Domaine saisi avec majuscules ou espaces autour (`  Client.FR `) : enregistré `client.fr`. (tâche 4)
2. Email saisi avec des majuscules à la connexion alors que l'inscription était en minuscules, ou l'inverse : le client se connecte. (tâche 3)
3. TXT découpé en plusieurs morceaux par le DNS, ou accompagné d'autres TXT : le jeton est reconnu. (tâche 5)
4. Client qui est aussi connecté comme administrateur dans le même navigateur : chaque déconnexion ne ferme que la sienne. (tâche 3)
5. Deuxième activation d'un site déjà actif (double clic, retour arrière) : message, aucun appel à Dokploy. (tâche 5)

## Fichiers

| Fichier | Rôle |
|---|---|
| `database/migrations/1797400000000_create_customers_table.ts` | table `customers` |
| `database/migrations/1797400000001_add_customer_to_tenants_table.ts` | propriétaire, dernière tentative, index d'unicité |
| `app/models/customer.ts` | client |
| `app/controllers/{new_account,session}_controller.ts` | comptes clients |
| `app/controllers/admin_session_controller.ts` | connexion administrateur |
| `app/controllers/sites_controller.ts` | espace client |
| `app/services/tenant_service.ts` | créer, activer, supprimer un site |
| `app/services/dns_service.ts` | accès DNS, remplaçable en test |
| `commands/admin_create.ts` | créer un administrateur |
| `resources/views/components/layouts/customer.edge`, `pages/sites/*`, `pages/auth/admin_login.edge` | écrans |
| `tests/functional/*.spec.ts`, `tests/helpers.ts` | tests |

---

### Task 1: Outillage de test et comptes clients en base

**Files:**
- Modify: `package.json`, `tests/bootstrap.ts`, `.env.test`, `config/auth.ts`
- Create: les deux migrations, `app/models/customer.ts`, `tests/helpers.ts`
- Test: `tests/functional/schema.spec.ts`

**Interfaces:**
- Produces: `Customer` (`id: number`, `fullName: string | null`, `email: string`, `password: string`, `domainToken: string`) avec `Customer.verifyCredentials(email, password)` ; `Tenant.customerId: number | null`, `Tenant.lastActivationAttemptAt: DateTime | null` ; guard `'customer'` ; `tests/helpers.ts` : `createCustomer(overrides?): Promise<Customer>`, `createAdmin(overrides?): Promise<User>`, `createSite(attrs: { host: string; customerId?: number | null; status?: 'pending' | 'active' }): Promise<Tenant>` (`tenantId = id`, `dokployDomainId = 'dom_test'` si actif).

- [ ] **Step 1: Créer la branche et commiter la conception et ce plan**

```bash
git switch -c feat/comptes-clients
git add docs/superpowers
git commit -m "docs: conception et plan des comptes clients"
```

- [ ] **Step 2: Sauvegarder la base de développement**

Run: `cp tmp/db.sqlite3 tmp/db.backup.sqlite3 && sqlite3 tmp/db.sqlite3 "select count(*) from tenants; select count(*) from users;"`
Expected: deux nombres, à noter. Si `sqlite3` n'est pas installé, les lire avec `node ace repl`.

- [ ] **Step 3: Installer et configurer le client de test**

Run: `npm install -D @japa/api-client`

Dans `tests/bootstrap.ts`, ajouter à `plugins`, après `pluginAdonisJS(app)` : `apiClient()`, `sessionApiClient(app)` (`@adonisjs/session/plugins/api_client`), `shieldApiClient()` (`@adonisjs/shield/plugins/api_client`), `authApiClient(app)` (`@adonisjs/auth/plugins/api_client`).

Ajouter à `.env.test` : `APP_URL=http://localhost:3333`, `HOST=localhost`, `PORT=3333`, `SERVER_IP=203.0.113.10`, `DOKPLOY_URL=http://dokploy.test`, `DOKPLOY_API_KEY=cle-de-test`, `DOKPLOY_APP_ID=app-de-test`.

Chaque groupe de tests commence par `group.each.setup(() => testUtils.db().truncate())`.

- [ ] **Step 4: Écrire les tests qui échouent**

```ts
test('deux clients peuvent attendre le même domaine', async ({ assert }) => {
  const a = await createCustomer()
  const b = await createCustomer()
  await createSite({ host: 'client.fr', customerId: a.id })
  await createSite({ host: 'client.fr', customerId: b.id })
  assert.lengthOf(await Tenant.query().where('host', 'client.fr'), 2)
})

test('un seul site actif par domaine', async ({ assert }) => {
  await createSite({ host: 'client.fr', status: 'active' })
  await assert.rejects(() => createSite({ host: 'client.fr', status: 'active' }))
})

test('un client ne déclare pas deux fois le même domaine', async ({ assert }) => {
  const a = await createCustomer()
  await createSite({ host: 'client.fr', customerId: a.id })
  await assert.rejects(() => createSite({ host: 'client.fr', customerId: a.id }))
})
```

Run: `node ace test functional`
Expected: FAIL, `createCustomer` n'existe pas.

- [ ] **Step 5: Écrire les migrations, le modèle, les helpers et le guard**

`customers` : `id`, `full_name` nullable, `email` (254) non nul unique, `password` non nul, `domain_token` non nul unique, `created_at`, `updated_at`.

`tenants` : ajouter `customer_id` (nullable, référence `customers.id`, `ON DELETE RESTRICT`) et `last_activation_attempt_at` (nullable) ; supprimer l'unicité de `host` ; créer deux index :

```sql
CREATE UNIQUE INDEX tenants_active_host_unique ON tenants (host) WHERE status = 'active';
CREATE UNIQUE INDEX tenants_customer_host_unique ON tenants (customer_id, host);
```

**Piège SQLite :** supprimer une contrainte ou ajouter une clé étrangère reconstruit la table, et la référence `tenant_id` → `tenants` en cascade peut alors vider des lignes. Mettre `static disableTransactions = true` dans la migration et désactiver les clés étrangères (`PRAGMA foreign_keys = OFF`) le temps de la modification, puis les réactiver.

`Customer` suit `app/models/user.ts` (`withAuthFinder(hash)` sur `CustomerSchema`). `domainToken` est rempli par un hook `@beforeCreate` avec `randomBytes(16).toString('hex')`, et porte `serializeAs: null`.

`config/auth.ts` : ajouter le guard `customer`, identique à `web` avec `model: () => import('#models/customer')`.

- [ ] **Step 6: Migrer et vérifier que les données sont conservées**

Run: `node ace migration:run && sqlite3 tmp/db.sqlite3 "select count(*) from tenants; select count(*) from users; pragma foreign_key_check;"`
Expected: les mêmes nombres qu'à l'étape 2, et aucune ligne de `foreign_key_check`. Si des lignes manquent, restaurer `tmp/db.backup.sqlite3` et corriger la migration.

Run: `node ace test functional && npm run typecheck`
Expected: PASS

- [ ] **Step 7: Commit**

```bash
git add package.json package-lock.json tests .env.test config/auth.ts database app/models
git commit -m "feat: ajoute les comptes clients en base et le guard customer"
```

---

### Task 2: Connexion administrateur à part

**Files:**
- Create: `app/controllers/admin_session_controller.ts`, `resources/views/pages/auth/admin_login.edge`, `commands/admin_create.ts`
- Modify: `start/routes.ts`, `app/middleware/auth_middleware.ts`, `app/middleware/guest_middleware.ts`, `resources/views/components/layouts/app.edge`
- Test: `tests/functional/admin_auth.spec.ts`

**Interfaces:**
- Consumes: guards `web` et `customer`, `createAdmin`, `createCustomer`.
- Produces: routes `admin_session.create`, `admin_session.store`, `admin_session.destroy` (`/admin/login`, `POST /admin/logout`) ; `middleware.auth({ guards: ['web'] | ['customer'] })` et `middleware.guest({ guards: [...] })` avec redirections par guard.

- [ ] **Step 1: Écrire les tests qui échouent**

```ts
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

test('un administrateur se connecte et arrive sur le tableau de bord', async ({ client, assert }) => {
  await createAdmin({ email: 'admin@example.com', password: 'motdepasse123' })
  const res = await client
    .post('/admin/login')
    .form({ email: 'admin@example.com', password: 'motdepasse123' })
    .withCsrfToken()
    .redirects(0)
  assert.equal(res.header('location'), '/dashboard')
})

test("il n'y a pas d'inscription administrateur", async ({ client }) => {
  ;(await client.get('/admin/signup')).assertStatus(404)
})
```

Run: `node ace test functional`
Expected: FAIL (redirection vers `/login`, `/admin/login` en 404)

- [ ] **Step 2: Implémenter les redirections par guard**

`AuthMiddleware` : `loginRoute` vaut `/login` si `options.guards?.[0] === 'customer'`, sinon `/admin/login`.
`GuestMiddleware` : la redirection vaut `/sites` si le guard connecté est `customer`, sinon `/dashboard`.

- [ ] **Step 3: Ajouter le contrôleur, la vue et les routes**

`AdminSessionController` : `create`, `store`, `destroy`, calqués sur `SessionController` avec `loginValidator` et le guard `web`. `admin_login.edge` reprend `login.edge` sans le lien d'inscription, titre « Administration ».

`start/routes.ts` : `/admin/login` sous `guest({ guards: ['web'] })` ; `/dashboard`, `/tenants…`, `POST /admin/logout` sous `auth({ guards: ['web'] })`. Retirer l'ancien `POST logout` de ce groupe (la tâche 3 le recrée pour les clients). `app.edge` poste sur `admin_session.destroy`.

- [ ] **Step 4: Ajouter la commande**

`node ace admin:create` : `commandName = 'admin:create'`, `startApp: true`, demande email puis mot de passe (`this.prompt.secure`), valide avec les règles de `signupValidator` (email unique dans `users`, mot de passe de 8 à 32 caractères), crée le `User`.

- [ ] **Step 5: Vérifier**

Run: `node ace test functional && npm run typecheck && node ace list | grep admin:create`
Expected: PASS, et la commande est listée

- [ ] **Step 6: Commit**

```bash
git add app commands start resources tests
git commit -m "feat: sépare la connexion administrateur sur /admin/login"
```

---

### Task 3: Inscription et connexion des clients

**Files:**
- Create: `app/controllers/sites_controller.ts` (`index` seul), `resources/views/pages/sites/list.edge`, `resources/views/components/layouts/customer.edge`
- Modify: `app/controllers/new_account_controller.ts`, `app/controllers/session_controller.ts`, `app/validators/user.ts`, `app/middleware/silent_auth_middleware.ts`, `start/routes.ts`, `resources/views/components/layouts/marketing.edge`
- Test: `tests/functional/customer_auth.spec.ts`

**Interfaces:**
- Consumes: `Customer`, redirections par guard (tâche 2).
- Produces: routes `new_account.*` et `session.*` pour les clients, `session.destroy` = `POST /logout`, `sites.index` = `GET /sites` ; `layouts.customer({ title })`.

- [ ] **Step 1: Écrire les tests qui échouent**

```ts
const inscription = {
  fullName: 'Ada Lovelace',
  email: 'ada@example.com',
  password: 'motdepasse123',
  passwordConfirmation: 'motdepasse123',
}

test("l'inscription crée un client et jamais un administrateur", async ({ client, assert }) => {
  const res = await client.post('/signup').form(inscription).withCsrfToken().redirects(0)
  assert.equal(res.header('location'), '/sites')
  assert.lengthOf(await Customer.all(), 1)
  assert.lengthOf(await User.all(), 0)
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

test("la déconnexion client ne ferme pas la session d'administration", async ({ client }) => {
  const res = await client
    .post('/logout')
    .withSession({ auth_web: (await createAdmin()).id, auth_customer: (await createCustomer()).id })
    .withCsrfToken()
    .redirects(0)
  res.assertSession('auth_web')
  res.assertSessionMissing('auth_customer')
})
```

Run: `node ace test functional`
Expected: FAIL (un `User` est créé)

- [ ] **Step 2: Implémenter**

`signupValidator` : unicité sur `customers.email`, email `.trim().toLowerCase()`. Le `loginValidator` des clients applique la même normalisation. La connexion administrateur garde un validator sans mise en minuscules (`adminLoginValidator`, l'actuel `loginValidator` renommé), pour que les comptes existants saisis avec des majuscules restent accessibles.

Les deux contrôleurs passent à `Customer` et au guard `customer`, puis redirigent vers `sites.index`. Routes : `signup` et `login` sous `guest({ guards: ['customer'] })` ; `GET /sites` et `POST /logout` sous `auth({ guards: ['customer'] })`.

`layouts.customer` : comme `app.edge`, avec la seule entrée « Mes sites » et une déconnexion vers `session.destroy`. `sites/list.edge` : état vide « Vous n'avez pas encore de site. »

`marketing.edge` : connecté comme client, lien « Mes sites » ; comme administrateur, « Tableau de bord » ; sinon les liens actuels. Tester `auth.use('customer').isAuthenticated` après `await auth.use('customer').check()` dans `silent_auth_middleware.ts`.

- [ ] **Step 3: Vérifier**

Run: `node ace test functional && npm run typecheck`
Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add app start resources tests
git commit -m "feat: ouvre l'inscription et la connexion aux clients"
```

---

### Task 4: Service des sites, création et suppression côté client

**Files:**
- Create: `app/services/tenant_service.ts`, `resources/views/pages/sites/{create,show}.edge`
- Modify: `app/controllers/sites_controller.ts`, `app/controllers/tenants_controller.ts`, `app/validators/tenant.ts`, `start/routes.ts`, `resources/views/pages/sites/list.edge`, `resources/views/pages/tenants/list.edge`
- Test: `tests/functional/sites.spec.ts`

**Interfaces:**
- Consumes: `Tenant.customerId`, `layouts.customer`.
- Produces:
  - `createSite(host: string, customerId: number | null): Promise<Tenant>`
  - `deleteSite(tenant: Tenant): Promise<void>` (lève `DokployError`, le site est alors conservé)
  - `createTenantValidator` (champ `host`)
  - routes `sites.create` `GET /sites/new`, `sites.store` `POST /sites`, `sites.show` `GET /sites/:id`, `sites.destroy` `DELETE /sites/:id`

- [ ] **Step 1: Écrire les tests qui échouent**

Helper local `declarer(client, customer, host)` : `POST /sites` avec `{ host }`, jeton CSRF, guard `customer`, `redirects(0)`.

```ts
test('le domaine est nettoyé avant enregistrement', async ({ client, assert }) => {
  const customer = await createCustomer()
  await declarer(client, customer, '  Client.FR ')
  const site = await Tenant.findByOrFail('customerId', customer.id)
  assert.equal(site.host, 'client.fr')
  assert.equal(site.status, 'pending')
  assert.equal(site.tenantId, site.id)
})

test('le domaine de la plateforme est refusé', async ({ client, assert }) => {
  await declarer(client, await createCustomer(), 'sous.localhost')
  await createSiteCountIs(assert, 0)
})

test('au plus 5 sites par client', async ({ client, assert }) => {
  const customer = await createCustomer()
  for (let i = 1; i <= 6; i++) await declarer(client, customer, `site${i}.fr`)
  assert.lengthOf(await Tenant.query().where('customerId', customer.id), 5)
})

test("le site d'un autre client répond 404", async ({ client }) => {
  const site = await createSite({ host: 'a.fr', customerId: (await createCustomer()).id })
  const intrus = await createCustomer()
  ;(await client.get(`/sites/${site.id}`).withGuard('customer').loginAs(intrus)).assertStatus(404)
  ;(
    await client.delete(`/sites/${site.id}`).withGuard('customer').loginAs(intrus).withCsrfToken()
  ).assertStatus(404)
})

test('deux créations simultanées réussissent', async ({ assert }) => {
  await Promise.all([createSiteService('a.fr', null), createSiteService('b.fr', null)])
  assert.lengthOf(await Tenant.all(), 2)
})

test("la suppression est annulée si Dokploy échoue", async ({ client, assert }) => {
  const customer = await createCustomer()
  const site = await createSite({ host: 'a.fr', customerId: customer.id, status: 'active' })
  fakeDokploy({ fail: true })
  await client.delete(`/sites/${site.id}`).withGuard('customer').loginAs(customer).withCsrfToken().redirects(0)
  assert.isNotNull(await Tenant.find(site.id))
})
```

`createSiteCountIs(assert, n)` compte les `Tenant` ; `createSiteService` est l'import de `createSite` du service ; `fakeDokploy` va dans `tests/helpers.ts` : remplace `globalThis.fetch`, enregistre les appels `{ procedure, body }`, répond `{ domainId: 'dom_test' }` ou 500 si `fail`, et retourne `{ calls, restore }`. Restaurer après chaque test.

Le domaine de la plateforme en test est `localhost`, que la règle actuelle refuse déjà faute de point : le test utilise `sous.localhost`, donc refuser `appDomain` et ses sous-domaines.

Run: `node ace test functional`
Expected: FAIL (`/sites` en POST répond 404)

- [ ] **Step 2: Implémenter le service et le validator**

`createSite` : dans une transaction, id = dernier + 1, `tenantId = id` ; en cas de violation de clé primaire, réessayer (3 essais au plus).

`createTenantValidator` : retirer `.unique(...)`, ajouter une règle refusant `appDomain` et `*.appDomain`. Dans les deux contrôleurs, refuser avec une erreur sur le champ `host` : un domaine déjà `active`, ou déjà déclaré par le même propriétaire (pour l'administrateur : déjà présent sans propriétaire).

`deleteSite` : reprend la logique de `TenantsController.destroy`.

- [ ] **Step 3: Implémenter l'espace client**

`SitesController` : `index`, `create`, `store`, `show`, `destroy`. Toute lecture par id passe par `where('customerId', customer.id).where('id', params.id).firstOrFail()`. Limite de 5 vérifiée dans `store`, message flash « Vous avez atteint la limite de 5 sites. ».

`sites/show.edge` : domaine, statut, et pour un site en attente les deux enregistrements (`A` : `<host>` → `SERVER_IP` ; `TXT` : `_site-verification.<host>` = jeton du client).

`TenantsController.store` et `destroy` utilisent le service. `tenants/list.edge` gagne une colonne « Propriétaire » (email, ou « — ») : précharger avec une relation `Tenant.customer`. La relation `tenant` mal typée du modèle reste telle quelle.

- [ ] **Step 4: Vérifier**

Run: `node ace test functional && npm run typecheck`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add app start resources tests
git commit -m "feat: permet aux clients de créer et supprimer leurs sites"
```

---

### Task 5: Activation avec preuve de propriété

**Files:**
- Create: `app/services/dns_service.ts`
- Modify: `app/services/tenant_service.ts`, `app/services/dokploy_service.ts`, `app/controllers/sites_controller.ts`, `app/controllers/tenants_controller.ts`, `start/routes.ts`, `resources/views/pages/sites/show.edge`
- Test: `tests/functional/activation.spec.ts`

**Interfaces:**
- Consumes: `createSite`, `fakeDokploy`, `Customer.domainToken`.
- Produces:
  - `dns_service.ts` : `export const dns = { a(host: string): Promise<string[]>, txt(name: string): Promise<string[][]> }` (retourne `[]` en cas d'erreur de résolution)
  - `activateSite(tenant: Tenant, options: { requireOwnershipToken: string | null }): Promise<void>` ; lève `ActivationError` (message affichable) ou `DokployError`
  - route `sites.activate` `POST /sites/:id/activate`

- [ ] **Step 1: Écrire les tests qui échouent**

Helper `fakeDns({ a, txt })` dans `tests/helpers.ts` : remplace `dns.a` et `dns.txt`, restaure après chaque test. Helper local `activer(client, customer, site)`.

| Test | Préparation | Attendu |
|---|---|---|
| `active le site quand TXT et A sont bons` | `txt: [[token]]`, `a: ['203.0.113.10']` | `status = 'active'`, `dokployDomainId = 'dom_test'`, un appel `domain.create` |
| `reconnaît un TXT découpé parmi d'autres` | `txt: [['v=spf1'], [token.slice(0, 10), token.slice(10)]]`, A bon | actif |
| `refuse sans TXT` | `txt: []`, A bon | `pending`, aucun appel |
| `refuse le TXT d'un autre client` | `txt: [[autre.domainToken]]` | `pending`, aucun appel |
| `refuse si le A est faux` | TXT bon, `a: ['198.51.100.1']` | `pending`, aucun appel |
| `refuse un domaine déjà actif ailleurs` | autre site actif sur le même host | `pending`, aucun appel |
| `ne réactive pas un site actif` | site `active` | aucun appel |
| `une tentative par minute` | deux `activer` de suite avec `txt: []` puis bon | deuxième refusée, `pending`, aucun appel |
| `deux activations simultanées` | `Promise.all` de deux `activateSite` | un seul appel `domain.create` |
| `404 pour le site d'un autre` | intrus | 404 |
| `l'administrateur active sans TXT` | `txt: []`, A bon, `POST /tenants/:id/activate` | actif |

Run: `node ace test functional`
Expected: FAIL (route absente)

- [ ] **Step 2: Implémenter**

`dns.txt` appelle `resolveTxt` ; un TXT correspond quand `morceaux.join('') === token`. `assertDnsReady` de `dokploy_service.ts` passe par `dns.a`.

Ordre dans `activateSite` : site déjà actif → délai d'une minute → réservation → domaine actif ailleurs → TXT (si `requireOwnershipToken`) → `createDomain` (qui contrôle le A) → enregistrement, avec la compensation `deleteDomain` existante.

La réservation est une seule requête : mettre `last_activation_attempt_at = maintenant` `WHERE id = ? AND status = 'pending' AND (last_activation_attempt_at IS NULL OR last_activation_attempt_at <= maintenant - 1 min)` ; zéro ligne modifiée → `ActivationError`. Elle assure à la fois le délai et l'absence de double appel. Elle s'applique aussi à l'administrateur.

`SitesController.activate` passe `customer.domainToken` ; `TenantsController.activate` passe `null`. `sites/show.edge` : bouton « Vérifier et activer ».

- [ ] **Step 3: Vérifier**

Run: `node ace test functional && npm run typecheck && npm run lint`
Expected: PASS

- [ ] **Step 4: Parcourir à la main**

Run: `npm run dev`, puis s'inscrire, déclarer un domaine, cliquer « Vérifier et activer ».
Expected: message indiquant l'enregistrement TXT manquant ; `/tenants` renvoie vers `/admin/login`.

- [ ] **Step 5: Commit**

```bash
git add app start resources tests
git commit -m "feat: active un site après vérification du DNS et de la propriété"
```

---

## Avant déploiement

- Sauvegarder la base de production, puis lancer la migration sur une copie et comparer le nombre de lignes.
- Vérifier la table `users` : tout compte inscrit jusqu'ici est administrateur.
- Toujours absents : vérification de l'email, mot de passe oublié, limitation des tentatives de connexion.
