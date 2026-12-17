// src/domaine/coherence.ts
//
// Cohérence d'une saisie de COMMANDE, hors prix et calendrier : client,
// téléphone, acompte, doublons, statut, prix convenu, écriture.
// Propriétaire : agent `regles-metier`. Orchestré par `commande.ts`.
//
// Chaque règle : une phrase, un niveau justifié, une sortie en un geste quand
// elle existe. Dans le doute (CLAUDE.md, règle de doute) : bloquer.
// (Les contrôles d'INVENTAIRE sont dans inventaire.ts : produits distincts.)

import type { Resultat, Signalement } from './resultat.ts';
import { succes } from './resultat.ts';
import { signaler } from './messages.ts';
import { formaterEuros, partMinimale } from './argent.ts';
import { deverrouillageValide } from './regimes.ts';
import { decalerJours, estDateISO } from './calendrier.ts';
import { validerRemise } from './reglement.ts';
import type { ArticleRemise } from './reglement.ts';
import type { DateISO, Deverrouillage } from './types.ts';

// ---------------------------------------------------------------------------
// Client
// ---------------------------------------------------------------------------

/**
 * Règle : un champ obligatoire (nom du client, téléphone) n'est jamais vide.
 * Niveau : BLOQUANT — une commande sans nom ni téléphone ne se rend pas.
 */
export function validerChampObligatoire(
  valeur: string | null | undefined,
  champLibelle: string,
  champ: string,
): Resultat<string> {
  const v = String(valeur ?? '').trim();
  if (v === '') return signaler('ERR_CHAMP_OBLIGATOIRE', { champLibelle }, { champ });
  return succes(v);
}

/**
 * Format plausible d'un téléphone, une fois espaces, points, tirets, barres et
 * parenthèses retirés.
 * HYPOTHÈSE À VALIDER : belge national (0 + 8 ou 9 chiffres : 02 123 45 67,
 * 0470 12 34 56) ou international (+ ou 00, puis 8 à 15 chiffres).
 */
export function telephonePlausible(telephone: string): boolean {
  const t = String(telephone ?? '').replace(/[\s.\-/()]/g, '');
  return /^0\d{8,9}$/.test(t) || /^(\+|00)\d{8,15}$/.test(t);
}

/**
 * Règle : téléphone obligatoire ; un format improbable est signalé.
 * Niveau : vide → BLOQUANT ; improbable → AVERTISSEMENT (un numéro étranger
 * ou inhabituel existe : on fait relire, on ne perd pas la vente).
 */
export function validerTelephone(telephone: string | null | undefined, champ = 'telephone'): Resultat<string> {
  const present = validerChampObligatoire(telephone, 'téléphone du client', champ);
  if (!present.ok) return present;
  if (telephonePlausible(present.donnees)) return present;
  return succes(present.donnees, signaler('AVERT_TELEPHONE_IMPROBABLE', {}, { champ }));
}

// ---------------------------------------------------------------------------
// Montants
// ---------------------------------------------------------------------------

/**
 * Règle R52 (règlement intérieur, décision du propriétaire du 18/10/2026) :
 * l'acompte est un montant entier, jamais supérieur au total ; on essaie
 * d'obtenir au moins `pourcentageMin` % du total (arrondi au centime SUPÉRIEUR).
 * Niveaux :
 *  - illisible / négatif → BLOQUANT ERR_SAISIE_INVALIDE, sortie « mettre le minimum » ;
 *  - supérieur au total → BLOQUANT ERR_ACOMPTE_SUPERIEUR_TOTAL, `valeurProposee` = total ;
 *  - AUCUN acompte (0 €) alors que le règlement en demande un (pourcentage > 0)
 *    → BLOQUANT ERR_ACOMPTE_OBLIGATOIRE (propriétaire, 19/11/2026),
 *    `valeurProposee` = minimum (« Mettre l'acompte à X € »), SAUF accord du
 *    gérant { par, le } → accepté, accord tracé par l'appelant ;
 *  - sous le minimum → ACCEPTÉ avec l'AVERTISSEMENT
 *    AVERT_ACOMPTE_INSUFFISANT (signalé, tracé avec la commande),
 *    `valeurProposee` = minimum (bouton « Mettre l'acompte à X € »).
 * `pourcentageMin` est une DONNÉE (réglage `reglement:acompte_min_pourcent`).
 * N'interdit pas : un acompte faible (n'importe quel montant suffit), un
 * acompte entre le minimum et le total (total payé d'avance), une commande
 * sans acompte quand le réglage est à 0 % ou que le total est nul.
 */
