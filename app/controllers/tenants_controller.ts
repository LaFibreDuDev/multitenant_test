import Tenant from '#models/tenant'
import { createDomain, deleteDomain, DokployError } from '#services/dokploy_service'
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

    // On supprime d'abord le domaine dans Dokploy : en cas d'échec, le tenant est conservé
    // pour ne pas laisser de domaine orphelin.
    if (tenant.dokployDomainId) {
      try {
        await deleteDomain(tenant.dokployDomainId)
      } catch (error) {
        if (!(error instanceof DokployError)) throw error
        session.flash('error', `Suppression annulée : ${error.message}`)
        return response.redirect().toRoute('tenant.list')
      }
    }

    await tenant.delete()

    session.flash('success', `Le tenant ${tenant.host} a été supprimé.`)
    response.redirect().toRoute('tenant.list')
  }
}
