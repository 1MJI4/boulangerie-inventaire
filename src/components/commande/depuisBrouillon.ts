// src/components/commande/depuisBrouillon.ts
//
// « Modifier un brouillon » (propriétaire, 13/12/2026) : la saisie gardée dans le
// brouillon (`BrouillonCommande.corps.saisie`, celle que le serveur rejoue à
// « Paiement reçu ») redevient l'état du formulaire. Propriétaire : `commandes-traiteur`.
// Fonctions pures, testées par `node --test`.
//
//  - Aucune règle ici : c'est l'inverse de `versLigneSaisie` (modele.ts) ; le formulaire
//    puis le serveur rejouent ensuite tous leurs contrôles, comme à la création.
//  - Rien n'est deviné : un champ absent ou illisible revient VIDE (la question est
//    reposée par le formulaire), jamais rempli d'une valeur supposée.
//  - La saisie vient de la base (JSON) : chaque champ est relu avec son type.
//
// Imports relatifs avec extension : module exécuté tel quel par `node --test`.

import type { Deverrouillage } from '../../domaine/types.ts';
import { estForme } from '../../domaine/formes.ts';
import { estPosteLibre } from '../../domaine/postes.ts';
import { estDateISO } from '../../domaine/calendrier.ts';
import { ligneVide, SUPPLEMENT_ECRITURE, SUPPLEMENT_PHOTO, type LigneEcran } from './modele.ts';

/** Ce que le formulaire reprend d'un brouillon (le reste — origine WhatsApp, acompte symbolique — est fixe). */
export type EcranBrouillon = {
  client: string;
  telephone: string;
  dateRetrait: string | null;
  heureRetrait: string;
  modePaiement: 'especes' | 'virement';
  lignes: LigneEcran[];
  totalConvenu: number | null;
  remise: Deverrouillage | null;
  accordSansAcompte: Deverrouillage | null;
  photoWhatsapp: boolean;
  depotsPhotos: number[];
  demandeInhabituelle: boolean;
  zoneDessin: boolean;
  remarques: string;
};

