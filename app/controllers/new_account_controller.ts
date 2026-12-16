import Customer from '#models/customer'
import { signupValidator } from '#validators/user'
import type { HttpContext } from '@adonisjs/core/http'

/**
 * Inscription des clients (guard customer).
 */
export default class NewAccountController {
  /**
   * Display the signup page
   */
  async create({ view }: HttpContext) {
    return view.render('pages/auth/signup')
  }

  /**
   * Crée le compte client et ouvre sa session
   */
  async store({ request, response, auth }: HttpContext) {
    const { fullName, email, password } = await request.validateUsing(signupValidator)
    const customer = await Customer.create({ fullName, email, password })

    await auth.use('customer').login(customer)
    response.redirect().toRoute('sites.index')
  }
}
