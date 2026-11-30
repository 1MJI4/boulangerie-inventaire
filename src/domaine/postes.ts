// src/domaine/postes.ts
//
// R74 — un papier par poste de production (propriétaire, 19/11/2026).
// Propriétaire : agent `regles-metier`. Fonctions pures : ce module ne connaît
// aucun produit ni aucun rayon — la donnée vient de
// src/catalogue/postesProduction.ts (LOI 6 : jamais déduit du nom).

import { decalerJours } from './calendrier.ts';
import { AVANCE_POSTE_MINUTES } from './constantes.ts';
import { heureChamp, lireHeure } from './reglement.ts';
import type { DateISO } from './types.ts';

/** Les postes de production, dans l'ordre où sortent leurs papiers. */
export const POSTES = ['patissier', 'atelier', 'boulanger'] as const;
export type Poste = (typeof POSTES)[number];

/**
 * R78 (propriétaire, 30/11/2026) — réponses à « Qui fait ce produit ? » sur une
 * ligne libre (« Autre demande ») : un ou plusieurs postes, ou `tous` (« Ne sais
 * pas » : va partout, toujours seul). Valeurs enregistrées telles quelles
 * (`LigneCommande.postesLibres`, contrainte CHECK en base).
 */
export const POSTES_LIBRES = [...POSTES, 'tous'] as const;
export type PosteLibre = (typeof POSTES_LIBRES)[number];

/** Une réponse connue, à la lettre (jamais devinée d'une casse ou d'un synonyme). */
export function estPosteLibre(v: unknown): v is PosteLibre {
  return typeof v === 'string' && (POSTES_LIBRES as readonly string[]).includes(v);
}

/** Rôle imprimé quand personne ne sait encore qui fait le produit (rayon inconnu, « Ne sais pas »). */
export const ROLE_POSTE_A_CONFIRMER = 'poste à confirmer';

/** Ce qu'un poste fait pour un produit. */
export type TachePoste = {
  poste: Poste;
  /** Ce que le poste fait (« le pain », « la pâte, cuits ») ; absent : il fait le produit. */
  role?: string;
  /**
   * Le poste n'est concerné qu'AU-DELÀ de cette quantité, comptée sur toute la
   * commande pour les produits du même `groupe` (crêpes farcies : plus de 5).
   */
  auDela?: { groupe: string; quantite: number };
};

export type DonneesPostes = {
  parRayon: Readonly<Record<string, readonly TachePoste[]>>;
  parProduit: Readonly<Record<string, readonly TachePoste[]>>;
  /** R78 : ligne libre, les tâches de chaque réponse à « Qui fait ce produit ? ». */
  parPosteLibre: Readonly<Record<PosteLibre, readonly TachePoste[]>>;
};

/** Une ligne de commande, vue par la répartition. */
export type LignePoste = {
  /** Clé du produit au catalogue de commande ; null : ligne libre (« Autre demande »). */
  cle: string | null;
  /** Rayon du produit (catégorie du catalogue), à la lettre. */
  rayon: string | null;
  quantite: number;
  /** Ligne libre : le vendeur a dit que c'est un gâteau (sert seulement aux lignes anciennes, sans poste choisi). */
  gateauLibre?: boolean | null;
  /** R78 : ligne libre, « Qui fait ce produit ? » ; vide / absent : ligne ancienne. */
  postesLibres?: readonly PosteLibre[] | null;
};

/** Ce que la répartition rend pour un poste concerné. */
export type BonDePoste = {
  poste: Poste;
  /** Indices des lignes de la commande, dans l'ordre du bon, avec le rôle à imprimer. */
  lignes: { index: number; role: string | null }[];
};

/**
 * Tâches d'un produit : celles du produit s'il en a de propres (elles
 * REMPLACENT celles du rayon), sinon celles de son rayon.
 * null : rayon inconnu de la donnée (nouveau tarif) — l'appelant ne doit
 * laisser personne l'ignorer.
 */
export function tachesDuProduit(cle: string | null, rayon: string | null, donnees: DonneesPostes): readonly TachePoste[] | null {
  if (cle !== null && Object.hasOwn(donnees.parProduit, cle)) return donnees.parProduit[cle];
  if (rayon !== null && Object.hasOwn(donnees.parRayon, rayon)) return donnees.parRayon[rayon];
  return null;
}

/**
 * R78 (propriétaire, 30/11/2026) : tâches d'une ligne libre (« Autre demande »).
 *  - Postes cochés : chacun reçoit la ligne (tâches de la donnée `parPosteLibre`) ;
 *    `tous` (« Ne sais pas ») : les trois, avec « poste à confirmer ».
 *  - Ligne ANCIENNE, aucun poste connu : rien n'est deviné, la règle d'avant —
 *    gâteau → pâtissier, sinon → atelier.
 */
