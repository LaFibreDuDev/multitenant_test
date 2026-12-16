import type { HttpContext } from '@adonisjs/core/http'

/**
 * Sites d'un client connecté.
 */
export default class SitesController {
  /**
   * Affiche la liste des sites du client
   */
  async index({ view }: HttpContext) {
    return view.render('pages/sites/list')
  }
}
