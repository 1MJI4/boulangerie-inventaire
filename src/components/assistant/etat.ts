// src/components/assistant/etat.ts
//
// Mémoire de l'écran « Assistant » (assistant du manager, 12/12/2026) : ce qui
// survit à un aller-retour vers le formulaire, dans la mémoire de SESSION du
// navigateur (`sessionStorage`) — jamais `localStorage`, jamais l'adresse. Les
// captures d'écran n'y entrent pas : elles restent dans la mémoire de la page.
// Propriétaire : `design-ux`. Fonctions pures, testées par `node --test`.
//
// La proposition gardée ici est renvoyée au serveur (`precedente`) pour une
// correction par une phrase ; le serveur la relit et refuse une proposition
// invalide. Une proposition illisible à la relecture est donc oubliée ici.

import { lireProposition, type PropositionBrouillon } from '../../domaine/assistant.ts';
import { lirePropositionReglage, type PropositionReglage } from '../../domaine/assistantReglages.ts';
import type { FicheAssistant } from '../../assistant/harnais.ts';
import { CLE_PREREMPLISSAGE_REGLAGE } from './preremplissageReglage.ts';

/** Au-delà, la zone de texte montre son compteur (la limite est LIMITE_TEXTE_ASSISTANT). */
export const SEUIL_COMPTEUR_TEXTE = 18_000;

export const CLE_SESSION_ASSISTANT = 'boulangerie:assistant';
export const CLE_PREREMPLISSAGE = 'boulangerie:assistant:preremplissage';

/**
 * Profil Manager quitté, ou appareil plus reconnu : la discussion collée (nom, téléphone du client)
 * et le préremplissage ne restent pas dans la mémoire de session.
 */
export function oublierSessionAssistant(): void {
  try {
    window.sessionStorage.removeItem(CLE_SESSION_ASSISTANT);
    window.sessionStorage.removeItem(CLE_PREREMPLISSAGE);
    window.sessionStorage.removeItem(CLE_PREREMPLISSAGE_REGLAGE);
  } catch {
    /* rien à oublier */
  }
}

export type EtatAssistant = {
  texte: string;
  fiches: FicheAssistant[];
  proposition: PropositionBrouillon | null;
  /** Dernière proposition de RÉGLAGE (produit, prix, action, taille), renvoyée en `precedenteReglage`. */
  reglage: PropositionReglage | null;
  demandeId: number | null;
  /** Champs « proposés » que le manager a confirmés : « 0.unite », « 2.postes », « 1.prix »… */
  confirmes: string[];
  /**
   * Réponses et corrections du manager depuis le dernier « Envoyer » simple, la plus
   * ancienne d'abord. Tant qu'aucun brouillon n'existe, l'IA ne voit pas les réponses
   * passées autrement : elles repartent toutes avec chaque nouvelle réponse
   * (`consigneAvecReponses`). Vidée par « Envoyer », « Écarter » et l'arrivée d'un brouillon
   * (la proposition, renvoyée en `precedente`, porte alors l'état).
   */
  reponses: string[];
};

export const ETAT_VIDE: EtatAssistant = { texte: '', fiches: [], proposition: null, reglage: null, demandeId: null, confirmes: [], reponses: [] };

/**
 * Une nouvelle réponse REMPLACE les fiches (jamais d'empilement) et vide les confirmations.
 * `reponsesEnvoyees` : les réponses parties avec la demande ([] pour un « Envoyer » simple) ;
 * gardées pour la suivante, sauf si un brouillon ou un réglage arrive.
 * Une réponse peut porter une proposition ANCIENNE et une nouvelle : l'écran se fie à `fiches`.
 * Chaque fiche affichée garde sa proposition, celle d'un genre absent est oubliée. Les deux fiches
 * ensemble gardent les deux propositions (le contrôle des champs du brouillon en a besoin) ; seule
 * `precedentesAEnvoyer` choisit laquelle repart (jamais les deux « précédentes »).
 */
