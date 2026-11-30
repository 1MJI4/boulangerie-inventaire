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
// fixes ET prix par personne (tailles jusqu'à 8 parts, R60) ; un par personne
// sans minimum ; un produit simple « en grille » (le drapeau est transmis tel quel).

import type { Resultat } from './resultat.ts';
import { succes } from './resultat.ts';
import { signaler } from './messages.ts';
import { taillesProches } from './minimums.ts';

/** Plus grande taille fixe permise quand il y a un prix par personne (R60). */
export const TAILLE_FIXE_MAX_AVEC_PAR_PERSONNE = 8;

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

/** Prix valide : entier sûr > 0, en centimes. */
function prixValide(p: number | null): p is number {
  return p !== null && Number.isSafeInteger(p) && p > 0;
}

function refusNom() {
  return signaler('ERR_CHAMP_OBLIGATOIRE', { champLibelle: 'nom du produit' }, { champ: 'nom' });
}

function refusPrix(champ: string) {
  return signaler('ERR_PRIX_INVALIDE', {}, { champ });
}

function refusDoublon(
  etat: 'actif' | 'archive',
  nom: string,
  rayon: string,
  sousCategorie: string | null,
) {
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
  if (nom === '' || !c.nomUtilisable(nom)) return refusNom();
  if (!c.rayons.includes(s.rayon)) {
    return signaler('ERR_CHAMP_OBLIGATOIRE', { champLibelle: 'rayon' }, { champ: 'rayon' });
  }
  if (!prixValide(s.prixCentimes)) return refusPrix('prixCentimes');
  const etat = c.doublon(s.rayon, nom, null);
  if (etat) return refusDoublon(etat, nom, s.rayon, null);
  return succes({ nom, rayon: s.rayon, prixCentimes: s.prixCentimes, enGrille: s.enGrille });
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
  if (nom === '' || !c.nomUtilisable(nom)) return refusNom();
  if (s.tailles.length === 0 && s.parPersonne === null) {
    return signaler('ERR_CHAMP_OBLIGATOIRE', { champLibelle: 'tailles ou prix par personne' }, { champ: 'tailles' });
  }

  const vues = new Set<number>();
  for (const t of s.tailles) {
    const standard = Number.isSafeInteger(t.parts) && c.taillesStandard.includes(t.parts);
    const tropGrande = s.parPersonne !== null && t.parts > TAILLE_FIXE_MAX_AVEC_PAR_PERSONNE;
    if (!standard || tropGrande) {
      // Avec un par personne, seules les tailles permises sont proposées.
      const permises = tropGrande
        ? c.taillesStandard.filter((x) => x <= TAILLE_FIXE_MAX_AVEC_PAR_PERSONNE)
        : c.taillesStandard;
      const { inferieure, superieure } = taillesProches(t.parts, permises);
      return signaler(
        'ERR_TAILLE_NON_STANDARD',
        { parts: t.parts, inferieure, superieure: tropGrande ? null : superieure },
        { champ: 'tailles', valeurProposee: tropGrande ? inferieure : (superieure ?? inferieure) },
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
  }

  for (const t of s.tailles) {
    const etat = c.doublon(c.rayonGateauxComptoir, nom, `${t.parts}P`);
    if (etat) return refusDoublon(etat, nom, c.rayonGateauxComptoir, `${t.parts}P`);
  }
  if (s.parPersonne !== null) {
    const etat = c.doublon(c.rayonGateauxSurCommande, nom, null);
    if (etat) return refusDoublon(etat, nom, c.rayonGateauxSurCommande, null);
  }

  return succes({
    nom,
    tailles: s.tailles.map((t) => ({ parts: t.parts, prixCentimes: t.prixCentimes })),
    parPersonne: s.parPersonne === null ? null : { ...s.parPersonne },
  });
}
