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
import { libelleCorrection, signaler } from '../../domaine/messages.ts';
import { sortieDe } from '../commande/sorties.ts';
import { RAYON_GATEAUX_COMPTOIR, RAYON_GATEAUX_SUR_COMMANDE } from '../../catalogue/produitsAjoutes.ts';
import { dateEnTexte } from '../../catalogue/normaliser.ts';
import { lendemain } from '../../domaine/changementPrix.ts';
import type { LignePrixTarif, ProduitAjouteVue } from '../../catalogue/produitsAjoutesBase.ts';
import type { GateauReglableVue, TailleReglableVue } from '../../catalogue/taillesBase.ts';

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
  /** Minimum retiré quand une taille fixe a été cochée (pour le dire à l'écran, jamais en silence). */
  minimumRetire?: string;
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

/**
 * Coche ou décoche une taille (une taille non proposée ne se coche pas ; une cochée se décoche toujours).
 * Cocher une taille alors qu'un minimum est saisi retire le minimum (R-ajout 3 : jamais tailles
 * fixes ET minimum) et le retient dans `minimumRetire` pour que l'écran le dise.
 */
export function basculerTaille(f: FormGateau, parts: number, standard: readonly number[]): FormGateau {
  if (f.tailles.some((t) => t.parts === parts)) {
    const tailles = f.tailles.filter((t) => t.parts !== parts);
    return tailles.length === 0 ? { ...f, tailles, minimumRetire: undefined } : { ...f, tailles };
  }
  if (!taillesOffertes(standard, f.parPersonne).includes(parts)) return f;
  const minimum = f.minimum.trim();
  const retrait = minimum === '' ? {} : { minimum: '', minimumRetire: minimum };
  return { ...f, ...retrait, tailles: trier([...f.tailles, { parts, prix: '' }]) };
}

/** Le champ « Minimum de parts » ne se propose que si aucune taille fixe n'est cochée (R-ajout 3). */
export function minimumPropose(f: FormGateau): boolean {
  return f.tailles.length === 0;
}

/** Phrase à montrer quand cocher une taille a retiré le minimum saisi ; null sinon. */
export function avisMinimumRetire(f: FormGateau): string | null {
  if (!f.minimumRetire || f.tailles.length === 0) return null;
  return `Minimum de ${f.minimumRetire} parts retiré : un gâteau avec des tailles fixes n’a pas de minimum.`;
}

/** « Ajouter un prix par personne » : champ minimum seulement pour un gâteau sans aucune taille fixe (même retirée). */
export function minimumProposeAuGateau(p: ProduitAjouteVue): boolean {
  return !p.prix.some((l) => l.parts !== null);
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
  if (code === 'ERR_MINIMUM_AVEC_TAILLES_FIXES') return { ...f, minimum: '' };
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

// ------------------------------------------------------------ Prénom du manager

/**
 * Prénom vide : refusé PAR L'ÉCRAN avant tout envoi (la route refuse aussi, inchangée).
 * Même refus que la route, sur le champ `par`, message du catalogue.
 */
export function refusPrenomVide(par: string): Echec | null {
  return par.trim() === '' ? signaler('ERR_CHAMP_OBLIGATOIRE', { champLibelle: 'prénom du manager' }, { champ: 'par' }) : null;
}

// ------------------------------------------------------------ Sortie d'un refus

/**
 * Libellé court du champ obligatoire, d'après le champ du refus (le libellé exact
 * du message ne voyage pas avec le refus) : jamais « Remplir « champ » ».
 */
const LIBELLES_CHAMP_OBLIGATOIRE: Readonly<Record<string, string>> = {
  par: 'prénom',
  nom: 'nom',
  rayon: 'rayon',
  tailles: 'taille',
  parts: 'taille',
  minimum: 'minimum',
};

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
    case 'ERR_MINIMUM_AVEC_TAILLES_FIXES':
      return libelleCorrection('ERR_MINIMUM_AVEC_TAILLES_FIXES', { minimum: 0 });
    case 'ERR_CHAMP_OBLIGATOIRE': {
      const libelle = e.champ === undefined ? undefined : LIBELLES_CHAMP_OBLIGATOIRE[e.champ];
      return libelle === undefined ? undefined : libelleCorrection('ERR_CHAMP_OBLIGATOIRE', { champLibelle: libelle });
    }
    default: {
      const s = sortieDe(e);
      return s.libelle ?? s.autre;
    }
  }
}

