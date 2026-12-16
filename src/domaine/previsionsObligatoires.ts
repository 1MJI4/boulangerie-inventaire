// src/domaine/previsionsObligatoires.ts
//
// R85 — Prévisions du fournil : certains produits doivent TOUJOURS recevoir une
// quantité du manager (propriétaire, 29/11/2026), et la feuille ne s'imprime pas
// tant qu'il en manque une (propriétaire, 15/12/2026). Vide = oublié ; « 0 » = pas
// aujourd'hui, c'est un choix. Pur : aucune dépendance UI ni base. La liste des
// produits est une donnée (`lib/inventaire/previsionsObligatoires.ts`), passée en paramètre.

import { preremplirCommandes } from './commandesFournil.ts';
import { signaler } from './messages.ts';
import { piecesDePlateaux, sePlanifieEnPlateaux } from './plateaux.ts';
import type { Resultat } from './resultat.ts';

/** Un produit du fournil et ce que la base sait de sa prévision, en PIÈCES (LOI 2). */
export type PrevisionAControler = {
  id: number;
  nom: string;
  /** null = jamais saisi. */
  quantitePrevue: number | null;
  /** Le « + » du manager, déjà compris dans `quantitePrevue` ; null = jamais rempli. */
  quantiteCommande: number | null;
  /** Pièces commandées dans l'application (R72). */
  commandeAuto: number | null;
  piecesParPlateau: number | null;
};

/** Ce produit doit-il recevoir une quantité ? Comparaison au nom exact (LOI 5). */
export function estObligatoire(nom: string, obligatoires: readonly string[]): boolean {
  return obligatoires.includes(nom);
}

/**
 * Seules les commandes clients sont comptées : « + 6 » s'est rempli tout seul (R72) et
 * la quantité du magasin, elle, est restée vide à l'écran. La base ne distingue pas ce
 * cas d'un vrai « 0 pour le magasin » : on le demande, une fois.
 */
export function seulementLaCommande(p: PrevisionAControler): boolean {
  return (p.quantitePrevue ?? 0) > 0 && (p.quantitePrevue ?? 0) <= (p.quantiteCommande ?? 0);
}

/**
 * Produits obligatoires à préciser, dans l'ordre reçu. `confirmes` : ceux pour lesquels
 * on a déjà répondu « rien de plus que la commande ».
 */
export function previsionsAPreciser<P extends PrevisionAControler>(
  previsions: readonly P[],
  obligatoires: readonly string[],
  confirmes: ReadonlySet<number> = new Set(),
): P[] {
  return previsions.filter(
    (p) =>
      estObligatoire(p.nom, obligatoires) &&
      (p.quantitePrevue === null || (seulementLaCommande(p) && !confirmes.has(p.id))),
  );
}

/**
 * Refus `ERR_PREVISION_OBLIGATOIRE` : pas d'impression tant qu'un produit obligatoire
 * n'est pas précisé. La sortie est dans la fenêtre : les champs manquants à remplir.
 */
export function validerPrevisionsObligatoires(
  previsions: readonly PrevisionAControler[],
  obligatoires: readonly string[],
  confirmes: ReadonlySet<number> = new Set(),
): Resultat<null> {
  const manquants = previsionsAPreciser(previsions, obligatoires, confirmes);
  if (manquants.length === 0) return { ok: true, donnees: null, signalements: [] };
  return signaler(
    'ERR_PREVISION_OBLIGATOIRE',
    { noms: manquants.map((p) => p.nom) },
    { champ: `produit:${manquants[0].id}`, valeurProposee: manquants[0].id },
  );
}

/**
 * Ce qu'il faut enregistrer quand on répond `tape` (plateaux pour un produit à
 * plateaux, pièces sinon) : la quantité du MAGASIN, à laquelle s'ajoutent les
 * commandes clients, exactement comme sur l'écran Prévisions (R72). Sans cela, un
 * produit complété ici perdrait sa part commandée.
 */
export function completerPrevision(
  p: PrevisionAControler,
  tape: number,
): { quantitePrevue: number; quantiteCommande: number | null } {
  const contenance = sePlanifieEnPlateaux(p.piecesParPlateau) ? p.piecesParPlateau : 0;
  const auto = p.quantiteCommande === null ? preremplirCommandes(p.commandeAuto ?? 0, contenance) : null;
  const plateauxCommandes = auto?.plateaux ?? 0;
  const plus = auto ? auto.plus : (p.quantiteCommande ?? 0);
  const magasin = contenance > 0 ? piecesDePlateaux(tape + plateauxCommandes, contenance) : tape;
  return {
    quantitePrevue: magasin + plus,
    // Rien de commandé : le « + » reste vide, l'écran Prévisions pourra encore le préremplir.
    quantiteCommande: auto && plateauxCommandes === 0 && plus === 0 ? null : plus,
  };
}
