import Plan from '#models/plan'
import { currentSubscription } from '#services/subscription_service'
import env from '#start/env'
import type { HttpContext } from '@adonisjs/core/http'

/**
 * Page publique des tarifs.
 */
export default class PricingController {
  async index({ view, auth }: HttpContext) {
    const plans = await Plan.query().orderBy('position')
    const freeMonths = Math.max(0, ...plans.map((plan) => plan.freeMonths))
    const customer = auth.use('customer').user
    const subscription = customer ? await currentSubscription(customer.id) : null
    // Avec une clé de test, la page annonce qu'aucune somme n'est débitée
    const testPayment = /_test_/.test(env.get('STRIPE_SECRET_KEY')?.release() ?? '')

    return view.render('pages/pricing', { plans, freeMonths, subscription, testPayment })
  }
}
