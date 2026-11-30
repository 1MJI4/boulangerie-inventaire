// src/domaine/ajoutProduit.ts
//
// Règles de SAISIE quand le manager ajoute un produit au tarif (produit simple
// ou gâteau). Propriétaires : `regles-metier` (règles) et `gestion-erreurs`
// (messages, src/domaine/messages.ts). Fonctions pures : l'état du catalogue
// (rayons, tailles standard, noms déjà pris) arrive par `ContexteAjout`, jamais
// lu ici ; aucun nom de rayon n'est écrit dans ce fichier.
//
// Niveau de toutes ces règles : BLOQUANT, à la saisie. Chaque refus porte sa
// sortie en un geste (`valeurProposee` + bouton du catalogue de messages).
// Premier refus rencontré renvoyé, dans l'ordre : nom, rayon, tailles, prix, doublon.
//
// Ne sont PAS interdits : un nom à casse ou accents libres (LOI 5, rien n'est
// corrigé : seuls les espaces en trop sont retirés) ; un gâteau avec tailles
// fixes ET prix par personne SANS minimum (tailles jusqu'à 8 parts, R60) ; un par
// personne sans minimum ; un produit simple « en grille » (le drapeau est transmis
// tel quel). Interdit : tailles fixes ET minimum de parts (R-ajout 3).

import type { Echec, Resultat } from './resultat.ts';
import { succes } from './resultat.ts';
import { signaler } from './messages.ts';
import { taillesProches } from './minimums.ts';

/** Plus grande taille fixe permise quand il y a un prix par personne (R60). */
export const TAILLE_FIXE_MAX_AVEC_PAR_PERSONNE = 8;

/** Longueur maximale d'un nom de produit ajouté, espaces de bord retirés (tient sur les bons et les tuiles). */
export const LONGUEUR_MAX_NOM = 60;

/**
 * Plus grand montant en centimes que la colonne entière de la base peut garder
 * (INTEGER signé 32 bits). Limite de STOCKAGE, pas un prix du métier : au-delà,
 * la base refuserait l'écriture avec une erreur technique ; ici, refus typé.
 */
export const PRIX_MAX_CENTIMES = 2 ** 31 - 1; // invariant-ok: limite de stockage de la colonne entière, pas un prix

export interface ContexteAjout {
  /** Rayons du catalogue où un produit simple peut entrer (jamais « Favoris »). */
  rayons: readonly string[];
  taillesStandard: readonly number[];
  /** Rayon des gâteaux du comptoir (tailles fixes), fourni par l'appelant. */
  readonly rayonGateauxComptoir: string;
  /** Rayon des gâteaux sur commande (prix par personne), fourni par l'appelant. */
  readonly rayonGateauxSurCommande: string;
  /** État d'un nom dans un rayon, casse / accents / espaces ignorés. */
  doublon(rayon: string, nom: string, sousCategorie: string | null): 'actif' | 'archive' | null;
  /**
   * Nom ACTUEL du produit qui tient déjà ce nom (ou sa clé) quand il diffère du
   * nom saisi — produit renommé depuis — pour que le refus le nomme tel qu'il
   * s'appelle maintenant ; null sinon. Facultatif : absent = nom saisi.
   */
  nomActuel?(rayon: string, nom: string, sousCategorie: string | null): string | null;
  /** true si le nom donne un identifiant non vide. */
  nomUtilisable(nom: string): boolean;
}

export interface SaisieProduitSimple {
  nom: string;
  rayon: string;
  prixCentimes: number | null;
  enGrille: boolean;
}

export interface SaisieGateau {
  nom: string;
  tailles: readonly { parts: number; prixCentimes: number | null }[];
  parPersonne: { prixCentimes: number | null; minimum: number | null } | null;
}

/** Nom rogné : espaces de bord retirés, espaces multiples ramenés à un. Rien d'autre. */
function nettoyerNom(nom: string): string {
  return nom.replace(/\s+/g, ' ').trim();
}

/** Prix valide : entier > 0, en centimes, que la base peut garder. */
function prixValide(p: unknown): p is number {
  return typeof p === 'number' && Number.isSafeInteger(p) && p > 0 && p <= PRIX_MAX_CENTIMES;
}

function refusNom() {
  return signaler('ERR_CHAMP_OBLIGATOIRE', { champLibelle: 'nom du produit' }, { champ: 'nom' });
}