export function apresReponse(
  etat: EtatAssistant,
  r: { demandeId: number; fiches: FicheAssistant[]; proposition: PropositionBrouillon | null; reglage?: PropositionReglage | null },
  reponsesEnvoyees: readonly string[] = [],
): EtatAssistant {
  const brouillon = r.fiches.some((f) => f.type === 'brouillon');
  const reglage = r.fiches.some((f) => f.type === 'reglage');
  return {
    texte: etat.texte,
    fiches: r.fiches,
    // Chaque proposition est gardée quand SA fiche est affichée (le harnais peut rendre les deux ensemble) ;
    // celle dont la fiche est absente est oubliée quand l'autre genre de fiche est là.
    proposition: reglage && !brouillon ? null : r.proposition,
    reglage: brouillon && !reglage ? null : (r.reglage ?? null),
    demandeId: r.demandeId,
    confirmes: [],
    reponses: brouillon || reglage ? [] : [...reponsesEnvoyees],
  };
}

/**
 * Les propositions à renvoyer avec une correction ou une réponse : UNE seule, celle de la fiche
 * affichée. Les deux fiches affichées : le réglage (le plus récent des deux genres tentés) ; une seule proposition précédente part par demande.
 * Aucune fiche de l'un ou l'autre genre (question en cours) : celle qui existe ; les deux
 * existant, le réglage (le plus récent des deux genres tentés).
 */
export function precedentesAEnvoyer(etat: EtatAssistant): { precedente: PropositionBrouillon | null; precedenteReglage: PropositionReglage | null } {
  const fiche = etat.fiches.some((f) => f.type === 'reglage') ? 'reglage' : etat.fiches.some((f) => f.type === 'brouillon') ? 'brouillon' : null;
  const reglage = fiche === 'reglage' || (fiche === null && etat.reglage !== null);
  return reglage ? { precedente: null, precedenteReglage: etat.reglage } : { precedente: etat.proposition, precedenteReglage: null };
}

/**
 * Fiche revérifiée par le serveur après une modification sur la fiche : nouvelles fiches et
 * proposition (la suivante partira en `precedente` d'une correction par phrase). Le reste est gardé :
 * texte, confirmations (les lignes gardent leur numéro), réponses, demande.
 */
export function apresControle(
  etat: EtatAssistant,
  r: { fiches: FicheAssistant[]; proposition: PropositionBrouillon | null },
): EtatAssistant {
  return { ...etat, fiches: r.fiches, proposition: r.proposition };
}

/**
 * Réponse d'un contrôle : appliquée seulement si la fiche à l'écran est encore CELLE qui a été
 * envoyée (même demande, même proposition). Sinon (fiche remplacée, écartée, autre modification
 * passée entre-temps) l'état est rendu tel quel : une réponse en retard ne remplace rien.
 */
export function appliquerSiCourant(
  etat: EtatAssistant,
  envoye: { proposition: PropositionBrouillon | null; demandeId: number | null },
  r: { fiches: FicheAssistant[]; proposition: PropositionBrouillon | null },
): EtatAssistant {
  const courant =
    envoye.demandeId !== null &&
    etat.demandeId === envoye.demandeId &&
    JSON.stringify(etat.proposition) === JSON.stringify(envoye.proposition);
  return courant ? apresControle(etat, r) : etat;
}

/** Réponses à envoyer avec une nouvelle réponse : les précédentes, puis la nouvelle. */
export function reponsesAEnvoyer(etat: EtatAssistant, nouvelle: string): string[] {
  return [...etat.reponses, nouvelle];
}

/** La consigne envoyée au serveur : une réponse par ligne, la plus ancienne d'abord. */
export function consigneAvecReponses(reponses: readonly string[]): string {
  return reponses.join('\n');
}

/** « Écarter », proposition refusée par le serveur : fiches, proposition et réponses oubliées, la discussion reste. */
export function sansFiches(etat: EtatAssistant): EtatAssistant {
  return { ...ETAT_VIDE, texte: etat.texte };
}

/** « Confirmer » sur un champ proposé : touché une fois il est confirmé, une seconde fois il ne l'est plus. */
export function basculerConfirmation(etat: EtatAssistant, cle: string): EtatAssistant {
  const confirmes = etat.confirmes.includes(cle) ? etat.confirmes.filter((c) => c !== cle) : [...etat.confirmes, cle];
  return { ...etat, confirmes };
}

type Objet = Record<string, unknown>;

