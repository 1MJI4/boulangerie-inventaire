// src/assistant/outils.ts
//
// Assistant du manager (12/12/2026, conception §7 et §8.1) : les quatre outils
// offerts à l'IA et la RELECTURE de chacun de ses appels. L'IA n'a aucun droit
// d'écriture : elle cherche au catalogue, puis propose un brouillon, pose une
// question ou dit « je ne sais pas faire ». Toute entrée est relue ici ; une
// valeur fausse est une raison rendue à l'IA, jamais corrigée en silence.
// Propriétaire : agent `architecture`. Ni React, ni Next, ni Prisma, ni SDK.
//
//  - Aucune ligne catalogue ne porte de prix : le schéma n'a pas de champ pour
//    cela, et `lireProposition` refuse tout champ inconnu (LOI 1).
//  - Une clé de produit absente de la lecture du catalogue est refusée : l'IA
//    doit chercher d'abord (aucune clé devinée).
//  - Les textes vus par le manager ne viennent jamais de l'IA (questions et
//    « je ne sais pas faire » sont écrits par `src/domaine/assistant.ts`).

import {
  LIGNES_MAX_PROPOSITION,
  MOTIFS_HORS_PORTEE,
  SUJETS_QUESTION,
  lireProposition,
  type MotifHorsPortee,
  type PropositionBrouillon,
  type SujetQuestion,
} from '../domaine/assistant.ts';
import {
  ACTIONS_PRODUIT,
  TYPES_PRODUIT_PROPOSE,
  lirePropositionReglage,
  type PropositionReglage,
} from '../domaine/assistantReglages.ts';
import { POSTES_LIBRES } from '../domaine/postes.ts';
import { produitDeLaLecture, type LectureCatalogue, type ProduitCherchable } from './catalogue.ts';
import type { AppelOutil, OutilIA } from './fournisseur.ts';

export const OUTIL_CHERCHER = 'chercher_catalogue';
export const OUTIL_BROUILLON = 'proposer_brouillon';
export const OUTIL_QUESTION = 'poser_question';
export const OUTIL_HORS_PORTEE = 'signaler_hors_portee';
// Étape 4 (18/12/2026) : propositions de réglage. Même principe : l'IA propose, le manager confirme dans Réglages.
export const OUTIL_PRODUIT = 'proposer_produit';
export const OUTIL_PRIX = 'proposer_prix';
export const OUTIL_ACTION_PRODUIT = 'proposer_action_produit';
export const OUTIL_TAILLE = 'proposer_taille';

/** Longueurs et nombres maximaux des entrées des outils (espaces de bord retirés). */
const RECHERCHE_MAX = 100;
const CANDIDATS_MIN = 2;
const CANDIDATS_MAX = 6;
const CHOIX_MAX = 6;
const LONGUEUR_CHOIX = 60;
const LONGUEUR_OBJET = 80;
const LONGUEUR_VARIANTE = 60;
const LONGUEUR_DEMANDE = 120;

// ---------------------------------------------------------------------------
// Schémas (JSON Schema, compatibles avec le mode strict des fournisseurs :
// toutes les propriétés requises, null pour « vide », additionalProperties false)
// ---------------------------------------------------------------------------

type Schema = Record<string, unknown>;

function objet(proprietes: Record<string, Schema>, description?: string): Schema {
  return {
    type: 'object',
    ...(description ? { description } : {}),
    properties: proprietes,
    required: Object.keys(proprietes),
    additionalProperties: false,
  };
}
const chaine = (description: string): Schema => ({ type: 'string', description });
const chaineOuNull = (description: string): Schema => ({ type: ['string', 'null'], description });
const entierOuNull = (description: string): Schema => ({ type: ['integer', 'null'], description });
const listeDeChaines = (description: string): Schema => ({ type: 'array', items: { type: 'string' }, description });
const entier = (description: string): Schema => ({ type: 'integer', description });
const parmi = (valeurs: readonly string[], description: string): Schema => ({ type: 'string', enum: [...valeurs], description });

/** Champ « jamais déduit » : null, ou { valeur, origine } (« dit » ou « propose »). */
function champPropose(valeur: Schema, description: string): Schema {
  return {
    description,
    anyOf: [
      { type: 'null' },
      objet({
        valeur,
        origine: parmi(['dit', 'propose'], '« dit » si le client ou le manager l’a écrit ; « propose » si vous le déduisez.'),
      }),
    ],
  };
}

