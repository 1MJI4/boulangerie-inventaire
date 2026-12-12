// src/assistant/fauxFournisseur.ts
//
// Assistant du manager (12/12/2026) : un fournisseur d'IA SCRIPTÉ, pour les
// tests et le jeu d'essai. Jamais le réseau, jamais un SDK : chaque appel à
// `repondre` rend le tour suivant du script et garde un instantané de la
// demande reçue (`demandes`), pour vérifier ce que le harnais envoie.
// Propriétaire : agent `architecture`.

import type { AppelOutil, DemandeIA, FinReponse, FournisseurIA, ReponseIA, UnitesIA } from './fournisseur.ts';

/** Un tour du script. `leve` : le fournisseur lève une erreur (panne). Sans `fin` : « outils » s'il y a des appels, sinon « fin ». */
export type TourScripte = { texte?: string; appels?: { nom: string; entree: unknown }[]; fin?: FinReponse; leve?: true };

/** Unités rendues à chaque tour (fixes, pour vérifier leur somme). */
export const UNITES_PAR_TOUR: Readonly<UnitesIA> = { entree: 100, sortie: 20 };

/** Pour les tests et le jeu d'essai, jamais le réseau. Un script épuisé lève, comme une panne. */
export function fauxFournisseur(script: readonly TourScripte[]): FournisseurIA & { demandes: DemandeIA[] } {
  const demandes: DemandeIA[] = [];
  return {
    nom: 'faux',
    modele: 'scripte',
    demandes,
    async repondre(demande: DemandeIA): Promise<ReponseIA> {
      // Instantané : le harnais continue d'allonger sa conversation après l'appel.
      demandes.push(structuredClone(demande));
      const n = demandes.length - 1;
      const tour = script[n];
      if (tour === undefined) throw new Error(`Script épuisé au tour ${n + 1}.`);
      if (tour.leve) throw new Error(`Panne simulée au tour ${n + 1}.`);
      const appels: AppelOutil[] = (tour.appels ?? []).map((a, i) => ({ id: `appel_${n + 1}_${i + 1}`, nom: a.nom, entree: a.entree }));
      return {
        texte: tour.texte ?? '',
        appels,
        fin: tour.fin ?? (appels.length > 0 ? 'outils' : 'fin'),
        unites: { ...UNITES_PAR_TOUR },
      };
    },
  };
}
