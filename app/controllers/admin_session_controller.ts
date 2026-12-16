import User from '#models/user'
import { adminLoginValidator } from '#validators/user'
import type { HttpContext } from '@adonisjs/core/http'

/**
 * Connexion et déconnexion des administrateurs (guard web).
 */
export default class AdminSessionController {
  /**
   * Affiche la page de connexion administrateur
   */
  async create({ view }: HttpContext) {
    return view.render('pages/auth/admin_login')
  }

  /**
   * Vérifie les identifiants et ouvre la session
   */
  async store({ request, auth, response }: HttpContext) {
    const { email, password } = await request.validateUsing(adminLoginValidator)
    const user = await User.verifyCredentials(email, password)

    await auth.use('web').login(user)
    response.redirect().toRoute('dashboard')
  }

  /**
   * Déconnecte l'administrateur
   */
  async destroy({ auth, response }: HttpContext) {
    await auth.use('web').logout()
    response.redirect().toRoute('admin_session.create')
  }
}
