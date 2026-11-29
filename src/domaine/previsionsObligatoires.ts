// src/domaine/previsionsObligatoires.ts
//
// Prévisions du fournil : certains produits doivent TOUJOURS recevoir une quantité
// du manager (propriétaire, 29/11/2026). Vide = oublié ; « 0 » = pas aujourd'hui,
// c'est un choix. Pur : aucune dépendance UI ni base. La liste des produits est une
// donnée (`lib/inventaire/previsionsObligatoires.ts`), passée en paramètre.

import { signaler } from './messages.ts';
import type { Echec, Resultat } from './resultat.ts';

export type ProduitPrevision = { id: number; nom: string };

/** Ce produit doit-il recevoir une quantité ? Comparaison au nom exact (LOI 5). */
export function estObligatoire(nom: string, obligatoires: readonly string[]): boolean {
  return obligatoires.includes(nom);
}

/**
 * Produits obligatoires dont la case est vide, dans l'ordre reçu. Une valeur « 0 »
 * est une réponse ; seule la chaîne vide (jamais saisie) compte comme manquante.
 */
export function previsionsManquantes<P extends ProduitPrevision>(
  produits: readonly P[],
  valeurs: Readonly<Record<string, string>>,
  obligatoires: readonly string[],
): P[] {
  return produits.filter((p) => estObligatoire(p.nom, obligatoires) && (valeurs[p.id] ?? '').trim() === '');
}

/**
 * Refus `ERR_PREVISION_OBLIGATOIRE` tant qu'un produit obligatoire n'a pas de
 * quantité. `valeurProposee` : l'identifiant du premier produit à remplir (la
 * sortie en un geste : aller le saisir).
 */
export function validerPrevisionsObligatoires<P extends ProduitPrevision>(
  produits: readonly P[],
  valeurs: Readonly<Record<string, string>>,
  obligatoires: readonly string[],
): Resultat<null> {
  const manquants = previsionsManquantes(produits, valeurs, obligatoires);
  if (manquants.length === 0) return { ok: true, donnees: null, signalements: [] };
  const echec: Echec = signaler(
    'ERR_PREVISION_OBLIGATOIRE',
    { noms: manquants.map((p) => p.nom) },
    { champ: `produit:${manquants[0].id}`, valeurProposee: manquants[0].id },
  );
  return echec;
}