export function tachesLigneLibre(
  ligne: Pick<LignePoste, 'postesLibres' | 'gateauLibre'>,
  donnees: Pick<DonneesPostes, 'parPosteLibre'>,
): readonly TachePoste[] {
  const choisis = (ligne.postesLibres ?? []).filter(estPosteLibre);
  if (choisis.length === 0) return donnees.parPosteLibre[ligne.gateauLibre === true ? 'patissier' : 'atelier'];
  const taches: TachePoste[] = [];
  for (const choix of choisis) {
    for (const t of donnees.parPosteLibre[choix]) if (!taches.some((x) => x.poste === t.poste)) taches.push(t);
  }
  return taches;
}

/**
 * Règle R74 : répartit les lignes d'une commande entre les postes concernés.
 *  - Seuls les postes qui ont au moins une ligne sont rendus, dans l'ordre
 *    pâtissier, atelier, boulanger.
 *  - Une ligne peut aller à plusieurs postes (burger : atelier + boulanger),
 *    avec son rôle pour chacun.
 *  - Tâche « au-delà de N » : le poste reçoit TOUTES les lignes du groupe dès
 *    que leur total sur la commande dépasse N (crêpes farcies : 3 + 3 = 6).
 *  - Ligne libre (R78) : le(s) poste(s) de « Qui fait ce produit ? »
 *    (`tachesLigneLibre`) ; ligne ancienne : gâteau → pâtissier, sinon atelier.
 *  - Rayon inconnu : à TOUS les postes (personne ne doit manquer un produit
 *    que la donnée ne connaît pas encore).
 * N'interdit rien : aucun refus ici, seulement « qui reçoit quoi ».
 */
export function repartirParPoste(lignes: readonly LignePoste[], donnees: DonneesPostes): BonDePoste[] {
  const taches = lignes.map((l): readonly TachePoste[] => {
    if (l.cle === null) return tachesLigneLibre(l, donnees);
    return tachesDuProduit(l.cle, l.rayon, donnees) ?? POSTES.map((poste) => ({ poste, role: ROLE_POSTE_A_CONFIRMER }));
  });
  // Totaux par groupe « au-delà de », sur toute la commande.
  const totaux = new Map<string, number>();
  lignes.forEach((l, i) => {
    const groupes = new Set(taches[i].flatMap((t) => (t.auDela ? [t.auDela.groupe] : [])));
    const q = Number.isFinite(l.quantite) && l.quantite > 0 ? l.quantite : 0;
    for (const g of groupes) totaux.set(g, (totaux.get(g) ?? 0) + q);
  });
  const bons: BonDePoste[] = [];
  for (const poste of POSTES) {
    const duPoste: BonDePoste['lignes'] = [];
    taches.forEach((ts, index) => {
      const t = ts.find((x) => x.poste === poste && (!x.auDela || (totaux.get(x.auDela.groupe) ?? 0) > x.auDela.quantite));
      if (t) duPoste.push({ index, role: t.role ?? null });
    });
    if (duPoste.length > 0) bons.push({ poste, lignes: duPoste });
  }
  return bons;
}

/**
 * Échéance d'un poste : l'heure à laquelle sa part doit être prête.
 * Boulanger : 2 heures avant le retrait (`AVANCE_POSTE_MINUTES`, réglage) —
 * commande à 10h00 → prêt à 8h00 ; il travaille la nuit, 4h00 est normal.
 * Avant minuit : la veille. Les autres postes n'ont pas d'échéance propre.
 * null : poste sans avance, ou heure de retrait absente ou illisible (aucune
 * échéance n'est inventée).
 */
export function echeancePoste(
  poste: Poste,
  retraitLe: DateISO,
  retraitHeure: string | null | undefined,
  avances: Readonly<Partial<Record<Poste, number>>> = AVANCE_POSTE_MINUTES,
): { date: DateISO; heure: string } | null {
  const avance = avances[poste];
  if (typeof avance !== 'number' || !Number.isSafeInteger(avance) || avance <= 0) return null;
  const minutes = lireHeure(retraitHeure);
  if (minutes === null) return null;
  const MINUTES_PAR_JOUR = 24 * 60;
  let reste = minutes - avance;
  let jours = 0;
  while (reste < 0) {
    reste += MINUTES_PAR_JOUR;
    jours -= 1;
  }
  return { date: jours === 0 ? retraitLe : decalerJours(retraitLe, jours), heure: heureChamp(reste) };
}