export function validerAcompte(
  acompteCentimes: number,
  totalCentimes: number,
  pourcentageMin: number,
  champ = 'acompte',
  accordSansAcompte?: Deverrouillage | null,
): Resultat<number> {
  const minimum = partMinimale(totalCentimes, pourcentageMin);
  if (!Number.isSafeInteger(acompteCentimes) || acompteCentimes < 0) {
    return signaler('ERR_SAISIE_INVALIDE', { champLibelle: 'acompte' }, { champ, valeurProposee: minimum });
  }
  if (acompteCentimes > totalCentimes) {
    return signaler(
      'ERR_ACOMPTE_SUPERIEUR_TOTAL',
      { acompteFormate: formaterEuros(acompteCentimes), totalFormate: formaterEuros(totalCentimes) },
      { champ, valeurProposee: totalCentimes },
    );
  }
  if (acompteCentimes === 0 && minimum > 0 && !deverrouillageValide(accordSansAcompte)) {
    return signaler('ERR_ACOMPTE_OBLIGATOIRE', { minimumFormate: formaterEuros(minimum) }, { champ, valeurProposee: minimum });
  }
  if (acompteCentimes < minimum) {
    return succes(
      acompteCentimes,
      signaler(
        'AVERT_ACOMPTE_INSUFFISANT',
        {
          acompteFormate: formaterEuros(acompteCentimes),
          minimumFormate: formaterEuros(minimum),
          pourcentage: pourcentageMin,
        },
        { champ, valeurProposee: minimum },
      ),
    );
  }
  return succes(acompteCentimes);
}

/**
 * Règle : le prix convenu avec le client ne descend pas sous le total du tarif
 * sans l'accord du gérant, et ne le dépasse jamais.
 * Niveau :
 *  - absent ou égal au tarif → accepté ;
 *  - inférieur sans déverrouillage → BLOQUANT (sortie : remettre le total) ;
 *  - inférieur avec déverrouillage { par, le } → accepté, AVERTISSEMENT tracé ;
 *  - supérieur → BLOQUANT : un écart au catalogue est un bug (LOI 1) ; une
 *    hausse se fait par le prix par personne (régime C), pas sur le total ;
 *  - 0 € ou moins → BLOQUANT (QUESTIONS-GERANT n°13).
 * Renvoie le total à facturer.
 */
export function validerPrixConvenu(
  totalTarifCentimes: number,
  totalConvenuCentimes: number | null | undefined,
  remise?: Deverrouillage | null,
  champ = 'total',
): Resultat<number> {
  if (totalConvenuCentimes === null || totalConvenuCentimes === undefined) return succes(totalTarifCentimes);
  const options = { champ, valeurProposee: totalTarifCentimes };
  if (!Number.isSafeInteger(totalConvenuCentimes)) {
    return signaler('ERR_SAISIE_INVALIDE', { champLibelle: 'total' }, options);
  }
  if (totalConvenuCentimes <= 0) return signaler('ERR_MONTANT_NUL', { objet: 'la commande' }, options);
  if (totalConvenuCentimes === totalTarifCentimes) return succes(totalTarifCentimes);
  const totalFormate = formaterEuros(totalTarifCentimes);
  if (totalConvenuCentimes > totalTarifCentimes) {
    return signaler('ERR_TOTAL_INCOHERENT', { totalFormate }, options);
  }
  if (!deverrouillageValide(remise)) {
    return signaler('ERR_REMISE_NON_AUTORISEE', { totalFormate }, options);
  }
  return succes(
    totalConvenuCentimes,
    signaler('AVERT_REMISE_AUTORISEE', { par: remise.par.trim() }, { champ }),
  );
}

// ---------------------------------------------------------------------------
// Lignes
// ---------------------------------------------------------------------------

