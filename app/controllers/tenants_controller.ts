import Tenant from '#models/tenant'
import type { HttpContext } from '@adonisjs/core/http'

/**
 * TenantsController gère l'administration des tenants (domaines Dokploy).
 */
export default class TenantsController {
  /**
   * Affiche la liste des tenants
   */
  async index({ view }: HttpContext) {
    const tenants = await Tenant.query().orderBy('id', 'asc')
    return view.render('pages/tenants/list', { tenants })
  }
}
