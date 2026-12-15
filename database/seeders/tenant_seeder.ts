import Tenant from '#models/tenant'
import { BaseSeeder } from '@adonisjs/lucid/seeders'

export default class extends BaseSeeder {
  async run() {
    // Idempotent : relancer le seeder met à jour les tenants existants (clé : host)
    // au lieu de les dupliquer. tenantId référence la table tenants elle-même,
    // d'où des ids explicites avec tenantId = id.
    await Tenant.updateOrCreateMany('host', [
      {
        id: 1,
        tenantId: 1,
        host: 'acme.monsaas.fr',
        status: 'active',
        dokployDomainId: 'dom_8f3a21',
      },
      {
        id: 2,
        tenantId: 2,
        host: 'globex.monsaas.fr',
        status: 'active',
        dokployDomainId: 'dom_1c9b77',
      },
      {
        id: 3,
        tenantId: 3,
        host: 'initech.monsaas.fr',
        status: 'pending',
        dokployDomainId: null,
      },
      {
        id: 4,
        tenantId: 4,
        host: 'umbrella.monsaas.fr',
        status: 'pending',
        dokployDomainId: null,
      },
    ])
  }
}
