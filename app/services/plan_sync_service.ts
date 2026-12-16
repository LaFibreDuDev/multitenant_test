import Plan from '#models/plan'
import { syncPortalConfiguration } from '#services/portal_service'
import { stripe } from '#services/stripe_service'
import type Stripe from 'stripe'

/**
 * Report des offres payantes vers Stripe : un produit par offre, un prix par
 * période. La base fait foi.
 *
 * L'identifiant du produit et la clé de recherche des prix sont déduits du
 * `slug` : relancer la synchronisation, même sur une base neuve, ne crée pas de
 * doublon.
 */

const PERIODS = [
  { label: 'mensuel', interval: 'month', amount: 'monthlyPriceCents', id: 'stripePriceMonthlyId' },
  { label: 'annuel', interval: 'year', amount: 'yearlyPriceCents', id: 'stripePriceYearlyId' },
] as const

async function syncProduct(client: Stripe, plan: Plan) {
  const id = `multitenant_${plan.slug}`
  const wanted = { name: plan.name, description: plan.audience }

  try {
    const product = await client.products.retrieve(id)
    const same = product.name === wanted.name && product.description === wanted.description
    if (!same || !product.active) {
      await client.products.update(id, { ...wanted, active: true })
    }
  } catch (error) {
    if ((error as { code?: string }).code !== 'resource_missing') throw error
    await client.products.create({ id, ...wanted })
  }
  return id
}

/**
 * Un prix Stripe ne se modifie pas : quand le tarif change, on en crée un autre,
 * qui reprend la clé de recherche, et on archive l'ancien. Les abonnements en
 * cours continuent sur l'ancien prix.
 */
async function syncPrice(
  client: Stripe,
  product: string,
  { interval, label }: (typeof PERIODS)[number],
  amount: number
) {
  const lookupKey = `${product}_${label}`
  const { data } = await client.prices.list({ lookup_keys: [lookupKey], limit: 1 })
  const [current] = data

  if (
    current &&
    current.active &&
    current.product === product &&
    current.unit_amount === amount &&
    current.currency === 'eur' &&
    current.recurring?.interval === interval &&
    current.tax_behavior === 'exclusive'
  ) {
    return { id: current.id, created: false }
  }

  const price = await client.prices.create({
    product,
    currency: 'eur',
    unit_amount: amount,
    recurring: { interval },
    tax_behavior: 'exclusive',
    lookup_key: lookupKey,
    transfer_lookup_key: true,
  })
  if (current) {
    await client.prices.update(current.id, { active: false })
  }
  return { id: price.id, created: true }
}

/**
 * Synchronise les offres payantes, enregistre leurs identifiants Stripe et
 * configure le portail client.
 * Retourne une ligne par prix, pour le compte rendu.
 */
export async function syncPlans() {
  const client = stripe.client()
  const plans = await Plan.query().where('monthlyPriceCents', '>', 0).orderBy('position')
  const report: { plan: string; period: string; priceId: string; created: boolean }[] = []

  for (const plan of plans) {
    plan.stripeProductId = await syncProduct(client, plan)

    for (const period of PERIODS) {
      const amount = plan[period.amount]
      if (amount === null) {
        plan[period.id] = null
        continue
      }
      const price = await syncPrice(client, plan.stripeProductId, period, amount)
      plan[period.id] = price.id
      report.push({
        plan: plan.name,
        period: period.label,
        priceId: price.id,
        created: price.created,
      })
    }

    await plan.save()
  }

  await syncPortalConfiguration(plans)

  return report
}
