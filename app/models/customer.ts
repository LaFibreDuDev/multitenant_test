import { randomBytes } from 'node:crypto'
import { CustomerSchema } from '#database/schema'
import hash from '@adonisjs/core/services/hash'
import { compose } from '@adonisjs/core/helpers'
import { withAuthFinder } from '@adonisjs/auth/mixins/lucid'
import { beforeCreate, column } from '@adonisjs/lucid/orm'

/**
 * Client : crée et active ses propres sites. Distinct de User (administrateur).
 */
export default class Customer extends compose(CustomerSchema, withAuthFinder(hash)) {
  /**
   * Jeton à publier dans le DNS pour prouver la possession d'un domaine
   */
  @column({ serializeAs: null })
  declare domainToken: string

  @beforeCreate()
  static assignDomainToken(customer: Customer) {
    customer.domainToken = randomBytes(16).toString('hex')
  }
}
