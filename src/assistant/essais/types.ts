// src/assistant/essais/types.ts
//
// Jeu d'essai de l'assistant du manager (12/12/2026) : une discussion inventée
// et ce que l'assistant doit en tirer. Propriétaire : agent `tests`.
// Les discussions sont des fichiers .json (discussions/) : un prix écrit par un
// client y est une donnée, pas un prix du code.

import type { MotifHorsPortee } from '../../domaine/assistant.ts';

export type LigneAttendue = {
  /** Produit : libellé affiché du catalogue (« Layer Cake », « Bavarois 6P ») ; ligne libre : le titre dicté. */
  libelle: string;
  libre?: true;
  quantite: number | null;
  gouts?: string[];
};

export type Essai = {
  nom: string;
  /** Jour et heure supposés de la demande (le jeu ne dépend pas de la date réelle). */
  aujourdhui: string;
  heure: string;
  texte: string;
  consigne?: string;
  attendu: {
    genre: 'brouillon' | 'question' | 'hors_portee';
    dateRetrait?: string | null;
    heureRetrait?: string | null;
    /** Lignes attendues, sans ordre : produit par LIBELLÉ du catalogue (résolu en clé par le test), ou ligne libre par titre. */
    lignes?: LigneAttendue[];
    /** Codes de refus attendus sur la fiche (tous, sans ordre). */
    blocages?: string[];
    question?: 'candidats' | 'variante' | 'autre';
    /** Question « variante » : la variante demandée (sert à écrire la réponse simulée). */
    variante?: string;
    motif?: MotifHorsPortee;
  };
};
