// src/domaine/changementPrix.ts
//
// R81 — Le manager change le prix de n'importe quel produit du catalogue de
// commande ; le nouveau prix vaut dès le LENDEMAIN. Règle pure : elle dit quelles
// opérations faire sur les versions de tarif, la couche catalogue les applique.
//
// Niveau : bloquant seulement pour un produit sans prix en vigueur ou un prix
// invalide (rien à changer / rien à enregistrer). Un changement ne bloque jamais
// et n'est jamais appliqué le jour même (les commandes du jour gardent leur prix).
//
// N'interdit pas : de remettre le prix actuel (aucune opération), de changer
// plusieurs fois le même jour (la version prévue est reprise, pas empilée).

import type { Resultat } from './resultat.ts';
import { succes } from './resultat.ts';
import { signaler } from './messages.ts';
import { validerPrixAjout } from './ajoutProduit.ts';

export interface VersionPourChangement {
  id: number;
  prixCentimes: number;
  valideDu: string; // AAAA-MM-JJ
  valideAu: string | null;
  /** true = version posée depuis les réglages (source « reglages »). */
  duManager: boolean;
}

export type OperationPrix =
  | { type: 'fermer'; versionId: number; valideAu: string }
  | { type: 'reprendre'; versionId: number; prixCentimes: number; valideDu: string | null } // valideDu null = date inchangée
  // copierDe : id de la version recopiée. valideAu : fin déjà prévue de la version en cours
  // (postérieure à aujourd'hui), gardée par la nouvelle version ; null = sans fin.
  | { type: 'inserer'; prixCentimes: number; valideDu: string; valideAu: string | null; copierDe: number };

export interface PlanChangementPrix {
  operations: OperationPrix[];
  /** Prix prévu (version future) que ce changement remplace, s'il était différent ; sinon null. */
  remplacePrixPrevuCentimes: number | null;
  /** Date à laquelle le nouveau prix s'applique. */
  effetLe: string;
}

/** Lendemain d'une date AAAA-MM-JJ, calculé en UTC (aucun effet d'heure d'été). */
export function lendemain(date: string): string {
  const [a, m, j] = date.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, j + 1)).toISOString().slice(0, 10);
}

export function planifierChangementPrix(
  versions: readonly VersionPourChangement[],
  aujourdhui: string,
  prixCentimes: number,
): Resultat<PlanChangementPrix> {
  const enCours = versions.find(
    (v) => v.valideDu <= aujourdhui && (v.valideAu === null || v.valideAu >= aujourdhui),
  );
  if (!enCours) {
    return signaler('ERR_PRODUIT_INCONNU', {}, { champ: 'cleCatalogue' });
  }

  const prix = validerPrixAjout(prixCentimes, 'prixCentimes');
  if (!prix.ok) return prix;

  const demain = lendemain(aujourdhui);
  const futures = versions
    .filter((v) => v.valideDu > aujourdhui)
    .sort((a, b) => (a.valideDu < b.valideDu ? -1 : a.valideDu > b.valideDu ? 1 : 0));
  const operations: OperationPrix[] = [];

  if (futures.length === 0) {
    // Le produit s'arrête ce soir et rien n'est prévu ensuite : il n'aura pas de prix
    // demain, un prix « dès demain » n'a pas de sens (même refus qu'un produit sans prix).
    if (enCours.valideAu === aujourdhui) {
      return signaler('ERR_PRODUIT_INCONNU', {}, { champ: 'cleCatalogue' });
    }
    if (prixCentimes !== enCours.prixCentimes) {
      operations.push({ type: 'fermer', versionId: enCours.id, valideAu: aujourdhui });
      // La fin déjà prévue (ici forcément après aujourd'hui) est gardée : un changement de
      // prix ne prolonge jamais un produit au-delà de son dernier jour. Fin = demain :
      // version d'un seul jour (valideDu = valideAu), acceptée par la base (valideAu >= valideDu).
      operations.push({ type: 'inserer', prixCentimes, valideDu: demain, valideAu: enCours.valideAu, copierDe: enCours.id });
    }
    return succes({ operations, remplacePrixPrevuCentimes: null, effetLe: demain });
  }

  // HYPOTHÈSE À VALIDER : un tarif importé prévu pour plus tard est remplacé par le prix du manager (question 138, docs/QUESTIONS-GERANT.md)
  const [premiere, ...suivantes] = futures;
  const reprises: OperationPrix[] = [];
  let fermeture: OperationPrix | null = null;

  const commenceDemain = premiere.valideDu === demain;
  if (!commenceDemain && enCours.valideAu !== aujourdhui) {
    fermeture = { type: 'fermer', versionId: enCours.id, valideAu: aujourdhui };
  }
  if (premiere.prixCentimes !== prixCentimes || !commenceDemain) {
    reprises.push({
      type: 'reprendre',
      versionId: premiere.id,
      prixCentimes,
      valideDu: commenceDemain ? null : demain,
    });
  }
  for (const v of suivantes) {
    if (v.prixCentimes !== prixCentimes) {
      reprises.push({ type: 'reprendre', versionId: v.id, prixCentimes, valideDu: null });
    }
  }
  if (fermeture) operations.push(fermeture);
  operations.push(...reprises);

  return succes({
    operations,
    remplacePrixPrevuCentimes: premiere.prixCentimes !== prixCentimes ? premiere.prixCentimes : null,
    effetLe: demain,
  });
}
