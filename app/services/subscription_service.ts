import { appUrl } from '#config/app'
import Customer from '#models/customer'
import Plan from '#models/plan'
import Subscription from '#models/subscription'
import { stripe } from '#services/stripe_service'
import { DateTime } from 'luxon'

/**
 * États Stripe dans lesquels il n'y a pas (ou plus) d'abonnement en cours.
 */
const ENDED = ['canceled', 'incomplete', 'incomplete_expired']

/**
 * Franchise en base : aucune TVA n'est facturée, et la loi impose de le dire sur
 * chaque facture. À retirer (et à remplacer par un taux) en cas d'assujettissement.
 */
const VAT_NOTICE = 'TVA non applicable, art. 293 B du CGI'

/**
 * Refus dont le message peut être affiché au client.
 */
export class SubscriptionError extends Error {}

export function currentSubscription(customerId: number) {
  return Subscription.query()
    .where('customerId', customerId)
    .whereNotIn('status', ENDED)
    .preload('plan')
    .orderBy('id', 'desc')
    .first()
}

/**
 * Ouvre une session Stripe Checkout pour une offre payante et retourne son
 * adresse. L'abonnement est enregistré par le webhook, ou dès le retour du client.
 */
export async function startCheckout(
  customer: Customer,
  slug: string,
  period: 'mensuel' | 'annuel'
) {
  const plan = await Plan.findBy('slug', slug)
  const price = period === 'annuel' ? plan?.stripePriceYearlyId : plan?.stripePriceMonthlyId
  if (!price) {
    throw new SubscriptionError("Cette offre n'est pas disponible au paiement.")
  }

  const client = stripe.client()

  if (!customer.stripeCustomerId) {
    const created = await client.customers.create({
      email: customer.email,
      name: customer.fullName ?? undefined,
      invoice_settings: { footer: VAT_NOTICE },
    })
    customer.stripeCustomerId = created.id
    await customer.save()
  }

  // Interrogé chez Stripe : le webhook d'un paiement récent peut ne pas être arrivé
  const { data } = await client.subscriptions.list({ customer: customer.stripeCustomerId })
  if (data.some((subscription) => !ENDED.includes(subscription.status))) {
    throw new SubscriptionError('Vous avez déjà un abonnement en cours.')
  }

  const session = await client.checkout.sessions.create({
    mode: 'subscription',
    customer: customer.stripeCustomerId,
    line_items: [{ price, quantity: 1 }],
    success_url: new URL('/abonnement?retour=1', appUrl).toString(),
    cancel_url: new URL('/tarifs', appUrl).toString(),
    integration_identifier: 'multitenant_abonnement_qkzvmrtw',
  })
  if (!session.url) {
    throw new Error("Stripe n'a pas retourné d'adresse de paiement.")
  }
  return session.url
}

const toDate = (seconds: number | null | undefined) =>
  seconds ? DateTime.fromSeconds(seconds) : null

/**
 * Relit l'abonnement chez Stripe et enregistre son état. Les événements peuvent
 * arriver en double ou dans le désordre : seul l'état actuel compte.
 */
async function saveSubscription(stripeSubscriptionId: string) {
  const remote = await stripe.client().subscriptions.retrieve(stripeSubscriptionId)

  const customer = await Customer.findBy('stripeCustomerId', remote.customer as string)
  if (!customer) return

  const [item] = remote.items.data
  const plan = await Plan.findBy('stripeProductId', item.price.product as string)
  const periodEnd = toDate(item.current_period_end)

  await Subscription.updateOrCreate(
    { stripeSubscriptionId: remote.id },
    {
      customerId: customer.id,
      planId: plan?.id ?? null,
      status: remote.status,
      billingInterval: item.price.recurring!.interval,
      currentPeriodEnd: periodEnd,
      // Date de fin effective si l'abonnement est terminé, sinon date prévue
      endsAt:
        toDate(remote.ended_at) ??
        toDate(remote.cancel_at) ??
        (remote.cancel_at_period_end ? periodEnd : null),
    }
  )
}

/**
 * Les synchronisations sont exécutées une par une (l'application n'a qu'une
 * instance), pour que deux événements simultanés ne se marchent pas dessus.
 */
let queue: Promise<unknown> = Promise.resolve()

export function syncSubscription(stripeSubscriptionId: string) {
  const run = queue.then(() => saveSubscription(stripeSubscriptionId))
  queue = run.catch(() => {})
  return run
}

/**
 * Relit chez Stripe les abonnements en cours du client, pour ouvrir ses droits
 * dès son retour du paiement. Le webhook reste la référence pour la suite.
 */
export async function refreshSubscriptions(customer: Customer) {
  if (!customer.stripeCustomerId) return

  const { data } = await stripe.client().subscriptions.list({ customer: customer.stripeCustomerId })
  for (const subscription of data) {
    if (!ENDED.includes(subscription.status)) await syncSubscription(subscription.id)
  }
}
