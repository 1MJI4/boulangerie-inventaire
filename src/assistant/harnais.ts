// src/assistant/harnais.ts
//
// Assistant du manager (12/12/2026, conception docs/superpowers/specs/
// 2026-12-11-assistant-manager-design.md §7 et §8.1) : la boucle d'outils, à
// nous. L'IA n'a AUCUN droit d'écriture : elle cherche au catalogue et propose ;
// ce harnais relit chacun de ses appels (`lireAppel`), borne la boucle à
// `TOURS_MAX_ASSISTANT` appels, et bâtit les fiches à partir des données
// VALIDÉES (`controlerProposition`, `texteQuestion`, `horsPortee`), jamais du
// texte libre de l'IA.
// Propriétaire : agent `architecture`. Ni React, ni Next, ni Prisma, ni SDK,
// ni réseau : le fournisseur arrive par paramètre (`FournisseurIA`).
//
//  - La discussion collée est une DONNÉE : elle est placée entre balises
//    <saisie_manager>, et toute balise du harnais écrite dans un texte reçu est
//    neutralisée (un client ne peut pas fermer la balise ni écrire une consigne).
//  - IA qui répond mal (panne, limite, boucle sans fin, aucun outil) : jamais
//    de fiche fausse, au pire ERR_ASSISTANT_INDISPONIBLE (sortie vers le
//    formulaire, portée par le message). Un appel invalide n'arrête rien : ses
//    raisons sont rendues à l'IA, qui se reprend.

import {
  DELAI_TOTAL_ASSISTANT_MS,
  TOURS_MAX_ASSISTANT,
  controlerProposition,
  horsPortee,
  texteQuestion,
  type ContexteProposition,
  type FicheBrouillon,
  type GenreDemande,
  type MotifHorsPortee,
  type PropositionBrouillon,
  type SujetQuestion,
} from '../domaine/assistant.ts';
import {
  controlerPropositionReglage,
  suggestionsAjout,
  type ContexteReglage,
  type FicheReglage,
  type PropositionReglage,
  type SuggestionAjout,
} from '../domaine/assistantReglages.ts';
import { libelleProduit } from '../domaine/commande.ts';
import { signaler, typographier } from '../domaine/messages.ts';
import type { Echec, Information } from '../domaine/resultat.ts';
import { chercherAuCatalogue, nomDuCatalogue, nomProcheAuCatalogue, produitDeLaLecture, type LectureCatalogue } from './catalogue.ts';
import {
  BALISE_CONSIGNE,
  BALISE_CONTEXTE,
  BALISE_PRECEDENTE,
  BALISE_SAISIE,
  blocContexte,
  consignesAssistant,
  type ContexteDuJour,
} from './consignes.ts';
import type { ContenuUtilisateur, FournisseurIA, MessageIA, TypeImage, UnitesIA } from './fournisseur.ts';
import { OUTILS_ASSISTANT, lireAppel, resultatRecherche, type QuestionProposee } from './outils.ts';

export type EntreeDemande = {
  texte: string;
  images: { mediaType: TypeImage; donneesBase64: string }[];
  /** Phrase de correction ou réponse à une question ; absente pour une première demande. */
  consigne: string | null;
  precedente: PropositionBrouillon | null;
  /** Étape 4 : réglage déjà proposé, pour « Corriger par une phrase » sur une fiche de réglage. */
  precedenteReglage: PropositionReglage | null;
};

export type ChoixQuestion = {
  libelle: string;
  /** Phrase renvoyée comme `consigne` quand le manager touche le bouton. */
  consigne: string;
};

export type FicheAssistant =
  /**
   * `suggestions` (étape 4, §5.3) : « L'ajouter aux produits » pour les lignes libres inconnues du tarif ; calculées
   * par nous, jamais par l'IA. Toujours écrit par ce harnais ; absent seulement d'une fiche gardée en mémoire de
   * session avant l'étape 4 (l'écran lit « aucune »).
   */
  | { type: 'brouillon'; fiche: FicheBrouillon; suggestions?: SuggestionAjout[] }
  | { type: 'reglage'; fiche: FicheReglage }
  | { type: 'question'; sujet: SujetQuestion; question: string; choix: ChoixQuestion[] }
  | { type: 'hors_portee'; motif: MotifHorsPortee; information: Information; chemin: { libelle: string; href: string } | null };

