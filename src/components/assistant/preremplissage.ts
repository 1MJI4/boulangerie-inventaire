// src/components/assistant/preremplissage.ts
//
// Assistant du manager (12/12/2026) : la fiche Brouillon validée devient les états
// du formulaire de brouillon (`/brouillons/nouveau?assistant=1`), et, une fois le
// brouillon créé, la liste FERMÉE de ce que le manager y a changé (sans valeur).
// Propriétaire : `commandes-traiteur`. Fonctions pures, testées par `node --test`.
//
//  - Aucune règle ici : la fiche vient du domaine (`controlerProposition`, R60
//    compris) ; le formulaire rejoue ensuite tous ses contrôles, comme à la main.
//  - Les champs « jamais déduits » d'une ligne libre (gâteau ou non, unité, qui le
//    fait) n'entrent que s'ils ont été DITS, ou confirmés par le manager sur la
//    fiche. Le prix dicté est toujours « à confirmer » (clé « i.prix »).
//  - Aucun accord (`deverrouillage`) n'est jamais posé : le formulaire le demandera.

import {
  CHAMPS_CORRIGEABLES,
  type ChampCorrigeable,
  type ChampPropose,
  type FicheBrouillon,
  type LigneFiche,
} from '../../domaine/assistant.ts';
import { REGLES_FORME, type ReglesForme } from '../../domaine/constantes.ts';
import { formeDemandee } from '../../domaine/formes.ts';
import { ecrireChiffresOuLettres, ligneVide, type LigneEcran } from '../commande/modele.ts';

export type Preremplissage = {
  demandeId: number;
  client: string;
  telephone: string;
  dateRetrait: string | null;
  heureRetrait: string;
  remarques: string;
  lignes: LigneEcran[];
};

/** Clé de confirmation d'un champ proposé : « 0.unite », « 2.postes », « 1.prix »… */
export function cleConfirmation(index: number, champ: 'gateau' | 'unite' | 'postes' | 'prix'): string {
  return `${index}.${champ}`;
}

/** Valeur d'un champ proposé si elle a été dite, ou confirmée par le manager ; sinon null. */
function retenu<T>(champ: ChampPropose<T>, cle: string, confirmes: readonly string[]): T | null {
  if (champ === null) return null;
  return champ.origine === 'dit' || confirmes.includes(cle) ? champ.valeur : null;
}

function ligneDuFormulaire(l: LigneFiche, i: number, confirmes: readonly string[], formes: ReglesForme): LigneEcran {
  const base = ligneVide(l.type === 'catalogue' ? l.produitId : null);
  // Goût et forme se décident sur le gâteau COMMANDÉ : après R60 (≤ 8 parts), la ligne porte le gâteau du comptoir.
  const cleGateau = l.type === 'catalogue' ? (l.origineSurCommande ?? l.produitId) : null;
  const commun: LigneEcran = {
    ...base,
    quantite: l.quantite,
    // Les goûts de la fiche remplacent le goût par défaut (Crème fraîche → Vanille) seulement s'il y en a.
    gouts: l.gouts.length > 0 ? [...l.gouts] : ligneVide(cleGateau).gouts,
    decorations: [...l.decorations],
    texteGateau: l.ecriture ?? '',
    precision: l.note ?? '',
  };
  if (l.type === 'catalogue' && l.produitId !== null) {
    const avecFormes = l.formes ? { ...commun, ...ecrireChiffresOuLettres(commun, l.formes) } : commun;
    // R63 (propriétaire, 12/12/2026) : « c'est carré par défaut », dès 4 parts. Seuls les gâteaux qui prennent une
    // forme (donnée `formes`, jamais le nom) ; le manager peut passer en rond (4 à 8 parts) dans le formulaire.
    const forme = cleGateau !== null && formeDemandee(cleGateau, formes) ? { forme: 'carre' as const } : {};
    return { ...avecFormes, ...forme, origineSurCommande: l.origineSurCommande };
  }
  return {
    ...commun,
    libelleLibre: l.libelle,
    gateauLibre: retenu(l.gateau, cleConfirmation(i, 'gateau'), confirmes),
    uniteLibre: retenu(l.unite, cleConfirmation(i, 'unite'), confirmes),
    postesLibres: [...(retenu(l.postes, cleConfirmation(i, 'postes'), confirmes) ?? [])],
    prixUnitaireCentimes: confirmes.includes(cleConfirmation(i, 'prix')) ? l.prixDicteCentimes : null,
  };
}

/** Fiche validée → états du formulaire. Un champ « proposé » n'entre que si sa clé est dans `confirmes`. */
export function preremplir(
  demandeId: number,
  fiche: FicheBrouillon,
  confirmes: readonly string[],
  formes: ReglesForme = REGLES_FORME,
): Preremplissage {
  return {
    demandeId,
    client: fiche.client ?? '',
    telephone: fiche.telephone ?? '',
    dateRetrait: fiche.dateRetrait,
    heureRetrait: fiche.heureRetrait ?? '',
    remarques: fiche.remarques ?? '',
    lignes: fiche.lignes.map((l, i) => ligneDuFormulaire(l, i, confirmes, formes)),
  };
}

