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

router
  .group(() => {
    router.on('/').render('pages/home').as('landing')

    router
      .group(() => {
        router.get('signup', [controllers.NewAccount, 'create'])
        router.post('signup', [controllers.NewAccount, 'store'])

        router.get('login', [controllers.Session, 'create'])
        router.post('login', [controllers.Session, 'store'])
      })
      .use(middleware.guest())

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
        router.post('logout', [controllers.Session, 'destroy'])
      })
      .use(middleware.auth())
  })
  .domain(appDomain)
