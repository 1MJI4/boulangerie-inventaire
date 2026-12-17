// src/domaine/taillesReglables.ts
//
// R87 — le manager ouvre ou ferme une taille de gâteau (propriétaire, 18/12/2026).
// Propriétaire : agent `regles-metier` (messages : `gestion-erreurs`).
//
// Avant : les tailles fermées étaient la constante TAILLES_INTERDITES. Désormais
// leur ÉTAT vient d'un journal (une ligne par changement, tâches suivantes) ; ces
// fonctions pures le transforment en la table `TailleInterdite[]` que tout le code
// lit déjà en paramètre (validerTailleAutorisee, tailleGrisee). Aucune règle de
// refus n'est ici : c'est `taillesInterdites.ts` qui juge, comme avant.
//
// Gâteaux réglables (1re version) : ceux de CORRESPONDANCES_COMPTOIR non `retiree`
// (4 / 6 / 8), plus le seuil de la Crème fraîche. Jamais déduits du nom (LOI 6).
//
// Sécurité : une taille SANS état garde son état d'origine (TAILLES_INTERDITES) :
// journal vide ou illisible = la liste d'origine s'applique (on refuse), jamais
// « tout ouvert ».

import type { TailleInterdite } from './constantes.ts';
import { REGLEMENT_COMMANDE } from './constantes.ts';
import type { Resultat } from './resultat.ts';
import { succes } from './resultat.ts';
import { signaler } from './messages.ts';
import type { CorrespondanceComptoir } from './prixComptoir.ts';

/** État d'une taille dans le journal : `partsMin` non nul = fermeture par un seuil de parts. */
export type EtatTaille = { cle: string; partsMin: number | null; fermee: boolean };

export type TailleReglable = { cle: string; parts: number; partsMin: number | null; fermee: boolean };

export type GateauReglable = { surCommande: string; gout: string | null; tailles: TailleReglable[] };

type Remplacement = TailleInterdite['remplacements'][number];

/** Dernier état connu de chaque clé (le journal est dans l'ordre : le dernier gagne). */
function etatsParCle(etats: readonly EtatTaille[]): Map<string, EtatTaille> {
  const m = new Map<string, EtatTaille>();
  for (const e of etats) m.set(e.cle, e);
  return m;
}

/** État d'origine d'une clé : fermée si une entrée d'origine du même type (comptoir / seuil) la cite. */
function fermeeParDefaut(cle: string, seuil: boolean, origine: readonly TailleInterdite[]): boolean {
  return origine.some((o) => o.produit === cle && (o.partsMin !== undefined) === seuil);
}

/**
 * Règle R87 : quels gâteaux, quelles tailles, dans quel état.
 * Groupes (surCommande, goût) des correspondances non retirées, tailles par parts
 * croissantes ; la Crème fraîche reçoit en plus sa case à seuil (la plus grande
 * taille standard SOUS le seuil : 4, jamais écrite en dur).
 * Niveau : sans objet (lecture). Une taille sans état prend son état d'origine.
 * N'inclut pas : les correspondances retirées (Bavarois 10P), les croûtes, les
 * bûches, les gâteaux ajoutés (R77, leur propre mécanisme).
 */
export function gateauxReglables(
  correspondances: readonly CorrespondanceComptoir[],
  origine: readonly TailleInterdite[],
  etats: readonly EtatTaille[],
): GateauReglable[] {
  const parCle = etatsParCle(etats);
  const groupes: GateauReglable[] = [];
  for (const c of correspondances) {
    if (c.retiree === true) continue;
    const gout = c.gout ?? null;
    let g = groupes.find((x) => x.surCommande === c.surCommande && x.gout === gout);
    if (!g) {
      g = { surCommande: c.surCommande, gout, tailles: [] };
      groupes.push(g);
    }
    const etat = parCle.get(c.comptoir);
    g.tailles.push({
      cle: c.comptoir,
      parts: c.parts,
      partsMin: null,
      fermee: etat ? etat.fermee : fermeeParDefaut(c.comptoir, false, origine),
    });
  }
  // Case à seuil : une par entrée d'origine qui porte `partsMin` et vise un gâteau sans goût.
  for (const o of origine) {
    if (o.partsMin === undefined) continue;
    const g = groupes.find((x) => x.surCommande === o.produit && x.gout === null);
    if (!g) continue;
    const sous = REGLEMENT_COMMANDE.taillesGateau.filter((t) => t < (o.partsMin as number));
    if (sous.length === 0) continue;
    const etat = parCle.get(o.produit);
    g.tailles.push({
      cle: o.produit,
      parts: Math.max(...sous),
      partsMin: etat?.partsMin ?? o.partsMin,
      fermee: etat ? etat.fermee : true,
    });
  }
  for (const g of groupes) g.tailles.sort((a, b) => a.parts - b.parts);
  return groupes;
}

