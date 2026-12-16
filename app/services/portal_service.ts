import { appUrl } from '#config/app'
import type Customer from '#models/customer'
import type Plan from '#models/plan'
import { stripe } from '#services/stripe_service'
import { SubscriptionError } from '#services/subscription_service'
import type Stripe from 'stripe'

/**
 * Portail client Stripe : changement d'offre, carte, factures et résiliation.
 * Ses changements reviennent dans l'application par le webhook.
 *
 * La configuration est créée par `stripe:sync` et reconnue à sa métadonnée.
 */
const APP = 'multitenant'

async function findConfiguration(client: Stripe) {
  const { data } = await client.billingPortal.configurations.list({ active: true, limit: 100 })
  return data.find((configuration) => configuration.metadata?.app === APP)
}

/**
 * Crée ou met à jour la configuration du portail pour les offres payantes.
 */
export async function syncPortalConfiguration(plans: Plan[]) {
  const client = stripe.client()
  const params = {
    metadata: { app: APP },
    business_profile: { headline: 'Gérez votre abonnement' },
    features: {
      // L'e-mail reste celui du compte : il n'est pas modifiable ici.
      customer_update: { enabled: true, allowed_updates: ['name', 'address'] },
      invoice_history: { enabled: true },
      payment_method_update: { enabled: true },
      subscription_cancel: { enabled: true, mode: 'at_period_end' },
      subscription_update: {
        enabled: true,
        default_allowed_updates: ['price'],
        products: plans.map((plan) => ({
          product: plan.stripeProductId!,
          prices: [plan.stripePriceMonthlyId, plan.stripePriceYearlyId].filter(
            (price) => price !== null
          ),
        })),
        // La différence est débitée tout de suite : les droits s'ouvrent aussitôt.
        proration_behavior: 'always_invoice',
        // Une offre moins chère prend effet à la fin de la période déjà payée.
        schedule_at_period_end: {
          conditions: [{ type: 'decreasing_item_amount' }, { type: 'shortening_interval' }],
        },
      },
    },
  } satisfies Stripe.BillingPortal.ConfigurationCreateParams

  const existing = await findConfiguration(client)
  if (existing) {
    await client.billingPortal.configurations.update(existing.id, params)
  } else {
    await client.billingPortal.configurations.create(params)
  }
}

/**
 * Ouvre une session du portail et retourne son adresse.
 */
export async function openPortal(customer: Customer) {
  if (!customer.stripeCustomerId) {
    throw new SubscriptionError("Vous n'avez pas encore d'abonnement à gérer.")
  }

  const client = stripe.client()
  const configuration = await findConfiguration(client)
  if (!configuration) {
    throw new SubscriptionError("La gestion en ligne n'est pas disponible pour le moment.")
  }

  const session = await client.billingPortal.sessions.create({
    customer: customer.stripeCustomerId,
    configuration: configuration.id,
    locale: 'fr',
    return_url: new URL('/abonnement', appUrl).toString(),
  })
  return session.url
}