// ------------------------------------------------------------ Liste

function cleDeNom(nom: string): string {
  return nom.replace(/\s+/g, ' ').trim().toLowerCase();
}

/** Rayons où le produit a une fiche : un gâteau en a un par genre de prix (tailles fixes / par personne). */
function rayonsDuProduit(p: ProduitAjouteVue): string[] {
  if (p.type === 'simple') return [p.rayon];
  const r: string[] = [];
  if (p.prix.some((l) => l.parts !== null)) r.push(RAYON_GATEAUX_COMPTOIR);
  if (p.prix.some((l) => l.base === 'personne')) r.push(RAYON_GATEAUX_SUR_COMMANDE);
  return r;
}

/**
 * Produit AJOUTÉ portant ce nom DANS ce rayon (rayon tel que renvoyé, nom rogné,
 * casse ignorée). Zéro ou plusieurs correspondances : undefined, jamais de devinette.
 */
export function retrouverDoublon(liste: readonly ProduitAjouteVue[], rayon: unknown, nom: unknown): ProduitAjouteVue | undefined {
  if (typeof rayon !== 'string' || typeof nom !== 'string') return undefined;
  const cible = cleDeNom(nom);
  const trouves = liste.filter((p) => cleDeNom(p.nom) === cible && rayonsDuProduit(p).includes(rayon));
  return trouves.length === 1 ? trouves[0] : undefined;
}

export type SortieDoublon =
  | { genre: 'remettre'; produit: ProduitAjouteVue; libelle: string }
  | { genre: 'voir'; produit: ProduitAjouteVue; libelle: string }
  | { genre: 'nom'; libelle: string };

/**
 * Ce que le bouton d'un refus « existe déjà » peut FAIRE VRAIMENT : remettre en vente
 * un produit ajouté retiré, voir un produit ajouté en vente, sinon (produit du tarif
 * importé, ou doute) revenir au nom pour le changer.
 */
export function sortieDoublon(refus: Echec, liste: readonly ProduitAjouteVue[]): SortieDoublon {
  const v = typeof refus.valeurProposee === 'object' && refus.valeurProposee !== null ? (refus.valeurProposee as { rayon?: unknown; nom?: unknown }) : {};
  const p = retrouverDoublon(liste, v.rayon, v.nom);
  if (p && !p.actif) return { genre: 'remettre', produit: p, libelle: libelleCorrection('ERR_PRODUIT_DEJA_AU_TARIF', { nom: '', archive: true }) ?? 'Le remettre en vente' };
  if (p) return { genre: 'voir', produit: p, libelle: libelleCorrection('ERR_PRODUIT_DEJA_AU_TARIF', { nom: '', archive: false }) ?? 'Voir ce produit' };
  return { genre: 'nom', libelle: 'Changer le nom' };
}

// ------------------------------------------------------------ Gérer ensuite

type LignePrix = ProduitAjouteVue['prix'][number];

/** Actions proposées sur une ligne de prix d'un produit ajouté (d'après les champs structurés, jamais les libellés). */
export function actionsLigne(p: ProduitAjouteVue, l: LignePrix): { changerPrix: boolean; retirerTaille: boolean; remettreTaille: boolean } {
  const taille = p.type === 'gateau' && p.actif && l.parts !== null;
  return { changerPrix: true, retirerTaille: taille && l.actif, remettreTaille: taille && !l.actif };
}

