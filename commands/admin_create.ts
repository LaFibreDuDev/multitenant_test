import { BaseCommand } from '@adonisjs/core/ace'
import type { CommandOptions } from '@adonisjs/core/types/ace'

/**
 * Seul moyen de créer un administrateur : il n'y a pas d'inscription en ligne.
 */
export default class AdminCreate extends BaseCommand {
  static commandName = 'admin:create'
  static description = 'Crée un compte administrateur'

  static options: CommandOptions = {
    startApp: true,
  }

  async run() {
    // Imports différés : ace charge ce fichier avant le démarrage de l'application,
    // alors que la règle `unique` des validateurs n'existe qu'après.
    const { default: User } = await import('#models/user')
    const { createAdminValidator } = await import('#validators/user')

    const email = await this.prompt.ask('Adresse e-mail')
    const password = await this.prompt.secure('Mot de passe')

    const [error, data] = await createAdminValidator.tryValidate({ email, password })
    if (error) {
      for (const { field, message } of error.messages) {
        this.logger.error(`${field} : ${message}`)
      }
      this.exitCode = 1
      return
    }

    await User.create(data)
    this.logger.success(`L'administrateur ${data.email} a été créé.`)
  }
}
