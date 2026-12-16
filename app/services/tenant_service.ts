import Tenant from '#models/tenant'
import { deleteDomain } from '#services/dokploy_service'
import db from '@adonisjs/lucid/services/db'
import { errors } from '@vinejs/vine'

const MAX_ATTEMPTS = 3

/**
 * Crée un site en attente d'activation, pour un client ou sans propriétaire
 * (administration).
 */
export async function createSite(host: string, customerId: number | null): Promise<Tenant> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await db.transaction(async (trx) => {
        // tenant_id référence la table tenants elle-même : on réutilise l'id du tenant.
        const last = await Tenant.query({ client: trx }).orderBy('id', 'desc').first()
        const id = (last?.id ?? 0) + 1
        return Tenant.create(
          { id, tenantId: id, host, customerId, status: 'pending' },
          { client: trx }
        )
      })
    } catch (error) {
      // Une création simultanée a pris le même id : on recommence.
      const idTaken = (error as { code?: string }).code === 'SQLITE_CONSTRAINT_PRIMARYKEY'
      if (!idTaken || attempt === MAX_ATTEMPTS) throw error
    }
  }
}

/**
 * Refuse, par une erreur sur le champ `host`, un domaine déjà actif ou déjà
 * déclaré par le même propriétaire.
 */
export async function assertHostAvailable(host: string, customerId: number | null) {
  const taken = await Tenant.query()
    .where('host', host)
    .where((query) => {
      query.where('status', 'active').orWhere((owned) => {
        if (customerId === null) owned.whereNull('customerId')
        else owned.where('customerId', customerId)
      })
    })
    .first()

  if (taken) {
    throw new errors.E_VALIDATION_ERROR([
      { field: 'host', rule: 'unique', message: 'Ce domaine est déjà actif ou déjà déclaré.' },
    ])
  }
}

/**
 * Supprime un site. Le domaine est d'abord supprimé de Dokploy : en cas d'échec
 * (DokployError), le site est conservé pour ne pas laisser de domaine orphelin.
 */
export async function deleteSite(tenant: Tenant): Promise<void> {
  if (tenant.dokployDomainId) {
    await deleteDomain(tenant.dokployDomainId)
  }
  await tenant.delete()
}
