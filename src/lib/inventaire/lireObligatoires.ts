// src/lib/inventaire/lireObligatoires.ts
//
// R85 — L'état des prévisions obligatoires d'un poste pour une journée, lu au serveur
// (jamais un état gardé à l'écran : le manager a pu saisir depuis un autre appareil).
// Lève une erreur si une lecture échoue : à l'appelant de dire qu'il n'a pas pu vérifier,
// jamais « tout est rempli ». LOI 10 : liste d'INVENTAIRE seulement.

import type { Poste } from '@/lib/postes';
import { estObligatoire, type PrevisionAControler } from '@/domaine/previsionsObligatoires';
import { PREVISIONS_OBLIGATOIRES } from './previsionsObligatoires';

/** De quoi replacer le produit dans la feuille, à son rang. */
export type PrevisionObligatoire = PrevisionAControler & { categorie: string; ordre: number };

async function lire<T>(adresse: string): Promise<T> {
  const r = await fetch(adresse, { cache: 'no-store' });
  if (!r.ok) throw new Error('lecture impossible');
  return (await r.json()) as T;
}

export async function lireObligatoires(date: string, poste: Poste): Promise<PrevisionObligatoire[]> {
  const [produits, saisies, reglages, commandes] = await Promise.all([
    lire<{ id: number; nom: string; categorie: string; ordre: number; piecesParPlateau?: number | null }[]>(
      `/api/produits?poste=${poste}`,
    ),
    lire<
      { produitId: number; quantitePrevue: number | null; quantiteCommande: number | null }[]
    >(`/api/inventaires?date=${date}&poste=${poste}`),
    lire<{ masques?: string[] }>('/api/reglages/previsions'),
    // Les pièces commandées se lisent ICI, jamais dans la ligne d'inventaire : elle garde 0
    // depuis le préremplissage du 21/11/2026 (voir lib/serveur/partCommandee).
    lire<{ bases: { produitId: number; commandeAuto: number }[] }>(`/api/inventaires/commandes?date=${date}`),
  ]);
  const masques = reglages.masques ?? [];
  const parProduit = new Map(saisies.map((s) => [s.produitId, s]));
  const commandees = new Map(commandes.bases.map((b) => [b.produitId, b.commandeAuto]));
  return produits
    .filter((p) => !masques.includes(p.categorie) && estObligatoire(p.nom, PREVISIONS_OBLIGATOIRES))
    .sort((a, b) => a.ordre - b.ordre)
    .map((p) => {
      const s = parProduit.get(p.id);
      return {
        id: p.id,
        nom: p.nom,
        categorie: p.categorie,
        ordre: p.ordre,
        piecesParPlateau: p.piecesParPlateau ?? null,
        quantitePrevue: s?.quantitePrevue ?? null,
        quantiteCommande: s?.quantiteCommande ?? null,
        commandeAuto: commandees.get(p.id) ?? null,
      };
    });
}
