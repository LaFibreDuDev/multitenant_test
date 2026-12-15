import { TenantSchema } from '#database/schema'
import { belongsTo, column } from '@adonisjs/lucid/orm'
import { type BelongsTo } from '@adonisjs/lucid/types/relations'

export default class Tenant extends TenantSchema {
  @column()
  declare status: 'pending' | 'active'

  @belongsTo(() => Tenant)
  declare tenant: BelongsTo<typeof Tenant>
}
