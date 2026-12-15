import type { HttpContext } from '@adonisjs/core/http'

/**
 * HomeController affiche la page d'accueil du site d'un tenant.
 */
export default class HomeController {
  async index({ view }: HttpContext) {
    return view.render('pages/tenant/home')
  }
}
