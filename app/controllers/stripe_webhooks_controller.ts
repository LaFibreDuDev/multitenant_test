import env from '#start/env'
import { stripe } from '#services/stripe_service'
import { syncSubscription } from '#services/subscription_service'
import type { HttpContext } from '@adonisjs/core/http'
import type Stripe from 'stripe'

/**
 * Identifiant de l'abonnement concerné par un événement, s'il y en a un.
 */
function subscriptionId({ type, data }: Stripe.Event): string | null {
  const object = data.object as Record<string, any>

  switch (type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded':
      return object.subscription ?? null
    case 'customer.subscription.created':
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted':
      return object.id
    case 'invoice.paid':
    case 'invoice.payment_failed':
      return object.parent?.subscription_details?.subscription ?? null
    default:
      return null
  }
}

/**
 * Reçoit les événements de Stripe. La route n'a ni session ni jeton CSRF :
 * c'est la signature qui authentifie l'appel.
 */
export default class StripeWebhooksController {
  async handle({ request, response, logger }: HttpContext) {
    const secret = env.get('STRIPE_WEBHOOK_SECRET')?.release()
    if (!secret) {
      logger.error('Webhook Stripe reçu sans STRIPE_WEBHOOK_SECRET configuré')
      return response.internalServerError()
    }

    let event: Stripe.Event
    try {
      event = stripe
        .client()
        .webhooks.constructEvent(request.raw()!, request.header('stripe-signature')!, secret)
    } catch (error) {
      logger.warn({ err: error }, 'Webhook Stripe refusé')
      return response.badRequest()
    }

    // Une erreur ici donne une réponse 500 : Stripe renverra l'événement.
    const id = subscriptionId(event)
    if (id) await syncSubscription(id)

    return response.ok({ received: true })
  }
}
