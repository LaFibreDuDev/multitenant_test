import { BaseCommand } from '@adonisjs/core/ace'
import type { CommandOptions } from '@adonisjs/core/types/ace'

/**
 * Crée ou met à jour dans Stripe les produits et les prix des offres en base.
 */
export default class StripeSync extends BaseCommand {
  static commandName = 'stripe:sync'
  static description = 'Reporte les offres et leurs tarifs dans Stripe'

  static options: CommandOptions = {
    startApp: true,
  }

  async run() {
    // Imports différés : ace charge ce fichier avant le démarrage de l'application.
    const { isLiveMode, StripeConfigError } = await import('#services/stripe_service')
    const { syncPlans } = await import('#services/plan_sync_service')

    try {
      const live = isLiveMode()
      this.logger.info(`Mode Stripe : ${live ? 'PRODUCTION' : 'test'}`)

      if (
        live &&
        !(await this.prompt.confirm('Modifier le catalogue Stripe de production ?', {
          name: 'confirmation',
        }))
      ) {
        this.logger.info("Rien n'a été modifié.")
        return
      }

      for (const { plan, period, priceId, created } of await syncPlans()) {
        this.logger.info(`${plan} ${period} : ${priceId} (${created ? 'créé' : 'inchangé'})`)
      }
      this.logger.success('Les offres sont synchronisées avec Stripe.')
    } catch (error) {
      const isStripe = (error as { type?: string }).type?.startsWith('Stripe')
      if (!(error instanceof StripeConfigError) && !isStripe) throw error
      this.logger.error((error as Error).message)
      this.exitCode = 1
    }
  }
}