/**
 * Règle : un même produit sur plusieurs lignes est signalé, avec la sortie
 * « fusionner les lignes » (`valeurProposee` = indices des lignes concernées).
 * Niveau : AVERTISSEMENT — deux variantes d'un même produit sont légitimes.
 * N'est jamais signalé : deux lignes de GÂTEAU (`nbGateaux` > 0) — une ligne par
 * gâteau, chacun ses caractéristiques (propriétaire, 28/10/2026) ; les fusionner
 * mélangerait deux gâteaux. Ni deux lignes d'un même burger à deux viandes
 * différentes (R73, 19/11/2026 : « une ligne 15 kefta et 15 tenders »).
 */
export function reperesDoublons(
  lignes: readonly { produitId?: string | null; libelle: string; nbGateaux?: number; variante?: string | null }[],
): Signalement[] {
  const parId = new Map<string, number[]>();
  lignes.forEach((l, i) => {
    if (!l.produitId) return;
    if ((l.nbGateaux ?? 0) > 0) return;
    // R73 : un même burger à deux viandes = deux lignes voulues (`variante` = la viande).
    const cle = `${l.produitId}|${(l.variante ?? '').trim().toLocaleLowerCase('fr')}`;
    parId.set(cle, [...(parId.get(cle) ?? []), i]);
  });
  const sortie: Signalement[] = [];
  for (const indices of parId.values()) {
    if (indices.length < 2) continue;
    sortie.push(
      signaler(
        'AVERT_PRODUIT_EN_DOUBLE',
        { produit: lignes[indices[0]].libelle },
        { champ: `lignes[${indices[0]}].produitId`, valeurProposee: indices },
      ),
    );
  }
  return sortie;
}

/**
 * Règle : un gâteau sur commande demande une réponse explicite sur l'écriture
 * (texte, ou « pas d'écriture »). Niveau : AVERTISSEMENT (question à poser au
 * client, pas une erreur de prix).
 */
export function controlerEcriture(entree: {
  contientGateau: boolean;
  texteGateau?: string | null;
  sansEcriture?: boolean;
}): Signalement[] {
  const aUnTexte = !!entree.texteGateau && entree.texteGateau.trim() !== '';
  if (!entree.contientGateau || aUnTexte || entree.sansEcriture) return [];
  return [signaler('AVERT_ECRITURE_NON_PRECISEE', {}, { champ: 'texteGateau' })];
}

// ---------------------------------------------------------------------------
// Statut et modification
// ---------------------------------------------------------------------------

export type StatutCommande = 'a_imprimer' | 'imprimee' | 'remise' | 'annulee';

const LIBELLE_STATUT: Record<StatutCommande, string> = {
  a_imprimer: 'À imprimer',
  imprimee: 'Imprimée',
  remise: 'Retirée par le client',
  annulee: 'Annulée',
};

/**
 * Transitions permises. Remise et annulée sont TERMINALES.
 * HYPOTHÈSE À VALIDER : « à imprimer → remise » est refusé (une commande se
 * prépare d'après son bon imprimé) ; « imprimée → à imprimer » est permis
 * (réimpression après modification).
 */
const TRANSITIONS: Record<StatutCommande, readonly StatutCommande[]> = {
  a_imprimer: ['imprimee', 'annulee'],
  imprimee: ['remise', 'annulee', 'a_imprimer'],
  remise: [],
  annulee: [],
};

/**
 * Règle : un changement de statut suit le cycle de vie de la commande.
 * Niveau : BLOQUANT (une commande remise qui redevient « à imprimer » serait
 * produite deux fois).
 * Passage à « remise » : exige le décompte complet des articles devant le
 * client (R58, `validerRemise`) → sinon ERR_DECOMPTE_INCOMPLET.
 */
export function validerTransitionStatut(
  de: StatutCommande,
  vers: StatutCommande,
  options: { articles?: readonly ArticleRemise[] | null } = {},
  champ = 'statut',
): Resultat<StatutCommande> {
  if (de === vers) return succes(vers);
  if (!TRANSITIONS[de]?.includes(vers)) {
    return signaler(
      'ERR_STATUT_INCOHERENT',
      { de: LIBELLE_STATUT[de] ?? String(de), vers: LIBELLE_STATUT[vers] ?? String(vers) },
      { champ, valeurProposee: de },
    );
  }
  if (vers === 'remise') {
    const decompte = validerRemise(options.articles);
    if (!decompte.ok) return decompte;
  }
  return succes(vers);
}

