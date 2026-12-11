// src/catalogue/goutsSurCommande.ts
//
// R62 — ce que chaque gâteau sur commande demande comme goût (propriétaire,
// 22/10/2026). DONNÉE explicite par identifiant, jamais déduite du nom (LOI 6).
// Les gâteaux du comptoir ont déjà leur goût : absents d'ici — SAUF les bûches
// et les Cœurs du rayon « Special fin d'année » (propriétaire, 11/11/2026) :
// le tarif comptoir écrit leurs goûts dans la colonne `sous_categorie`. Ce
// n'est pas une sous-catégorie : on choisit d'abord la bûche (« Bûches 6P »),
// puis son goût, dans SA liste (`liste: 'propre'`).
//   - Goûts DU TARIF, à la lettre (LOI 5), dans l'ordre du tarif ; seuls les
//     espaces en bord sont retirés (« Pistache  » → « Pistache »).
//   - L'import comptoir (importComptoir.ts) lit cette table : pour ces
//     produits la colonne ne fait plus partie ni de l'identifiant ni du
//     libellé, et un tarif dont les goûts diffèrent de cette table est BLOQUÉ.
// Propriétaire : agent `catalogue-prix`.
//
// HYPOTHÈSE À VALIDER (QUESTIONS-GERANT) : les minis (tartelette, bavarois,
// éclair / mille-feuille) sont des assortiments, sans goût obligatoire.

import type { ChoixGout } from '../domaine/gouts.ts';

// Tarif tarif_2026-09, lignes 270-273 (Bûches 4P, 6P, 8P, 10P) : 12 goûts.
const GOUTS_BUCHES = [
  'Noisette', 'Exotique coco', 'Mousse au chocolat', 'Pistache', 'Framboise', 'Passion', 'Citron',
  'Chocolat blanc spéculos', 'Crème au beurre moka', 'Crème au beurre chocolat', 'crème fraîche', 'Matadi',
] as const;
// Ligne 274 (Bûchette) : 10 goûts — ni « crème fraîche » ni « Matadi » au tarif.
const GOUTS_BUCHETTE = [
  'Noisette', 'Exotique coco', 'Mousse au chocolat', 'Pistache', 'Framboise', 'Passion', 'Citron',
  'Chocolat blanc spéculos', 'Crème au beurre moka', 'Crème au beurre chocolat',
] as const;
// Bûches de fin d'année (propriétaire, 12/12/2026) : ces 11 bûches passent AVANT
// les autres goûts, pour les grandes comme pour l'individuelle (Bûchette, Matadi
// compris). « Passion exotique », « Crème fruitée » et « 3 chocolats » ne sont pas
// écrits sur le tarif : ajoutés par le propriétaire, au prix de la bûche. Les
// autres reprennent le goût du tarif, à la lettre (LOI 5). Les tuiles de
// raccourcisGateaux.ts renvoient à ces mêmes mots.
export const GOUTS_BUCHES_EN_TETE = [
  'Passion exotique', 'Framboise', 'Crème au beurre moka', 'Crème au beurre chocolat', 'Mousse au chocolat',
  'Crème fruitée', 'Chocolat blanc spéculos', 'Pistache', 'Citron', 'Matadi', '3 chocolats',
] as const;
// Ligne 275 (Petit Cœurs) : 9 goûts.
const GOUTS_PETIT_COEURS = [
  'Noisette', 'Exotique coco', 'Mousse au chocolat', 'Pistache', 'Framboise', 'Passion', 'Mangue', 'Fraise',
  'Chocolat blanc spéculos',
] as const;
// Lignes 276-278 (Cœurs 5P, 7P, 9P) : 11 goûts.
const GOUTS_COEURS = [
  'Noisette', 'Exotique coco', 'Mousse au chocolat', 'Pistache', 'Framboise', 'Passion', 'Mangue', 'Fraise',
  'Chocolat blanc spéculos', 'Crème fraîche', 'Matadi',
] as const;

// R73 (propriétaire, 19/11/2026) : viandes d'un burger, « éviter qu'on mette un
// burger sans viande ». Ce ne sont PAS des goûts écrits sur le tarif : liste
// décidée par le propriétaire, la même pour les trois burgers.
// HYPOTHÈSE À VALIDER (QUESTIONS-GERANT) : liste et produits exacts.
const VIANDES_BURGER = ['Poulet tenders', 'Kefta', 'Viande hachée de poulet'] as const;
const VIANDE: ChoixGout = { liste: 'propre', parEtage: false, gouts: VIANDES_BURGER, viande: true };

// Beignet (propriétaire, 21/11/2026) : « au choix du client, soit sucré soit nature ».
// Même mécanisme que la viande du burger : choix fermé, obligatoire, une sorte par ligne
// (15 sucrés et 10 nature = deux lignes). C'est aussi lui qui oriente la commande vers la
// bonne ligne du fournil (`basesFournil.ts`).
const SORTES_BEIGNET = ['Sucré', 'Nature'] as const;
const SORTE: ChoixGout = { liste: 'propre', parEtage: false, gouts: SORTES_BEIGNET, viande: true, sorte: true };

