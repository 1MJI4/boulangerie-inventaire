// src/domaine/decisionsRestes.ts
//
// Tableau de bord du manager : « quoi produire ? ». Les restes comptés chaque
// soir sont la seule donnée fiable (la production n'est jamais saisie, les
// prévisions n'existent que pour une partie de la viennoiserie). Un chiffre
// d'un seul soir est du bruit : on juge un produit sur plusieurs soirs comptés.
//
// Décisions du propriétaire (29/11/2026) :
//   - fenêtre = les derniers soirs COMPTÉS (un jour fermé ou pas compté n'est
//     ni un soir, ni un zéro) ;
//   - quatre verdicts : reste chaque soir · presque toujours vide · irrégulier ·
//     pas fait cette semaine (jamais une suggestion de retrait de la gamme) ;
//   - pièces uniquement dans les totaux de rayon, pas d'euros (LOI 10), et un
//     produit au poids n'est jamais additionné à des pièces (LOI 2) ;
//   - inconnu (null) ≠ zéro, partout.
//
// Fonctions pures : l'écran leur donne les lignes d'inventaire et la liste des
// jours fermés (LOI 3, une donnée).

import { decalerJours, estJourFerme, type JourFerme } from './calendrier.ts';
import { totalAProduire } from './commandesFournil.ts';
import type { DateISO } from './types.ts';

// ---------------------------------------------------------------------------
// Seuils
// ---------------------------------------------------------------------------

/** Nombre de soirs comptés sur lesquels on juge un produit (décision du propriétaire). */
export const FENETRE_SOIRS_COMPTES = 7;

/**
 * En dessous de ce nombre de soirs où le produit a été compté (et sorti), pas de verdict.
 * HYPOTHÈSE À VALIDER : 5 soirs (à 4, « 2 soirs avec reste, 2 à zéro » se lirait
 * « presque toujours vide », ce qui est faux).
 */
export const MIN_SOIRS_POUR_VERDICT = 5;

/** « Reste chaque soir » : au plus ce nombre de soirs à zéro. */
export const MAX_SOIRS_A_ZERO_RESTE_CHAQUE_SOIR = 1;

/** « Presque toujours vide » : du reste ce nombre de soirs au plus. */
export const MAX_SOIRS_AVEC_RESTE_PRESQUE_VIDE = 2;

/**
 * La fenêtre précédente ne sert de comparaison qu'avec au moins ce nombre de soirs
 * comptés. HYPOTHÈSE À VALIDER : 3 (comparer à un seul soir, c'est comparer à du bruit).
 */
export const MIN_SOIRS_POUR_COMPARER = 3;

/** Garde-fou d'affichage : une bande de jours ne dépasse jamais cette longueur. */
const JOURS_MAX_BANDE = 62;

// ---------------------------------------------------------------------------
// Entrées
// ---------------------------------------------------------------------------

/** Une ligne d'inventaire : un produit, un soir. */
export type ComptageSoir = {
  date: DateISO;
  produitId: number;
  nom: string;
  /** Rayon du produit d'inventaire (Pains, Makla…). */
  categorie: string;
  /** 'kg' : quantités en grammes (LOI 2). Absent = pièce. */
  unite?: string | null;
  /** null = pas compté ce soir-là (≠ 0). */
  quantiteRestante: number | null;
  /**
   * Vrai = le produit n'a pas été sorti ce jour-là (donnée explicite du comptage).
   * Prime sur la déduction par les zéros. Faux ou absent = on ne sait pas : la base
   * met « faux » par défaut, y compris sur les soirs d'avant cette donnée
   * (voir `soirsAvecPasSorti`).
   */
  pasSorti?: boolean | null;
  /** Demande du manager ; null = aucune prévision. */
  quantitePrevue?: number | null;
  /** Pièces sorties en plus pour les commandes (R72). */
  plateauCommandes?: number | null;
};

const estAuPoids = (unite: string | null | undefined) => unite === 'kg';

// ---------------------------------------------------------------------------
// Soirs comptés et fenêtres
// ---------------------------------------------------------------------------

/** Les soirs où au moins un reste a été compté, du plus ancien au plus récent. */
export function soirsComptes(lignes: readonly ComptageSoir[]): DateISO[] {
  const dates = new Set<DateISO>();
  for (const l of lignes) if (l.quantiteRestante != null) dates.add(l.date);
  return [...dates].sort();
}

export type Fenetres = {
  /** Les derniers soirs comptés, du plus ancien au plus récent. */
  fenetre: DateISO[];
  /** Les soirs comptés juste avant, même taille au plus. */
  precedente: DateISO[];
};

