import { resolve4, resolveTxt } from 'node:dns/promises'

/**
 * Lectures DNS, regroupées dans un objet pour pouvoir être remplacées dans les
 * tests. Une erreur de résolution (domaine inconnu, aucun enregistrement...)
 * donne une liste vide.
 */
export const dns = {
  a: (host: string): Promise<string[]> => resolve4(host).catch(() => []),
  txt: (name: string): Promise<string[][]> => resolveTxt(name).catch(() => []),
}
