// src/assistant/catalogue.ts
//
// Assistant du manager (12/12/2026) : ce que l'IA peut LIRE du catalogue de
// commande, par l'outil `chercher_catalogue`. Lecture seule, bâtie sur les
// rayons au tarif que rend l'API du catalogue (`listerParCategorie` côté
// fichiers, `listerParCategorieServeur` côté base) : aucun prix n'est écrit ni
// recalculé ici, il est recopié tel que le catalogue le donne (LOI 1).
// Propriétaire : agent `architecture`. Ni React, ni Next, ni Prisma.
//
//  - Libellés du catalogue à la lettre (LOI 5).
//  - Un produit une seule fois (LOI 4 : un favori n'est pas un second produit).
//  - Jamais un produit d'inventaire (LOI 10) : seule la liste de commande entre ici.
//  - Famille « supplement » écartée (Photo, Écriture : jamais une ligne à part).
//  - Ce que la ligne doit porter (goût, recette, viande, sorte) vient de la
//    DONNÉE `goutsSurCommande`, jamais du nom (LOI 6).

import type { ChoixGout } from '../domaine/gouts.ts';
import { slug } from '../catalogue/normaliser.ts';
import type { BasePrix, DateISO, PrixEnVigueur, Produit, RegimePrix, Unite } from '../catalogue/types.ts';

export type ProduitCherchable = {
  cle: string;
  libelle: string;
  rayon: string;
  sousCategorie: string;
  regime: RegimePrix;
  unite: Unite;
  basePrix: BasePrix;
  prixCentimes: number;
  prixEstPlancher: boolean;
  minimum: number | null;
  minimumParSymbole: number | null;
  /** Ce que la ligne doit porter : goût, recette, viande, sorte ; null sinon. Avec la liste fermée quand elle existe. */
  choix: { objet: 'gout' | 'recette' | 'viande' | 'sorte'; parEtage: boolean; valeurs: string[] | null; parDefaut: string | null } | null;
};

export type LectureCatalogue = { date: string; produits: ProduitCherchable[] };

/** Produit tel que le rendent les deux listes au tarif (`retire` : produit ajouté puis retiré, côté base). */
type ProduitDesRayons = Produit & { retire?: boolean };
type RayonsAuTarif = readonly { categorie: string; produits: readonly { produit: ProduitDesRayons; prix: PrixEnVigueur }[] }[];

const FAMILLE_SUPPLEMENT = 'supplement';

/** Choix de la ligne, lu dans la donnée `goutsSurCommande`. */
function choixDuProduit(choix: ChoixGout | undefined): ProduitCherchable['choix'] {
  if (!choix) return null;
  if (choix.liste === 'propre') {
    const objet = choix.viande === true ? (choix.sorte === true ? 'sorte' : 'viande') : 'gout';
    // Bûches : les goûts ajoutés par le propriétaire passent en tête, comme à l'écran.
    const valeurs = [...new Set([...(choix.goutsAjoutes ?? []), ...choix.gouts])];
    return { objet, parEtage: false, valeurs, parDefaut: null };
  }
  // Goûts et recettes réglés par le manager : liste ouverte (le domaine ne juge pas le mot).
  return {
    objet: choix.liste === 'entremet' ? 'recette' : 'gout',
    parEtage: choix.parEtage,
    valeurs: null,
    parDefaut: choix.goutParDefaut ?? null,
  };
}

/**
 * Fabrique la lecture depuis des rayons au tarif (forme commune à
 * `listerParCategorie` et `listerParCategorieServeur`). Écarte la famille
 * « supplement » et les produits retirés ; une clé une seule fois (LOI 4).
 */
export function lectureDepuisRayons(
  date: DateISO,
  rayons: RayonsAuTarif,
  goutsSurCommande: Readonly<Record<string, ChoixGout>>,
): LectureCatalogue {
  const vus = new Set<string>();
  const produits: ProduitCherchable[] = [];
  for (const rayon of rayons) {
    for (const { produit, prix } of rayon.produits) {
      if (produit.retire === true || produit.famille === FAMILLE_SUPPLEMENT || vus.has(produit.id)) continue;
      vus.add(produit.id);
      produits.push({
        cle: produit.id,
        libelle: produit.produit,
        rayon: produit.categorie,
        sousCategorie: produit.sousCategorie ?? '',
        regime: produit.regimePrix,
        unite: produit.unite,
        basePrix: prix.basePrix,
        prixCentimes: prix.prixCentimes,
        prixEstPlancher: prix.prixEstPlancher,
        minimum: prix.minQuantite,
        minimumParSymbole: prix.minParSymbole,
        choix: choixDuProduit(goutsSurCommande[produit.id]),
      });
    }
  }
  return { date, produits };
}

export const RESULTATS_MAX_RECHERCHE = 12;
/** Une recherche plus courte (lettres et chiffres) ne trouve rien : une lettre donnerait tout le catalogue. */
const RECHERCHE_MIN_CARACTERES = 2;

/** Pluriel simple : « croissants » → « croissant », « gâteaux » → « gateau » (les mots courts restent tels quels). */
function singulier(mot: string): string {
  return mot.length > 3 && /[sx]$/.test(mot) ? mot.slice(0, -1) : mot;
}

/** Mots comparables : casse, accents, ponctuation et pluriels simples ignorés (« pâte d'amande » → pate, amande). */
function mots(texte: string): string[] {
  return slug(texte.replace(/['’`]/g, ' ')).split('-').filter((m) => m !== '').map(singulier);
}

/** Un mot cherché est trouvé si un mot du texte commence par lui (« choco » trouve « chocolat »). */
function trouve(mot: string, dans: readonly string[]): boolean {
  return dans.some((m) => m.startsWith(mot));
}

/**
 * Casse, accents, ponctuation et pluriels simples ignorés ; tous les mots
 * présents d'abord, puis par nombre de mots trouvés ; libellé exact en tête ;
 * au plus 12. Cherché dans le libellé, la sous-catégorie, le rayon et la liste
 * fermée du choix (goûts d'une bûche, viandes). À nombre égal, les mots trouvés
 * dans le libellé passent devant ; puis l'ordre du catalogue.
 */
export function chercherAuCatalogue(lecture: LectureCatalogue, recherche: string): ProduitCherchable[] {
  const cherches = mots(recherche);
  if (cherches.join('').length < RECHERCHE_MIN_CARACTERES) return [];
  const exact = cherches.join(' ');

  const notes = lecture.produits.map((p, ordre) => {
    const libelle = mots(p.libelle);
    // Liste fermée du choix comprise : « bûche framboise » trouve les Bûches (goût en sous-catégorie du tarif).
    const tout = [...libelle, ...mots(p.sousCategorie), ...mots(p.rayon), ...(p.choix?.valeurs ?? []).flatMap(mots)];
    return {
      p,
      ordre,
      exact: libelle.join(' ') === exact,
      trouves: cherches.filter((m) => trouve(m, tout)).length,
      dansLibelle: cherches.filter((m) => trouve(m, libelle)).length,
    };
  });

  return notes
    .filter((n) => n.trouves > 0)
    .sort(
      (a, b) =>
        Number(b.exact) - Number(a.exact) ||
        b.trouves - a.trouves ||
        b.dansLibelle - a.dansLibelle ||
        a.ordre - b.ordre,
    )
    .slice(0, RESULTATS_MAX_RECHERCHE)
    .map((n) => n.p);
}

export function produitDeLaLecture(lecture: LectureCatalogue, cle: string): ProduitCherchable | null {
  return lecture.produits.find((p) => p.cle === cle) ?? null;
}
