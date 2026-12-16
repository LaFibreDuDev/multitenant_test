import { SubscriptionSchema } from '#database/schema'
import Plan from '#models/plan'
import { belongsTo } from '@adonisjs/lucid/orm'
import { type BelongsTo } from '@adonisjs/lucid/types/relations'

/**
 * Copie locale d'un abonnement Stripe, tenue à jour par les webhooks.
 */
export default class Subscription extends SubscriptionSchema {
  @belongsTo(() => Plan)
  declare plan: BelongsTo<typeof Plan>
}
