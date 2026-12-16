import { randomUUID } from 'node:crypto'
import Customer from '#models/customer'
import Tenant from '#models/tenant'
import User from '#models/user'

/**
 * Crée un client avec un email unique
 */
export function createCustomer(overrides: Partial<Customer> = {}) {
  return Customer.create({
    fullName: 'Client Test',
    email: `client-${randomUUID()}@example.com`,
    password: 'motdepasse123',
    ...overrides,
  })
}

/**
 * Crée un administrateur (table users)
 */
export function createAdmin(overrides: Partial<User> = {}) {
  return User.create({
    fullName: 'Admin Test',
    email: `admin-${randomUUID()}@example.com`,
    password: 'motdepasse123',
    ...overrides,
  })
}

/**
 * Crée un site. Comme dans TenantsController, tenant_id reprend l'id du tenant.
 */
export async function createSite(attrs: {
  host: string
  customerId?: number | null
  status?: 'pending' | 'active'
}) {
  const last = await Tenant.query().orderBy('id', 'desc').first()
  const id = (last?.id ?? 0) + 1
  const status = attrs.status ?? 'pending'

  return Tenant.create({
    id,
    tenantId: id,
    host: attrs.host,
    customerId: attrs.customerId ?? null,
    status,
    dokployDomainId: status === 'active' ? 'dom_test' : null,
  })
}
