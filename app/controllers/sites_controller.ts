import Tenant from '#models/tenant'
import { DnsNotReadyError, DokployError } from '#services/dokploy_service'
import { activateWithinQuota, siteQuota } from '#services/quota_service'
import {
  ActivationError,
  assertHostAvailable,
  createSite,
  deleteSite,
} from '#services/tenant_service'
import env from '#start/env'
import { createTenantValidator } from '#validators/tenant'
import type { HttpContext } from '@adonisjs/core/http'

/**
 * Sites déclarés (en attente ou en ligne), quelle que soit l'offre : un garde-fou
 * contre les abus. La limite des sites en ligne dépend de l'offre (quota_service).
 */
const MAX_SITES = 5

const TECHNICAL_FAILURE =
  "L'opération a échoué à cause d'un problème technique de notre côté. Réessayez plus tard."

/**
 * Sites d'un client connecté.
 */
export default class SitesController {
  /**
   * Affiche la liste des sites du client
   */
  async index({ view, auth }: HttpContext) {
    const customer = auth.use('customer').getUserOrFail()
    const sites = await Tenant.query().where('customerId', customer.id).orderBy('id', 'asc')
    const quota = await siteQuota(customer.id)
    return view.render('pages/sites/list', { sites, quota })
  }

  /**
   * Affiche le formulaire de déclaration d'un site
   */
  async create({ view }: HttpContext) {
    return view.render('pages/sites/create')
  }

  /**
   * Déclare un site, en attente d'activation
   */
  async store({ request, response, session, auth }: HttpContext) {
    const customer = auth.use('customer').getUserOrFail()
    const { host } = await request.validateUsing(createTenantValidator)

    const sites = await Tenant.query().where('customerId', customer.id)
    if (sites.length >= MAX_SITES) {
      session.flash('error', `Vous avez atteint la limite de ${MAX_SITES} sites.`)
      return response.redirect().toRoute('sites.index')
    }

    await assertHostAvailable(host, customer.id)
    const site = await createSite(host, customer.id)

    session.flash('success', `Le site ${host} a été créé.`)
    response.redirect().toRoute('sites.show', { id: site.id })
  }

  /**
   * Affiche un site et, tant qu'il est en attente, les enregistrements DNS à créer
   */
  async show(ctx: HttpContext) {
    const site = await this.findOwnSite(ctx)
    const customer = ctx.auth.use('customer').getUserOrFail()

    return ctx.view.render('pages/sites/show', {
      site,
      serverIp: env.get('SERVER_IP'),
      domainToken: customer.domainToken,
      quota: await siteQuota(customer.id),
    })
  }

  /**
   * Vérifie le DNS et la propriété du domaine, puis active le site
   */
  async activate(ctx: HttpContext) {
    const { response, session, logger } = ctx
    const site = await this.findOwnSite(ctx)
    const customer = ctx.auth.use('customer').getUserOrFail()

    try {
      await activateWithinQuota(site, customer)
      session.flash('success', `Le site ${site.host} a été activé.`)
    } catch (error) {
      if (error instanceof ActivationError || error instanceof DnsNotReadyError) {
        session.flash('error', error.message)
      } else if (error instanceof DokployError) {
        // Le détail va dans les journaux, pas à l'écran du client.
        logger.error({ err: error }, `Activation du site ${site.id} impossible`)
        session.flash('error', TECHNICAL_FAILURE)
      } else {
        throw error
      }
    }

    response.redirect().toRoute('sites.show', { id: site.id })
  }

  /**
   * Supprime un site du client
   */
  async destroy(ctx: HttpContext) {
    const { response, session, logger } = ctx
    const site = await this.findOwnSite(ctx)

    try {
      await deleteSite(site)
    } catch (error) {
      if (!(error instanceof DokployError)) throw error
      logger.error({ err: error }, `Suppression du site ${site.id} impossible`)
      session.flash('error', `Suppression annulée. ${TECHNICAL_FAILURE}`)
      return response.redirect().toRoute('sites.show', { id: site.id })
    }

    session.flash('success', `Le site ${site.host} a été supprimé.`)
    response.redirect().toRoute('sites.index')
  }

  /**
   * Toute lecture par id est limitée aux sites du client : 404 sinon.
   */
  private findOwnSite({ params, auth }: HttpContext) {
    const customer = auth.use('customer').getUserOrFail()
    return Tenant.query().where('customerId', customer.id).where('id', params.id).firstOrFail()
  }
}
