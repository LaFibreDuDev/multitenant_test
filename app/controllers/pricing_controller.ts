import Plan from '#models/plan'
import type { HttpContext } from '@adonisjs/core/http'

/**
 * Page publique des tarifs.
 */
export default class PricingController {
  async index({ view }: HttpContext) {
    const plans = await Plan.query().orderBy('position')
    const freeMonths = Math.max(0, ...plans.map((plan) => plan.freeMonths))
    return view.render('pages/pricing', { plans, freeMonths })
  }
}
