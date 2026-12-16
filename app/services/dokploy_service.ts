import { dns } from '#services/dns_service'
import env from '#start/env'

/**
 * Port sur lequel l'application écoute dans le conteneur (voir le Dockerfile).
 */
const APP_PORT = 3333

/**
 * Erreur de l'échange avec Dokploy. Son message est technique (réponse de l'API,
 * configuration manquante) : il est réservé aux administrateurs.
 */
export class DokployError extends Error {}

/**
 * Le DNS du domaine n'est pas prêt : ce message-là peut aussi être montré au
 * client, c'est à lui de corriger son enregistrement.
 */
export class DnsNotReadyError extends DokployError {}

/**
 * Lit une variable d'environnement obligatoire pour parler à Dokploy.
 */
function requireEnv(name: 'DOKPLOY_URL' | 'DOKPLOY_APP_ID' | 'SERVER_IP'): string {
  const value = env.get(name)
  if (!value) {
    throw new DokployError(`Configuration Dokploy incomplète : la variable ${name} est manquante.`)
  }
  return value
}

/**
 * Appelle l'API Dokploy (POST /api/<procedure>) et retourne le JSON de la réponse.
 */
async function call<T>(procedure: string, body: Record<string, unknown>): Promise<T> {
  const baseUrl = requireEnv('DOKPLOY_URL').replace(/\/+$/, '')
  const apiKey = env.get('DOKPLOY_API_KEY')?.release()
  if (!apiKey) {
    throw new DokployError(
      'Configuration Dokploy incomplète : la variable DOKPLOY_API_KEY est manquante.'
    )
  }

  let response: Response
  try {
    response = await fetch(`${baseUrl}/api/${procedure}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': apiKey },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    })
  } catch {
    throw new DokployError('Dokploy est injoignable (délai dépassé ou erreur réseau).')
  }

  if (!response.ok) {
    throw new DokployError(
      `Dokploy a refusé la requête (${response.status}) : ${await response.text()}`
    )
  }
  return (await response.json()) as T
}

/**
 * Vérifie que le DNS du domaine pointe bien vers ce serveur.
 */
async function assertDnsReady(host: string) {
  const serverIp = requireEnv('SERVER_IP')
  const ips = await dns.a(host)
  if (!ips.includes(serverIp)) {
    throw new DnsNotReadyError(
      `L'enregistrement A de ${host} ne pointe pas encore vers ${serverIp} (trouvé : ${ips.join(', ') || 'aucune adresse'}).`
    )
  }
}

/**
 * Crée le domaine (avec certificat Let's Encrypt) sur l'application Dokploy
 * et retourne son identifiant.
 */
export async function createDomain(host: string): Promise<string> {
  await assertDnsReady(host)

  const data = await call<{ domainId?: string }>('domain.create', {
    host,
    path: '/',
    port: APP_PORT,
    https: true,
    certificateType: 'letsencrypt',
    domainType: 'application',
    applicationId: requireEnv('DOKPLOY_APP_ID'),
  })

  if (!data.domainId) {
    throw new DokployError("Dokploy n'a pas retourné d'identifiant de domaine.")
  }
  return data.domainId
}

/**
 * Supprime un domaine de Dokploy.
 */
export async function deleteDomain(domainId: string): Promise<void> {
  await call('domain.delete', { domainId })
}