export const GOUTS_SUR_COMMANDE: Readonly<Record<string, ChoixGout>> = {
  // --- Beignet (comptoir) : sucré ou nature, obligatoire.
  'viennoiserie/beignet': SORTE,

  // --- Burgers (comptoir et sur commande) : une viande obligatoire (R73).
  'sales/burger': VIANDE,
  'sales/mini-burger': VIANDE,
  'sur-commande/mini-burger': VIANDE,

  'gateaux-sur-commande/cake-nature': { liste: 'parfum', parEtage: false },
  // R70 (propriétaire, 17/11/2026) : vanille d'office, un autre goût avec le
  // code du manager. « Vanille » : libellé de la liste des goûts du manager.
  'gateaux-sur-commande/creme-fraiche': {
    liste: 'parfum',
    parEtage: false,
    goutParDefaut: 'Vanille',
    reserveAuGerant: true,
  },
  // Bavarois : d'abord les goûts que le magasin fait déjà au comptoir (rayon
  // Gâteaux et tartes, libellés du catalogue à la lettre), puis la liste du
  // manager (propriétaire, 28/10/2026). Forêt noire : 19/11/2026.
  'gateaux-sur-commande/bavarois': {
    liste: 'parfum',
    parEtage: false,
    goutsEnTete: ['Mangue', 'Fruits de la passion', 'Framboise', 'Fraisier', 'Matadi chocolat', 'Mousse chocolat', 'Forêt noire',
      // Sans ligne propre au tarif, au prix du Bavarois (propriétaire, 19/11/2026).
      'Fraise', 'Chocolat au lait praliné', 'Fleur caramel chocolat',
    ],
  },
  'gateaux-sur-commande/layer-cake': { liste: 'parfum', parEtage: false },
  'gateaux-sur-commande/number-cake': { liste: 'parfum', parEtage: false },
  'gateaux-sur-commande/gateau-de-mariage': { liste: 'parfum', parEtage: true },
  'gateaux-sur-commande/piece-montee': { liste: 'parfum', parEtage: true },
  'gateaux-sur-commande/entremet': { liste: 'entremet', parEtage: false },

  // --- Special fin d'année (tarif comptoir, régime A) : liste propre au produit.
  'special-fin-dannee/buches-4p': { liste: 'propre', parEtage: false, gouts: GOUTS_BUCHES, goutsAjoutes: GOUTS_BUCHES_EN_TETE },
  'special-fin-dannee/buches-6p': { liste: 'propre', parEtage: false, gouts: GOUTS_BUCHES, goutsAjoutes: GOUTS_BUCHES_EN_TETE },
  'special-fin-dannee/buches-8p': { liste: 'propre', parEtage: false, gouts: GOUTS_BUCHES, goutsAjoutes: GOUTS_BUCHES_EN_TETE },
  'special-fin-dannee/buches-10p': { liste: 'propre', parEtage: false, gouts: GOUTS_BUCHES, goutsAjoutes: GOUTS_BUCHES_EN_TETE },
  'special-fin-dannee/buchette': { liste: 'propre', parEtage: false, gouts: GOUTS_BUCHETTE, goutsAjoutes: GOUTS_BUCHES_EN_TETE },
  'special-fin-dannee/petit-coeurs': { liste: 'propre', parEtage: false, gouts: GOUTS_PETIT_COEURS },
  'special-fin-dannee/coeurs-5p': { liste: 'propre', parEtage: false, gouts: GOUTS_COEURS },
  'special-fin-dannee/coeurs-7p': { liste: 'propre', parEtage: false, gouts: GOUTS_COEURS },
  'special-fin-dannee/coeurs-9p': { liste: 'propre', parEtage: false, gouts: GOUTS_COEURS },
};

/**
 * Colonne `sous_categorie` du tarif comptoir, lue comme une liste de goûts
 * (séparés par « , » ou « / » selon la ligne), espaces en bord retirés. Sert
 * UNIQUEMENT à comparer le tarif à la table ci-dessus, pour les produits qui y
 * figurent : jamais à fabriquer une liste à la volée.
 */
export function goutsDeLaColonne(colonne: string): string[] {
  return colonne.split(/[,/]/).map((g) => g.trim()).filter((g) => g !== '');
}

/** Liste propre d'un produit (bûche, Cœur), ou null s'il n'en a pas. */
export function goutsPropres(produitId: string): readonly string[] | null {
  const choix = GOUTS_SUR_COMMANDE[produitId];
  // Les viandes d'un burger (R73) ne sont pas une colonne du tarif : l'import ne les y cherche pas.
  return choix && choix.liste === 'propre' && choix.viande !== true ? choix.gouts : null;
}
