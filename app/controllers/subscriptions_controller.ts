import { StripeConfigError } from '#services/stripe_service'
import {
  currentSubscription,
  startCheckout,
  SubscriptionError,
} from '#services/subscription_service'
import { checkoutValidator } from '#validators/subscription'
import type { HttpContext } from '@adonisjs/core/http'

/**
 * Abonnement du client connecté.
 */
export default class SubscriptionsController {
  /**
   * Affiche l'offre en cours. `retour=1` : le client revient de Stripe.
   */
  async show({ view, auth, request }: HttpContext) {
    const customer = auth.use('customer').getUserOrFail()
    const subscription = await currentSubscription(customer.id)

    return view.render('pages/subscription/show', {
      subscription,
      returning: request.input('retour') === '1',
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

      const isStripe = (error as { type?: string }).type?.startsWith('Stripe')
      if (!(error instanceof StripeConfigError) && !isStripe) throw error
      logger.error({ err: error }, 'Ouverture du paiement impossible')
      session.flash('error', 'Le paiement est momentanément indisponible. Réessayez plus tard.')
      return response.redirect().toRoute('pricing')
    }
  }
}
