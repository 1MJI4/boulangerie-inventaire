// src/catalogue/produitsAjoutes.ts
//
// Produits ajoutés par le manager : clés stables, fiches à créer et fusion avec
// les listes du code (tuiles, correspondances comptoir). Fonctions pures : aucun
// accès base. Les deux libellés de rayon vivent ICI et nulle part ailleurs.
// Propriétaire : `catalogue-prix`. Les entrées sont déjà validées par
// src/domaine/ajoutProduit.ts ; un prix absent ici est une erreur de programmation.

import { identifiantProduit, slug } from './normaliser.ts';
import { RACCOURCIS_GATEAUX, type RaccourciGateau } from './raccourcisGateaux.ts';
import { CORRESPONDANCES_COMPTOIR, type CorrespondanceComptoir } from './correspondancesComptoir.ts';
import type { SaisieGateau, SaisieProduitSimple } from '../domaine/ajoutProduit.ts';

export const RAYON_GATEAUX_COMPTOIR = 'Gâteaux et tartes';
export const RAYON_GATEAUX_SUR_COMMANDE = 'Tarifs (minimum) pour les Gâteaux SIMPLES sur commande';

/** Préfixe court des clés sur commande (identique aux clés existantes : gateaux-sur-commande/bavarois). */
const PREFIXE_SUR_COMMANDE = 'gateaux-sur-commande';

export interface FicheACreer {
  cle: string;
  nom: string;
  categorie: string;
  sousCategorie: string | null;
  regimePrix: 'A' | 'C';
  basePrix: 'piece' | 'personne';
  prixCentimes: number;
  minimum: number | null;
  estFavori: boolean;
}

function prixRequis(prix: number | null, nom: string): number {
  if (prix === null) throw new Error(`Prix absent pour « ${nom} » : la saisie doit être validée avant de créer la fiche.`);
  return prix;
}

export function ficheDuProduitSimple(s: SaisieProduitSimple): FicheACreer {
  return {
    cle: identifiantProduit(s.rayon, s.nom, ''),
    nom: s.nom,
    categorie: s.rayon,
    sousCategorie: null,
    regimePrix: 'A',
    basePrix: 'piece',
    prixCentimes: prixRequis(s.prixCentimes, s.nom),
    minimum: null,
    estFavori: s.enGrille,
  };
}

/** Tailles : sousCategorie « 6P », clé gateaux-et-tartes/<nom>/6p. Par personne : clé gateaux-sur-commande/<nom>. */
export function fichesDuGateau(s: SaisieGateau): {
  cleGateau: string;
  tailles: { parts: number; fiche: FicheACreer }[];
  surCommande: FicheACreer | null;
} {
  const tailles = s.tailles.map((t) => {
    const sousCategorie = `${t.parts}P`;
    return {
      parts: t.parts,
      fiche: {
        cle: identifiantProduit(RAYON_GATEAUX_COMPTOIR, s.nom, sousCategorie),
        nom: s.nom,
        categorie: RAYON_GATEAUX_COMPTOIR,
        sousCategorie,
        regimePrix: 'A' as const,
        basePrix: 'piece' as const,
        prixCentimes: prixRequis(t.prixCentimes, s.nom),
        minimum: null,
        estFavori: false,
      },
    };
  });
  const surCommande: FicheACreer | null = s.parPersonne === null ? null : {
    cle: identifiantProduit(PREFIXE_SUR_COMMANDE, s.nom, ''),
    nom: s.nom,
    categorie: RAYON_GATEAUX_SUR_COMMANDE,
    sousCategorie: null,
    regimePrix: 'C',
    basePrix: 'personne',
    prixCentimes: prixRequis(s.parPersonne.prixCentimes, s.nom),
    minimum: s.parPersonne.minimum,
    estFavori: false,
  };
  return { cleGateau: slug(s.nom), tailles, surCommande };
}

/** Ce que l'écran de commande et le serveur reçoivent. */
export interface GateauAjoute {
  cle: string;
  nom: string;
  actif: boolean;
  surCommande: string | null;
  tailles: { parts: number; comptoir: string; actif: boolean }[];
}

/** Liste du code + une tuile « comptoir » par gâteau actif sans prix par personne. */
export function raccourcisAvecAjoutes(ajoutes: readonly GateauAjoute[]): RaccourciGateau[] {
  const tuiles: RaccourciGateau[] = [];
  for (const g of ajoutes) {
    if (!g.actif || g.surCommande !== null) continue;
    const tailles = g.tailles
      .filter((t) => t.actif)
      .sort((a, b) => a.parts - b.parts)
      .map((t) => ({ parts: t.parts, comptoir: t.comptoir }));
    if (tailles.length === 0) continue;
    tuiles.push({ cle: `ajoute-${g.cle}`, libelle: g.nom, type: 'comptoir', tailles });
  }
  return [...RACCOURCIS_GATEAUX, ...tuiles];
}

/** Liste du code + une entrée par taille des gâteaux ajoutés avec prix par personne ; retirée si gâteau ou taille inactif. */
export function correspondancesAvecAjoutes(ajoutes: readonly GateauAjoute[]): CorrespondanceComptoir[] {
  const ajouts: CorrespondanceComptoir[] = [];
  for (const g of ajoutes) {
    if (g.surCommande === null) continue;
    for (const t of g.tailles) {
      const e: CorrespondanceComptoir = { surCommande: g.surCommande, parts: t.parts, comptoir: t.comptoir };
      if (!g.actif || !t.actif) e.retiree = true;
      ajouts.push(e);
    }
  }
  return [...CORRESPONDANCES_COMPTOIR, ...ajouts];
}

/**
 * Les gâteaux ajoutés tels qu'ils existaient À UNE DATE : une taille dont la fiche
 * du comptoir n'a pas de prix à cette date est retirée ; un gâteau dont la fiche
 * sur commande (prix par personne) n'a pas de prix à cette date est écarté en
 * entier (il n'existait pas encore). Même règle pour l'écran (fiches du catalogue
 * reçu à la date de prise) et le serveur (prix lus à la date de prise) : une
 * commande ancienne rouverte voit exactement la table que le serveur utilisera.
 */
export function ajoutesAuTarif(ajoutes: readonly GateauAjoute[], aUnPrix: (cleCatalogue: string) => boolean): GateauAjoute[] {
  const sortie: GateauAjoute[] = [];
  for (const g of ajoutes) {
    if (g.surCommande !== null && !aUnPrix(g.surCommande)) continue;
    sortie.push({ ...g, tailles: g.tailles.filter((t) => aUnPrix(t.comptoir)) });
  }
  return sortie;
}