function estObjet(v: unknown): v is Objet {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Forme minimale d'une fiche (elle a été écrite par cet écran, à partir d'une réponse du serveur). */
/** Une suggestion lue de la session : libellé, prix, gâteau et nom proche du bon type (sinon la carte planterait au rendu). */
function estSuggestion(v: unknown): boolean {
  return (
    estObjet(v) &&
    typeof v.libelle === 'string' &&
    (v.prixDicteCentimes === null || (typeof v.prixDicteCentimes === 'number' && Number.isSafeInteger(v.prixDicteCentimes) && v.prixDicteCentimes > 0)) &&
    (v.gateau === null || typeof v.gateau === 'boolean') &&
    (v.nomProche === null || typeof v.nomProche === 'string')
  );
}

/** Suggestions d'une fiche Brouillon gardée en session : celles qui sont bien formées ; le reste est ignoré, la fiche reste. */
function nettoyerSuggestions(f: FicheAssistant): FicheAssistant {
  if (f.type !== 'brouillon') return f;
  const brutes: unknown = (f as { suggestions?: unknown }).suggestions;
  return { ...f, suggestions: Array.isArray(brutes) ? (brutes.filter(estSuggestion) as NonNullable<typeof f.suggestions>) : [] };
}

function estFiche(v: unknown): v is FicheAssistant {
  if (!estObjet(v)) return false;
  // `uniteQuantite` : une fiche d'avant (sans elle) serait corrigée avec le mauvais pavé (kg compté en pièces) : écartée.
  if (v.type === 'brouillon') {
    return (
      estObjet(v.fiche) &&
      Array.isArray(v.fiche.lignes) &&
      Array.isArray(v.fiche.aCompleter) &&
      v.fiche.lignes.every((l) => estObjet(l) && typeof l.uniteQuantite === 'string')
    );
  }
  if (v.type === 'question') return typeof v.question === 'string' && Array.isArray(v.choix);
  if (v.type === 'hors_portee') return estObjet(v.information) && typeof v.information.message === 'string';
  if (v.type === 'reglage') {
    const f = v.fiche;
    return (
      estObjet(f) &&
      lirePropositionReglage(f.proposition).ok &&
      typeof f.titre === 'string' &&
      Array.isArray(f.lignes) &&
      f.lignes.every((l) => estObjet(l) && typeof l.libelle === 'string' && typeof l.valeur === 'string' && typeof l.aConfirmer === 'boolean') &&
      Array.isArray(f.refus) &&
      f.refus.every((e) => estObjet(e) && typeof e.code === 'string' && typeof e.message === 'string') &&
      Array.isArray(f.aCompleter)
    );
  }
  return false;
}

/** Relit la mémoire de session ; illisible ou absente → ETAT_VIDE. */
export function lireEtat(brut: string | null): EtatAssistant {
  if (brut === null) return ETAT_VIDE;
  let v: unknown;
  try {
    v = JSON.parse(brut);
  } catch {
    return ETAT_VIDE;
  }
  if (!estObjet(v)) return ETAT_VIDE;
  const lue = v.proposition === null || v.proposition === undefined ? null : lireProposition(v.proposition);
  const lueReglage = v.reglage === null || v.reglage === undefined ? null : lirePropositionReglage(v.reglage);
  const demandeId = typeof v.demandeId === 'number' && Number.isSafeInteger(v.demandeId) && v.demandeId > 0 ? v.demandeId : null;
  // Fiches sans leur demande : « Ouvrir le brouillon » ne pourrait rien faire. Elles
  // sont oubliées (la discussion reste, à renvoyer d'un toucher).
  if (demandeId === null) return { ...ETAT_VIDE, texte: typeof v.texte === 'string' ? v.texte : '' };
  return {
    texte: typeof v.texte === 'string' ? v.texte : '',
    fiches: Array.isArray(v.fiches) ? v.fiches.filter(estFiche).map(nettoyerSuggestions) : [],
    proposition: lue?.ok ? lue.proposition : null,
    reglage: lueReglage?.ok ? lueReglage.proposition : null,
    demandeId,
    confirmes: Array.isArray(v.confirmes) ? v.confirmes.filter((c): c is string => typeof c === 'string') : [],
    reponses: Array.isArray(v.reponses) ? v.reponses.filter((c): c is string => typeof c === 'string') : [],
  };
}
