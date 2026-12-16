import { BaseCommand, flags } from '@adonisjs/core/ace'
import type { CommandOptions } from '@adonisjs/core/types/ace'

/**
 * Supprime tous les sites. Les comptes clients et administrateurs sont conservés.
 */
export default class TenantsPurge extends BaseCommand {
  static commandName = 'tenants:purge'
  static description = 'Supprime tous les sites et leurs domaines Dokploy'

  static options: CommandOptions = {
    startApp: true,
  }

  @flags.boolean({ description: 'Supprime sans demander de confirmation' })
  declare force: boolean

  @flags.boolean({
    description: 'Supprime seulement en base : les domaines restent dans Dokploy',
  })
  declare skipDokploy: boolean

  async run() {
    // Imports différés : ace charge ce fichier avant le démarrage de l'application.
    const { default: Tenant } = await import('#models/tenant')
    const { deleteSite } = await import('#services/tenant_service')

    const tenants = await Tenant.query().orderBy('id')
    if (tenants.length === 0) {
      this.logger.info('Aucun site à supprimer.')
      return
    }

    for (const tenant of tenants) {
      this.logger.info(`${tenant.host} (${tenant.status === 'active' ? 'actif' : 'en attente'})`)
    }
    if (this.skipDokploy) {
      this.logger.warning('Les domaines ne seront pas retirés de Dokploy.')
    }

    const confirmed =
      this.force ||
      (await this.prompt.confirm(
        `Supprimer définitivement ces ${tenants.length} site(s) ? (base : ${await this.databaseName()})`,
        { name: 'confirmation' }
      ))
    if (!confirmed) {
      this.logger.info("Aucun site n'a été supprimé.")
      return
    }

    let failures = 0
    for (const tenant of tenants) {
      try {
        if (this.skipDokploy) {
          await tenant.delete()
          // Dernière trace de l'identifiant, pour un nettoyage manuel dans Dokploy.
          if (tenant.dokployDomainId) {
            this.logger.warning(
              `${tenant.host} : domaine ${tenant.dokployDomainId} laissé dans Dokploy`
            )
          }
          continue
        }
        await deleteSite(tenant)
      } catch (error) {
        // Le site est conservé : son domaine existe encore dans Dokploy.
        failures++
        this.logger.error(`${tenant.host} : ${(error as Error).message}`)
      }
    }

    this.logger.success(`${tenants.length - failures} site(s) supprimé(s).`)
    if (failures > 0) {
      this.logger.error(`${failures} site(s) conservé(s).`)
      this.exitCode = 1
    }
  }

  private async databaseName() {
    const { default: env } = await import('#start/env')
    return env.get('DB_DATABASE')
  }
}
