// src/assistant/essais/types.ts
//
// Jeu d'essai de l'assistant du manager (12/12/2026) : une discussion inventée
// et ce que l'assistant doit en tirer. Propriétaire : agent `tests`.
// Les discussions sont des fichiers .json (discussions/) : un prix écrit par un
// client y est une donnée, pas un prix du code.

import type { MotifHorsPortee } from '../../domaine/assistant.ts';
import type { ActionProduit, TypeProduitPropose } from '../../domaine/assistantReglages.ts';

export type LigneAttendue = {
  /** Produit : libellé affiché du catalogue (« Layer Cake », « Bavarois 6P ») ; ligne libre : le titre dicté. */
  libelle: string;
  libre?: true;
  quantite: number | null;
  gouts?: string[];
};

/**
 * Réglage attendu (étape 4) : le produit se nomme par son LIBELLÉ du tarif (« Fraisier 4P »),
 * jamais par sa clé. Un montant écrit ici est celui que le manager dicte dans la discussion :
 * une donnée de l'essai, pas un prix du code. Un champ omis n'est pas comparé.
 */
export type ReglageAttendu =
  | { genre: 'taille'; produit: string; fermer: boolean }
  | { genre: 'prix'; produit: string; prixCentimes: number }
  | { genre: 'action_produit'; produit: string; action: ActionProduit; nouveauNom?: string | null; parts?: number | null }
  | {
      genre: 'produit';
      nom: string;
      type?: TypeProduitPropose | null;
      rayon?: string | null;
      prixCentimes?: number | null;
      prixParPersonneCentimes?: number | null;
      minimum?: number | null;
      tailles?: { parts: number; prixCentimes: number | null }[];
    };

export type Essai = {
  nom: string;
  /** Jour et heure supposés de la demande (le jeu ne dépend pas de la date réelle). */
  aujourdhui: string;
  heure: string;
  texte: string;
  consigne?: string;
  attendu: {
    genre: 'brouillon' | 'question' | 'hors_portee' | 'reglage';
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
    /** Genre `reglage` : la proposition attendue ; `blocages` dit les refus de la fiche (codes, tous, sans ordre). */
    reglage?: ReglageAttendu;
  };
};
