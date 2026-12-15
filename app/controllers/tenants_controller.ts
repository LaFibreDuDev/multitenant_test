import Tenant from '#models/tenant'
import { createTenantValidator } from '#validators/tenant'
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

  /**
   * Affiche le formulaire de création d'un tenant
   */
  async create({ view }: HttpContext) {
    return view.render('pages/tenants/create')
  }

  /**
   * Crée un tenant en attente d'activation du domaine
   */
  async store({ request, response, session }: HttpContext) {
    const { host } = await request.validateUsing(createTenantValidator)

    // tenant_id référence la table tenants elle-même : on réutilise l'id du tenant.
    const last = await Tenant.query().orderBy('id', 'desc').first()
    const id = (last?.id ?? 0) + 1
    await Tenant.create({
      id,
      tenantId: id,
      host,
      status: 'pending',
    })

    session.flash('success', `Le tenant ${host} a été créé.`)
    response.redirect().toRoute('tenant.list')
  }

  /**
   * Supprime un tenant
   */
  async destroy({ params, response, session }: HttpContext) {
    const tenant = await Tenant.findOrFail(params.id)
    await tenant.delete()

    session.flash('success', `Le tenant ${tenant.host} a été supprimé.`)
    response.redirect().toRoute('tenant.list')
  }
}
