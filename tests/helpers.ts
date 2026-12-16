import Subscription from '#models/subscription'
import { randomUUID } from 'node:crypto'
import { DEFAULT_PLANS } from '#database/migrations/1797500000000_create_plans_table'
import Plan from '#models/plan'
import { Secret } from '@adonisjs/core/helpers'
import Stripe from 'stripe'
import Customer from '#models/customer'
import Tenant from '#models/tenant'
import User from '#models/user'
import { dns } from '#services/dns_service'
import { stripe as stripeService } from '#services/stripe_service'
import env from '#start/env'

/**
 * Réinsère les offres de la migration, effacées par la remise à zéro
 */
export function createDefaultPlans() {
  return Plan.createMany(DEFAULT_PLANS)
}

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

/**
 * Adresse du serveur configurée par `fakeDokploy`
 */
export const SERVER_IP_DE_TEST = '203.0.113.10'

/**
 * Remplace fetch par un faux Dokploy : aucun appel réseau réel. Les appels sont
 * enregistrés. `restore` remet fetch et la configuration en place.
 */
export function fakeDokploy({ fail = false } = {}) {
  const calls: { procedure: string; body: Record<string, unknown> }[] = []
  const originalFetch = globalThis.fetch
  const configuration = {
    DOKPLOY_URL: 'http://dokploy.test',
    DOKPLOY_API_KEY: new Secret('cle-de-test'),
    DOKPLOY_APP_ID: 'app_test',
    SERVER_IP: SERVER_IP_DE_TEST,
  }
  const previous = Object.keys(configuration).map((key) => [key, env.get(key as 'DOKPLOY_URL')])
  for (const [key, value] of Object.entries(configuration)) env.set(key as any, value as any)

  globalThis.fetch = async (input, init) => {
    calls.push({
      procedure: String(input).split('/api/')[1],
      body: JSON.parse(String(init?.body)),
    })
    return fail
      ? new Response('panne simulée', { status: 500 })
      : Response.json({ domainId: 'dom_test' })
  }

  return {
    calls,
    restore() {
      globalThis.fetch = originalFetch
      for (const [key, value] of previous) {
        env.set(key as any, value as any)
        // env.set écrirait la chaîne « undefined » dans process.env
        if (value === undefined) delete process.env[key as string]
      }
    },
  }
}

/**
 * Remplace les lectures DNS : aucune résolution réelle. Les noms interrogés
 * sont enregistrés. Les valeurs de `records` peuvent être modifiées en cours de
 * test. `restore` remet les vraies lectures en place.
 */
export function fakeDns(records: { a?: string[]; txt?: string[][] } = {}) {
  const queries: { type: 'a' | 'txt'; name: string }[] = []
  const original = { ...dns }

  dns.a = async (host) => {
    queries.push({ type: 'a', name: host })
    return records.a ?? []
  }
  dns.txt = async (name) => {
    queries.push({ type: 'txt', name })
    return records.txt ?? []
  }

  return {
    records,
    queries,
    restore() {
      Object.assign(dns, original)
    },
  }
}

/**
 * Remplace Stripe par un catalogue en mémoire : aucun appel réseau. `restore`
 * remet le vrai client en place.
 */
export function fakeStripe() {
  const products = new Map<string, Record<string, any>>()
  const prices: Record<string, any>[] = []
  const original = stripeService.client
  // Abonnements tels que Stripe les rendrait, et sessions Checkout demandées
  const subscriptions = new Map<string, Record<string, any>>()
  const checkouts: Record<string, any>[] = []
  const customers: Record<string, any>[] = []
  const portalConfigurations: Record<string, any>[] = []
  const portalSessions: Record<string, any>[] = []

  const client = {
    // Signature réelle des webhooks : elle se vérifie sans réseau
    webhooks: new Stripe('sk_test_factice').webhooks,
    customers: {
      async create(params: Record<string, any>) {
        customers.push({ ...params, id: `cus_${customers.length + 1}` })
        return customers.at(-1)
      },
    },
    subscriptions: {
      async retrieve(id: string) {
        return structuredClone(subscriptions.get(id)!)
      },
      async list({ customer }: { customer: string }) {
        return { data: [...subscriptions.values()].filter((s) => s.customer === customer) }
      },
    },
    checkout: {
      sessions: {
        async create(params: Record<string, any>) {
          checkouts.push(params)
          return { url: 'https://checkout.stripe.com/c/pay/cs_test_1' }
        },
      },
    },
    billingPortal: {
      configurations: {
        async list() {
          return { data: portalConfigurations }
        },
        async create(params: Record<string, any>) {
          portalConfigurations.push({ ...params, id: `bpc_${portalConfigurations.length + 1}` })
          return portalConfigurations.at(-1)
        },
        async update(id: string, params: Record<string, any>) {
          return Object.assign(
            portalConfigurations.find((c) => c.id === id)!,
            params
          )
        },
      },
      sessions: {
        async create(params: Record<string, any>) {
          portalSessions.push(params)
          return { url: 'https://billing.stripe.com/p/session/test_1' }
        },
      },
    },
    products: {
      async retrieve(id: string) {
        const product = products.get(id)
        if (!product)
          throw Object.assign(new Error('No such product'), { code: 'resource_missing' })
        return { ...product }
      },
      async create(params: Record<string, any>) {
        products.set(params.id, { ...params, active: true })
        return products.get(params.id)
      },
      async update(id: string, params: Record<string, any>) {
        Object.assign(products.get(id)!, params)
        return products.get(id)
      },
    },
    prices: {
      async list({ lookup_keys: keys }: { lookup_keys: string[] }) {
        return { data: prices.filter((price) => keys.includes(price.lookup_key)) }
      },
      async create({ transfer_lookup_key: transfer, ...params }: Record<string, any>) {
        if (transfer) {
          for (const price of prices) {
            if (price.lookup_key === params.lookup_key) price.lookup_key = null
          }
        }
        const price: Record<string, any> = {
          ...params,
          id: `price_${prices.length + 1}`,
          active: true,
        }
        prices.push(price)
        return price
      },
      async update(id: string, params: Record<string, any>) {
        return Object.assign(
          prices.find((price) => price.id === id)!,
          params
        )
      },
    },
  }
  stripeService.client = () => client as any

  return {
    products,
    prices,
    subscriptions,
    checkouts,
    customers,
    portalConfigurations,
    portalSessions,
    restore() {
      stripeService.client = original
    },
  }
}

/**
 * Abonne un client à une offre, sans passer par Stripe.
 */
export async function subscribe(customer: Customer, slug: string, status = 'active') {
  if (!(await Plan.findBy('slug', slug))) await createDefaultPlans()
  const plan = await Plan.findByOrFail('slug', slug)

  return Subscription.create({
    customerId: customer.id,
    planId: plan.id,
    stripeSubscriptionId: `sub_${randomUUID()}`,
    status,
    billingInterval: 'month',
  })
}
