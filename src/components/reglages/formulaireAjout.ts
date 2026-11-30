// src/components/reglages/formulaireAjout.ts
//
// Logique PURE du formulaire « Produits » des réglages : état de saisie → corps
// des requêtes, tailles proposées, sortie d'un refus, lignes du récapitulatif.
// Aucune règle métier ici (le domaine et le serveur décident) : seulement ce
// qui rend la saisie possible au doigt. Les prix restent des CHAÎNES telles que
// tapées (le serveur les lit) ; l'affichage passe par `formaterEuros`.
//
// Imports relatifs avec extension : module exécuté tel quel par `node --test`.

import type { Echec } from '../../domaine/resultat.ts';
import { formaterEuros, lireMontant } from '../../domaine/argent.ts';
import { TAILLE_FIXE_MAX_AVEC_PAR_PERSONNE } from '../../domaine/ajoutProduit.ts';
import { libelleCorrection } from '../../domaine/messages.ts';
import { sortieDe } from '../commande/sorties.ts';

export type FormSimple = { nom: string; rayon: string | null; prix: string; enGrille: boolean };
export type TailleSaisie = { parts: number; prix: string };
export type FormGateau = {
  nom: string;
  tailles: TailleSaisie[];
  /** « Au-dessus, prix par personne ? » Oui. */
  parPersonne: boolean;
  prixPar: string;
  /** Minimum de parts, facultatif (chaîne de chiffres, vide = aucun). */
  minimum: string;
};

export const formulaireSimpleVide = (): FormSimple => ({ nom: '', rayon: null, prix: '', enGrille: false });
export const formulaireGateauVide = (): FormGateau => ({ nom: '', tailles: [], parPersonne: false, prixPar: '', minimum: '' });

// ------------------------------------------------------------ Corps des requêtes

export function corpsSimple(f: FormSimple, par: string) {
  return { type: 'simple' as const, nom: f.nom, rayon: f.rayon ?? '', prix: f.prix, enGrille: f.enGrille, par };
}

export function corpsGateau(f: FormGateau, par: string) {
  return {
    type: 'gateau' as const,
    nom: f.nom,
    tailles: f.tailles.map((t) => ({ parts: t.parts, prix: t.prix })),
    parPersonne: f.parPersonne ? { prix: f.prixPar, minimum: f.minimum.trim() === '' ? null : f.minimum.trim() } : null,
    par,
  };
}

// ------------------------------------------------------------ Tailles

/** Tailles proposées en boutons : avec un prix par personne, pas de taille fixe au-dessus de la limite (R60). */
export function taillesOffertes(standard: readonly number[], parPersonne: boolean): number[] {
  return standard.filter((t) => !parPersonne || t <= TAILLE_FIXE_MAX_AVEC_PAR_PERSONNE);
}

function trier(tailles: TailleSaisie[]): TailleSaisie[] {
  return [...tailles].sort((a, b) => a.parts - b.parts);
}

/** Coche ou décoche une taille (une taille non proposée ne se coche pas ; une cochée se décoche toujours). */
export function basculerTaille(f: FormGateau, parts: number, standard: readonly number[]): FormGateau {
  if (f.tailles.some((t) => t.parts === parts)) return { ...f, tailles: f.tailles.filter((t) => t.parts !== parts) };
  if (!taillesOffertes(standard, f.parPersonne).includes(parts)) return f;
  return { ...f, tailles: trier([...f.tailles, { parts, prix: '' }]) };
}

export function fixerPrixTaille(f: FormGateau, parts: number, prix: string): FormGateau {
  return { ...f, tailles: f.tailles.map((t) => (t.parts === parts ? { ...t, prix } : t)) };
}

/** « Prix par personne » Oui / Non : à Oui, les tailles trop grandes sont décochées. */
export function fixerParPersonne(f: FormGateau, oui: boolean): FormGateau {
  return {
    ...f,
    parPersonne: oui,
    tailles: oui ? f.tailles.filter((t) => t.parts <= TAILLE_FIXE_MAX_AVEC_PAR_PERSONNE) : f.tailles,
  };
}

/**
 * Applique en un geste la proposition d'un refus au formulaire. null : rien à
 * corriger dans le formulaire.
 */