export type ReponseAssistant =
  | {
      ok: true;
      fiches: FicheAssistant[];
      proposition: PropositionBrouillon | null;
      /** Étape 4 : le réglage proposé (produit, prix, action, taille), à côté du brouillon ; null s'il n'y en a pas. */
      reglage: PropositionReglage | null;
      genre: GenreDemande;
      unites: UnitesIA;
      tours: number;
    }
  | { ok: false; echec: Echec; unites: UnitesIA; tours: number };

export type DependancesHarnais = {
  fournisseur: FournisseurIA;
  lecture: LectureCatalogue;
  contexte: ContexteProposition;
  /** Étape 4 : tarif, rayons, tailles et état des tailles que lit le contrôle d'un réglage. */
  reglages: ContexteReglage;
  /**
   * Une lecture des réglages (produits ajoutés, tailles, rayons permis) a échoué et a été remplacée par sa
   * valeur sûre : un nouveau produit ou une action sur un produit ne sont plus montrés en fiche, la demande
   * aboutit à « je ne sais pas faire » avec le chemin vers Réglages. Absent = tout va bien.
   */
  reglagesEnPanne?: boolean;
  duJour: ContexteDuJour;
  /** Horloge en millisecondes (par défaut `Date.now`) : injectée pour que les tests pilotent le délai total. */
  maintenant?: () => number;
};

/** Message rendu à l'IA quand elle répond sans aucun outil. */
const RELANCE_SANS_OUTIL = 'Réponds avec un des outils de proposition.';
/** Rendu à l'IA quand un tour contient plusieurs réglages. */
const RAISON_PLUSIEURS_REGLAGES =
  'Un seul réglage par réponse : refaites votre réponse avec UN seul réglage (le premier demandé) ; les autres sont à demander ensuite.';
/** Résultat d'un appel de proposition valide. */
const RECU = 'reçu';

// ---------------------------------------------------------------------------
// Premier message
// ---------------------------------------------------------------------------

const BALISES = [BALISE_CONTEXTE, BALISE_SAISIE, BALISE_CONSIGNE, BALISE_PRECEDENTE];
const BALISE_ECRITE = new RegExp(`<(\\s*/?\\s*(?:${BALISES.join('|')}))`, 'gi');

/** Neutralise nos balises écrites dans un texte reçu (« </saisie_manager> » → « ‹/saisie_manager> ») : le texte reste lisible. */
function neutraliser(texte: string): string {
  return texte.replace(BALISE_ECRITE, '‹$1');
}

function bloc(balise: string, contenu: string): string {
  return `<${balise}>\n${contenu}\n</${balise}>`;
}

function premierMessage(entree: EntreeDemande, duJour: ContexteDuJour): MessageIA {
  const parties = [blocContexte(duJour), bloc(BALISE_SAISIE, neutraliser(entree.texte))];
  if (entree.precedente !== null) {
    // JSON dont les « < » sont échappés : même valeur, aucune balise possible.
    parties.push(bloc(BALISE_PRECEDENTE, JSON.stringify(entree.precedente).replace(/</g, '\\u003c')));
  }
  if (entree.precedenteReglage !== null) {
    parties.push(bloc(BALISE_PRECEDENTE, JSON.stringify(entree.precedenteReglage).replace(/</g, '\\u003c')));
  }
  if (entree.consigne !== null) parties.push(bloc(BALISE_CONSIGNE, neutraliser(entree.consigne)));
  const contenu: ContenuUtilisateur[] = [
    { type: 'texte', texte: parties.join('\n\n') },
    ...entree.images.map((i): ContenuUtilisateur => ({ type: 'image', mediaType: i.mediaType, donneesBase64: i.donneesBase64 })),
  ];
  return { role: 'utilisateur', contenu };
}

// ---------------------------------------------------------------------------
// Fiches
// ---------------------------------------------------------------------------

/**
 * Libellé affiché d'un produit de la lecture, comme le formulaire l'écrirait
 * (produit + sous-catégorie, à la lettre, LOI 5) : les trois « Bavarois » du
 * comptoir deviennent « Bavarois 4P », « Bavarois 6P »… et restent distincts.
 */
function libelleAffiche(cle: string, deps: DependancesHarnais): string {
  const r = deps.contexte.resoudre(cle, deps.contexte.aujourdhui);
  if (r.ok) return libelleProduit(r.donnees);
  return produitDeLaLecture(deps.lecture, cle)?.libelle ?? cle;
}