/** Découpe les soirs comptés (triés) en fenêtre courante et fenêtre précédente. */
export function decouperFenetres(soirs: readonly DateISO[], taille: number = FENETRE_SOIRS_COMPTES): Fenetres {
  const n = Math.max(0, Math.floor(taille));
  if (n === 0) return { fenetre: [], precedente: [] };
  const fin = soirs.length;
  return {
    fenetre: soirs.slice(Math.max(0, fin - n), fin),
    precedente: soirs.slice(Math.max(0, fin - 2 * n), Math.max(0, fin - n)),
  };
}

export type EtatJour = 'compte' | 'ferme' | 'non_compte';

/**
 * Chaque jour du calendrier de `debut` à `fin` inclus : compté, fermé, ou pas compté.
 * Un jour fermé n'est jamais « pas encore compté » ; un comptage fait un jour fermé
 * (ouverture non enregistrée) reste un comptage.
 */
export function etatsDesJours(
  debut: DateISO,
  fin: DateISO,
  comptes: readonly DateISO[],
  joursFermes: readonly JourFerme[],
): { date: DateISO; etat: EtatJour }[] {
  const faits = new Set(comptes);
  const jours: { date: DateISO; etat: EtatJour }[] = [];
  for (let d = debut; d <= fin && jours.length < JOURS_MAX_BANDE; d = decalerJours(d, 1)) {
    jours.push({ date: d, etat: faits.has(d) ? 'compte' : estJourFerme(d, joursFermes) ? 'ferme' : 'non_compte' });
  }
  return jours;
}

// ---------------------------------------------------------------------------
// Verdict d'un produit
// ---------------------------------------------------------------------------

export type Verdict =
  | 'reste_chaque_soir'
  | 'presque_toujours_vide'
  | 'irregulier'
  | 'pas_fait'
  | 'pas_assez_de_soirs';

export type EtatSoir = 'reste' | 'zero' | 'pas_sorti' | 'non_compte';

/**
 * Un produit, un soir, pour le verdict. `pasSorti` à trois états : vrai = pas sorti ;
 * faux = sorti, AFFIRMÉ (un zéro est alors un vrai « tout est parti ») ; absent = inconnu.
 */
type Soir = { quantiteRestante: number | null; pasSorti?: boolean | null };

/**
 * Les soirs où « pas sorti » a réellement été utilisé (au moins un produit coché).
 * Ces soirs-là, un produit non coché était donc sorti : son zéro est un vrai zéro.
 * Les autres soirs (avant cette donnée), un zéro ne dit rien.
 * HYPOTHÈSE À VALIDER : un soir où le vendeur n'a rien coché du tout reste lu comme
 * « on ne sait pas » (le plus prudent : aucun « en faire plus ? » inventé).
 */
export function soirsAvecPasSorti(lignes: readonly ComptageSoir[]): Set<DateISO> {
  const dates = new Set<DateISO>();
  for (const l of lignes) if (l.pasSorti === true) dates.add(l.date);
  return dates;
}

/** Ce que l'on sait d'un produit un soir donné. Un reste positif prouve que le produit était sorti. */
export function etatDuSoir(soir: Soir | null | undefined): EtatSoir {
  if (!soir) return 'non_compte';
  const reste = soir.quantiteRestante;
  if (reste != null && reste > 0) return 'reste';
  if (soir.pasSorti === true) return 'pas_sorti';
  return reste == null ? 'non_compte' : 'zero';
}

export type Comptes = { sortis: number; avecReste: number; aZero: number; pasSortis: number };

/** Compte les soirs de la fenêtre par état (les soirs non comptés ne comptent pour rien). */
export function compterSoirs(soirs: readonly (Soir | null | undefined)[]): Comptes {
  const c: Comptes = { sortis: 0, avecReste: 0, aZero: 0, pasSortis: 0 };
  for (const s of soirs) {
    const etat = etatDuSoir(s);
    if (etat === 'reste') c.avecReste++;
    else if (etat === 'zero') c.aZero++;
    else if (etat === 'pas_sorti') c.pasSortis++;
  }
  c.sortis = c.avecReste + c.aZero;
  return c;
}

/**
 * Verdict d'un produit sur les soirs de la fenêtre.
 *
 *  - moins de MIN_SOIRS_POUR_VERDICT soirs renseignés → pas de verdict ;
 *  - jamais de reste, et rien n'affirme qu'il a été sorti → « pas fait » (zéro tous
 *    les soirs, ou « pas sorti » coché) ;
 *  - au plus 1 soir à zéro → « reste chaque soir » ;
 *  - du reste 1 ou 2 soirs seulement → « presque toujours vide » ;
 *  - sinon → « irrégulier ».
 */
