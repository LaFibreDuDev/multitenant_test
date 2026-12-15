import { appDomain } from '#config/app'
import Tenant from '#models/tenant'
import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'

/**
 * Identifie le tenant de la requête :
 * - sur le domaine principal (appDomain), via l'id dans l'URL (/:tenantId/...)
 * - sur un domaine personnalisé, via l'hôte (le tenant doit être actif)
 *
 * `tenantBase` est le préfixe à utiliser pour construire les liens internes
 * (`/3` sur le domaine principal, chaîne vide sur un domaine personnalisé).
 */
export default class TenantMiddleware {
  async handle(ctx: HttpContext, next: NextFn) {
    const host = ctx.request.hostname()?.toLowerCase() ?? ''

    if (host === appDomain) {
      ctx.tenant = await Tenant.findOrFail(ctx.params.tenantId)
      ctx.tenantBase = `/${ctx.tenant.id}`
    } else {
      const tenant = await Tenant.query().where('host', host).where('status', 'active').first()
      if (!tenant) return ctx.response.notFound('Domaine inconnu')
      ctx.tenant = tenant
      ctx.tenantBase = ''
    }

    // Disponibles dans toutes les vues : `tenant` et `tenantBase`
    ctx.view.share({ tenant: ctx.tenant, tenantBase: ctx.tenantBase })

    return next()
  }
}

declare module '@adonisjs/core/http' {
  interface HttpContext {
    tenant: Tenant
    tenantBase: string
  }
}