const LIGNE_CATALOGUE = objet(
  {
    type: parmi(['catalogue'], 'Ligne d’un produit trouvé par chercher_catalogue.'),
    produitId: chaine('La clé « cle » rendue par chercher_catalogue, recopiée telle quelle. Jamais inventée.'),
    demande: chaine('Les mots de la discussion pour ce produit (« croissants beurre »).'),
    quantite: entierOuNull(
      'Pièces, ou parts pour un gâteau par personne, ou GRAMMES pour un produit au kilo. null si la discussion ne la dit pas.',
    ),
    gouts: listeDeChaines(
      'Goût, recette, viande ou sorte demandés (un par étage pour une pièce montée). [] si rien n’est dit. Ne jamais choisir à la place du client.',
    ),
    formes: chaineOuNull('Number Cake : les chiffres ou lettres demandés (« 25 »). null sinon.'),
    ecriture: chaineOuNull('Texte à écrire sur le gâteau, à la lettre. null si rien n’est demandé.'),
    note: chaineOuNull('Précision utile à l’atelier, courte. null sinon.'),
    decorations: listeDeChaines('Décorations demandées (Oreo, Kinder…). [] si aucune.'),
  },
  'Produit du catalogue. Aucun prix ici : il est lu au catalogue.',
);

const LIGNE_LIBRE = objet(
  {
    type: parmi(['libre'], 'Demande qui n’est pas au catalogue (chercher_catalogue n’a rien trouvé).'),
    libelle: chaine('Le titre dicté, tel quel.'),
    quantite: entierOuNull('Le nombre demandé. null si la discussion ne le dit pas.'),
    gateau: champPropose({ type: 'boolean' }, 'Est-ce un gâteau ? null si rien ne permet de le dire.'),
    unite: champPropose(
      { type: 'string' },
      'Ce que compte la quantité : « pièces », « personnes », « parts » ou un mot court. null si rien ne permet de le dire.',
    ),
    postes: champPropose(
      { type: 'array', items: { type: 'string', enum: [...POSTES_LIBRES] } },
      'Qui le fait : patissier, atelier, boulanger (un ou plusieurs), ou « tous » seul si on ne sait pas. null si rien ne permet de le dire.',
    ),
    prixDicteCentimes: entierOuNull(
      'Seulement si le MANAGER a dicté un prix pour cette ligne, en centimes. null sinon ; jamais déduit ni calculé.',
    ),
    gout: chaineOuNull('Goût demandé. null si rien n’est dit.'),
    ecriture: chaineOuNull('Texte à écrire, à la lettre. null sinon.'),
    note: chaineOuNull('Précision utile, courte. null sinon.'),
  },
  'Ligne libre, hors catalogue.',
);

const SCHEMA_BROUILLON = objet({
  client: chaineOuNull('Nom du client tel qu’écrit. null s’il n’est pas dans la discussion.'),
  telephone: chaineOuNull('Numéro du client tel qu’écrit. null s’il n’est pas dans la discussion.'),
  dateRetrait: chaineOuNull('Date de retrait AAAA-MM-JJ, calculée depuis la date du jour donnée. null si aucune date n’est dite.'),
  dateDite: chaineOuNull('Les mots de la date (« samedi », « demain ») quand vous l’avez calculée. null sinon.'),
  heureRetrait: chaineOuNull('Heure de retrait HH:MM. null si aucune heure n’est dite.'),
  remarques: chaineOuNull('Remarque générale sur la commande, courte. null sinon.'),
  lignes: {
    type: 'array',
    description: `Une ligne par produit demandé (au plus ${LIGNES_MAX_PROPOSITION}). Un burger avec deux viandes : deux lignes.`,
    items: { anyOf: [LIGNE_CATALOGUE, LIGNE_LIBRE] },
  },
});

const SCHEMA_QUESTION = objet({
  question: {
    description: 'Une seule question, quand la proposition serait fausse sans la réponse.',
    anyOf: [
      objet(
        {
          genre: parmi(['candidats'], 'Plusieurs produits du catalogue conviennent.'),
          pour: chaine('Les mots de la demande ambiguë.'),
          candidats: listeDeChaines(`De ${CANDIDATS_MIN} à ${CANDIDATS_MAX} clés rendues par chercher_catalogue.`),
        },
        'Le manager choisira parmi ces produits.',
      ),
      objet(
        {
          genre: parmi(['variante'], 'Le produit est au tarif, mais avec une variante demandée.'),
          produit: chaine('La clé du produit du tarif, rendue par chercher_catalogue.'),
          variante: chaine('La variante demandée, en quelques mots.'),
          demande: chaine('Les mots de la discussion.'),
        },
        'Ne choisissez pas : le manager décidera.',
      ),
      objet(
        {
          genre: parmi(['autre'], 'Une autre information manque.'),
          sujet: parmi(SUJETS_QUESTION, 'Ce qui manque.'),
          objet: chaineOuNull('Le produit ou la ligne visée. null si la question porte sur toute la commande.'),
          choix: listeDeChaines(`Réponses courtes possibles (au plus ${CHOIX_MAX}, ${LONGUEUR_CHOIX} caractères chacune). [] si aucune.`),
        },
        'La question est écrite par l’application à partir du sujet.',
      ),
    ],
  },
});