function estObjet(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function texte(v: unknown): string {
  return typeof v === 'string' ? v : '';
}

function texteOuNull(v: unknown): string | null {
  return typeof v === 'string' && v.trim() !== '' ? v : null;
}

function entier(v: unknown): number | null {
  return typeof v === 'number' && Number.isSafeInteger(v) ? v : null;
}

function textes(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
}

function accord(v: unknown): Deverrouillage | null {
  return estObjet(v) && typeof v.par === 'string' && typeof v.le === 'string' ? { par: v.par, le: v.le } : null;
}

/** Une ligne de la saisie gardée → une ligne de l'écran. `null` si ce n'est pas une ligne lisible. */
function ligneDepuisSaisie(v: unknown, ecritures: boolean, photos: boolean): LigneEcran | null {
  if (!estObjet(v)) return null;
  const produitId = texteOuNull(v.produitId);
  const quantite = entier(v.quantite);
  const base = ligneVide(null);
  const commun: LigneEcran = {
    ...base,
    produitId,
    // 0 = « pas encore saisie » dans la saisie du domaine (voir `versLigneSaisie`).
    quantite: quantite !== null && quantite > 0 ? quantite : null,
    // Prix vu à la création (régime C ou ligne libre) : relu tel quel ; A / B : le formulaire relit le tarif.
    prixUnitaireCentimes: entier(v.prixUnitaireCentimes),
    nbSymboles: entier(v.nbSymboles),
    formes: texte(v.formes),
    formesLibres: v.formesLibres === true,
    gouts: textes(v.gouts),
    decorations: textes(v.decorations),
    nbObjets: entier(v.nbObjets),
    precision: texte(v.precision),
    deverrouillage: accord(v.deverrouillage),
    deverrouillageTaille: accord(v.deverrouillageTaille),
    deverrouillageGout: accord(v.deverrouillageGout),
    origineSurCommande: texteOuNull(v.origineSurCommande),
    forme: estForme(v.forme) ? v.forme : null,
    photoModele: texteOuNull(v.photoModele),
    texteGateau: texte(v.texteGateau),
    sansEcriture: v.sansEcriture === true,
    photoImprimee: v.photoImprimee === true,
    // Supplément Écriture / Photo d'un gâteau qui en porte : automatique, il suit les gâteaux
    // (même lecture que pour une commande rouverte, `lignesDepuisCommande`).
    supplementAuto: (produitId === SUPPLEMENT_ECRITURE && ecritures) || (produitId === SUPPLEMENT_PHOTO && photos),
  };
  if (produitId !== null) return commun;
  return {
    ...commun,
    libelleLibre: texte(v.libelle),
    // Réponses du vendeur, relues telles quelles ; absentes : la question est reposée.
    gateauLibre: typeof v.gateauLibre === 'boolean' ? v.gateauLibre : null,
    postesLibres: Array.isArray(v.postesLibres) ? v.postesLibres.filter(estPosteLibre) : [],
    uniteLibre: texteOuNull(v.uniteLibre),
  };
}

/**
 * Saisie gardée dans un brouillon → état du formulaire. `null` si la saisie est illisible
 * (pas d'objet, pas de liste de lignes, une ligne qui n'en est pas une) : l'écran le dit
 * au lieu d'ouvrir un formulaire à moitié rempli.
 */
export function ecranDepuisSaisie(saisie: unknown): EcranBrouillon | null {
  if (!estObjet(saisie) || !Array.isArray(saisie.lignes)) return null;
  const brutes: unknown[] = saisie.lignes;
  const ecritures = brutes.some((l) => estObjet(l) && l.sansEcriture !== true && texteOuNull(l.texteGateau) !== null);
  const photos = brutes.some((l) => estObjet(l) && l.photoImprimee === true);
  const lignes: LigneEcran[] = [];
  for (const brute of brutes) {
    const l = ligneDepuisSaisie(brute, ecritures, photos);
    if (l === null) return null;
    lignes.push(l);
  }
  const date = texte(saisie.dateRetrait).slice(0, 10);
  return {
    client: texte(saisie.client),
    telephone: texte(saisie.telephone),
    dateRetrait: estDateISO(date) ? date : null,
    heureRetrait: texte(saisie.heureRetrait),
    modePaiement: saisie.modePaiement === 'especes' ? 'especes' : 'virement',
    lignes,
    totalConvenu: entier(saisie.totalConvenuCentimes),
    remise: accord(saisie.remise),
    accordSansAcompte: accord(saisie.accordSansAcompte),
    photoWhatsapp: saisie.photoWhatsapp === true,
    depotsPhotos: Array.isArray(saisie.depotsPhotos)
      ? saisie.depotsPhotos.filter((n): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n > 0)
      : [],
    demandeInhabituelle: saisie.demandeInhabituelle === true,
    zoneDessin: saisie.zoneDessin === true,
    remarques: texte(saisie.remarques),
  };
}

// ---------------------------------------------------------------------------
// Après la modification : ce que la liste doit dire au manager
// ---------------------------------------------------------------------------

/** Mémoire de SESSION : posée par le formulaire après une modification, lue une fois par la liste. */
export const CLE_BROUILLON_MODIFIE = 'boulangerie:brouillon:modifie';

/**
 * Seulement de quoi retrouver le brouillon et dire si le total a changé. Le nouveau total, le
 * message et le lien WhatsApp ne sont JAMAIS gardés ici : la liste les relit sur le serveur.
 */
export type NoteBrouillonModifie = { id: number; totalModifie: boolean; ancienTotalCentimes: number };

export function ecrireNoteBrouillonModifie(n: NoteBrouillonModifie): string {
  return JSON.stringify({ id: n.id, totalModifie: n.totalModifie, ancienTotalCentimes: n.ancienTotalCentimes });
}

/** Note illisible ou mal formée → null (la liste s'ouvre sans fenêtre). */
export function lireNoteBrouillonModifie(brut: string | null): NoteBrouillonModifie | null {
  if (brut === null) return null;
  let v: unknown;
  try {
    v = JSON.parse(brut);
  } catch {
    return null;
  }
  if (!estObjet(v)) return null;
  const id = entier(v.id);
  const ancien = entier(v.ancienTotalCentimes);
  if (id === null || id <= 0 || ancien === null || ancien < 0 || typeof v.totalModifie !== 'boolean') return null;
  return { id, totalModifie: v.totalModifie, ancienTotalCentimes: ancien };
}
