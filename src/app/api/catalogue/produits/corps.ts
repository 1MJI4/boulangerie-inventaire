// src/app/api/catalogue/produits/corps.ts
//
// Lecture des corps de POST et PATCH de /api/catalogue/produits : fonction pure,
// sans base ni réseau, donc testable seule. La route authentifie, appelle ces
// fonctions, puis les fonctions de `src/catalogue/serveur.ts`.
//
// Les prix arrivent TELS QUE TAPÉS (« 1,60 ») et sont convertis par `lireMontant`
// (src/domaine/argent.ts) : aucune arithmétique ici. À la création, un prix
// illisible, vide ou nul devient `null` : c'est le domaine qui répond
// ERR_PRIX_INVALIDE avec le bon champ. Aux modifications, le refus est direct.
// Le nom du gérant (`par`) est une identité DÉCLARÉE par l'écran (convention du
// dépôt, src/lib/auth/identite.ts), exigée là où un prix est écrit.

import type { Resultat } from '../../../../domaine/resultat.ts';
import { succes } from '../../../../domaine/resultat.ts';
import { signaler } from '../../../../domaine/messages.ts';
import { lireMontant } from '../../../../domaine/argent.ts';
import { nomDeclare } from '../../../../lib/auth/identite.ts';
import type { SaisieGateau, SaisieProduitSimple } from '../../../../domaine/ajoutProduit.ts';

export type TypeProduit = 'simple' | 'gateau';

export type CommandePost =
  | { type: 'simple'; saisie: SaisieProduitSimple; par: string }
  | { type: 'gateau'; saisie: SaisieGateau; par: string };

export type CommandePatch =
  | { action: 'prix'; cleCatalogue: string; prixCentimes: number; par: string }
  | { action: 'basculer'; cle: string; type: TypeProduit; actif: boolean }
  | { action: 'ajouterTaille'; cle: string; parts: number; prixCentimes: number; par: string }
  | { action: 'basculerTaille'; cle: string; parts: number; actif: boolean }
  | { action: 'parPersonne'; cle: string; prixCentimes: number; minimum: number | null; par: string }
  | { action: 'renommer'; cle: string; type: TypeProduit; nom: string };

type Objet = Record<string, unknown>;

export function invalide(champ: string, libelle: string) {
  return signaler('ERR_SAISIE_INVALIDE', { champLibelle: libelle }, { champ });
}

export function objet(brut: unknown): Objet | null {
  return brut && typeof brut === 'object' && !Array.isArray(brut) ? (brut as Objet) : null;
}

/** Prix tapé → centimes entiers > 0, sinon null. */
export function prixTape(brut: unknown): number | null {
  if (typeof brut !== 'string' && typeof brut !== 'number') return null;
  const r = lireMontant(String(brut));
  return r.ok && r.donnees > 0 ? r.donnees : null;
}

/** Entier (nombre ou chaîne de chiffres), sinon null. */
function entier(brut: unknown): number | null {
  if (typeof brut === 'number') return Number.isSafeInteger(brut) ? brut : null;
  if (typeof brut === 'string' && /^\d{1,9}$/.test(brut.trim())) return Number(brut.trim());
  return null;
}

export function texte(brut: unknown): string | null {
  return typeof brut === 'string' && brut.trim() !== '' ? brut : null;
}

export function par(o: Objet): Resultat<string> {
  const nom = nomDeclare(o.par);
  return nom ? succes(nom) : signaler('ERR_CHAMP_OBLIGATOIRE', { champLibelle: 'nom du gérant' }, { champ: 'par' });
}

function type(o: Objet): TypeProduit | null {
  return o.type === 'simple' || o.type === 'gateau' ? o.type : null;
}