const SCHEMA_PRODUIT = objet({
  nom: chaine('Le nom du produit, tel que le manager l’écrit (60 caractères au plus à l’enregistrement).'),
  type: champPropose(
    parmi(TYPES_PRODUIT_PROPOSE, 'simple : un produit à la pièce ; tailles_fixes : un gâteau en tailles fixes ; tailles_puis_par_personne : tailles fixes jusqu’à 8 parts puis prix par personne ; par_personne : un gâteau vendu seulement par personne.'),
    'Le genre de produit. null si la discussion ne le dit pas.',
  ),
  rayon: champPropose(chaine('Un rayon du comptoir, tel que le manager l’écrit.'), 'Le rayon d’un produit simple. null si la discussion ne le dit pas : ne le déduisez pas.'),
  prixDicteCentimes: entierOuNull('Prix d’un produit simple, en centimes entiers, SEULEMENT si le manager l’a écrit. null sinon.'),
  tailles: {
    type: 'array',
    description: 'Tailles fixes d’un gâteau ([] sinon).',
    items: objet({
      parts: entier('Nombre de parts de la taille.'),
      prixDicteCentimes: entierOuNull('Prix de cette taille en centimes, SEULEMENT si le manager l’a écrit. null sinon.'),
    }),
  },
  prixParPersonneDicteCentimes: entierOuNull('Prix par personne en centimes, SEULEMENT si le manager l’a écrit. null sinon.'),
  minimum: entierOuNull('Minimum de parts d’un gâteau vendu seulement par personne, si le manager l’a dit. null sinon.'),
});

const SCHEMA_PRIX = objet({
  produitId: chaine('La clé « cle » rendue par chercher_catalogue, recopiée telle quelle.'),
  prixDicteCentimes: entier('Le nouveau prix écrit par le manager, en centimes entiers (> 0). Jamais calculé ni déduit.'),
});

const SCHEMA_ACTION_PRODUIT = objet({
  produitId: chaine('La clé « cle » d’un produit rendu par chercher_catalogue avec « ajoute » vrai.'),
  action: parmi(ACTIONS_PRODUIT, 'renommer, retirer de la vente, remettre en vente, ou fermer / ouvrir une taille du produit ajouté.'),
  nouveauNom: chaineOuNull('Le nouveau nom, pour « renommer » seulement. null sinon.'),
  parts: entierOuNull('Le nombre de parts de la taille, pour fermer_taille et ouvrir_taille seulement. null sinon.'),
});

const SCHEMA_TAILLE = objet({
  cle: chaine('La clé d’une taille listée dans « taillesReglables » par chercher_catalogue, recopiée telle quelle.'),
  fermer: { type: 'boolean', description: 'Vrai pour fermer la taille (on ne la vend plus), faux pour l’ouvrir.' },
});

