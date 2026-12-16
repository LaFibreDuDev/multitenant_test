import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * Offres insérées à la création de la table, en production comme en
 * développement. Prix HT en centimes. Pour changer une offre ensuite, écrire
 * une nouvelle migration : celle-ci ne sera pas rejouée.
 */
export const DEFAULT_PLANS = [
  {
    slug: 'decouverte',
    name: 'Découverte',
    audience: 'Pour essayer',
    monthlyPriceCents: 0,
    yearlyPriceCents: null,
    maxActiveSites: 0,
    features: ['Aperçu de votre site', 'Pas de domaine personnalisé'],
    isFeatured: false,
    position: 1,
  },
  {
    slug: 'solo',
    name: 'Solo',
    audience: 'Indépendant, artisan, association',
    monthlyPriceCents: 900,
    yearlyPriceCents: 9000,
    maxActiveSites: 1,
    features: ['1 site en ligne sur votre domaine', 'HTTPS automatique', 'Assistance par e-mail'],
    isFeatured: false,
    position: 2,
  },
  {
    slug: 'pro',
    name: 'Pro',
    audience: 'Plusieurs activités, freelance web',
    monthlyPriceCents: 2400,
    yearlyPriceCents: 24000,
    maxActiveSites: 5,
    features: [
      '5 sites en ligne sur vos domaines',
      'HTTPS automatique',
      'Assistance e-mail prioritaire',
    ],
    isFeatured: true,
    position: 3,
  },
]

export default class extends BaseSchema {
  protected tableName = 'plans'

  async up() {
    this.schema.createTable(this.tableName, (table) => {
      table.increments('id').notNullable()
      table.string('slug').notNullable().unique()
      table.string('name').notNullable()
      table.string('audience').notNullable()
      table.integer('monthly_price_cents').notNullable()
      table.integer('yearly_price_cents').nullable()
      table.integer('max_active_sites').notNullable()
      table.json('features').notNullable()
      table.boolean('is_featured').notNullable().defaultTo(false)
      table.integer('position').notNullable()

      table.timestamp('created_at').notNullable()
      table.timestamp('updated_at').nullable()
    })

    this.defer(async (db) => {
      await db.table(this.tableName).multiInsert(
        DEFAULT_PLANS.map((plan) => ({
          slug: plan.slug,
          name: plan.name,
          audience: plan.audience,
          monthly_price_cents: plan.monthlyPriceCents,
          yearly_price_cents: plan.yearlyPriceCents,
          max_active_sites: plan.maxActiveSites,
          features: JSON.stringify(plan.features),
          is_featured: plan.isFeatured,
          position: plan.position,
          created_at: this.now(),
        }))
      )
    })
  }

  async down() {
    this.schema.dropTable(this.tableName)
  }
}
