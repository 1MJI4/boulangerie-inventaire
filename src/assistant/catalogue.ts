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
//  - Les tuiles « gâteaux du comptoir » (R71, `raccourcisGateaux`) sont des
//    DONNÉES passées à la lecture : « Matadi chocolat » mène au Bavarois sur
//    commande avec son goût ; une bûche mène à la taille voulue. Jamais déduit
//    du nom.

import type { ChoixGout } from '../domaine/gouts.ts';
import type { GateauReglable } from '../domaine/taillesReglables.ts';
import { slug } from '../catalogue/normaliser.ts';
import type { RaccourciGateau } from '../catalogue/raccourcisGateaux.ts';
import type { BasePrix, DateISO, PrixEnVigueur, Produit, RegimePrix, Unite } from '../catalogue/types.ts';

/** Une tuile « gâteau du comptoir » (R71) qui mène à ce produit, avec ce que la ligne doit porter. */
export type RaccourciCherchable = {
  libelle: string;
  /** Goût à mettre dans « gouts » ; null si la tuile n'en pose pas. */
  gout: string | null;
  /** Tailles du comptoir (une clé par taille) ; null quand la tuile ouvre ce produit sur commande (quantité = parts). */
  tailles: { parts: number; cle: string; libelle: string | null }[] | null;
  /** Phrase donnée à l'IA : quelle clé, quel goût, quelle quantité. */
  emploi: string;
};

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
  choix: {
    objet: 'gout' | 'recette' | 'viande' | 'sorte';
    parEtage: boolean;
    valeurs: string[] | null;
    parDefaut: string | null;
    /** Goûts que le magasin fait déjà (liste ouverte : d'autres restent possibles). */
    goutsConnus?: string[];
  } | null;
  /** Tuiles du comptoir qui mènent à ce produit ; à la recherche, seulement celles qui correspondent aux mots cherchés. */
  raccourcis?: RaccourciCherchable[];
  /** Étape 4 : produit ajouté par le manager (R77), seul à pouvoir être renommé ou retiré. */
  ajoute: boolean;
  /** Produit AJOUTÉ puis retiré de la vente : visible pour être remis en vente, jamais utilisable ailleurs. */
  retire: boolean;
  /**
   * Étape 4 (R87) : les tailles du gâteau que le manager peut ouvrir ou fermer, avec leur état
   * (toutes celles du même gâteau et du même goût, celle-ci comprise) ; [] si le produit n'en a pas.
   */
  taillesReglables: { cle: string; parts: number; fermee: boolean }[];
};

export type LectureCatalogue = { date: string; produits: ProduitCherchable[] };

/** Produit tel que le rendent les deux listes au tarif (`retire` : produit ajouté puis retiré, côté base). */
type ProduitDesRayons = Produit & { retire?: boolean };
type RayonsAuTarif = readonly { categorie: string; produits: readonly { produit: ProduitDesRayons; prix: PrixEnVigueur }[] }[];

const FAMILLE_SUPPLEMENT = 'supplement';

/** Choix de la ligne, lu dans la donnée `goutsSurCommande`. */
function choixDuProduit(choix: ChoixGout | undefined, recettesEntremet: readonly string[] = []): ProduitCherchable['choix'] {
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
    ...(choix.goutsEnTete && choix.goutsEnTete.length > 0 ? { goutsConnus: [...choix.goutsEnTete] } : {}),
    // Recettes d'entremet réglées par le manager (Saint-Michel, Javanais…) : « un saint-michel
    // 8 personnes » trouve ainsi l'Entremet, au lieu de partir en ligne libre (13/12/2026).
    // Les parfums du manager ne sont PAS ajoutés : « chocolat » y est un mot exact, et un
    // « bavarois chocolat » ne poserait plus la question du gâteau du comptoir.
    ...(choix.liste === 'entremet' && recettesEntremet.length > 0 ? { goutsConnus: [...recettesEntremet] } : {}),
  };
}

function emploiRaccourci(r: RaccourciGateau): RaccourciCherchable {
  if (r.type === 'surCommande') {
    return {
      libelle: r.libelle,
      gout: r.gout,
      tailles: null,
      emploi: `${r.libelle} → produit « ${r.surCommande} », goût « ${r.gout} » dans gouts, nombre de parts dans quantite (ligne du catalogue, jamais une ligne libre).`,
    };
  }
  const tailles = r.tailles.map((t) => ({ parts: t.parts, cle: t.comptoir, libelle: t.libelle ?? null }));
  const liste = tailles.map((t) => `${t.libelle ?? `${t.parts} parts`} → ${t.cle}`).join(' ; ');
  const gout = r.gout ?? null;
  return {
    libelle: r.libelle,
    gout,
    tailles,
    emploi:
      `${r.libelle} : une clé par taille (${liste})` +
      (gout !== null ? `, goût « ${gout} » dans gouts` : '') +
      `, quantite = nombre de gâteaux (ligne du catalogue, jamais une ligne libre).`,
  };
}