export function verdictDesSoirs(soirs: readonly (Soir | null | undefined)[]): Verdict {
  const c = compterSoirs(soirs);
  if (c.sortis + c.pasSortis < MIN_SOIRS_POUR_VERDICT) return 'pas_assez_de_soirs';
  const sortieAffirmee = soirs.some((s) => s?.pasSorti === false && s.quantiteRestante != null);
  if (c.avecReste === 0 && !sortieAffirmee) return 'pas_fait';
  // Sorti trop rarement pour juger (le reste du temps : « pas sorti »).
  if (c.sortis < MIN_SOIRS_POUR_VERDICT) return 'pas_assez_de_soirs';
  if (c.aZero <= MAX_SOIRS_A_ZERO_RESTE_CHAQUE_SOIR) return 'reste_chaque_soir';
  if (c.avecReste <= MAX_SOIRS_AVEC_RESTE_PRESQUE_VIDE) return 'presque_toujours_vide';
  return 'irregulier';
}

// ---------------------------------------------------------------------------
// Décisions : tous les produits, rangés
// ---------------------------------------------------------------------------

export type SoirFenetre = { date: DateISO; etat: EtatSoir; quantite: number | null };

export type DecisionProduit = {
  produitId: number;
  nom: string;
  categorie: string;
  unite: string | null;
  verdict: Verdict;
  /** Un élément par soir de la fenêtre, dans l'ordre. */
  soirs: SoirFenetre[];
  comptes: Comptes;
  /** Somme des restes sur la fenêtre (pièces, ou grammes pour un produit au poids). */
  resteCumule: number;
  /** Reste moyen par soir où le produit était sorti, arrondi ; null s'il ne l'a jamais été. */
  resteMoyen: number | null;
};

/** Une décision par produit, sur les soirs `fenetre`. Triées : voir `comparerDecisions`. */
export function deciderProduits(lignes: readonly ComptageSoir[], fenetre: readonly DateISO[]): DecisionProduit[] {
  const dansFenetre = new Set(fenetre);
  const renseignes = soirsAvecPasSorti(lignes);
  /** « faux » de la base → sorti affirmé seulement les soirs où la donnée est utilisée. */
  const pourVerdict = (l: ComptageSoir | undefined): Soir | undefined =>
    l && { quantiteRestante: l.quantiteRestante, pasSorti: l.pasSorti === true ? true : renseignes.has(l.date) ? false : null };
  const parProduit = new Map<number, Map<DateISO, ComptageSoir>>();
  const dernier = new Map<number, ComptageSoir>();
  for (const l of lignes) {
    const connu = dernier.get(l.produitId);
    if (!connu || l.date > connu.date) dernier.set(l.produitId, l);
    if (!dansFenetre.has(l.date)) continue;
    const soirs = parProduit.get(l.produitId) ?? new Map<DateISO, ComptageSoir>();
    // Deux lignes pour le même produit le même soir : on garde la première, jamais la somme.
    if (!soirs.has(l.date)) soirs.set(l.date, l);
    parProduit.set(l.produitId, soirs);
  }
  const decisions: DecisionProduit[] = [];
  for (const [produitId, parDate] of parProduit) {
    const fiche = dernier.get(produitId)!;
    const lignesFenetre = fenetre.map((date) => pourVerdict(parDate.get(date)));
    const soirs = fenetre.map((date, i): SoirFenetre => {
      const etat = etatDuSoir(lignesFenetre[i]);
      const quantite = etat === 'reste' || etat === 'zero' ? (lignesFenetre[i]?.quantiteRestante ?? null) : null;
      return { date, etat, quantite };
    });
    const comptes = compterSoirs(lignesFenetre);
    const resteCumule = soirs.reduce((s, x) => s + (x.quantite ?? 0), 0);
    decisions.push({
      produitId,
      nom: fiche.nom,
      categorie: fiche.categorie,
      unite: fiche.unite ?? null,
      verdict: verdictDesSoirs(lignesFenetre),
      soirs,
      comptes,
      resteCumule,
      resteMoyen: comptes.sortis > 0 ? Math.round(resteCumule / comptes.sortis) : null,
    });
  }
  return decisions.sort(comparerDecisions);
}

/**
 * Du plus gros reste cumulé au plus petit. Les produits au poids (grammes) passent
 * après les pièces : leurs chiffres ne se comparent pas (LOI 2).
 */
export function comparerDecisions(a: DecisionProduit, b: DecisionProduit): number {
  return (
    Number(estAuPoids(a.unite)) - Number(estAuPoids(b.unite)) ||
    b.resteCumule - a.resteCumule ||
    a.nom.localeCompare(b.nom, 'fr')
  );
}