/**
 * Règle (propriétaire, 29/11/2026) : le manager coche, depuis sa liste, les
 * commandes déjà parties — sans refaire le décompte article par article (R58),
 * qui se fait devant le client et n'a plus de sens après coup.
 * Niveaux :
 *  1. pas le manager → BLOQUANT ERR_DROIT_INSUFFISANT : un vendeur passe par la
 *     fiche et son décompte ;
 *  2. commande pas « imprimée » (bon jamais sorti, déjà retirée, annulée) →
 *     BLOQUANT ERR_STATUT_INCOHERENT, comme toute autre transition.
 * N'interdit pas : cocher plusieurs commandes à la suite.
 */
// HYPOTHÈSE À VALIDER : une commande dont le bon n'a jamais été imprimé ne se
// coche pas d'un geste (le plus sûr) — voir docs/QUESTIONS-GERANT.md.
export function validerRemiseParManager(statut: StatutCommande, parManager: boolean, champ = 'statut'): Resultat<StatutCommande> {
  if (!parManager) {
    return signaler('ERR_DROIT_INSUFFISANT', { action: 'cocher une commande retirée sans décompte', role: 'manager' }, { champ: 'manager' });
  }
  if (!TRANSITIONS[statut]?.includes('remise')) {
    return signaler(
      'ERR_STATUT_INCOHERENT',
      { de: LIBELLE_STATUT[statut] ?? String(statut), vers: LIBELLE_STATUT.remise },
      { champ, valeurProposee: statut },
    );
  }
  return succes('remise');
}

/** Libellé du champ « motif » d'une annulation (clé de la consigne « Indiquez pourquoi… »). */
const CHAMP_MOTIF_ANNULATION = 'motif de l’annulation';

/** Ce que l'annulation enregistre : le nouveau statut, le motif et qui l'a autorisée. */
export type AnnulationValidee = { statut: 'annulee'; motif: string; gerant: string };

/**
 * Règle R68 (propriétaire, 11/11/2026) : seul le gérant annule une commande,
 * et il dit pourquoi.
 * Niveaux, dans cet ordre :
 *  1. commande déjà retirée par le client ou déjà annulée → BLOQUANT
 *     ERR_STATUT_INCOHERENT (le refus de `validerTransitionStatut`) : on
 *     n'annule pas ce qui est terminé ;
 *  2. pas de code gérant (`gerant` null ou vide) → BLOQUANT
 *     ERR_DROIT_INSUFFISANT, sortie « Saisir le code du manager » ;
 *  3. motif vide → BLOQUANT ERR_CHAMP_OBLIGATOIRE sur `motif` : une annulation
 *     sans raison ne s'explique pas en cas de litige (R31) ;
 *  4. sinon ACCEPTÉE, avec deux AVERTISSEMENTS possibles (signalés, tracés,
 *     jamais bloquants — l'annulation décidée par le gérant ne se perd pas) :
 *     - acompte déjà reçu → AVERT_ACOMPTE_A_REGLER (`valeurProposee` = l'acompte
 *       en centimes) ;
 *       HYPOTHÈSE À VALIDER (QUESTIONS-GERANT n°95) : le sort de l'acompte
 *       n'est pas décidé, l'application le rappelle sans rien calculer ;
 *     - bon déjà imprimé → AVERT_BON_A_RETIRER.
 *       HYPOTHÈSE À VALIDER (QUESTIONS-GERANT n°96) : l'atelier n'est prévenu
 *       que par ce message à la vendeuse.
 * Acompte illisible (négatif, décimal) → BLOQUANT ERR_SAISIE_INVALIDE : dans le
 * doute sur de l'argent, on ne laisse pas passer (règle de doute).
 * `gerant` : nom du gérant dont le code a été vérifié PAR L'APPELANT (route,
 * `gerantActif`) — le domaine ne vérifie pas un code, il exige une identité.
 * N'interdit pas : annuler une commande « à imprimer » ou « imprimée », avec ou
 * sans acompte, quel que soit le jour de retrait (même passé, même un mardi).
 */
