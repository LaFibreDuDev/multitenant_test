import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * Identifiants des objets Stripe de chaque offre, remplis par `stripe:sync`.
 */
export default class extends BaseSchema {
  protected tableName = 'plans'

  async up() {
    this.schema.alterTable(this.tableName, (table) => {
      table.string('stripe_product_id').nullable()
      table.string('stripe_price_monthly_id').nullable()
      table.string('stripe_price_yearly_id').nullable()
    })
  }

  async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.dropColumn('stripe_product_id')
      table.dropColumn('stripe_price_monthly_id')
      table.dropColumn('stripe_price_yearly_id')
    })
  }
}