// ---------------------------------------------------------------------------
// Vue globale : un rayon, un chiffre
// ---------------------------------------------------------------------------

export type ResumeRayon = {
  /** null = tous les rayons ensemble. */
  categorie: string | null;
  /** Pièces restées par soir compté, en moyenne sur la fenêtre (arrondi) ; null si rien de compté. */
  moyenne: number | null;
  /** Soirs de la fenêtre où ce rayon a été compté. */
  soirs: number;
  /** Même moyenne sur la fenêtre précédente ; null si elle n'a pas assez de soirs comptés. */
  moyennePrecedente: number | null;
  /** moyenne − moyennePrecedente : positif = il reste plus qu'avant. null sans comparaison. */
  ecart: number | null;
};

/**
 * Moyenne des pièces restées par soir, sur les soirs `dates` où le rayon a au moins un
 * reste compté. Produits au poids exclus (LOI 2). `categorie` null = tous les rayons.
 */
export function moyenneParSoir(
  lignes: readonly ComptageSoir[],
  dates: readonly DateISO[],
  categorie: string | null,
): { moyenne: number | null; soirs: number } {
  const voulues = new Set(dates);
  const totaux = new Map<DateISO, number>();
  for (const l of lignes) {
    if (!voulues.has(l.date) || l.quantiteRestante == null || estAuPoids(l.unite)) continue;
    if (categorie !== null && l.categorie !== categorie) continue;
    totaux.set(l.date, (totaux.get(l.date) ?? 0) + l.quantiteRestante);
  }
  if (totaux.size === 0) return { moyenne: null, soirs: 0 };
  let somme = 0;
  for (const t of totaux.values()) somme += t;
  return { moyenne: Math.round(somme / totaux.size), soirs: totaux.size };
}

/** Le résumé d'un rayon (ou de tous : `categorie` null) : fenêtre, et comparaison si elle a un sens. */
export function resumerRayon(lignes: readonly ComptageSoir[], fenetres: Fenetres, categorie: string | null): ResumeRayon {
  const courant = moyenneParSoir(lignes, fenetres.fenetre, categorie);
  const avant = moyenneParSoir(lignes, fenetres.precedente, categorie);
  const comparable = courant.moyenne !== null && avant.moyenne !== null && avant.soirs >= MIN_SOIRS_POUR_COMPARER;
  return {
    categorie,
    moyenne: courant.moyenne,
    soirs: courant.soirs,
    moyennePrecedente: comparable ? avant.moyenne : null,
    ecart: comparable ? courant.moyenne! - avant.moyenne! : null,
  };
}

// ---------------------------------------------------------------------------
// Fiche d'un produit : soir par soir
// ---------------------------------------------------------------------------

export type SoirProduit = {
  date: DateISO;
  etat: EtatSoir;
  /** Reste compté ; null si pas compté ou pas sorti. */
  quantiteRestante: number | null;
  /** Ce que le fournil devait sortir (demande + commandes) ; null sans prévision. */
  prevu: number | null;
  /** Estimation de ce qui est parti : prévu − resté, jamais négatif ; null si l'un manque. */
  partis: number | null;
};

/** Le prévu d'une ligne ; null quand rien n'a été demandé ni commandé (≠ « prévu 0 »). */
export function prevuDuSoir(l: Pick<ComptageSoir, 'quantitePrevue' | 'plateauCommandes'>): number | null {
  if (l.quantitePrevue == null && !(l.plateauCommandes != null && l.plateauCommandes > 0)) return null;
  return totalAProduire(l.quantitePrevue, l.plateauCommandes);
}

/**
 * Les soirs comptés (`soirs`) d'un produit, du plus récent au plus ancien. Un soir où
 * ce produit n'a pas été compté reste dans la liste, sans chiffre : ce n'est pas un zéro.
 */
export function historiqueDuProduit(
  lignes: readonly ComptageSoir[],
  produitId: number,
  soirs: readonly DateISO[],
): SoirProduit[] {
  const parDate = new Map<DateISO, ComptageSoir>();
  for (const l of lignes) if (l.produitId === produitId && !parDate.has(l.date)) parDate.set(l.date, l);
  return [...soirs]
    .sort()
    .reverse()
    .map((date) => {
      const l = parDate.get(date);
      const etat = etatDuSoir(l);
      const reste = etat === 'reste' || etat === 'zero' ? (l?.quantiteRestante ?? null) : null;
      const prevu = l ? prevuDuSoir(l) : null;
      return {
        date,
        etat,
        quantiteRestante: reste,
        prevu,
        partis: prevu !== null && reste !== null ? Math.max(0, prevu - reste) : null,
      };
    });
}