function refusPrix(champ: string) {
  return signaler('ERR_PRIX_INVALIDE', {}, { champ });
}

/** Refus du nom (vide, sans identifiant, trop long), ou null s'il convient. `nom` déjà rogné. */
function refusDuNom(nom: string, nomUtilisable: (nom: string) => boolean): Echec | null {
  if (nom === '' || !nomUtilisable(nom)) return refusNom();
  if (nom.length > LONGUEUR_MAX_NOM) return signaler('ERR_NOM_TROP_LONG', { maximum: LONGUEUR_MAX_NOM }, { champ: 'nom' });
  return null;
}

/**
 * Nom d'un produit ajouté (création ou renommage) : rogné, non vide, donnant
 * un identifiant, au plus LONGUEUR_MAX_NOM caractères. Rend le nom rogné.
 */
export function validerNomAjout(nom: unknown, nomUtilisable: (nom: string) => boolean): Resultat<string> {
  const propre = typeof nom === 'string' ? nettoyerNom(nom) : '';
  return refusDuNom(propre, nomUtilisable) ?? succes(propre);
}

/** Prix d'un produit ajouté (création ou changement) : entier de centimes > 0, au plus PRIX_MAX_CENTIMES. */
export function validerPrixAjout(prix: unknown, champ: string): Resultat<number> {
  return prixValide(prix) ? succes(prix) : refusPrix(champ);
}

function refusDoublon(
  etat: 'actif' | 'archive',
  nom: string,
  rayon: string,
  sousCategorie: string | null,
  c: ContexteAjout,
) {
  // Le nom saisi (ou sa clé) est tenu par un produit qui s'appelle autrement aujourd'hui : on le nomme, sortie « voir ».
  const actuel = c.nomActuel?.(rayon, nom, sousCategorie) ?? null;
  if (actuel !== null) {
    return signaler(
      'ERR_PRODUIT_DEJA_AU_TARIF',
      { nom: actuel, archive: false, nomSaisi: nom },
      { champ: 'nom', valeurProposee: { action: 'voir', rayon, nom: actuel, sousCategorie } },
    );
  }
  const archive = etat === 'archive';
  return signaler(
    'ERR_PRODUIT_DEJA_AU_TARIF',
    { nom, archive },
    { champ: 'nom', valeurProposee: { action: archive ? 'remettre' : 'voir', rayon, nom, sousCategorie } },
  );
}

/**
 * R-ajout 1 — un produit simple (régime A, à la pièce) entre dans un rayon
 * existant, avec un nom utilisable, un prix en centimes > 0 et un nom encore
 * libre dans ce rayon (actif ou retiré : un retiré se remet en vente, il ne se recrée pas).
 */
export function validerProduitSimple(s: SaisieProduitSimple, c: ContexteAjout): Resultat<SaisieProduitSimple> {
  const nom = nettoyerNom(s.nom);
  const refusNomSimple = refusDuNom(nom, c.nomUtilisable);
  if (refusNomSimple) return refusNomSimple;
  if (!c.rayons.includes(s.rayon)) {
    return signaler('ERR_CHAMP_OBLIGATOIRE', { champLibelle: 'rayon' }, { champ: 'rayon' });
  }
  if (!prixValide(s.prixCentimes)) return refusPrix('prixCentimes');
  const etat = c.doublon(s.rayon, nom, null);
  if (etat) return refusDoublon(etat, nom, s.rayon, null, c);
  return succes({ nom, rayon: s.rayon, prixCentimes: s.prixCentimes, enGrille: s.enGrille });
}

/**
 * R-ajout 3 (essai réel, 30/11/2026) — un gâteau ajouté n'a JAMAIS à la fois des
 * tailles fixes (en vente ou retirées) et un minimum de parts : le minimum
 * s'applique à toute commande du gâteau, ses tailles fixes (jusqu'à 8 parts,
 * R60) ne pourraient alors jamais se vendre. Le minimum n'existe que pour un
 * gâteau vendu seulement par personne (tableau de la spec).
 * Création, ou ajout d'un prix par personne à un gâteau qui a des tailles :
 * sortie en un geste = retirer le minimum (`valeurProposee` null).
 */
export function validerMinimumSansTailles(nombreDeTailles: number, minimum: number | null): Resultat<null> {
  if (nombreDeTailles > 0 && minimum !== null) {
    return signaler('ERR_MINIMUM_AVEC_TAILLES_FIXES', { minimum }, { champ: 'minimum', valeurProposee: null });
  }
  return succes(null);
}

