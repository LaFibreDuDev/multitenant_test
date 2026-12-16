import Plan from '#models/plan'
import Subscription from '#models/subscription'
import Tenant from '#models/tenant'
import { ActivationError, activateSite } from '#services/tenant_service'
import type Customer from '#models/customer'

/**
 * États d'abonnement qui ouvrent les droits de l'offre. `past_due` en fait
 * partie : Stripe retente encore le paiement.
 */
const ENTITLING = ['active', 'trialing', 'past_due']

/**
 * Nombre de sites que le client a en ligne, et combien son offre en permet.
 * Sans abonnement, c'est l'offre gratuite qui s'applique.
 */
export async function siteQuota(customerId: number) {
  const subscription = await Subscription.query()
    .where('customerId', customerId)
    .whereIn('status', ENTITLING)
    .preload('plan')
    .orderBy('id', 'desc')
    .first()
  const plan = subscription?.plan ?? (await Plan.findBy('monthlyPriceCents', 0))
  const active = await Tenant.query().where('customerId', customerId).where('status', 'active')
  const max = plan?.maxActiveSites ?? 0

  return {
    planName: plan?.name ?? 'Découverte',
    used: active.length,
    max,
    reached: active.length >= max,
  }
}

/**
 * Une activation à la fois par client (l'application n'a qu'une instance) : deux
 * demandes simultanées ne doivent pas passer toutes les deux sous la limite.
 */
const queues = new Map<number, Promise<unknown>>()

/**
 * Active le site d'un client, dans la limite de son offre.
 *
 * Lève ActivationError ou DokployError.
 */
export function activateWithinQuota(site: Tenant, customer: Customer): Promise<void> {
  const run = (queues.get(customer.id) ?? Promise.resolve()).then(async () => {
    const { planName, max, reached } = await siteQuota(customer.id)

    if (site.status !== 'active' && reached) {
      throw new ActivationError(
        max === 0
          ? `Votre offre ${planName} ne permet pas de mettre un site en ligne sur votre domaine.`
          : `Votre offre ${planName} permet ${max} site${max > 1 ? 's' : ''} en ligne, et vous avez atteint cette limite.`
      )
    }

    await activateSite(site, { requireOwnershipToken: customer.domainToken })
  })

  const settled = run.catch(() => {})
  queues.set(customer.id, settled)
  settled.then(() => {
    if (queues.get(customer.id) === settled) queues.delete(customer.id)
  })

  return run
}
