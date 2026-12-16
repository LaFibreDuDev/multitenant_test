import { appDomain } from '#config/app'
import vine from '@vinejs/vine'

/**
 * Refuse le domaine de la plateforme et ses sous-domaines.
 */
const outsidePlatform = vine.createRule((value, _, field) => {
  if (typeof value !== 'string') return

  if (value === appDomain || value.endsWith(`.${appDomain}`)) {
    field.report('Le domaine de la plateforme ne peut pas être utilisé.', 'platformDomain', field)
  }
})

/**
 * Validator à utiliser pour créer un site.
 * L'hôte doit être un nom de domaine valide (ex: acme.monsaas.fr). Sa
 * disponibilité dépend du propriétaire : voir assertHostAvailable.
 */
export const createTenantValidator = vine.create({
  host: vine
    .string()
    .trim()
    .toLowerCase()
    .maxLength(253)
    .regex(/^(?!-)[a-z0-9-]{1,63}(?<!-)(\.(?!-)[a-z0-9-]{1,63}(?<!-))+$/)
    .use(outsidePlatform()),
})