/** Actions proposées sur le produit lui-même. */
export function actionsProduit(p: ProduitAjouteVue): { ajouterTaille: boolean; ajouterParPersonne: boolean; corrigerNom: boolean; retirer: boolean; remettre: boolean } {
  const gateauActif = p.type === 'gateau' && p.actif;
  return {
    ajouterTaille: gateauActif,
    ajouterParPersonne: gateauActif && !p.prix.some((l) => l.base === 'personne'),
    corrigerNom: true,
    retirer: p.actif,
    remettre: !p.actif,
  };
}

export function corpsPrix(cleCatalogue: string, prix: string, par: string) {
  return { action: 'prix' as const, cleCatalogue, prix, par };
}

export function corpsBasculerProduit(p: ProduitAjouteVue, retirer: boolean) {
  return { action: retirer ? ('retirer' as const) : ('remettre' as const), cle: p.cle, type: p.type };
}

/** `parts` null (aucune taille choisie) part vide : la route le refuse en clair. */
export function corpsAjouterTaille(p: ProduitAjouteVue, parts: number | null, prix: string, par: string) {
  return { action: 'ajouterTaille' as const, cle: p.cle, parts: parts === null ? '' : parts, prix, par };
}

/** Vrai si `parts` est la SEULE taille fixe encore en vente du gâteau (la retirer arrêterait le gâteau). */
export function derniereTailleActive(p: ProduitAjouteVue, parts: number): boolean {
  if (p.type !== 'gateau') return false;
  const actives = p.prix.filter((l) => l.parts !== null && l.actif);
  return actives.length === 1 && actives[0].parts === parts;
}

/**
 * Refus « taille fixe trop grande » quand cette taille est la DERNIÈRE en vente :
 * la retirer est impossible (le gâteau resterait sans taille). Phrase qui dit le
 * détour, à montrer avec le refus ; null dans tout autre cas.
 */
export function consigneTailleTropGrande(e: Echec, p: ProduitAjouteVue): string | null {
  if (e.code !== 'ERR_TAILLE_FIXE_TROP_GRANDE' || typeof e.valeurProposee !== 'number') return null;
  if (!derniereTailleActive(p, e.valeurProposee)) return null;
  return `Ajoutez d’abord une taille de ${TAILLE_FIXE_MAX_AVEC_PAR_PERSONNE} parts ou moins, puis retirez celle de ${e.valeurProposee} parts.`;
}

export function corpsRenommer(p: ProduitAjouteVue, nom: string) {
  return { action: 'renommer' as const, cle: p.cle, type: p.type, nom };
}

export function corpsBasculerTaille(p: ProduitAjouteVue, parts: number, retirer: boolean) {
  return { action: retirer ? ('retirerTaille' as const) : ('remettreTaille' as const), cle: p.cle, parts };
}

export function corpsParPersonne(p: ProduitAjouteVue, prix: string, minimum: string, par: string) {
  return { action: 'parPersonne' as const, cle: p.cle, prix, minimum: minimum.trim() === '' ? null : minimum.trim(), par };
}

// ------------------------------------------------------------ Prix du tarif (R81)

