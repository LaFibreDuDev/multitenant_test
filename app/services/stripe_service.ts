import env from '#start/env'
import Stripe from 'stripe'

/**
 * Configuration Stripe absente. Le message est destiné aux administrateurs.
 */
export class StripeConfigError extends Error {}

function secretKey() {
  const key = env.get('STRIPE_SECRET_KEY')?.release()
  if (!key) {
    throw new StripeConfigError(
      'Configuration Stripe incomplète : la variable STRIPE_SECRET_KEY est manquante.'
    )
  }
  return key
}

/**
 * Accès à l'API Stripe, regroupé dans un objet pour pouvoir être remplacé dans
 * les tests.
 */
export const stripe = {
  client: () => new Stripe(secretKey()),
}

/**
 * La clé configurée agit-elle sur de vrais paiements ?
 */
export function isLiveMode() {
  return /^(sk|rk)_live_/.test(secretKey())
}

/**
 * Vrai avec une clé de test : les pages publiques annoncent alors qu'aucune
 * somme n'est débitée. Faux sans clé.
 */
export function isTestPayment() {
  return /_test_/.test(env.get('STRIPE_SECRET_KEY')?.release() ?? '')
}