export const OUTILS_ASSISTANT: readonly OutilIA[] = [
  {
    nom: OUTIL_CHERCHER,
    description:
      'Cherche des produits au catalogue de commande par leurs mots (casse et accents ignorés). Rend leurs clés, libellés, prix, minimums et choix à faire. À appeler avant toute ligne catalogue.',
    schema: objet({ recherche: chaine(`Un ou quelques mots du produit (${RECHERCHE_MAX} caractères au plus).`) }),
  },
  {
    nom: OUTIL_BROUILLON,
    description:
      'Propose un brouillon de commande. Rien n’est enregistré : le manager relit et confirme. Laissez null tout ce que la discussion ne dit pas.',
    schema: SCHEMA_BROUILLON,
  },
  {
    nom: OUTIL_QUESTION,
    description: 'Pose UNE question au manager quand une proposition serait fausse sans sa réponse.',
    schema: SCHEMA_QUESTION,
  },
  {
    nom: OUTIL_HORS_PORTEE,
    description: 'Dit que la demande n’est pas un brouillon de commande. L’application indique au manager où le faire.',
    schema: objet({ motif: parmi(MOTIFS_HORS_PORTEE, 'Le genre de demande.') }),
  },
  {
    nom: OUTIL_PRODUIT,
    description:
      'Propose d’AJOUTER un produit au tarif (produit simple à la pièce, ou gâteau). Rien n’est enregistré : le manager relit dans Réglages. Laissez null tout ce qu’il n’a pas dit, prix compris.',
    schema: SCHEMA_PRODUIT,
  },
  {
    nom: OUTIL_PRIX,
    description: 'Propose de CHANGER le prix d’un produit du catalogue, au prix que le manager a écrit. Rien n’est enregistré.',
    schema: SCHEMA_PRIX,
  },
  {
    nom: OUTIL_ACTION_PRODUIT,
    description:
      'Propose une action sur un produit AJOUTÉ par le manager (« ajoute: vrai » à la recherche) : le renommer, le retirer de la vente, le remettre, ou fermer / ouvrir l’une de ses tailles. Rien n’est enregistré.',
    schema: SCHEMA_ACTION_PRODUIT,
  },
  {
    nom: OUTIL_TAILLE,
    description:
      'Propose d’OUVRIR ou de FERMER une taille d’un gâteau du comptoir (« taillesReglables » à la recherche). Rien n’est enregistré : le manager confirme.',
    schema: SCHEMA_TAILLE,
  },
];

// ---------------------------------------------------------------------------
// Relecture des appels
// ---------------------------------------------------------------------------

export type QuestionProposee =
  | { genre: 'candidats'; pour: string; candidats: string[] }
  | { genre: 'variante'; produit: string; variante: string; demande: string }
  | { genre: 'autre'; sujet: SujetQuestion; objet: string | null; choix: string[] };

export type SortieOutil =
  | { outil: 'chercher'; recherche: string }
  | { outil: 'brouillon'; proposition: PropositionBrouillon }
  | { outil: 'question'; question: QuestionProposee }
  | { outil: 'hors_portee'; motif: MotifHorsPortee }
  | { outil: 'reglage'; proposition: PropositionReglage };

type Lu = { ok: true; sortie: SortieOutil } | { ok: false; raisons: string[] };