export function appliquerProposition(f: FormGateau, code: string, valeurProposee: unknown, standard: readonly number[]): FormGateau | null {
  if (typeof valeurProposee !== 'number') return null;
  if (code === 'ERR_TAILLE_FIXE_TROP_GRANDE' || code === 'ERR_TAILLE_EN_DOUBLE') {
    return f.tailles.some((t) => t.parts === valeurProposee) ? { ...f, tailles: f.tailles.filter((t) => t.parts !== valeurProposee) } : null;
  }
  if (code === 'ERR_TAILLE_AJOUT_NON_STANDARD') {
    const refusee = f.tailles.find((t) => !standard.includes(t.parts));
    if (!refusee) return null;
    const autres = f.tailles.filter((t) => t !== refusee);
    return { ...f, tailles: trier(autres.some((t) => t.parts === valeurProposee) ? autres : [...autres, { parts: valeurProposee, prix: refusee.prix }]) };
  }
  return null;
}

// ------------------------------------------------------------ Sortie d'un refus

/** Libellé du bouton de sortie d'un refus (texte du catalogue des messages), ou undefined. */
export function libelleSortie(e: Echec): string | undefined {
  const v = e.valeurProposee;
  switch (e.code) {
    case 'ERR_PRODUIT_DEJA_AU_TARIF': {
      const archive = typeof v === 'object' && v !== null && (v as { action?: unknown }).action === 'remettre';
      return libelleCorrection('ERR_PRODUIT_DEJA_AU_TARIF', { nom: '', archive });
    }
    case 'ERR_TAILLE_FIXE_TROP_GRANDE':
      return typeof v === 'number' ? libelleCorrection('ERR_TAILLE_FIXE_TROP_GRANDE', { parts: v, maximum: TAILLE_FIXE_MAX_AVEC_PAR_PERSONNE }) : undefined;
    case 'ERR_TAILLE_AJOUT_NON_STANDARD':
      return typeof v === 'number' ? libelleCorrection('ERR_TAILLE_AJOUT_NON_STANDARD', { parts: 0, inferieure: null, superieure: v }) : undefined;
    case 'ERR_TAILLE_EN_DOUBLE':
      return typeof v === 'number' ? libelleCorrection('ERR_TAILLE_EN_DOUBLE', { parts: v }) : undefined;
    case 'ERR_DERNIERE_TAILLE':
      return libelleCorrection('ERR_DERNIERE_TAILLE', { nom: '' });
    case 'ERR_PRIX_INVALIDE':
      return libelleCorrection('ERR_PRIX_INVALIDE', {});
    default: {
      const s = sortieDe(e);
      return s.libelle ?? s.autre;
    }
  }
}

// ------------------------------------------------------------ Liste

function cleDeNom(nom: string): string {
  return nom
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** Produit de la liste portant ce nom (casse, accents et espaces ignorés). */
export function retrouverProduit<T extends { nom: string }>(liste: readonly T[], nom: string): T | undefined {
  const cible = cleDeNom(nom);
  return liste.find((p) => cleDeNom(p.nom) === cible);
}

// ------------------------------------------------------------ Récapitulatif

/** Prix tapé lisible, formaté par `formaterEuros` ; sinon « à saisir ». */
function prixLu(texte: string): string {
  const r = lireMontant(texte);
  return r.ok && r.donnees > 0 ? formaterEuros(r.donnees) : 'à saisir';
}

export function lignesRecapSimple(f: FormSimple): string[] {
  return [
    f.nom.trim(),
    `Rayon : ${f.rayon ?? 'à choisir'}`,
    `Prix : ${prixLu(f.prix)}`,
    f.enGrille ? 'Dans la grille de départ' : 'Pas dans la grille de départ',
  ];
}

export function lignesRecapGateau(f: FormGateau): string[] {
  const l: string[] = [f.nom.trim()];
  for (const t of f.tailles) l.push(`${t.parts} parts : ${prixLu(t.prix)}`);
  if (!f.parPersonne) {
    if (f.tailles.length > 0) l.push('Rien au-dessus');
    return l;
  }
  l.push(`Au-dessus : ${prixLu(f.prixPar)} / personne`);
  l.push(f.minimum.trim() === '' ? 'Sans minimum de parts' : `Minimum : ${f.minimum.trim()} parts`);
  return l;
}