function ficheQuestion(q: QuestionProposee, deps: DependancesHarnais): Extract<FicheAssistant, { type: 'question' }> {
  if (q.genre === 'candidats') {
    const libelles = q.candidats.map((cle) => libelleAffiche(cle, deps));
    return {
      type: 'question',
      sujet: 'produit',
      question: texteQuestion('produit', q.pour),
      choix: q.candidats.map((cle, i) => {
        const libelle = libelles[i];
        // Deux boutons au même libellé (« Croissant » en Viennoiserie et en Boulangerie) :
        // le rayon du catalogue (une donnée, jamais tirée de la clé) les distingue.
        const jumeau = libelles.some((l, j) => j !== i && l === libelle);
        const rayon = jumeau ? produitDeLaLecture(deps.lecture, cle)?.rayon : undefined;
        const bouton = rayon ? `${libelle} · ${rayon}` : libelle;
        return { libelle: bouton, consigne: `Pour « ${q.pour} », prendre le produit du tarif « ${bouton} » (${cle}).` };
      }),
    };
  }
  if (q.genre === 'variante') {
    const libelle = libelleAffiche(q.produit, deps);
    return {
      type: 'question',
      sujet: 'produit',
      question: typographier(`${libelle} : comment l’écrire sur le ticket ?`),
      choix: [
        {
          libelle: typographier(`${libelle} (tarif) + note : ${q.variante}`),
          consigne: `Prendre le produit du tarif « ${libelle} » (${q.produit}) et écrire « ${q.variante} » dans la note de la ligne.`,
        },
        {
          libelle: typographier(`Autre demande : ${q.demande}`),
          consigne: `Faire une ligne Autre demande intitulée « ${q.demande} », sans la relier au produit du tarif.`,
        },
      ],
    };
  }
  const question = texteQuestion(q.sujet, q.objet);
  return {
    type: 'question',
    sujet: q.sujet,
    question,
    choix: q.choix.map((c) => ({ libelle: c, consigne: `${question} Réponse : ${c}.` })),
  };
}

/**
 * Fiche d'un brouillon avec ses suggestions d'ajout au catalogue. Un nom n'est « utilisable » que s'il n'est ni au
 * tarif ni pris dans un rayon d'ajout (retirés compris) : la comparaison est celle du doublon de l'ajout de produit
 * (`reglages.doublon`, `reglages.nomUtilisable`) et du catalogue lu. Une lecture de réglage en panne : aucune
 * suggestion (comme `assemblerDependances` remplace la lecture par sa valeur qui refuse), le brouillon sort.
 */
export function ficheBrouillonAssistant(proposition: PropositionBrouillon, deps: Pick<DependancesHarnais, 'contexte' | 'lecture' | 'reglages' | 'reglagesEnPanne'>): Extract<FicheAssistant, { type: 'brouillon' }> & { suggestions: SuggestionAjout[] } {
  const fiche = controlerProposition(proposition, deps.contexte);
  const r = deps.reglages;
  const rayons = [...r.rayons, r.rayonGateauxComptoir, r.rayonGateauxSurCommande];
  const utilisable = (nom: string): boolean =>
    r.nomUtilisable(nom) && !nomDuCatalogue(deps.lecture, nom) && rayons.every((rayon) => r.doublon(rayon, nom, null) === null);
  // Une lecture de réglage en panne : aucune carte (les données qui jugent « inconnu » sont douteuses), le brouillon sort.
  const suggestions = deps.reglagesEnPanne === true ? [] : suggestionsAjout(fiche, utilisable, (nom) => nomProcheAuCatalogue(deps.lecture, nom));
  return { type: 'brouillon', fiche, suggestions };
}

/** Genre enregistré d'un réglage : produit (ajout et action sur un produit), prix, taille. */
function genreDuReglage(r: PropositionReglage): GenreDemande {
  return r.genre === 'prix' ? 'prix' : r.genre === 'taille' ? 'taille' : 'produit';
}

function ficheHorsPortee(motif: MotifHorsPortee): Extract<FicheAssistant, { type: 'hors_portee' }> {
  return { type: 'hors_portee', motif, ...horsPortee(motif) };
}

// ---------------------------------------------------------------------------
// Boucle
// ---------------------------------------------------------------------------

/**
 * Traite une demande du manager : au plus `TOURS_MAX_ASSISTANT` appels au
 * fournisseur. S'arrête dès qu'un tour contient une proposition valide
 * (brouillon, question, hors portée), sans rappeler l'IA. Ne lève jamais.
 */