function estObjet(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Objet STRICT : toutes les clés attendues, aucune autre. */
function objetStrict(raisons: string[], chemin: string, v: unknown, attendues: readonly string[]): v is Record<string, unknown> {
  if (!estObjet(v)) {
    raisons.push(`${chemin} : un objet est attendu.`);
    return false;
  }
  const avant = raisons.length;
  for (const k of Object.keys(v)) if (!attendues.includes(k)) raisons.push(`${chemin}.${k} : champ inconnu, à retirer.`);
  for (const k of attendues) if (!(k in v)) raisons.push(`${chemin}.${k} : champ manquant.`);
  return raisons.length === avant;
}

/** Chaîne non vide d'au plus `max` caractères, espaces de bord retirés. */
function texteRequis(raisons: string[], chemin: string, v: unknown, max: number): string {
  if (typeof v !== 'string' || v.trim() === '') {
    raisons.push(`${chemin} : un texte non vide est attendu.`);
    return '';
  }
  const t = v.trim();
  if (t.length > max) raisons.push(`${chemin} : ${max} caractères au plus.`);
  return t;
}

function raisonCleInconnue(chemin: string, lecture?: LectureCatalogue, cle?: unknown): string {
  if (lecture && typeof cle === 'string' && produitDeLaLecture(lecture, cle, true)?.retire === true) {
    return `${chemin} : ce produit est retiré de la vente. Seule l'action « remettre » de ${OUTIL_ACTION_PRODUIT} s'y applique ; il ne peut entrer ni dans un brouillon, ni dans un prix, ni dans une taille.`;
  }
  return `${chemin} : clé inconnue du catalogue. Appelez ${OUTIL_CHERCHER} et reprenez une clé trouvée.`;
}

function lireQuestion(raisons: string[], v: unknown, lecture: LectureCatalogue): QuestionProposee | null {
  if (!estObjet(v)) {
    raisons.push('question : un objet est attendu.');
    return null;
  }
  if (v.genre === 'candidats') {
    if (!objetStrict(raisons, 'question', v, ['genre', 'pour', 'candidats'])) return null;
    const pour = texteRequis(raisons, 'question.pour', v.pour, LONGUEUR_OBJET);
    if (!Array.isArray(v.candidats) || v.candidats.length < CANDIDATS_MIN || v.candidats.length > CANDIDATS_MAX) {
      raisons.push(`question.candidats : de ${CANDIDATS_MIN} à ${CANDIDATS_MAX} clés.`);
      return null;
    }
    const candidats: string[] = [];
    v.candidats.forEach((c, i) => {
      if (typeof c !== 'string' || produitDeLaLecture(lecture, c) === null) raisons.push(raisonCleInconnue(`question.candidats[${i}]`, lecture, c));
      else if (candidats.includes(c)) raisons.push(`question.candidats[${i}] : clé en double.`);
      else candidats.push(c);
    });
    return { genre: 'candidats', pour, candidats };
  }
  if (v.genre === 'variante') {
    if (!objetStrict(raisons, 'question', v, ['genre', 'produit', 'variante', 'demande'])) return null;
    const produit = typeof v.produit === 'string' ? v.produit : '';
    if (produitDeLaLecture(lecture, produit) === null) raisons.push(raisonCleInconnue('question.produit', lecture, produit));
    return {
      genre: 'variante',
      produit,
      variante: texteRequis(raisons, 'question.variante', v.variante, LONGUEUR_VARIANTE),
      demande: texteRequis(raisons, 'question.demande', v.demande, LONGUEUR_DEMANDE),
    };
  }
  if (v.genre === 'autre') {
    if (!objetStrict(raisons, 'question', v, ['genre', 'sujet', 'objet', 'choix'])) return null;
    const sujet = SUJETS_QUESTION.find((s) => s === v.sujet);
    if (sujet === undefined) raisons.push(`question.sujet : un de ${SUJETS_QUESTION.join(', ')}.`);
    let objetQuestion: string | null = null;
    if (v.objet !== null) {
      const t = texteRequis(raisons, 'question.objet', v.objet, LONGUEUR_OBJET);
      objetQuestion = t === '' ? null : t;
    }
    if (!Array.isArray(v.choix) || v.choix.length > CHOIX_MAX) {
      raisons.push(`question.choix : une liste de ${CHOIX_MAX} réponses au plus ([] si aucune).`);
      return null;
    }
    const choix = v.choix.map((c, i) => texteRequis(raisons, `question.choix[${i}]`, c, LONGUEUR_CHOIX));
    // Une question de goût ou de produit sans bouton laisse le manager devant une page vide (essai du 13/12/2026).
    if ((sujet === 'gout' || sujet === 'produit' || sujet === 'rayon' || sujet === 'autre') && choix.length === 0) {
      raisons.push(`question.choix : donnez les réponses possibles lues par ${OUTIL_CHERCHER} ; si ce sont plusieurs produits du tarif, utilisez le genre « candidats » avec leurs clés.`);
    }
    return sujet === undefined ? null : { genre: 'autre', sujet, objet: objetQuestion, choix };
  }
  raisons.push('question.genre : « candidats », « variante » ou « autre ».');
  return null;
}

/** Relit une proposition de réglage : `genre` vient de l'outil, jamais de l'IA (un `genre` dans l'entrée est refusé). */
function lireReglage(genre: PropositionReglage['genre'], entree: unknown, lecture: LectureCatalogue): Lu {
  if (!estObjet(entree)) return { ok: false, raisons: ['entree : un objet est attendu.'] };
  if ('genre' in entree) return { ok: false, raisons: ['entree.genre : champ inconnu, à retirer.'] };
  const lu = lirePropositionReglage({ genre, ...entree });
  if (!lu.ok) return lu;
  const p = lu.proposition;
  const raisons: string[] = [];
  if (p.genre === 'prix') {
    if (produitDeLaLecture(lecture, p.produitId) === null) raisons.push(raisonCleInconnue('produitId', lecture, p.produitId));
  } else if (p.genre === 'action_produit') {
    const produit = produitDeLaLecture(lecture, p.produitId, true);
    if (produit === null) raisons.push(raisonCleInconnue('produitId'));
    else if (!produit.ajoute) {
      raisons.push(
        `produitId : ce produit vient du tarif importé, il ne se renomme ni ne se retire. Pour ouvrir ou fermer une taille de gâteau, utilisez ${OUTIL_TAILLE} ; sinon ${OUTIL_HORS_PORTEE} avec le motif produit_importe.`,
      );
    } else if (p.action === 'remettre' && !produit.retire) {
      raisons.push('produitId : ce produit est déjà en vente, il n\'y a rien à remettre.');
    } else if (p.action !== 'remettre' && produit.retire) {
      raisons.push(`produitId : ce produit est retiré de la vente. Seule l'action « remettre » s'y applique.`);
    }
  } else if (p.genre === 'taille') {
    if (produitDeLaLecture(lecture, p.cle) === null) {
      // Une taille que la lecture ne montre pas (le 10P retiré du comptoir) est le plus souvent une taille qui ne se règle pas.
      raisons.push(`${raisonCleInconnue('cle', lecture, p.cle)} Si cette taille n'existe pas au tarif ou ne se règle pas, appelez ${OUTIL_HORS_PORTEE} avec le motif taille_non_reglable.`);
    } else if (!lecture.produits.some((x) => x.taillesReglables.some((t) => t.cle === p.cle))) {
      raisons.push(`cle : cette taille ne se règle pas (seules celles de « taillesReglables » le peuvent). Appelez ${OUTIL_HORS_PORTEE} avec le motif taille_non_reglable.`);
    }
  }
  return raisons.length > 0 ? { ok: false, raisons } : { ok: true, sortie: { outil: 'reglage', proposition: p } };
}

/**
 * Revalide l'entrée d'un outil. Une clé de produit absente de `lecture` (ligne
 * catalogue, candidat, variante) est une raison : l'IA doit chercher d'abord.
 */
export function lireAppel(appel: AppelOutil, lecture: LectureCatalogue): Lu {
  const raisons: string[] = [];
  const entree = appel.entree;

  switch (appel.nom) {
    case OUTIL_CHERCHER: {
      if (!objetStrict(raisons, 'entree', entree, ['recherche'])) return { ok: false, raisons };
      const recherche = texteRequis(raisons, 'recherche', entree.recherche, RECHERCHE_MAX);
      return raisons.length > 0 ? { ok: false, raisons } : { ok: true, sortie: { outil: 'chercher', recherche } };
    }
    case OUTIL_BROUILLON: {
      const lu = lireProposition(entree);
      if (!lu.ok) return lu;
      lu.proposition.lignes.forEach((l, i) => {
        if (l.type === 'catalogue' && produitDeLaLecture(lecture, l.produitId) === null) {
          raisons.push(raisonCleInconnue(`lignes[${i}].produitId`, lecture, l.produitId));
        }
      });
      return raisons.length > 0 ? { ok: false, raisons } : { ok: true, sortie: { outil: 'brouillon', proposition: lu.proposition } };
    }
    case OUTIL_QUESTION: {
      if (!objetStrict(raisons, 'entree', entree, ['question'])) return { ok: false, raisons };
      const question = lireQuestion(raisons, entree.question, lecture);
      return raisons.length > 0 || question === null
        ? { ok: false, raisons }
        : { ok: true, sortie: { outil: 'question', question } };
    }
    case OUTIL_HORS_PORTEE: {
      if (!objetStrict(raisons, 'entree', entree, ['motif'])) return { ok: false, raisons };
      const motif = MOTIFS_HORS_PORTEE.find((m) => m === entree.motif);
      if (motif === undefined) return { ok: false, raisons: [`motif : un de ${MOTIFS_HORS_PORTEE.join(', ')}.`] };
      return { ok: true, sortie: { outil: 'hors_portee', motif } };
    }
    case OUTIL_PRODUIT:
      return lireReglage('produit', entree, lecture);
    case OUTIL_PRIX:
      return lireReglage('prix', entree, lecture);
    case OUTIL_ACTION_PRODUIT:
      return lireReglage('action_produit', entree, lecture);
    case OUTIL_TAILLE:
      return lireReglage('taille', entree, lecture);
    default:
      return {
        ok: false,
        raisons: [
          `Outil inconnu « ${appel.nom.slice(0, 60)} ». Outils possibles : ${OUTILS_ASSISTANT.map((o) => o.nom).join(', ')}.`,
        ],
      };
  }
}

/** Ce que l'IA reçoit après une recherche : JSON compact des produits trouvés (prix compris, lus au catalogue), ou « aucun produit ». */
export function resultatRecherche(produits: readonly ProduitCherchable[]): string {
  if (produits.length === 0) {
    return 'Aucun produit trouvé. Essayez un autre mot, ou proposez une ligne libre.';
  }
  // Champs vides retirés (null, '', false, []) : même sens pour l'IA (« absent = aucun », dit dans les consignes), un tiers d'unités en moins.
  return JSON.stringify({ produits }, (_cle, v) => (v === null || v === '' || v === false || (Array.isArray(v) && v.length === 0) ? undefined : v));
}
