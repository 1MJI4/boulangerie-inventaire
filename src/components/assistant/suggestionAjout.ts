// src/components/assistant/suggestionAjout.ts
//
// Assistant du manager, étape 4 (18/12/2026, §5.3) : la carte « L'ajouter aux produits » sous un
// brouillon. Fonctions pures, testées par `node --test`. Aucune règle ici : la suggestion vient du
// domaine (`suggestionsAjout`), la fenêtre de Réglages rejoue tous ses contrôles à l'ouverture.
// Propriétaire : `design-ux` / `commandes-traiteur`.
//
//  - « L'ajouter » ouvre Réglages → Produits par la MÊME mémoire de session que les fiches de réglage
//    (`CLE_PREREMPLISSAGE_REGLAGE`) : aucun second chemin.
//  - Le libellé est un texte de la ligne libre (tapé ou lu par l'IA) : il devient le nom PROPOSÉ de la
//    fenêtre, que le manager relit ; rien n'est créé sans son toucher, signé de son prénom.
//  - Type simple ou gâteau : PROPOSÉ, il n'entre dans la fenêtre que s'il est confirmé sur la carte
//    (comme les champs proposés d'une fiche de réglage). Un prix dicté est gardé pour un produit à la
//    pièce, toujours « à confirmer » dans la fenêtre ; pour un gâteau on ne sait pas s'il vaut par part,
//    par taille ou par personne : il n'est pas repris.
//  - « Non merci » : mémoire de SESSION (jamais localStorage), une clé « demande:rang » — aucun nom, aucune donnée client.

import type { PropositionReglage, SuggestionAjout } from '../../domaine/assistantReglages.ts';
import { CONFIRMATION_TYPE, retenirConfirmes, type PreremplissageReglage } from './preremplissageReglage.ts';

export const CLE_SUGGESTIONS_REFUSEES = 'boulangerie:assistant:suggestions-refusees';

/** Clé de confirmation du type proposé d'une suggestion (une par rang : plusieurs cartes sous un brouillon). */
export function cleTypeSuggestion(rang: number): string {
  return `suggestion.${rang}.${CONFIRMATION_TYPE}`;
}

/** Ce qui part vers Réglages quand le manager touche « L'ajouter aux produits ». */
export function preremplirSuggestion(s: SuggestionAjout, rang: number, demandeId: number, confirmes: readonly string[]): PreremplissageReglage {
  const valeur = s.gateau === null ? null : s.gateau ? ('par_personne' as const) : ('simple' as const);
  // Écrit « proposé » ; `retenirConfirmes` (à l'écriture comme à la relecture) ne le garde que si CONFIRMATION_TYPE y figure.
  const confirme = valeur !== null && confirmes.includes(cleTypeSuggestion(rang));
  const type = valeur !== null ? { valeur, origine: 'propose' as const } : null;
  // Un prix n'a de sens qu'à la pièce : repris si la ligne n'est pas un gâteau, « à confirmer » dans la fenêtre.
  const prix = s.gateau === true ? null : s.prixDicteCentimes;
  const proposition: PropositionReglage = {
    genre: 'produit',
    nom: s.libelle,
    type,
    rayon: null,
    prixDicteCentimes: prix,
    tailles: [],
    prixParPersonneDicteCentimes: null,
    minimum: null,
  };
  // `suggestion` : le passage vient d'une carte, pas d'une fiche de réglage (aucune issue notée, session gardée).
  return { demandeId, proposition: retenirConfirmes(proposition, confirme ? [CONFIRMATION_TYPE] : []), confirmes: confirme ? [CONFIRMATION_TYPE] : [], suggestion: rang };
}

export const cleRefus = (demandeId: number, rang: number): string => `${demandeId}:${rang}`;

/** Relit les cartes fermées ; illisible → aucune (la carte réapparaît, sans mal). */
export function lireRefus(brut: string | null): string[] {
  if (brut === null) return [];
  try {
    const v: unknown = JSON.parse(brut);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && /^\d+:\d+$/.test(x)) : [];
  } catch {
    return [];
  }
}

export function ajouterRefus(brut: string | null, demandeId: number, rang: number): string[] {
  const deja = lireRefus(brut);
  const cle = cleRefus(demandeId, rang);
  return deja.includes(cle) ? deja : [...deja, cle];
}

/** Le libellé gardé de la carte : borné à `max` caractères pour l'affichage, jamais une phrase de l'application. */
export function libelleMontre(libelle: string, max: number): string {
  return libelle.length > max ? `${libelle.slice(0, max - 1).trimEnd()}…` : libelle;
}
