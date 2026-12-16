/*
|--------------------------------------------------------------------------
| Routes file
|--------------------------------------------------------------------------
|
| The routes file is used for defining the HTTP routes.
|
*/

import { middleware } from '#start/kernel'
import { controllers } from '#generated/controllers'
import router from '@adonisjs/core/services/router'
import { appDomain } from '#config/app'
import { isTestPayment } from '#services/stripe_service'

const pagesTenant = () => {
  router.get('/', [controllers.Home, 'index']).as('home')
  router.get('/contact', [controllers.Contact, 'index']).as('contact')
}

router
  .group(() => {
    router
      .get('/', ({ view }) => view.render('pages/home', { testPayment: isTestPayment() }))
      .as('landing')
    router.get('/tarifs', [controllers.Pricing, 'index']).as('pricing')

    // Sites des tenants sur le domaine principal : /3, /3/contact...
    router
      .group(pagesTenant)
      .prefix('/:tenantId')
      .where('tenantId', router.matchers.number())
      .use(middleware.tenant())
      .as('path')

    router
      .group(() => {
        router.get('signup', [controllers.NewAccount, 'create'])
        router.post('signup', [controllers.NewAccount, 'store'])

        router.get('login', [controllers.Session, 'create'])
        router.post('login', [controllers.Session, 'store'])
      })
      .use(middleware.guest({ guards: ['customer'] }))

    // Appelé par Stripe : authentifié par la signature, sans jeton CSRF
    router.post('webhooks/stripe', [controllers.StripeWebhooks, 'handle']).as('stripe.webhook')

    // Espace des clients
    router
      .group(() => {
        router.get('sites', [controllers.Sites, 'index'])
        router.get('sites/new', [controllers.Sites, 'create'])
        router.post('sites', [controllers.Sites, 'store'])
        router.get('sites/:id', [controllers.Sites, 'show']).where('id', router.matchers.number())
        router
          .post('sites/:id/activate', [controllers.Sites, 'activate'])
          .where('id', router.matchers.number())
        router
          .delete('sites/:id', [controllers.Sites, 'destroy'])
          .where('id', router.matchers.number())
        router.get('abonnement', [controllers.Subscriptions, 'show']).as('subscription.show')
        router.post('abonnement', [controllers.Subscriptions, 'store']).as('subscription.store')
        router
          .post('abonnement/portail', [controllers.Subscriptions, 'portal'])
          .as('subscription.portal')
        router.post('logout', [controllers.Session, 'destroy'])
      })
      .use(middleware.auth({ guards: ['customer'] }))

    // Connexion des administrateurs, sans inscription
    router
      .group(() => {
        router.get('admin/login', [controllers.AdminSession, 'create'])
        router.post('admin/login', [controllers.AdminSession, 'store'])
      })
      .use(middleware.guest({ guards: ['web'] }))

    router
      .group(() => {
        router.on('/dashboard').render('pages/dashboard').as('dashboard')
        router.get('/tenants', [controllers.Tenants, 'index']).as('tenant.list')
        router.get('/tenants/new', [controllers.Tenants, 'create']).as('tenant.create')
        router.post('/tenants', [controllers.Tenants, 'store']).as('tenant.store')
        router
          .post('/tenants/:id/activate', [controllers.Tenants, 'activate'])
          .as('tenant.activate')
        router.delete('/tenants/:id', [controllers.Tenants, 'destroy']).as('tenant.destroy')
        router.post('admin/logout', [controllers.AdminSession, 'destroy'])
      })
      .use(middleware.auth({ guards: ['web'] }))
  })
  .domain(appDomain)

// tous les autres domaines : client.fr/...
router.group(pagesTenant).use(middleware.tenant()).as('custom')
