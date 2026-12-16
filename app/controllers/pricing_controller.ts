import Plan from '#models/plan'
import { currentSubscription } from '#services/subscription_service'
import { isTestPayment } from '#services/stripe_service'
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
    const testPayment = isTestPayment()

    return view.render('pages/pricing', { plans, freeMonths, subscription, testPayment })
  }
}
