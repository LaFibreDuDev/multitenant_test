import { openPortal } from '#services/portal_service'
import { StripeConfigError } from '#services/stripe_service'
import {
  currentSubscription,
  refreshSubscriptions,
  startCheckout,
  SubscriptionError,
} from '#services/subscription_service'
import { checkoutValidator } from '#validators/subscription'
import type { HttpContext } from '@adonisjs/core/http'

/**
 * Vrai pour une panne ou un refus venant de Stripe ou de sa configuration.
 */
function isStripeFailure(error: unknown) {
  const isStripe = (error as { type?: string }).type?.startsWith('Stripe')
  return error instanceof StripeConfigError || Boolean(isStripe)
}

/**
 * Abonnement du client connecté.
 */
export default class SubscriptionsController {
  /**
   * Affiche l'offre en cours. `retour=1` : le client revient de Stripe.
   */
  async show({ view, auth, request, logger }: HttpContext) {
    const customer = auth.use('customer').getUserOrFail()
    const returning = request.input('retour') === '1'

    if (returning) {
      try {
        await refreshSubscriptions(customer)
      } catch (error) {
        // Le webhook prendra le relais : la page s'affiche quand même.
        if (!isStripeFailure(error)) throw error
        logger.error({ err: error }, "Relecture de l'abonnement impossible")
      }
    }
    const subscription = await currentSubscription(customer.id)

    return view.render('pages/subscription/show', {
      subscription,
      hasStripeAccount: customer.stripeCustomerId !== null,
      returning,
    })
  }

  /**
   * Envoie le client payer sur Stripe Checkout
   */
  async store({ request, response, session, auth, logger }: HttpContext) {
    const customer = auth.use('customer').getUserOrFail()
    const { plan, periode } = await request.validateUsing(checkoutValidator)

    try {
      const url = await startCheckout(customer, plan, periode)
      return response.redirect().withQs(false).toPath(url)
    } catch (error) {
      if (error instanceof SubscriptionError) {
        session.flash('error', error.message)
        const subscribed = await currentSubscription(customer.id)
        const hasSubscription = subscribed || error.message.includes('déjà')
        return response.redirect().toRoute(hasSubscription ? 'subscription.show' : 'pricing')
      }

      if (!isStripeFailure(error)) throw error
      logger.error({ err: error }, 'Ouverture du paiement impossible')
      session.flash('error', 'Le paiement est momentanément indisponible. Réessayez plus tard.')
      return response.redirect().toRoute('pricing')
    }
  }

  /**
   * Envoie le client sur le portail Stripe
   */
  async portal({ response, session, auth, logger }: HttpContext) {
    const customer = auth.use('customer').getUserOrFail()

    try {
      const url = await openPortal(customer)
      return response.redirect().withQs(false).toPath(url)
    } catch (error) {
      if (error instanceof SubscriptionError) {
        session.flash('error', error.message)
      } else if (isStripeFailure(error)) {
        logger.error({ err: error }, 'Ouverture du portail impossible')
        session.flash('error', "La gestion en ligne n'est pas disponible pour le moment.")
      } else {
        throw error
      }
      return response.redirect().toRoute('subscription.show')
    }
  }
}
