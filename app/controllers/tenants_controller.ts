import Tenant from '#models/tenant'
import { createDomain, deleteDomain, DokployError } from '#services/dokploy_service'
import { assertHostAvailable, createSite, deleteSite } from '#services/tenant_service'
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
    const tenants = await Tenant.query().preload('customer').orderBy('id', 'asc')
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

    await assertHostAvailable(host, null)
    await createSite(host, null)

    session.flash('success', `Le tenant ${host} a été créé.`)
    response.redirect().toRoute('tenant.list')
  }

  /**
   * Active le domaine du tenant dans Dokploy puis passe le tenant en « active »
   */
  async activate({ params, response, session }: HttpContext) {
    const tenant = await Tenant.findOrFail(params.id)

    if (tenant.status === 'active') {
      session.flash('error', `Le tenant ${tenant.host} est déjà actif.`)
      return response.redirect().toRoute('tenant.list')
    }

    try {
      const domainId = await createDomain(tenant.host)
      try {
        tenant.merge({ dokployDomainId: domainId, status: 'active' })
        await tenant.save()
      } catch (error) {
        // Évite un domaine orphelin dans Dokploy si la base n'a pas pu être mise à jour
        await deleteDomain(domainId).catch(() => {})
        throw error
      }
      session.flash('success', `Le domaine ${tenant.host} a été activé.`)
    } catch (error) {
      if (!(error instanceof DokployError)) throw error
      session.flash('error', error.message)
    }

    response.redirect().toRoute('tenant.list')
  }

  /**
   * Supprime un tenant
   */
  async destroy({ params, response, session }: HttpContext) {
    const tenant = await Tenant.findOrFail(params.id)

    try {
      await deleteSite(tenant)
    } catch (error) {
      if (!(error instanceof DokployError)) throw error
      session.flash('error', `Suppression annulée : ${error.message}`)
      return response.redirect().toRoute('tenant.list')
    }

    session.flash('success', `Le tenant ${tenant.host} a été supprimé.`)
    response.redirect().toRoute('tenant.list')
  }
}