/**
 * R-ajout 3, autre sens — pas de taille fixe sur un gâteau vendu par personne
 * avec un minimum (`minimum` : celui de son prix par personne, en cours ou prévu).
 * Le minimum ne se corrige pas après coup dans ce lot (question 130) : aucune
 * valeur à appliquer, le message dit la vraie sortie (ajouter un autre gâteau).
 */
export function validerTailleSansMinimum(nom: string, minimum: number | null): Resultat<null> {
  if (minimum !== null) return signaler('ERR_TAILLE_AVEC_MINIMUM', { nom, minimum }, { champ: 'parts' });
  return succes(null);
}

/**
 * R-ajout 2 — un gâteau a au moins une taille fixe (tailles standard, chacune
 * une seule fois, prix > 0) ou un prix par personne (prix > 0, minimum vide ou
 * entier >= 1). Avec un prix par personne, les tailles fixes s'arrêtent à
 * TAILLE_FIXE_MAX_AVEC_PAR_PERSONNE parts (R60). Chaque taille ne doit pas déjà
 * exister au comptoir (« 6P »), ni le par personne sur commande.
 * HYPOTHÈSE À VALIDER : liste de tailles standard vide → toute taille refusée
 * (refuser plutôt qu'accepter à tort).
 */
export function validerGateauAjoute(s: SaisieGateau, c: ContexteAjout): Resultat<SaisieGateau> {
  const nom = nettoyerNom(s.nom);
  const refusNomGateau = refusDuNom(nom, c.nomUtilisable);
  if (refusNomGateau) return refusNomGateau;
  if (s.tailles.length === 0 && s.parPersonne === null) {
    return signaler('ERR_CHAMP_OBLIGATOIRE', { champLibelle: 'tailles ou prix par personne' }, { champ: 'tailles' });
  }

  const vues = new Set<number>();
  for (const t of s.tailles) {
    if (s.parPersonne !== null && t.parts > TAILLE_FIXE_MAX_AVEC_PAR_PERSONNE) {
      return signaler(
        'ERR_TAILLE_FIXE_TROP_GRANDE',
        { parts: t.parts, maximum: TAILLE_FIXE_MAX_AVEC_PAR_PERSONNE },
        { champ: 'tailles', valeurProposee: t.parts },
      );
    }
    if (!Number.isSafeInteger(t.parts) || !c.taillesStandard.includes(t.parts)) {
      const { inferieure, superieure } = taillesProches(t.parts, c.taillesStandard);
      return signaler(
        'ERR_TAILLE_AJOUT_NON_STANDARD',
        { parts: t.parts, inferieure, superieure },
        { champ: 'tailles', valeurProposee: superieure ?? inferieure ?? undefined },
      );
    }
    if (vues.has(t.parts)) {
      return signaler('ERR_TAILLE_EN_DOUBLE', { parts: t.parts }, { champ: 'tailles', valeurProposee: t.parts });
    }
    vues.add(t.parts);
  }

  for (const t of s.tailles) {
    if (!prixValide(t.prixCentimes)) return refusPrix('tailles');
  }
  if (s.parPersonne !== null) {
    if (!prixValide(s.parPersonne.prixCentimes)) return refusPrix('parPersonne');
    const m = s.parPersonne.minimum;
    if (m !== null && !(Number.isSafeInteger(m) && m >= 1)) {
      return signaler('ERR_CHAMP_OBLIGATOIRE', { champLibelle: 'minimum de parts' }, { champ: 'minimum' });
    }
    const combinaison = validerMinimumSansTailles(s.tailles.length, m);
    if (!combinaison.ok) return combinaison;
  }

  for (const t of s.tailles) {
    const etat = c.doublon(c.rayonGateauxComptoir, nom, `${t.parts}P`);
    if (etat) return refusDoublon(etat, nom, c.rayonGateauxComptoir, `${t.parts}P`, c);
  }
  if (s.parPersonne !== null) {
    const etat = c.doublon(c.rayonGateauxSurCommande, nom, null);
    if (etat) return refusDoublon(etat, nom, c.rayonGateauxSurCommande, null, c);
  }

  return succes({
    nom,
    tailles: s.tailles.map((t) => ({ parts: t.parts, prixCentimes: t.prixCentimes })),
    parPersonne: s.parPersonne === null ? null : { ...s.parPersonne },
  });
}