/** Minuscules, sans accents, espaces resserrés : « Éclair » et « eclair » se trouvent. */
function cleRecherche(texte: string): string {
  return texte.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Produits dont le nom OU le rayon contient la recherche, casse et accents ignorés ; [] sous 2 caractères. */
export function filtrerPrixTarif(produits: readonly LignePrixTarif[], recherche: string): LignePrixTarif[] {
  const cible = cleRecherche(recherche);
  if (cible.length < 2) return [];
  return produits.filter((p) => cleRecherche(p.nom).includes(cible) || cleRecherche(p.rayon).includes(cible));
}

const LIBELLE_BASE: Readonly<Record<LignePrixTarif['basePrix'], string>> = {
  piece: 'la pièce',
  kg: 'le kilo',
  personne: 'par personne',
  forfait: 'forfait',
};

/**
 * « la pièce » · « le kilo » · « par personne » · « forfait », suivi de « , à partir de »
 * pour un prix plancher (LOI 6), quelle que soit la base (« la pièce, à partir de »).
 * D'après la base du prix et le drapeau plancher renvoyés par la route, jamais le nom.
 */
export function libelleDuPrix(ligne: Pick<LignePrixTarif, 'basePrix' | 'plancher'>): string {
  const base = LIBELLE_BASE[ligne.basePrix];
  return ligne.plancher ? `${base}, à partir de` : base;
}

/**
 * Quand vaut le prochain prix d'une ligne : « Demain » seulement si sa version commence
 * le lendemain de `aujourdhui` (date du magasin, donnée par l'écran), sinon
 * « À partir du JJ/MM/AAAA ». null : aucune version prévue.
 */
export function quandProchainPrix(prochainPrixLe: string | null, aujourdhui: string): string | null {
  if (prochainPrixLe === null) return null;
  return prochainPrixLe === lendemain(aujourdhui) ? 'Demain' : `À partir du ${dateEnTexte(prochainPrixLe)}`;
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
  // Avec des tailles fixes, TOUTE autre taille (au-dessus comme entre elles) se vend par personne.
  l.push(`${f.tailles.length > 0 ? 'Les autres tailles' : 'Au-dessus'} : ${prixLu(f.prixPar)} / personne`);
  l.push(f.minimum.trim() === '' ? 'Sans minimum de parts' : `Minimum : ${f.minimum.trim()} parts`);
  return l;
}

// ------------------------------------------------------------ Ce qui manque

function prixLisible(texte: string): boolean {
  const r = lireMontant(texte);
  return r.ok && r.donnees > 0;
}

/** Ce qui manque avant d'enregistrer un produit simple (vide = complet). */
export function manquantsSimple(f: FormSimple): string[] {
  const m: string[] = [];
  if (f.nom.trim() === '') m.push('Le nom');
  if (f.rayon === null) m.push('Le rayon');
  if (!prixLisible(f.prix)) m.push('Le prix');
  return m;
}

/** Ce qui manque avant d'enregistrer un gâteau (vide = complet). */
export function manquantsGateau(f: FormGateau): string[] {
  const m: string[] = [];
  if (f.nom.trim() === '') m.push('Le nom');
  if (f.tailles.length === 0 && !f.parPersonne) m.push('Une taille, ou le prix par personne');
  for (const t of f.tailles) if (!prixLisible(t.prix)) m.push(`Le prix des ${t.parts} parts`);
  if (f.parPersonne && !prixLisible(f.prixPar)) m.push('Le prix par personne');
  return m;
}

// ------------------------------------------------------------ Tailles des gâteaux (R87)

/** Gâteaux dont le libellé contient la recherche (casse et accents ignorés) ; recherche vide : tous, la liste est courte. */
export function filtrerGateaux(gateaux: readonly GateauReglableVue[], recherche: string): GateauReglableVue[] {
  const cible = cleRecherche(recherche);
  if (cible === '') return [...gateaux];
  return gateaux.filter((g) => cleRecherche(g.libelle).includes(cible));
}

/** Ce que dit une case : « 4P fermée » ou « 6P ✓ » (la case à seuil de la Crème fraîche s'écrit « 4 »). */
export function texteCaseTaille(t: TailleReglableVue): string {
  const nom = t.partsMin !== null ? `${t.parts}` : `${t.parts}P`;
  return t.fermee ? `${nom} fermée` : `${nom} ✓`;
}

/** Phrase de la fenêtre qui remplace le prix du tarif quand la case n'en a pas (seuil, prix par personne). */
export function texteSansPrixDuTarif(t: TailleReglableVue): string {
  return `${t.parts} parts se vendent au prix par personne : il n'y a pas de prix du tarif pour cette taille.`;
}

/** Question de la fenêtre pour une action donnée (fermer / rouvrir), figée à l'ouverture. */
export function questionAction(fermer: boolean): string {
  return fermer ? 'Fermer cette taille ?' : 'Rouvrir cette taille ?';
}

/** Question de la fenêtre, d'après l'état actuel de la taille. */
export function questionTaille(t: TailleReglableVue): string {
  return questionAction(!t.fermee);
}

/** Confirmation affichée après le changement (premier plan, quelques secondes). */
export function noteTailleChangee(libelle: string, fermee: boolean): string {
  return `${libelle} : ${fermee ? 'taille fermée' : 'taille rouverte'}. Valable tout de suite.`;
}

/**
 * UNE seule source du texte « le changement vaut tout de suite… » (écran des tailles et
 * fenêtre de confirmation) : il ne s'écrit nulle part ailleurs.
 */
export const TEXTE_EFFET_TAILLE =
  'Le changement vaut tout de suite. Les tablettes le prennent à la prochaine ouverture du formulaire de commande.';

// ------------------------------------------------------------ Ouverture depuis l'assistant

/** Ce que dit le message posé par-dessus la page quand une fiche de l'assistant ne peut pas ouvrir sa fenêtre. */
export type RefusOuverture = { titre: string; message: string; bouton: string };

/** La taille de la fiche n'existe plus (ou ne se règle pas) : le toucher dit quoi faire, il ne reste jamais muet. */
export function refusTailleIntrouvable(): RefusOuverture {
  return {
    titre: 'Cette taille n’est pas dans la liste',
    message: 'La taille proposée par l’assistant ne se règle pas ou n’existe plus. Cherchez le gâteau dans la liste et touchez sa taille.',
    bouton: 'Chercher le gâteau',
  };
}

/** La fiche de l'assistant n'a pas pu être reprise (page rechargée, mémoire de session vidée) : on le dit, avec la sortie. */
export function refusFicheIllisible(): RefusOuverture {
  return {
    titre: 'La fiche de l’assistant n’est plus là',
    message: 'La fiche n’a pas pu être reprise (page rechargée, ou mémoire de la tablette vidée). Revenez à l’assistant et touchez de nouveau le bouton de la fiche, ou faites le réglage ici.',
    bouton: 'Fermer',
  };
}

/** Le produit de la fiche n'est plus au tarif (retiré, ou clé périmée) : on le dit, et on renvoie à la recherche. */
export function refusProduitIntrouvable(): RefusOuverture {
  return {
    titre: 'Ce produit n’est pas dans la liste',
    message: 'Le produit de la fiche n’est plus au tarif en vigueur, ou n’existe plus. Cherchez-le par son nom, puis touchez-le pour changer son prix.',
    bouton: 'Chercher le produit',
  };
}

/** Le produit de la fiche n'est pas dans la liste des produits AJOUTÉS (importé du tarif, ou clé périmée). */
export function refusProduitAjouteIntrouvable(): RefusOuverture {
  return {
    titre: 'Ce produit n’est pas dans la liste',
    message: 'Le produit de la fiche n’est pas dans « Produits ajoutés par le manager » (un produit du tarif importé ne se renomme ni ne se retire ici). Cherchez-le dans la liste.',
    bouton: 'Voir la liste',
  };
}

/** La fiche demande un état que la taille a déjà (changé entre-temps, ou par un autre manager) : rien à faire. */
export function refusTailleDejaDansCetEtat(libelle: string, fermee: boolean): RefusOuverture {
  return {
    titre: `${libelle} : rien à changer`,
    message: `${libelle} est déjà ${fermee ? 'fermée' : 'ouverte'}. Rien à changer.`,
    bouton: 'Fermer',
  };
}

/**
 * La taille de la fiche existe-t-elle, et son état est-il encore à changer ? Décide AVANT d'ouvrir la
 * fenêtre : l'action de la fenêtre est celle de la fiche, jamais celle déduite de l'état d'après.
 */
export function verdictTaille(gateaux: readonly GateauReglableVue[], cle: string, fermer: boolean): { ok: true } | ({ ok: false } & RefusOuverture) {
  const taille = gateaux.flatMap((g) => g.tailles).find((t) => t.cle === cle);
  if (!taille) return { ok: false, ...refusTailleIntrouvable() };
  if (taille.fermee === fermer) return { ok: false, ...refusTailleDejaDansCetEtat(taille.libelle, fermer) };
  return { ok: true };
}

/**
 * Action de la fiche sur un produit AJOUTÉ (retirer, remettre, taille retirée ou remise) : encore à faire ?
 * Sinon le message qui dit pourquoi rien ne s'ouvre. `parts` : la taille visée (actions sur une taille).
 */
export function verdictActionProduit(
  p: ProduitAjouteVue,
  action: 'renommer' | 'retirer' | 'remettre' | 'fermer_taille' | 'ouvrir_taille',
  parts: number | null,
): { ok: true } | ({ ok: false } & RefusOuverture) {
  const refus = (message: string): { ok: false } & RefusOuverture => ({ ok: false, titre: `${p.nom} : rien à changer`, message, bouton: 'Fermer' });
  if (action === 'renommer') return { ok: true };
  if (action === 'retirer') return p.actif ? { ok: true } : refus(`« ${p.nom} » est déjà retiré de la vente. Rien à changer.`);
  if (action === 'remettre') return p.actif ? refus(`« ${p.nom} » est déjà en vente. Rien à changer.`) : { ok: true };
  const ligne = p.prix.find((l) => l.parts !== null && l.parts === parts);
  if (!ligne) return refus(`« ${p.nom} » n’a pas de taille de ${parts ?? '?'} parts. Choisissez-la dans la liste ci-dessous.`);
  if (!p.actif) return refus(`« ${p.nom} » est retiré de la vente : remettez d’abord le produit.`);
  if (action === 'fermer_taille') return ligne.actif ? { ok: true } : refus(`La taille de ${parts} parts de « ${p.nom} » est déjà retirée. Rien à changer.`);
  return ligne.actif ? refus(`La taille de ${parts} parts de « ${p.nom} » est déjà en vente. Rien à changer.`) : { ok: true };
}

/** Sous un nom proposé par l'assistant, dans la fenêtre : donnée à vérifier, jamais une phrase de l'application. */
export const TEXTE_NOM_A_CONFIRMER = 'Nom proposé par l’assistant — à confirmer : vérifiez-le, puis signez de votre prénom.';

/** Sous un prix proposé par l'assistant, dans la fenêtre : il n'est pas encore le prix du manager. */
export const TEXTE_PRIX_A_CONFIRMER = 'Prix proposé par l’assistant — à confirmer : vérifiez-le, puis signez de votre prénom.';

// ------------------------------------------------------------ Prix proposé par l'assistant : relecture avant d'enregistrer

/** Prix tapé comparable : le montant en centimes (« 1,6 » = « 1,60 »), sinon le texte rogné. Jamais de flottant. */
export function prixNormalise(texte: string): string {
  const r = lireMontant(texte);
  return r.ok ? `c${r.donnees}` : texte.trim();
}

export const TEXTE_CONFIRMER_PRIX = 'Confirmer ce prix';
export const TEXTE_PRIX_NON_CONFIRME = 'Confirmez le prix proposé, ou tapez le vôtre.';

/**
 * Le bouton d'enregistrement d'une fenêtre de PRIX est-il actif ? Hors assistant (`depart` absent) : oui,
 * rien ne change. Prix venu de l'assistant : seulement si le manager l'a confirmé (« Confirmer ce prix »)
 * ou en a tapé un autre ; sinon inactif, avec la raison à côté du bouton.
 */
export function prixPretAEnregistrer(depart: string | undefined, prix: string, confirme: boolean): { pret: boolean; pourquoi: string | null } {
  if (depart === undefined || confirme || prixNormalise(prix) !== prixNormalise(depart)) return { pret: true, pourquoi: null };
  return { pret: false, pourquoi: TEXTE_PRIX_NON_CONFIRME };
}