/** Clé du produit auquel une tuile mène : le produit sur commande, ou chacune des tailles du comptoir. */
function clesDuRaccourci(r: RaccourciGateau): string[] {
  return r.type === 'surCommande' ? [r.surCommande] : r.tailles.map((t) => t.comptoir);
}

/** Tailles réglables liées à un produit : celles du gâteau dont l'une porte sa clé (donnée, jamais le nom). */
function taillesReglablesDe(cle: string, gateaux: readonly GateauReglable[]): ProduitCherchable['taillesReglables'] {
  const vues = new Map<string, ProduitCherchable['taillesReglables'][number]>();
  for (const g of gateaux) {
    if (!g.tailles.some((t) => t.cle === cle)) continue;
    for (const t of g.tailles) vues.set(t.cle, { cle: t.cle, parts: t.parts, fermee: t.fermee });
  }
  return [...vues.values()].sort((a, b) => a.parts - b.parts);
}

/** Les gâteaux de la vitrine retirés des correspondances R60 (donnée, jamais le nom). */
export function clesHorsCommande(table: readonly { comptoir: string; retiree?: boolean }[]): ReadonlySet<string> {
  return new Set(table.filter((c) => c.retiree === true).map((c) => c.comptoir));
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
  raccourcis: readonly RaccourciGateau[] = [],
  /** Recettes d'entremet actives (réglage du manager), à la lettre. */
  recettesEntremet: readonly string[] = [],
  /**
   * Clés que l'assistant ne doit pas proposer : gâteaux de la vitrine qui ne
   * remplacent plus un gâteau commandé (R60, correspondances « retiree » : au-dessus
   * de 8 parts, prix par personne). Rejeu du 13/12/2026 : un modèle a pris le
   * « 10P » de la vitrine pour un gâteau de 10 personnes.
   */
  clesHorsCommande: ReadonlySet<string> = new Set(),
  /** Étape 4 : clés des produits ajoutés par le manager (R77). */
  ajoutes: ReadonlySet<string> = new Set(),
  /** Étape 4 : gâteaux dont le manager règle les tailles (R87), avec leur état. */
  gateauxReglables: readonly GateauReglable[] = [],
): LectureCatalogue {
  const parProduit = new Map<string, RaccourciCherchable[]>();
  for (const r of raccourcis) {
    for (const cle of new Set(clesDuRaccourci(r))) {
      parProduit.set(cle, [...(parProduit.get(cle) ?? []), emploiRaccourci(r)]);
    }
  }
  const vus = new Set<string>();
  const produits: ProduitCherchable[] = [];
  for (const rayon of rayons) {
    for (const { produit, prix } of rayon.produits) {
      if ((produit.retire === true && !ajoutes.has(produit.id)) || produit.famille === FAMILLE_SUPPLEMENT || vus.has(produit.id) || clesHorsCommande.has(produit.id)) continue;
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
        choix: choixDuProduit(goutsSurCommande[produit.id], recettesEntremet),
        ...(parProduit.has(produit.id) ? { raccourcis: parProduit.get(produit.id) } : {}),
        ajoute: ajoutes.has(produit.id),
        retire: produit.retire === true,
        taillesReglables: taillesReglablesDe(produit.id, gateauxReglables),
      });
    }
  }
  return { date, produits };
}

export const RESULTATS_MAX_RECHERCHE = 12;
/** Une recherche plus courte (lettres et chiffres) ne trouve rien : une lettre donnerait tout le catalogue. */
const RECHERCHE_MIN_CARACTERES = 2;
/** Tuiles du comptoir rendues avec un produit : assez pour choisir, pas un catalogue. */
const RACCOURCIS_MAX = 6;

/** Le produit sans ses tuiles (aucune ne correspond à la recherche). */
function withoutRaccourcis(p: ProduitCherchable): ProduitCherchable {
  const reste = { ...p };
  delete reste.raccourcis;
  return reste;
}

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

const MOTS_TAILLE = /^(p|pers|personnes?|parts?)$/;
const COLLE_TAILLE = /^(\d+)(p|pers|personnes?|parts?)$/;

