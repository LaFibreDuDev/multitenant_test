import type { HttpContext } from '@adonisjs/core/http'

/**
 * ContactController affiche la page de contact du site d'un tenant.
 */
export default class ContactController {
  async index({ view }: HttpContext) {
    return view.render('pages/tenant/contact')
  }
}
