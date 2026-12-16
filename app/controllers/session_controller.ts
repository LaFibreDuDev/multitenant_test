import Customer from '#models/customer'
import { loginValidator } from '#validators/user'
import type { HttpContext } from '@adonisjs/core/http'

/**
 * Connexion et déconnexion des clients (guard customer).
 */
export default class SessionController {
  /**
   * Display the login page
   */
  async create({ view }: HttpContext) {
    return view.render('pages/auth/login')
  }

  /**
   * Authenticate user credentials and create a new session
   */
  async store({ request, auth, response }: HttpContext) {
    const { email, password } = await request.validateUsing(loginValidator)
    const customer = await Customer.verifyCredentials(email, password)

    await auth.use('customer').login(customer)
    response.redirect().toRoute('sites.index')
  }

  /**
   * Déconnecte le client, sans toucher à une session d'administration
   */
  async destroy({ auth, response }: HttpContext) {
    await auth.use('customer').logout()
    response.redirect().toRoute('session.create')
  }
}