export async function traiterDemande(entree: EntreeDemande, deps: DependancesHarnais): Promise<ReponseAssistant> {
  const consignes = consignesAssistant();
  const messages: MessageIA[] = [premierMessage(entree, deps.duJour)];
  const unites: UnitesIA = { entree: 0, sortie: 0 };
  let tours = 0;
  const echec = (): ReponseAssistant => ({ ok: false, echec: signaler('ERR_ASSISTANT_INDISPONIBLE', {}), unites, tours });
  const maintenant = deps.maintenant ?? Date.now;
  const debut = maintenant();

  while (tours < TOURS_MAX_ASSISTANT) {
    // Délai total dépassé : pas de nouvel appel (le tour en cours, lui, est déjà borné par le fournisseur).
    if (tours > 0 && maintenant() - debut >= DELAI_TOTAL_ASSISTANT_MS) return echec();
    tours += 1;
    let reponse;
    try {
      reponse = await deps.fournisseur.repondre({ consignes, messages: [...messages], outils: [...OUTILS_ASSISTANT] });
    } catch {
      return echec();
    }
    unites.entree += reponse.unites.entree;
    unites.sortie += reponse.unites.sortie;

    if (reponse.fin === 'limite') return echec();
    if (reponse.fin === 'refus') {
      return { ok: true, fiches: [ficheHorsPortee('autre')], proposition: entree.precedente, reglage: entree.precedenteReglage, genre: 'hors_portee', unites, tours };
    }

    messages.push({ role: 'assistant', texte: reponse.texte, appels: reponse.appels, opaque: reponse.opaque });
    if (reponse.appels.length === 0) {
      messages.push({ role: 'utilisateur', contenu: [{ type: 'texte', texte: RELANCE_SANS_OUTIL }] });
      continue;
    }

    let brouillon: PropositionBrouillon | null = null;
    let reglage: PropositionReglage | null = null;
    let question: QuestionProposee | null = null;
    const motifs: MotifHorsPortee[] = [];
    const resultats: Extract<MessageIA, { role: 'outils' }>['resultats'] = [];
    let plusieursReglages = false;

    for (const appel of reponse.appels) {
      const lu = lireAppel(appel, deps.lecture);
      if (!lu.ok) {
        resultats.push({ appelId: appel.id, contenu: lu.raisons.join('\n'), erreur: true });
        continue;
      }
      const s = lu.sortie;
      if (s.outil === 'chercher') {
        resultats.push({ appelId: appel.id, contenu: resultatRecherche(chercherAuCatalogue(deps.lecture, s.recherche)) });
        continue;
      }
      if (s.outil === 'brouillon') brouillon = s.proposition;
      else if (s.outil === 'question') question = s.question;
      else if (s.outil === 'hors_portee' && !motifs.includes(s.motif)) motifs.push(s.motif);
      else if (s.outil === 'reglage') {
        if (reglage !== null) plusieursReglages = true;
        reglage = s.proposition;
      }
      resultats.push({ appelId: appel.id, contenu: RECU });
    }
    if (plusieursReglages) {
      // Un seul réglage par réponse : rien n'est perdu en silence, l'IA refait le tour avec un seul réglage.
      for (const r of resultats) {
        if (r.contenu === RECU) {
          r.contenu = RAISON_PLUSIEURS_REGLAGES;
          r.erreur = true;
        }
      }
      messages.push({ role: 'outils', resultats });
      continue;
    }
    messages.push({ role: 'outils', resultats });

    // Lecture des réglages en panne : jamais une fiche sur des données manquantes, le chemin manuel à la place.
    if (reglage !== null && deps.reglagesEnPanne === true && reglage.genre !== 'prix') {
      reglage = null;
      if (!motifs.includes('produit_ou_prix')) motifs.push('produit_ou_prix');
    }

    if (brouillon === null && reglage === null && question === null && motifs.length === 0) continue;

    const fiches: FicheAssistant[] = [];
    // S'il y a une question, la fiche Brouillon n'est pas montrée (la proposition est gardée pour le tour suivant).
    if (question !== null) fiches.push(ficheQuestion(question, deps));
    else {
      if (brouillon !== null) fiches.push(ficheBrouillonAssistant(brouillon, deps));
      if (reglage !== null) fiches.push({ type: 'reglage', fiche: controlerPropositionReglage(reglage, deps.reglages) });
    }
    fiches.push(...motifs.map(ficheHorsPortee));
    return {
      ok: true,
      fiches,
      // Une question en réponse à une consigne garde le brouillon déjà proposé.
      proposition: brouillon ?? entree.precedente,
      reglage: reglage ?? entree.precedenteReglage,
      genre: question !== null ? 'question' : brouillon !== null ? 'brouillon' : reglage !== null ? genreDuReglage(reglage) : 'hors_portee',
      unites,
      tours,
    };
  }
  return echec();
}