export function lirePost(corps: unknown): Resultat<CommandePost> {
  const o = objet(corps);
  if (!o) return invalide('corps', 'produit');
  const t = type(o);
  if (!t) return invalide('type', 'type de produit');
  const nom = typeof o.nom === 'string' ? o.nom : null;
  if (nom === null) return invalide('nom', 'nom');

  if (t === 'simple') {
    if (typeof o.rayon !== 'string') return invalide('rayon', 'rayon');
    if (o.enGrille !== undefined && typeof o.enGrille !== 'boolean') return invalide('enGrille', 'ajout à la grille');
    const p = par(o);
    if (!p.ok) return p;
    return succes({
      type: 'simple',
      par: p.donnees,
      saisie: { nom, rayon: o.rayon, prixCentimes: prixTape(o.prix), enGrille: o.enGrille === true },
    });
  }

  if (!Array.isArray(o.tailles)) return invalide('tailles', 'tailles');
  const tailles: { parts: number; prixCentimes: number | null }[] = [];
  for (const brute of o.tailles) {
    const l = objet(brute);
    const parts = l ? entier(l.parts) : null;
    if (!l || parts === null) return invalide('tailles', 'tailles');
    tailles.push({ parts, prixCentimes: prixTape(l.prix) });
  }
  let parPersonne: SaisieGateau['parPersonne'] = null;
  if (o.parPersonne !== null && o.parPersonne !== undefined) {
    const l = objet(o.parPersonne);
    if (!l) return invalide('parPersonne', 'prix par personne');
    const vide = l.minimum === null || l.minimum === undefined || (typeof l.minimum === 'string' && l.minimum.trim() === '');
    const minimum = vide ? null : entier(l.minimum);
    if (!vide && minimum === null) return invalide('minimum', 'minimum de parts');
    parPersonne = { prixCentimes: prixTape(l.prix), minimum };
  }
  const p = par(o);
  if (!p.ok) return p;
  return succes({ type: 'gateau', par: p.donnees, saisie: { nom, tailles, parPersonne } });
}

export function lirePatch(corps: unknown): Resultat<CommandePatch> {
  const o = objet(corps);
  if (!o) return invalide('corps', 'modification');
  const cle = texte(o.cle);

  switch (o.action) {
    case 'prix': {
      const cleCatalogue = texte(o.cleCatalogue);
      if (!cleCatalogue) return invalide('cleCatalogue', 'produit');
      const prixCentimes = prixTape(o.prix);
      if (prixCentimes === null) return signaler('ERR_PRIX_INVALIDE', {}, { champ: 'prix' });
      const p = par(o);
      if (!p.ok) return p;
      return succes({ action: 'prix', cleCatalogue, prixCentimes, par: p.donnees });
    }
    case 'retirer':
    case 'remettre': {
      const t = type(o);
      if (!cle || !t) return invalide('cle', 'produit');
      return succes({ action: 'basculer', cle, type: t, actif: o.action === 'remettre' });
    }
    case 'ajouterTaille': {
      const parts = entier(o.parts);
      if (!cle || parts === null) return invalide('parts', 'taille');
      const prixCentimes = prixTape(o.prix);
      if (prixCentimes === null) return signaler('ERR_PRIX_INVALIDE', {}, { champ: 'prix' });
      const p = par(o);
      if (!p.ok) return p;
      return succes({ action: 'ajouterTaille', cle, parts, prixCentimes, par: p.donnees });
    }
    case 'retirerTaille':
    case 'remettreTaille': {
      const parts = entier(o.parts);
      if (!cle || parts === null) return invalide('parts', 'taille');
      return succes({ action: 'basculerTaille', cle, parts, actif: o.action === 'remettreTaille' });
    }
    case 'parPersonne': {
      if (!cle) return invalide('cle', 'produit');
      const vide = o.minimum === null || o.minimum === undefined || (typeof o.minimum === 'string' && o.minimum.trim() === '');
      const minimum = vide ? null : entier(o.minimum);
      if (!vide && minimum === null) return invalide('minimum', 'minimum de parts');
      const prixCentimes = prixTape(o.prix);
      if (prixCentimes === null) return signaler('ERR_PRIX_INVALIDE', {}, { champ: 'prix' });
      const p = par(o);
      if (!p.ok) return p;
      return succes({ action: 'parPersonne', cle, prixCentimes, minimum, par: p.donnees });
    }
    case 'renommer': {
      const t = type(o);
      if (!cle || !t) return invalide('cle', 'produit');
      if (typeof o.nom !== 'string') return invalide('nom', 'nom');
      return succes({ action: 'renommer', cle, type: t, nom: o.nom });
    }
    default:
      return invalide('action', 'modification');
  }
}
