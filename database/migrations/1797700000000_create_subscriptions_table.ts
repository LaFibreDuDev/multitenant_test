import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'subscriptions'

  async up() {
    this.schema.alterTable('customers', (table) => {
      table.string('stripe_customer_id').nullable()
      table.unique(['stripe_customer_id'])
    })

    this.schema.createTable(this.tableName, (table) => {
      table.increments('id').notNullable()
      table
        .integer('customer_id')
        .unsigned()
        .notNullable()
        .references('id')
        .inTable('customers')
        .onDelete('RESTRICT')
      table
        .integer('plan_id')
        .unsigned()
        .nullable()
        .references('id')
        .inTable('plans')
        .onDelete('SET NULL')
      table.string('stripe_subscription_id').notNullable().unique()
      table.string('status').notNullable()
      table.string('billing_interval').notNullable()
      table.timestamp('current_period_end').nullable()
      // Date de fin : prévue après une résiliation, puis effective
      table.timestamp('ends_at').nullable()

      table.timestamp('created_at').notNullable()
      table.timestamp('updated_at').nullable()
    })
  }

  async down() {
    this.schema.dropTable(this.tableName)
    this.schema.alterTable('customers', (table) => {
      table.dropUnique(['stripe_customer_id'])
      table.dropColumn('stripe_customer_id')
    })
  }
}
