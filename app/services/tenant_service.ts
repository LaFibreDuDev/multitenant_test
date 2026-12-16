import Tenant from '#models/tenant'
import { dns } from '#services/dns_service'
import { createDomain, deleteDomain } from '#services/dokploy_service'
import db from '@adonisjs/lucid/services/db'
import { errors } from '@vinejs/vine'
import { DateTime } from 'luxon'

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

/**
 * Refus d'activation dont le message peut être affiché à l'utilisateur.
 */
export class ActivationError extends Error {}

/**
 * Réserve la tentative d'activation en une seule requête : au plus une par minute
 * et par site, ce qui empêche aussi deux activations simultanées d'appeler
 * Dokploy deux fois.
 */
async function reserveActivationAttempt(tenant: Tenant) {
  // Format de stockage des dates par Lucid : la comparaison se fait sur du texte.
  const format = db.connection().dialect.dateTimeFormat
  const now = DateTime.now()

  const [updated] = await Tenant.query()
    .where('id', tenant.id)
    .where('status', 'pending')
    .where((query) => {
      query
        .whereNull('lastActivationAttemptAt')
        .orWhere('lastActivationAttemptAt', '<=', now.minus({ minutes: 1 }).toFormat(format))
    })
    .update({ lastActivationAttemptAt: now.toFormat(format) })

  if (!Number(updated)) {
    throw new ActivationError(
      "Une tentative d'activation a eu lieu il y a moins d'une minute. Patientez avant de réessayer."
    )
  }
}

/**
 * Vérifie que le TXT `_site-verification.<domaine>` contient le jeton attendu.
 */
async function assertOwnership(host: string, token: string) {
  const name = `_site-verification.${host}`
  const records = await dns.txt(name)

  if (records.length === 0) {
    throw new ActivationError(
      `Enregistrement TXT introuvable : créez « ${name} » avec la valeur indiquée sur cette page.`
    )
  }
  // Un enregistrement TXT long arrive découpé en plusieurs morceaux.
  if (!records.some((chunks) => chunks.join('') === token)) {
    throw new ActivationError(
      `L'enregistrement TXT « ${name} » ne contient pas la valeur attendue.`
    )
  }
}

/**
 * Active un site : crée son domaine dans Dokploy puis le passe en « active ».
 * `requireOwnershipToken` est le jeton à trouver dans le DNS pour prouver la
 * possession du domaine, ou `null` pour ne pas l'exiger (administration).
 *
 * Lève ActivationError ou DokployError.
 */
export async function activateSite(
  tenant: Tenant,
  { requireOwnershipToken }: { requireOwnershipToken: string | null }
): Promise<void> {
  if (tenant.status === 'active') {
    throw new ActivationError(`Le site ${tenant.host} est déjà actif.`)
  }

  await reserveActivationAttempt(tenant)

  const alreadyActive = `Le domaine ${tenant.host} est déjà actif sur un autre site.`
  const other = await Tenant.query().where('host', tenant.host).where('status', 'active').first()
  if (other) {
    throw new ActivationError(alreadyActive)
  }

  if (requireOwnershipToken !== null) {
    await assertOwnership(tenant.host, requireOwnershipToken)
  }

  const domainId = await createDomain(tenant.host)
  try {
    tenant.merge({ dokployDomainId: domainId, status: 'active' })
    await tenant.save()
  } catch (error) {
    // Évite un domaine orphelin dans Dokploy si la base n'a pas pu être mise à jour
    await deleteDomain(domainId).catch(() => {})
    // Un autre site du même domaine a été activé entre-temps (index unique).
    if ((error as { code?: string }).code === 'SQLITE_CONSTRAINT_UNIQUE') {
      throw new ActivationError(alreadyActive)
    }
    throw error
  }
}
