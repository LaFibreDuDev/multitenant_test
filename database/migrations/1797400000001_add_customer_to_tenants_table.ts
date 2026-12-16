import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  /**
   * SQLite ignore « PRAGMA foreign_keys » à l'intérieur d'une transaction.
   */
  static disableTransactions = true

  protected tableName = 'tenants'

  async up() {
    // Si la table est reconstruite, la cascade sur tenant_id pourrait vider des lignes.
    this.schema.raw('PRAGMA foreign_keys = OFF')

    // SQL direct : ces instructions modifient la table sans la reconstruire.
    this.schema.raw(
      'ALTER TABLE tenants ADD COLUMN customer_id integer NULL REFERENCES customers (id) ON DELETE RESTRICT'
    )
    this.schema.raw('ALTER TABLE tenants ADD COLUMN last_activation_attempt_at datetime NULL')

    // Un domaine peut être attendu par plusieurs clients, mais actif une seule fois.
    this.schema.raw('DROP INDEX tenants_host_unique')
    this.schema.raw(
      "CREATE UNIQUE INDEX tenants_active_host_unique ON tenants (host) WHERE status = 'active'"
    )
    this.schema.raw(
      'CREATE UNIQUE INDEX tenants_customer_host_unique ON tenants (customer_id, host)'
    )

    this.schema.raw('PRAGMA foreign_keys = ON')
  }

  async down() {
    this.schema.raw('PRAGMA foreign_keys = OFF')

    // En premier : échoue avant toute modification si un domaine est en double.
    this.schema.raw('CREATE UNIQUE INDEX tenants_host_unique ON tenants (host)')
    this.schema.raw('DROP INDEX tenants_active_host_unique')
    this.schema.raw('DROP INDEX tenants_customer_host_unique')

    // Supprimer une colonne avec clé étrangère reconstruit la table.
    this.schema.alterTable(this.tableName, (table) => {
      table.dropColumn('customer_id')
      table.dropColumn('last_activation_attempt_at')
    })

    this.schema.raw('PRAGMA foreign_keys = ON')
  }
}