export function validerAnnulation(entree: {
  statut: StatutCommande;
  motif: string | null | undefined;
  gerant: string | null;
  acompteCentimes: number;
}): Resultat<AnnulationValidee> {
  // `validerTransitionStatut` laisse passer « aucun changement » (annulée →
  // annulée) : ici, une commande déjà annulée ne s'annule pas une 2e fois.
  if (entree.statut === 'annulee') {
    const libelle = LIBELLE_STATUT.annulee;
    return signaler('ERR_STATUT_INCOHERENT', { de: libelle, vers: libelle }, { champ: 'statut', valeurProposee: 'annulee' });
  }
  const transition = validerTransitionStatut(entree.statut, 'annulee');
  if (!transition.ok) return transition;

  const gerant = String(entree.gerant ?? '').trim();
  if (gerant === '') {
    return signaler('ERR_DROIT_INSUFFISANT', { action: 'annuler une commande', role: 'gérant' }, { champ: 'gerant' });
  }

  const motif = validerChampObligatoire(entree.motif, CHAMP_MOTIF_ANNULATION, 'motif');
  if (!motif.ok) return motif;

  if (!Number.isSafeInteger(entree.acompteCentimes) || entree.acompteCentimes < 0) {
    return signaler('ERR_SAISIE_INVALIDE', { champLibelle: 'acompte' }, { champ: 'acompte' });
  }

  const signalements: Signalement[] = [];
  if (entree.acompteCentimes > 0) {
    signalements.push(
      signaler(
        'AVERT_ACOMPTE_A_REGLER',
        { acompteFormate: formaterEuros(entree.acompteCentimes) },
        { champ: 'acompte', valeurProposee: entree.acompteCentimes },
      ),
    );
  }
  if (entree.statut === 'imprimee') {
    signalements.push(signaler('AVERT_BON_A_RETIRER', {}, { champ: 'statut' }));
  }
  return succes({ statut: 'annulee', motif: motif.donnees, gerant }, ...signalements);
}

export type EtatCommandeExistante = {
  statut: StatutCommande;
  retraitLe: DateISO;
  anonymiseeLe?: string | null;
  /**
   * Produits des lignes DÉJÀ enregistrées (R87, 18/12/2026) : une ligne dans une taille
   * fermée depuis est gardée à la modification. Absent : toute ligne est jugée neuve.
   */
  lignes?: readonly { produitId: string | null; quantite?: number | null }[];
};

/**
 * Règle : on ne modifie pas le contenu d'une commande annulée, remise,
 * anonymisée ou archivée (retrait passé depuis plus de `joursAvantArchivage`).
 * Niveau : BLOQUANT (R31 : l'historique sert en cas de litige). Sortie :
 * créer une nouvelle commande.
 * Commande déjà imprimée → acceptée, AVERTISSEMENT « réimprimez ».
 * `joursAvantArchivage` est une donnée (aujourd'hui 2 dans src/lib/commandes.ts).
 */
export function validerModification(
  existante: EtatCommandeExistante,
  aujourdhui: DateISO,
  joursAvantArchivage: number,
): Resultat<EtatCommandeExistante> {
  const figee = (etat: string) => signaler('ERR_COMMANDE_FIGEE', { etat }, { champ: 'statut' });
  if (existante.anonymiseeLe) return figee('anonymisée');
  if (existante.statut === 'annulee') return figee('annulée');
  if (existante.statut === 'remise') return figee('retirée par le client');
  if (estDateISO(existante.retraitLe) && decalerJours(existante.retraitLe, joursAvantArchivage) < aujourdhui) {
    return figee('archivée');
  }
  if (existante.statut === 'imprimee') {
    return succes(existante, signaler('AVERT_COMMANDE_DEJA_IMPRIMEE', {}, { champ: 'statut' }));
  }
  return succes(existante);
}

// ---------------------------------------------------------------------------
// Photo de modèle en attente (audit du 28/10/2026)
// ---------------------------------------------------------------------------

/**
 * Une photo de la galerie sans produit unique (bûche, tarte, mini-pâtisserie)
 * attend le produit à qui l'attribuer. Valider avant = photo perdue sans un mot.
 * Niveau : BLOQUANT, champ `photoEnAttente`, sortie « Retirer la photo ».
 * Aucune photo en attente (null / vide) : accepté.
 */
export function validerPhotoEnAttente(photoId: string | null | undefined): Resultat<null> {
  const id = String(photoId ?? '').trim();
  if (id === '') return succes(null);
  return signaler('ERR_PHOTO_EN_ATTENTE', { photo: id }, { champ: 'photoEnAttente' });
}
