// src/domaine/feuillePrevisions.ts
//
// La feuille de prévisions imprimée (propriétaire, 20/11/2026) : ce que le
// manager a demandé au poste, à cocher au crayon. Une ligne sur deux est un
// aplat noir à texte blanc, l'autre blanche à texte noir : l'œil suit la
// ligne d'un bout à l'autre du ticket, et la case à cocher se repère tout de
// suite. Pur : aucun accès canvas, base ni navigateur — le même contenu sert
// au ticket Star (feuilleCanvas.ts) et à l'impression de secours (page).
//
// Les quantités reprennent celles de l'écran du fournil, à l'identique :
// plateaux pour le croissant et la couque au chocolat (LOI 2), part commandée
// en pièces, produits dérivés (R72). Aucun prix ici (LOI 1).

import { enPlateaux, sePlanifieEnPlateaux } from './plateaux.ts';
import { totalAProduire } from './commandesFournil.ts';

/** Une ligne telle que l'écran du fournil la lit en base. */
export type LignePrevision = {
  nom: string;
  quantitePrevue: number | null;
  /** « + » saisi par le manager (déjà compris dans `quantitePrevue`). */
  quantiteCommande: number | null;
  /** Pièces commandées dans l'application (dérivés compris). */
  commandeAuto: number | null;
  /** Pièces à sortir en plus (plateaux entiers partagés entre sortes). */
  plateauCommandes: number | null;
  piecesParPlateau: number | null;
  /** « dont 7 Croissant à la pâte d'amande » ; vide s'il n'y en a pas. */
  derives: string;
  /** R85 — obligatoire sans quantité : imprimé « ? » à sa place, au lieu de disparaître de la feuille. */
  aDemander?: boolean;
};

export type LigneFeuille = {
  nom: string;
  /** Le gros chiffre à droite : « 24 » ou « 3 plateaux ». */
  quantite: string;
  /** Sous le nom : d'où vient le chiffre (« = 48 pièces », « dont 5 commandés »). */
  precision: string | null;
  /**
   * Plateaux seulement : les pièces à sortir EN PLUS des plateaux (« + 20 pièces »),
   * imprimées aussi gros que les plateaux (propriétaire, 03/12/2026 : en petit dessous,
   * ceux qui sortent les viennoiseries ne les voyaient pas). null = plateaux entiers.
   */
  supplement: string | null;
  /** Ligne noire à texte blanc (une sur deux, la première de chaque rayon est blanche). */
  inverse: boolean;
};

export type SectionFeuille = { titre: string; lignes: LigneFeuille[] };

export type FeuillePrevisions = {
  titre: string;
  sousTitre: string;
  sections: SectionFeuille[];
  references: number;
  totalPieces: number;
  /**
   * R79 — commandes prises après 13h pas encore répercutées par le manager (« Commande n° … pour
   * demain : + 30 Croissant. ») : imprimées en tête, encadrées. Vide = rien à signaler.
   */
  alertes: string[];
};

/**
 * Nom de la feuille dans la file de l'imprimante. C'est aussi la preuve que le ticket d'un
 * poste est sorti pour une journée (R86) : l'écran qui imprime et le serveur qui alerte
 * doivent écrire exactement le même.
 */
export function numeroFeuille(journee: string, poste: string): string {
  return `Prévisions ${journee} ${poste}`;
}

const pluriel = (n: number, un: string, plusieurs: string) => (n > 1 ? plusieurs : un);

/** Le gros chiffre et sa précision, comme à l'écran. */
export function quantiteDeLigne(l: LignePrevision): {
  quantite: string;
  supplement: string | null;
  precision: string | null;
  pieces: number;
} {
  if (l.aDemander) return { quantite: '?', supplement: null, precision: 'à demander au manager', pieces: 0 };
  const commandeManuelle = l.quantiteCommande ?? 0;
  const commandeTotale = commandeManuelle + (l.commandeAuto ?? 0);
  const pieces = totalAProduire(l.quantitePrevue, l.plateauCommandes);

  if (sePlanifieEnPlateaux(l.piecesParPlateau)) {
    const base = Math.max(0, (l.quantitePrevue ?? 0) - commandeManuelle);
    const { plateaux, reste } = enPlateaux(base, l.piecesParPlateau);
    // Tout ce qui sort en plus des plateaux entiers, en un seul nombre : c'est ce
    // que la personne au four doit lire d'un coup d'œil (« 3 plateaux » puis « + 20 pièces »).
    const enPlus = reste + commandeTotale;
    const morceaux = [`= ${base + commandeTotale} pièces en tout`];
    if (commandeTotale > 0) morceaux.push(`dont ${commandeTotale} ${pluriel(commandeTotale, 'commandée', 'commandées')}`);
    if (l.derives) morceaux.push(l.derives);
    return {
      quantite: `${plateaux} ${pluriel(plateaux, 'plateau', 'plateaux')}`,
      supplement: enPlus > 0 ? `+ ${enPlus} ${pluriel(enPlus, 'pièce', 'pièces')}` : null,
      precision: morceaux.join(' · '),
      pieces,
    };
  }

  const morceaux: string[] = [];
  if (commandeTotale > 0) morceaux.push(`dont ${commandeTotale} ${pluriel(commandeTotale, 'commandé', 'commandés')}`);
  if (l.derives) morceaux.push(l.derives);
  return { quantite: String(pieces), supplement: null, precision: morceaux.length > 0 ? morceaux.join(' · ') : null, pieces };
}

export function construireFeuille(entree: {
  /** « Feuille pâtissier ». */
  titre: string;
  /** « Samedi 21 novembre 2026 ». */
  dateLongue: string;
  sections: readonly { titre: string; lignes: readonly LignePrevision[] }[];
  /** Alertes « Fournil à modifier » ouvertes pour cette journée (domaine/alerteFournil) ; absent = aucune. */
  alertes?: readonly string[];
}): FeuillePrevisions {
  let totalPieces = 0;
  let references = 0;
  const sections = entree.sections
    .filter((s) => s.lignes.length > 0)
    .map((s) => ({
      titre: s.titre,
      lignes: s.lignes.map((l, i) => {
        const q = quantiteDeLigne(l);
        totalPieces += q.pieces;
        references += 1;
        return { nom: l.nom, quantite: q.quantite, supplement: q.supplement, precision: q.precision, inverse: i % 2 === 1 };
      }),
    }));
  return {
    titre: entree.titre,
    sousTitre: `À produire pour le ${entree.dateLongue}`,
    sections,
    references,
    totalPieces,
    alertes: [...(entree.alertes ?? [])],
  };
}
