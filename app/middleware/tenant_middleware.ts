import { appDomain } from '#config/app'
import Tenant from '#models/tenant'
import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'

/**
 * Identifie le tenant de la requête :
 * - sur le domaine principal (appDomain), via l'id dans l'URL (/:tenantId/...)
 * - sur un domaine personnalisé, via l'hôte (le tenant doit être actif)
 *
 * `tenantBase` est le préfixe des URL (`/3` sur le domaine principal, chaîne vide
 * sur un domaine personnalisé). Dans les vues, préférez les routes nommées :
 * `urlFor(`${routePrefix}.contact`, { tenantId: tenant.id })` donne `/3/contact`
 * ou `/contact` selon le domaine utilisé (`path.*` ou `custom.*`).
 */
export default class TenantMiddleware {
  async handle(ctx: HttpContext, next: NextFn) {
    const host = ctx.request.hostname()?.toLowerCase() ?? ''
    const isMainDomain = host === appDomain

    if (isMainDomain) {
      ctx.tenant = await Tenant.findOrFail(ctx.params.tenantId)
      ctx.tenantBase = `/${ctx.tenant.id}`
    } else {
      const tenant = await Tenant.query().where('host', host).where('status', 'active').first()
      if (!tenant) return ctx.response.notFound('Domaine inconnu')
      ctx.tenant = tenant
      ctx.tenantBase = ''
    }

    // Disponibles dans toutes les vues. `routePrefix` est le préfixe des noms de routes
    // du groupe utilisé (voir start/routes.ts) : 'path' ou 'custom'.
    ctx.view.share({
      tenant: ctx.tenant,
      tenantBase: ctx.tenantBase,
      routePrefix: isMainDomain ? 'path' : 'custom',
    })

    return next()
  }
}

declare module '@adonisjs/core/http' {
  interface HttpContext {
    tenant: Tenant
    tenantBase: string
  }
}