/**
 * États d'origine : toutes les entrées de la liste d'origine, fermées. C'est le
 * repli (journal absent) et le contenu de la migration.
 */
export function etatsDOrigine(origine: readonly TailleInterdite[]): EtatTaille[] {
  return origine.map((o) => ({ cle: o.produit, partsMin: o.partsMin ?? null, fermee: true }));
}

/**
 * Table lue par validerTailleAutorisee / tailleGrisee, reconstruite depuis les états.
 * Ordre : les entrées d'origine encore fermées (dans l'ordre d'origine), puis les
 * autres clés fermées (dans l'ordre des états).
 *  - Entrée d'origine : ses remplacements et `grisee` sont gardés tels quels.
 *  - Autre clé fermée : `grisee: true` ; remplacements = les tailles OUVERTES du
 *    même gâteau et du même goût, la plus proche au-dessus puis la plus proche en
 *    dessous, action `passer` (« Passer en Fraisier 8P »).
 * Une clé sans état garde son état d'origine.
 */
export function tableTaillesInterdites(
  etats: readonly EtatTaille[],
  origine: readonly TailleInterdite[],
  correspondances: readonly CorrespondanceComptoir[],
): TailleInterdite[] {
  const parCle = etatsParCle(etats);
  const table: TailleInterdite[] = [];

  // Clés du comptoir fermées, une fois tous les états appliqués (sert aux remplacements).
  const fermees = new Set<string>();
  for (const o of origine) {
    if (o.partsMin === undefined && (parCle.get(o.produit)?.fermee ?? true)) fermees.add(o.produit);
  }
  for (const e of parCle.values()) if (e.partsMin === null && e.fermee) fermees.add(e.cle);
  for (const e of parCle.values()) if (!e.fermee) fermees.delete(e.cle);

  for (const o of origine) {
    const e = parCle.get(o.produit);
    if (e && !e.fermee) continue;
    table.push(e && e.partsMin !== null && o.partsMin !== undefined ? { ...o, partsMin: e.partsMin } : o);
  }

  const dansOrigine = new Set(origine.map((o) => o.produit));
  for (const e of parCle.values()) {
    if (!e.fermee || dansOrigine.has(e.cle)) continue;
    if (e.partsMin !== null) {
      table.push({ produit: e.cle, remplacements: [], partsMin: e.partsMin, grisee: true });
      continue;
    }
    table.push({ produit: e.cle, remplacements: voisinesOuvertes(e.cle, correspondances, fermees), grisee: true });
  }
  return table;
}

/** La taille ouverte la plus proche au-dessus, puis celle la plus proche en dessous (même gâteau, même goût). */
function voisinesOuvertes(
  cle: string,
  correspondances: readonly CorrespondanceComptoir[],
  fermees: ReadonlySet<string>,
): Remplacement[] {
  const c = correspondances.find((x) => x.comptoir === cle && x.retiree !== true);
  if (!c) return [];
  const ouvertes = correspondances.filter(
    (x) => x.retiree !== true && x.surCommande === c.surCommande && x.gout === c.gout && x.comptoir !== cle && !fermees.has(x.comptoir),
  );
  const dessus = ouvertes.filter((x) => x.parts > c.parts).sort((a, b) => a.parts - b.parts)[0];
  const dessous = ouvertes.filter((x) => x.parts < c.parts).sort((a, b) => b.parts - a.parts)[0];
  return [dessus, dessous].flatMap((x) => (x ? [{ produitId: x.comptoir, action: 'passer' as const }] : []));
}

// ---------------------------------------------------------------------------
// Demande du manager
// ---------------------------------------------------------------------------