// ---------------------------------------------------------------------------
// Ce que le manager a changé
// ---------------------------------------------------------------------------

/** Texte comparable : espaces de bord ignorés, vide = absent. */
function t(v: string | null | undefined): string {
  return (v ?? '').trim();
}

function memesListes(a: readonly string[] | undefined, b: readonly string[] | undefined): boolean {
  const x = (a ?? []).map((v) => v.trim());
  const y = (b ?? []).map((v) => v.trim());
  return x.length === y.length && x.every((v, i) => v === y[i]);
}

/** Champs d'une ligne gardée qui ont changé. */
function changementsDeLigne(a: LigneEcran, b: LigneEcran, sortie: Set<ChampCorrigeable>) {
  if (a.produitId !== b.produitId || t(a.libelleLibre) !== t(b.libelleLibre)) sortie.add('produit');
  if (a.quantite !== b.quantite) sortie.add('quantite');
  if (!memesListes(a.gouts, b.gouts)) sortie.add('gout');
  if (t(a.texteGateau) !== t(b.texteGateau)) sortie.add('ecriture');
  if (t(a.precision) !== t(b.precision)) sortie.add('note');
  if (!memesListes(a.decorations, b.decorations)) sortie.add('decorations');
  if (t(a.formes) !== t(b.formes)) sortie.add('formes');
  if (t(a.uniteLibre) !== t(b.uniteLibre)) sortie.add('unite');
  if ((a.gateauLibre ?? null) !== (b.gateauLibre ?? null)) sortie.add('gateau');
  if (!memesListes(a.postesLibres, b.postesLibres)) sortie.add('postes');
  if (a.prixUnitaireCentimes !== b.prixUnitaireCentimes) sortie.add('prix');
}

/**
 * Ce que le manager a changé entre le préremplissage et ce qui est enregistré
 * (liste fermée `CHAMPS_CORRIGEABLES`, dans son ordre, sans aucune valeur). Les
 * lignes se suivent par leur clé d'écran ; les suppléments posés d'office par
 * l'écran (Écriture, Photo) ne comptent pas comme une ligne ajoutée.
 */
export function champsCorriges(initial: Preremplissage, final: Omit<Preremplissage, 'demandeId'>): ChampCorrigeable[] {
  const s = new Set<ChampCorrigeable>();
  if (t(initial.client) !== t(final.client)) s.add('client');
  if (t(initial.telephone) !== t(final.telephone)) s.add('telephone');
  if ((initial.dateRetrait ?? null) !== (final.dateRetrait ?? null)) s.add('date');
  if (t(initial.heureRetrait) !== t(final.heureRetrait)) s.add('heure');
  if (t(initial.remarques) !== t(final.remarques)) s.add('remarques');

  // Supplément posé d'office (d'un côté OU de l'autre, même clé) : écarté des DEUX côtés,
  // sinon une ligne proposée que l'écran a ensuite marquée d'office compterait comme retirée.
  const auto = new Set([...initial.lignes, ...final.lignes].filter((l) => l.supplementAuto === true).map((l) => l.cle));
  const initiales = initial.lignes.filter((l) => !auto.has(l.cle));
  const finales = final.lignes.filter((l) => !auto.has(l.cle));
  for (const a of initiales) {
    const b = finales.find((l) => l.cle === a.cle);
    if (b) changementsDeLigne(a, b, s);
    else s.add('ligne_retiree');
  }
  if (finales.some((b) => !initiales.some((a) => a.cle === b.cle))) s.add('ligne_ajoutee');

  return CHAMPS_CORRIGEABLES.filter((c) => s.has(c));
}

// ---------------------------------------------------------------------------
// Relecture (mémoire de session → formulaire)
// ---------------------------------------------------------------------------

function estObjet(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function estLigneEcran(v: unknown): v is LigneEcran {
  return (
    estObjet(v) &&
    typeof v.cle === 'string' &&
    (v.produitId === null || typeof v.produitId === 'string') &&
    typeof v.libelleLibre === 'string' &&
    (v.quantite === null || typeof v.quantite === 'number') &&
    Array.isArray(v.gouts) &&
    Array.isArray(v.decorations) &&
    typeof v.formes === 'string' &&
    typeof v.precision === 'string'
  );
}

/** Préremplissage écrit par l'écran Assistant ; illisible ou mal formé → null (le formulaire s'ouvre vide). */
export function lirePreremplissage(brut: string | null): Preremplissage | null {
  if (brut === null) return null;
  let v: unknown;
  try {
    v = JSON.parse(brut);
  } catch {
    return null;
  }
  if (!estObjet(v)) return null;
  const { demandeId, client, telephone, dateRetrait, heureRetrait, remarques, lignes } = v;
  if (typeof demandeId !== 'number' || !Number.isSafeInteger(demandeId) || demandeId <= 0) return null;
  if (typeof client !== 'string' || typeof telephone !== 'string' || typeof heureRetrait !== 'string' || typeof remarques !== 'string') {
    return null;
  }
  if (dateRetrait !== null && typeof dateRetrait !== 'string') return null;
  if (!Array.isArray(lignes) || !lignes.every(estLigneEcran)) return null;
  return { demandeId, client, telephone, dateRetrait, heureRetrait, remarques, lignes };
}