/**
 * Mots de la recherche, tailles reconnues (« 6p », « 6 p », « 10 pers. », « 6 personnes »,
 * « 8 parts ») ramenées à « 6p » : elles désignent un nombre de personnes, jamais un morceau
 * de nom. `tout` les garde (un produit du comptoir « … 6P » peut encore sortir), `sansTaille` non.
 */
function motsDeRecherche(texte: string): { tout: string[]; sansTaille: string[] } {
  const bruts = slug(texte.replace(/['’`]/g, ' ')).split('-').filter((m) => m !== '');
  const tout: string[] = [];
  const sansTaille: string[] = [];
  for (let i = 0; i < bruts.length; i++) {
    const colle = COLLE_TAILLE.exec(bruts[i]);
    if (colle) {
      tout.push(`${colle[1]}p`);
    } else if (/^\d+$/.test(bruts[i]) && MOTS_TAILLE.test(bruts[i + 1] ?? '')) {
      tout.push(`${bruts[i]}p`);
      i++;
    } else {
      const m = singulier(bruts[i]);
      tout.push(m);
      sansTaille.push(m);
    }
  }
  return { tout, sansTaille };
}

/** Mots du texte, l'un préfixe de l'autre dans un sens ou dans l'autre (« buchette » ~ « bûche »). */
function memeFamille(a: string, b: string): boolean {
  return a.startsWith(b) || b.startsWith(a);
}

const MOT_INDIVIDUEL = 'indiv';

/**
 * Casse, accents, ponctuation, pluriels simples et tailles (« 6p », « 6 p », « 10 pers. »)
 * ignorés ; tous les mots présents d'abord, puis par nombre de mots trouvés. Un raccourci de
 * gâteau du comptoir dont tous les mots sont trouvés (« matadi » → « Matadi chocolat ») passe
 * en tête, un gâteau sur commande avant une bûche sauf si la recherche nomme la famille de la
 * bûche. « individuel » : les produits à la pièce (rayon « Individuelle », taille « Indiv. »
 * d'un raccourci) qui répondent aux autres mots d'abord ; s'il n'y en a pas, rien n'est
 * remonté. Au plus 12. Cherché dans le libellé, la sous-catégorie, le rayon, la liste du choix
 * et les goûts connus. À nombre égal, les mots du libellé devant ; puis l'ordre du catalogue.
 */
export function chercherAuCatalogue(lecture: LectureCatalogue, recherche: string): ProduitCherchable[] {
  const { tout: tousMots, sansTaille: motsSansTaille } = motsDeRecherche(recherche);
  if (tousMots.join('').length < RECHERCHE_MIN_CARACTERES) return [];
  // « individuel » seul n'a pas d'autre mot : il reste un mot cherché comme un autre.
  const autres = motsSansTaille.filter((m) => !m.startsWith(MOT_INDIVIDUEL));
  const demandeIndividuel = autres.length > 0 && autres.length < motsSansTaille.length;
  const cherches = demandeIndividuel ? tousMots.filter((m) => !m.startsWith(MOT_INDIVIDUEL)) : tousMots;
  const sansTaille = demandeIndividuel ? autres : motsSansTaille;
  const exact = cherches.join(' ');
  const exactSansTaille = sansTaille.join(' ');

  const notes = lecture.produits.map((p, ordre) => {
    const libelle = mots(p.libelle);
    const tout = [
      ...libelle,
      ...mots(p.sousCategorie),
      ...mots(p.rayon),
      ...(p.choix?.valeurs ?? []).flatMap(mots),
      ...(p.choix?.goutsConnus ?? []).flatMap(mots),
    ];
    // Tuiles du comptoir : seules celles qui correspondent le mieux aux mots cherchés.
    const vus = (p.raccourcis ?? []).map((r) => {
      const motsGout = mots(r.gout ?? '');
      const motsTuile = [...mots(r.libelle), ...motsGout];
      // Mots de la tuile qui nomment sa famille (« bûche ») : dans le nom du produit, pas dans son goût.
      const famille = mots(r.libelle).filter((w) => !motsGout.some((g) => g === w) && libelle.some((l) => memeFamille(l, w)));
      return {
        r,
        motsTuile,
        trouves: sansTaille.filter((m) => trouve(m, motsTuile)).length,
        exact: mots(r.libelle).join(' ') === exactSansTaille,
        nommeLaFamille: sansTaille.some((m) => famille.some((w) => memeFamille(m, w))),
      };
    });
    const meilleur = Math.max(0, ...vus.map((v) => v.trouves));
    const gardes = meilleur > 0 ? vus.filter((v) => v.trouves === meilleur).slice(0, RACCOURCIS_MAX) : [];
    for (const g of gardes) tout.push(...g.motsTuile);
    // Produit à la pièce : rayon « Individuelle », ou taille « Indiv. » d'une tuile que la recherche nomme par sa famille
    // (« bûche … individuelle ») : « matadi individuel » ne réveille pas la Bûchette.
    const individuel =
      trouve(MOT_INDIVIDUEL, mots(p.rayon)) ||
      gardes.some(
        (g) =>
          g.nommeLaFamille &&
          g.r.tailles?.some((t) => t.cle === p.cle && t.libelle !== null && trouve(MOT_INDIVIDUEL, mots(t.libelle))),
      );
    const dansLibelle = cherches.filter((m) => trouve(m, libelle)).length;
    // Tuile complète : tous les mots (hors taille) sont dans la tuile, et pas seulement dans le nom du produit.
    const tuileComplete =
      sansTaille.length > 0 &&
      gardes.some((g) => g.trouves === sansTaille.length && (g.r.tailles === null || g.nommeLaFamille)) &&
      sansTaille.filter((m) => trouve(m, libelle)).length < sansTaille.length;
    return {
      p: gardes.length > 0 ? { ...p, raccourcis: gardes.map((g) => g.r) } : withoutRaccourcis(p),
      ordre,
      individuelTrouve: demandeIndividuel && individuel && sansTaille.every((m) => trouve(m, tout)),
      tuileComplete,
      exactRaccourci: gardes.some((g) => g.exact),
      exact: libelle.join(' ') === exact,
      trouves: cherches.filter((m) => trouve(m, tout)).length,
      dansLibelle,
    };
  });

  // Pas de produit à la pièce qui réponde : « individuel » n'a rien à remonter.
  return notes
    .filter((n) => n.trouves > 0)
    .sort(
      (a, b) =>
        Number(b.individuelTrouve) - Number(a.individuelTrouve) ||
        Number(b.tuileComplete) - Number(a.tuileComplete) ||
        Number(b.exactRaccourci) - Number(a.exactRaccourci) ||
        Number(b.exact) - Number(a.exact) ||
        b.trouves - a.trouves ||
        b.dansLibelle - a.dansLibelle ||
        a.ordre - b.ordre,
    )
    .slice(0, RESULTATS_MAX_RECHERCHE)
    .map((n) => n.p);
}

/**
 * Un produit en vente. Un produit ajouté puis retiré n'en fait PAS partie (brouillon, prix,
 * tailles…) : seul `avecRetires` le rend, pour l'action « remettre en vente ».
 */
export function produitDeLaLecture(lecture: LectureCatalogue, cle: string, avecRetires = false): ProduitCherchable | null {
  const p = lecture.produits.find((x) => x.cle === cle) ?? null;
  return p !== null && p.retire && !avecRetires ? null : p;
}

/**
 * Le nom (casse, accents et ponctuation ignorés, comme `ERR_PRODUIT_DEJA_AU_TARIF`) est-il déjà un produit de la
 * lecture ? Les produits ajoutés puis retirés comptent : un nom retiré se remet en vente, il ne se recrée pas.
 */
export function nomDuCatalogue(lecture: LectureCatalogue, nom: string): boolean {
  const cle = slug(nom);
  return cle !== '' && lecture.produits.some((p) => slug(p.libelle) === cle);
}

/**
 * Un produit existant qui RESSEMBLE au nom : tous les mots de l'un sont dans l'autre (« Cougnou » pour
 * « Cougnou chocolat », « Tarte au citron » pour « tarte citron »). Rien de plus souple : jamais de
 * correspondance approximative. Un nom identique n'est pas « proche », il est déjà pris (`nomDuCatalogue`).
 * Le libellé est rendu à la lettre (LOI 5) ; le premier dans l'ordre du catalogue.
 */
export function nomProcheAuCatalogue(lecture: LectureCatalogue, nom: string): string | null {
  const cherches = new Set(mots(nom));
  if (cherches.size === 0) return null;
  const trouve = lecture.produits.find((p) => {
    const siens = new Set(mots(p.libelle));
    if (siens.size === 0 || slug(p.libelle) === slug(nom)) return false;
    const [petit, grand] = cherches.size <= siens.size ? [cherches, siens] : [siens, cherches];
    return [...petit].every((m) => grand.has(m));
  });
  return trouve?.libelle ?? null;
}