/** « creme-fraiche » → « Creme fraiche » : repli seulement, l'appelant donne le vrai libellé du tarif (LOI 5). */
function libelleDeRepli(cle: string, parts: number | null): string {
  const segments = cle.split('/');
  const dernier = segments[segments.length - 1] ?? cle;
  const nom = /^\d+p$/.test(dernier) ? (segments[segments.length - 2] ?? dernier) : dernier;
  const lisible = nom.replace(/-/g, ' ');
  const base = lisible.charAt(0).toUpperCase() + lisible.slice(1);
  const taille = /^\d+p$/.test(dernier) ? dernier.toUpperCase() : parts !== null ? `${parts}P` : '';
  return taille ? `${base} ${taille}` : base;
}

/** Préfixe « gâteau » d'une clé de taille : `…/fraisier/4p` → `…/fraisier`. */
function racine(cle: string): string {
  return /\/\d+p$/.test(cle) ? cle.replace(/\/\d+p$/, '') : cle;
}

/**
 * Règle R87 : le manager demande d'ouvrir ou de fermer une taille.
 * Niveau : BLOQUANT (rien n'est écrit), chaque refus avec sa sortie.
 *  - `ERR_CHAMP_OBLIGATOIRE` (champ `par`) : changement signé du prénom.
 *  - `ERR_TAILLE_NON_REGLABLE` : clé hors des gâteaux réglables (10P retiré,
 *    croûte, bûche…) ; `valeurProposee` = les tailles réglables du gâteau reconnu.
 *  - `ERR_TAILLE_DEJA_DANS_CET_ETAT` : fermer une taille fermée, ouvrir une
 *    taille ouverte (deux managers en même temps, double toucher) : pas de doublon muet.
 *  - `ERR_DERNIERE_TAILLE` : fermer la dernière taille ouverte du gâteau ; la case
 *    à seuil (Crème fraîche « 4 ») ne compte pas comme une taille.
 * `libelleDe(cle)` : libellé du tarif, à la lettre (LOI 5) ; repli lisible sinon.
 * N'interdit pas : rouvrir une taille fermée d'origine ; fermer une taille quand
 * une autre reste ouverte ; ouvrir/fermer la case à seuil à tout moment.
 */
export function validerChangementTaille(
  demande: { cle: string; fermer: boolean; par: string },
  gateaux: readonly GateauReglable[],
  libelleDe?: (cle: string) => string | undefined,
): Resultat<{ cle: string; partsMin: number | null; fermer: boolean; par: string }> {
  const par = typeof demande.par === 'string' ? demande.par.trim() : '';
  if (par === '') {
    return signaler('ERR_CHAMP_OBLIGATOIRE', { champLibelle: 'prénom du manager' }, { champ: 'par' });
  }

  const groupe = gateaux.find((g) => g.tailles.some((t) => t.cle === demande.cle));
  const taille = groupe?.tailles.find((t) => t.cle === demande.cle);
  if (!groupe || !taille) {
    const cousin = gateaux.find((g) => g.tailles.some((t) => racine(t.cle) === racine(demande.cle)));
    const nom = libelleDe?.(racine(demande.cle)) ?? libelleDeRepli(racine(demande.cle), null);
    const possibles = cousin ? cousin.tailles.map((t) => `${t.parts}P`) : [];
    return signaler(
      'ERR_TAILLE_NON_REGLABLE',
      { produit: libelleDe?.(demande.cle) ?? nom, tailles: possibles.join(' · ') },
      { champ: 'cle', ...(cousin ? { valeurProposee: possibles } : {}) },
    );
  }

  const libelle = libelleDe?.(taille.cle) ?? libelleDeRepli(taille.cle, taille.parts);
  if (taille.fermee === demande.fermer) {
    return signaler('ERR_TAILLE_DEJA_DANS_CET_ETAT', { libelle, fermee: taille.fermee }, { champ: 'cle' });
  }

  if (demande.fermer && taille.partsMin === null) {
    const autresOuvertes = groupe.tailles.filter((t) => t.cle !== taille.cle && t.partsMin === null && !t.fermee);
    if (autresOuvertes.length === 0) {
      const nom = libelleDe?.(groupe.surCommande) ?? libelleDeRepli(groupe.surCommande, null);
      return signaler('ERR_DERNIERE_TAILLE', { nom: groupe.gout ?? nom }, { champ: 'cle' });
    }
  }

  return succes({ cle: taille.cle, partsMin: taille.partsMin, fermer: demande.fermer, par });
}
