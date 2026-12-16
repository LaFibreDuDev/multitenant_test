import { PlanSchema } from '#database/schema'
import { column } from '@adonisjs/lucid/orm'

/**
 * Montant en centimes au format français, sans décimales s'il est rond.
 */
function euros(cents: number) {
  const rounded = Math.round(cents)
  return (rounded / 100).toLocaleString('fr-FR', {
    minimumFractionDigits: rounded % 100 ? 2 : 0,
  })
}

/**
 * Offre d'abonnement affichée sur la page des tarifs. Prix en centimes, sans TVA (franchise en base).
 */
export default class Plan extends PlanSchema {
  @column({
    prepare: (value: string[]) => JSON.stringify(value),
    consume: (value: string) => JSON.parse(value),
  })
  declare features: string[]

  // SQLite rend les booléens sous forme de 0 ou 1.
  @column({ consume: Boolean })
  declare isFeatured: boolean

  get isFree() {
    return this.monthlyPriceCents === 0
  }

  get monthlyPrice() {
    return euros(this.monthlyPriceCents)
  }

  get yearlyPrice() {
    return this.yearlyPriceCents === null ? null : euros(this.yearlyPriceCents)
  }

  /**
   * Prix annuel ramené au mois
   */
  get yearlyPricePerMonth() {
    return this.yearlyPriceCents === null ? null : euros(this.yearlyPriceCents / 12)
  }

  /**
   * Nombre de mois entiers économisés en payant à l'année
   */
  get freeMonths() {
    if (this.yearlyPriceCents === null || this.isFree) return 0
    return Math.max(0, Math.floor(12 - this.yearlyPriceCents / this.monthlyPriceCents))
  }
}
