import vine from '@vinejs/vine'

/**
 * Validator à utiliser pour créer un tenant.
 * L'hôte doit être un nom de domaine valide (ex: acme.monsaas.fr) et unique.
 */
export const createTenantValidator = vine.create({
  host: vine
    .string()
    .trim()
    .toLowerCase()
    .maxLength(253)
    .regex(/^(?!-)[a-z0-9-]{1,63}(?<!-)(\.(?!-)[a-z0-9-]{1,63}(?<!-))+$/)
    .unique({ table: 'tenants', column: 'host' }),
})
