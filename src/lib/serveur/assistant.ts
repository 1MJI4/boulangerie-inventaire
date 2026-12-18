// src/lib/serveur/assistant.ts
//
// Assistant du manager (12/12/2026, conception docs/superpowers/specs/
// 2026-12-11-assistant-manager-design.md §7.5 et §8.1) : ce dont la route
// /api/assistant a besoin côté serveur.
// Propriétaires : `securite` (configuration, plafond, journal), `base-donnees`
// (lectures et écritures de la table DemandeAssistant).
//
//  - Configuration : lue dans l'environnement du serveur, une fois. Absente →
//    l'assistant n'existe pas (GET répond `disponible: false`). La clé n'est
//    jamais journalisée ni renvoyée.
//  - DemandeAssistant : JAMAIS de donnée client (nom, téléphone, remarques,
//    écriture, note, texte ou image de la discussion). Le résumé est exactement
//    celui de `resumerBrouillon` (domaine) ; une question ou une fiche hors
//    portée ne garde que son sujet ou son motif. Conservation 6 mois.
//  - Plafond : demandes de CET appareil depuis minuit à Bruxelles ; un échec
//    compte (il a coûté un appel). La ligne est RÉSERVÉE (compte + création à
//    la suite) avant l'appel à l'IA, puis complétée : des demandes parallèles
//    ne dépassent pas le plafond de plus d'une ou deux.
//  - Journal : une ligne par échec, sans le message du fournisseur, ni le texte,
//    ni la proposition, ni la fiche (nom de la classe d'erreur et statut seulement).
//
// Testable avec `node --test` : le client Prisma est un paramètre facultatif
// (le vrai n'est chargé qu'à l'appel, comme la lecture du catalogue en base).

import {
  CONSERVATION_DEMANDES_MOIS,
  PLAFOND_DEMANDES_PAR_JOUR,
  TOURS_MAX_ASSISTANT,
  controlerProposition,
  resumerBrouillon,
  type PropositionBrouillon,
  type ChampCorrigeable,
  type GenreDemande,
  type IssueDemande,
  type ResumeDemande,
} from '../../domaine/assistant.ts';
import { controlerPropositionReglage, resumerReglage, type ContexteReglage, type GateauReglableVue, type PropositionReglage } from '../../domaine/assistantReglages.ts';
import { estDateISO, formaterDate, type JourFerme } from '../../domaine/calendrier.ts';
import { JOURS_ISO_CLES, REGLES_FORME, type ReglementCommande } from '../../domaine/constantes.ts';
import { signaler } from '../../domaine/messages.ts';
import { nomJour, nomJourIso } from '../../domaine/reglement.ts';
import { succes, type Echec, type Resultat } from '../../domaine/resultat.ts';
import type { ContexteAjout } from '../../domaine/ajoutProduit.ts';
import type { ResoudreProduit } from '../../domaine/commande.ts';
import type { PrixRegle, ProduitRegle } from '../../domaine/types.ts';
import { GOUTS_SUR_COMMANDE } from '../../catalogue/goutsSurCommande.ts';
import { RACCOURCIS_GATEAUX } from '../../catalogue/raccourcisGateaux.ts';
import { LIBELLES_SELON_GOUT } from '../../catalogue/libellesSelonGout.ts';
import { clesHorsCommande, lectureDepuisRayons } from '../../assistant/catalogue.ts';
import { CORRESPONDANCES_COMPTOIR } from '../../catalogue/correspondancesComptoir.ts';
import { lireGateauxReglables, lireTaillesInterdites } from '../../catalogue/taillesBase.ts';
import type { ContexteDuJour } from '../../assistant/consignes.ts';
import type { FinReponse, FournisseurIA } from '../../assistant/fournisseur.ts';
import { traiterDemande, type DependancesHarnais, type FicheAssistant, type ReponseAssistant } from '../../assistant/harnais.ts';
import type { ContexteProposition } from '../../domaine/assistant.ts';
import { verifierClesPrecedente, verifierClesReglage, type CorpsControle, type CorpsControleReglage, type CorpsDemande, type CorpsIssue } from '../../app/api/assistant/corps.ts';
import { lireConfigurationAssistant, type ConfigurationAssistant } from '../../assistant/fournisseurs/index.ts';
import { FUSEAU, dateDuJour } from '../dateProduction.ts';
import { journaliser } from '../journal.ts';

// ---------------------------------------------------------------------------
// Configuration (environnement du serveur)
// ---------------------------------------------------------------------------

let configurationLue: { valeur: ConfigurationAssistant | null } | null = null;

/**
 * Fournisseur, modèle et clé de l'assistant, lus une fois dans l'environnement
 * du serveur (ANTHROPIC_API_KEY, ASSISTANT_FOURNISSEUR, ASSISTANT_MODELE).
 * null → assistant absent, noté une fois au journal (jamais la clé).
 */
export function configurationAssistant(): ConfigurationAssistant | null {
  if (configurationLue === null) {
    const valeur = lireConfigurationAssistant(process.env);
    if (valeur === null) {
      journaliser({
        niveau: 'info',
        code: 'INFO_HYPOTHESE',
        route: '/api/assistant',
        piste: 'ANTHROPIC_API_KEY absente ou ASSISTANT_FOURNISSEUR inconnu : assistant du manager désactivé.',
      });
    }
    configurationLue = { valeur };
  }
  return configurationLue.valeur;
}

// ---------------------------------------------------------------------------
// Client Prisma (paramètre facultatif)
// ---------------------------------------------------------------------------

type DonneesDemande = {
  appareil: string;
  genre: GenreDemande;
  resume: ResumeDemande;
  libellesLibres: string[];
  issue: IssueDemande | null;
  champsCorriges: ChampCorrigeable[];
  fournisseur: string;
  modele: string;
  unitesEntree: number;
  unitesSortie: number;
  tours: number;
};

/** Ce que ce module utilise de la table DemandeAssistant (le client Prisma le satisfait). */
export interface DelegueDemandes {
  count(args: { where: { appareil: string; creeLe: { gte: Date } } }): Promise<number>;
  create(args: { data: DonneesDemande; select: { id: true } }): Promise<{ id: number }>;
  update(args: {
    where: { id: number };
    data: Omit<DonneesDemande, 'appareil' | 'champsCorriges' | 'fournisseur' | 'modele'>;
    select: { id: true };
  }): Promise<{ id: number }>;
  updateMany(args: {
    where: { id: number; appareil: string; issue: null };
    data: { issue: IssueDemande; issueLe: Date; champsCorriges?: ChampCorrigeable[] };
  }): Promise<{ count: number }>;
  deleteMany(args: { where: { creeLe: { lt: Date } } }): Promise<{ count: number }>;
}

export interface ClientDemandes {
  demandeAssistant: DelegueDemandes;
  $transaction<T>(f: (tx: { demandeAssistant: DelegueDemandes }) => Promise<T>): Promise<T>;
}

async function clientParDefaut(): Promise<ClientDemandes> {
  const { prisma } = await import('@/lib/prisma');
  return prisma;
}

// ---------------------------------------------------------------------------
// Plafond par appareil et par jour de Bruxelles
// ---------------------------------------------------------------------------

/** Décalage de Bruxelles sur UTC à cet instant, en minutes (+60 en hiver, +120 en été). */
function decalageBruxellesMinutes(instant: Date): number {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: FUSEAU,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(instant)
      .map((x) => [x.type, x.value]),
  );
  const commeUtc = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour) % 24, Number(p.minute), Number(p.second));
  return Math.round((commeUtc - instant.getTime()) / 60_000);
}

/** Instant de minuit, à Bruxelles, du jour de Bruxelles de `maintenant`. */
export function debutDuJourBruxelles(maintenant: Date): Date {
  const minuitUtc = Date.parse(`${dateDuJour(maintenant)}T00:00:00Z`);
  // Deux passes : le décalage de minuit peut différer de celui de 00:00 UTC.
  const essai = minuitUtc - decalageBruxellesMinutes(new Date(minuitUtc)) * 60_000;
  return new Date(minuitUtc - decalageBruxellesMinutes(new Date(essai)) * 60_000);
}

/** Demandes faites aujourd'hui (jour de Bruxelles) par cet appareil, échecs compris. */
export async function demandesDuJour(appareil: string, maintenant: Date, client?: ClientDemandes): Promise<number> {
  const c = client ?? (await clientParDefaut());
  return c.demandeAssistant.count({ where: { appareil, creeLe: { gte: debutDuJourBruxelles(maintenant) } } });
}

// ---------------------------------------------------------------------------
// Enregistrement d'une demande — jamais de donnée client
// ---------------------------------------------------------------------------

const RESUME_VIDE: ResumeDemande = { lignes: [], champs: [], blocages: [] };

/** Genre, résumé, libellés libres et issue d'une réponse du harnais. */
function ligneDeLaReponse(reponse: ReponseAssistant): Pick<DonneesDemande, 'genre' | 'resume' | 'libellesLibres' | 'issue'> {
  if (!reponse.ok) return { genre: 'echec', resume: { ...RESUME_VIDE }, libellesLibres: [], issue: null };
  const brouillon = reponse.fiches.find((f) => f.type === 'brouillon');
  const reglage = reponse.fiches.find((f) => f.type === 'reglage');
  const question = reponse.fiches.find((f) => f.type === 'question');
  const horsPortee = reponse.fiches.find((f) => f.type === 'hors_portee');
  // Un brouillon et un réglage dans la même réponse : le résumé est celui du brouillon.
  const resume = brouillon
    ? resumerBrouillon(brouillon.fiche)
    : { resume: reglage ? resumerReglage(reglage.fiche) : { ...RESUME_VIDE }, libellesLibres: [] };
  const seuleHorsPortee = reponse.fiches.length === 1 && horsPortee !== undefined;
  return {
    genre: reponse.genre,
    resume: {
      ...resume.resume,
      ...(question ? { sujet: question.sujet } : {}),
      ...(horsPortee ? { motif: horsPortee.motif } : {}),
    },
    libellesLibres: resume.libellesLibres,
    issue: seuleHorsPortee ? 'hors_portee' : null,
  };
}

/**
 * RÉSERVE la ligne d'une demande AVANT d'appeler l'IA : compte du jour puis
 * création, à la suite, dans une transaction. La ligne naît « echec » (résumé
 * vide, 0 unité) : une demande coupée en route compte honnêtement comme un
 * échec, et une demande lancée pendant qu'une autre attend l'IA la voit dans
 * son compte. null : plafond atteint, rien n'est créé.
 */
export async function reserverDemande(
  d: { appareil: string; config: ConfigurationAssistant; maintenant: Date },
  client?: ClientDemandes,
): Promise<number | null> {
  const c = client ?? (await clientParDefaut());
  const depuis = debutDuJourBruxelles(d.maintenant);
  return c.$transaction(async (tx) => {
    const deja = await tx.demandeAssistant.count({ where: { appareil: d.appareil, creeLe: { gte: depuis } } });
    if (deja >= PLAFOND_DEMANDES_PAR_JOUR) return null;
    const cree = await tx.demandeAssistant.create({
      data: {
        appareil: d.appareil,
        genre: 'echec',
        resume: { ...RESUME_VIDE },
        libellesLibres: [],
        issue: null,
        champsCorriges: [],
        fournisseur: d.config.fournisseur,
        modele: d.config.modele,
        unitesEntree: 0,
        unitesSortie: 0,
        tours: 0,
      },
      select: { id: true },
    });
    return cree.id;
  });
}

/**
 * Complète la ligne réservée avec la réponse du harnais (genre, résumé sans
 * donnée client, libellés libres, issue, unités, tours). `remplace` (« corriger
 * par une phrase ») : si c'est une demande de CET appareil sans issue, elle
 * passe à « remplacee » dans la même transaction — seulement si l'assistant a
 * répondu (après un échec, l'ancienne fiche reste à l'écran).
 */
export async function completerDemande(
  d: { id: number; appareil: string; reponse: ReponseAssistant; remplace: number | null },
  client?: ClientDemandes,
): Promise<void> {
  const c = client ?? (await clientParDefaut());
  const remplace = d.reponse.ok && d.remplace !== d.id ? d.remplace : null;
  await c.$transaction(async (tx) => {
    await tx.demandeAssistant.update({
      where: { id: d.id },
      data: {
        ...ligneDeLaReponse(d.reponse),
        unitesEntree: d.reponse.unites.entree,
        unitesSortie: d.reponse.unites.sortie,
        tours: d.reponse.tours,
      },
      select: { id: true },
    });
    if (remplace !== null) {
      await tx.demandeAssistant.updateMany({
        where: { id: remplace, appareil: d.appareil, issue: null },
        data: { issue: 'remplacee', issueLe: new Date() },
      });
    }
  });
}

export type IssueExecution =
  | { type: 'refus'; echec: Echec }
  | { type: 'reponse'; demandeId: number; reponse: ReponseAssistant };

/**
 * Une demande, de bout en bout, dans cet ordre : catalogue du jour ; clés de
 * la `precedente` relues contre lui (refus sans rien réserver) ; réservation
 * (plafond) ; harnais ; ligne complétée. Le fournisseur et la lecture du
 * contexte arrivent par paramètre (testables sans réseau ni base).
 * Une exception après la réservation laisse la ligne « echec », comptée.
 */
export async function executerDemande(
  d: {
    appareil: string;
    corps: CorpsDemande;
    config: ConfigurationAssistant;
    maintenant: Date;
    route: string;
    fournisseur: FournisseurIA;
    chargerDependances?: (maintenant: Date, route: string) => Promise<Omit<DependancesHarnais, 'fournisseur'>>;
  },
  client?: ClientDemandes,
): Promise<IssueExecution> {
  const deps = await (d.chargerDependances ?? dependancesServeur)(d.maintenant, d.route);
  const cleInconnue =
    verifierClesPrecedente(d.corps.precedente, deps.lecture) ?? verifierClesReglage(d.corps.precedenteReglage, deps.lecture, 'precedenteReglage');
  if (cleInconnue) return { type: 'refus', echec: cleInconnue };

  const demandeId = await reserverDemande({ appareil: d.appareil, config: d.config, maintenant: d.maintenant }, client);
  if (demandeId === null) {
    return { type: 'refus', echec: signaler('ERR_ASSISTANT_PLAFOND', { plafond: PLAFOND_DEMANDES_PAR_JOUR }) };
  }

  const { demandePrecedente, ...entree } = d.corps;
  const reponse = await traiterDemande(entree, { ...deps, fournisseur: d.fournisseur });
  await completerDemande({ id: demandeId, appareil: d.appareil, reponse, remplace: demandePrecedente }, client);
  return { type: 'reponse', demandeId, reponse };
}

export type IssueControle =
  | { type: 'refus'; echec: Echec }
  | {
      type: 'reponse';
      demandeId: number;
      fiches: FicheAssistant[];
      proposition: PropositionBrouillon | null;
      reglage: PropositionReglage | null;
    };

/**
 * Revérification d'une fiche modifiée à l'écran (champ rempli ou changé à la main) :
 * même chemin que la réponse de l'IA — catalogue du jour, clés de la proposition
 * relues contre lui, `controlerProposition` — mais SANS fournisseur, SANS ligne
 * `DemandeAssistant` (donc sans plafond), et sans rien garder de la proposition
 * (nom, téléphone…). Aucun accès à la base en écriture : cette fonction n'en reçoit pas.
 */
export async function controlerDemande(
  d: {
    corps: CorpsControle | CorpsControleReglage;
    maintenant: Date;
    route: string;
    chargerDependances?: (maintenant: Date, route: string) => Promise<Omit<DependancesHarnais, 'fournisseur'>>;
  },
): Promise<IssueControle> {
  const deps = await (d.chargerDependances ?? dependancesServeur)(d.maintenant, d.route);
  if ('reglage' in d.corps) {
    const inconnue = verifierClesReglage(d.corps.reglage, deps.lecture, 'reglage');
    if (inconnue) return { type: 'refus', echec: inconnue };
    return {
      type: 'reponse',
      demandeId: d.corps.demandePrecedente,
      fiches: [{ type: 'reglage', fiche: controlerPropositionReglage(d.corps.reglage, deps.reglages) }],
      proposition: null,
      reglage: d.corps.reglage,
    };
  }
  const cleInconnue = verifierClesPrecedente(d.corps.proposition, deps.lecture, 'proposition');
  if (cleInconnue) return { type: 'refus', echec: cleInconnue };
  return {
    type: 'reponse',
    demandeId: d.corps.demandePrecedente,
    fiches: [{ type: 'brouillon', fiche: controlerProposition(d.corps.proposition, deps.contexte) }],
    proposition: d.corps.proposition,
    reglage: null,
  };
}

/** GET : disponible seulement pour l'appareil du manager, et si le serveur est configuré. */
export function assistantDisponible(estAppareilManager: boolean, config: ConfigurationAssistant | null): boolean {
  return estAppareilManager && config !== null;
}

/** Issue notée par l'écran. false si la demande n'est pas à cet appareil ou a déjà une issue. */
export async function noterIssue(appareil: string, corps: CorpsIssue, client?: ClientDemandes): Promise<boolean> {
  const c = client ?? (await clientParDefaut());
  const r = await c.demandeAssistant.updateMany({
    where: { id: corps.id, appareil, issue: null },
    data: { issue: corps.issue, champsCorriges: corps.champsCorriges, issueLe: new Date() },
  });
  return r.count > 0;
}

/** Efface les demandes de plus de CONSERVATION_DEMANDES_MOIS mois. */
export async function purgerAnciennesDemandes(maintenant: Date, client?: ClientDemandes): Promise<void> {
  const c = client ?? (await clientParDefaut());
  const limite = new Date(maintenant.getTime());
  limite.setUTCMonth(limite.getUTCMonth() - CONSERVATION_DEMANDES_MOIS);
  await c.demandeAssistant.deleteMany({ where: { creeLe: { lt: limite } } });
}

// ---------------------------------------------------------------------------
// Journal des échecs — jamais le message du fournisseur, ni le texte
// ---------------------------------------------------------------------------

type Observation = { genre: string | null; statut: number | null; fin: FinReponse | null };

/** Nom de la classe d'une erreur (« RateLimitError »), jamais son message. */
function nomDeClasse(e: unknown): string {
  if (e instanceof Error) return e.constructor.name || e.name;
  return typeof e;
}

/**
 * Enveloppe le fournisseur pour retenir, sans la montrer, la cause d'un échec
 * (le harnais avale les exceptions) : classe d'erreur, statut, dernière fin.
 */
export function observerFournisseur(f: FournisseurIA): { fournisseur: FournisseurIA; observation: () => Observation } {
  const obs: Observation = { genre: null, statut: null, fin: null };
  return {
    fournisseur: {
      nom: f.nom,
      modele: f.modele,
      async repondre(requete) {
        try {
          const r = await f.repondre(requete);
          obs.fin = r.fin;
          return r;
        } catch (e) {
          obs.genre = nomDeClasse(e);
          const statut = (e as { status?: unknown } | null)?.status;
          obs.statut = typeof statut === 'number' ? statut : null;
          throw e;
        }
      },
    },
    observation: () => ({ ...obs }),
  };
}

/** Une ligne de journal par échec du harnais. */
export function journaliserEchec(d: {
  route: string;
  appareil: string;
  config: ConfigurationAssistant;
  tours: number;
  observation: Observation;
}): void {
  const genre =
    d.observation.genre ??
    (d.observation.fin === 'limite' ? 'limite' : d.tours >= TOURS_MAX_ASSISTANT ? 'tours_epuises' : 'inconnu');
  journaliser({
    niveau: 'avertissement',
    code: 'ERR_ASSISTANT_INDISPONIBLE',
    route: d.route,
    appareil: d.appareil,
    detail: { fournisseur: d.config.fournisseur, modele: d.config.modele, tours: d.tours, genre, statut: d.observation.statut },
  });
}

/** Exception imprévue (base, catalogue…) : la classe et un code Prisma éventuel, jamais le message. */
export function journaliserException(route: string, appareil: string, e: unknown): void {
  const code = (e as { code?: unknown } | null)?.code;
  journaliser({
    niveau: 'erreur',
    code: 'ERR_ASSISTANT_INDISPONIBLE',
    route,
    appareil,
    detail: { genre: nomDeClasse(e), ...(typeof code === 'string' && /^[A-Z_0-9]{2,40}$/.test(code) ? { codeErreur: code } : {}) },
  });
}

// ---------------------------------------------------------------------------
// Contexte de la demande (catalogue, règles du jour)
// ---------------------------------------------------------------------------

/** Plage « 06:00 – 20:00 » (même écriture que les consignes). */
function plage(p: { ouverture: string; fermeture: string }): string {
  return `${p.ouverture} – ${p.fermeture}`;
}

/** Jours fermés à venir, en lettres (« mardi », « samedi 26 décembre », « du … au … »), lus des données. */
function joursFermesEnLettres(aujourdhui: string, joursFermes: readonly JourFerme[]): string[] {
  const sortie: string[] = [];
  for (const f of joursFermes) {
    if (f.actif === false || f.nature === 'ouverture_exceptionnelle') continue;
    const debut = f.dateDebut && estDateISO(f.dateDebut) ? f.dateDebut : null;
    const fin = f.dateFin && estDateISO(f.dateFin) ? f.dateFin : null;
    if (f.nature === 'hebdomadaire') {
      const iso = f.jourSemaineIso;
      if (typeof iso !== 'number' || !Number.isInteger(iso) || iso < 1 || iso > JOURS_ISO_CLES.length) continue;
      if (fin !== null && fin < aujourdhui) continue;
      const periode = debut !== null && fin !== null ? ` (du ${formaterDate(debut)} au ${formaterDate(fin)})` : fin !== null ? ` (jusqu’au ${formaterDate(fin)})` : '';
      sortie.push(`${nomJourIso(iso)}${periode}`);
      continue;
    }
    if (debut === null) continue;
    const dernier = fin ?? debut;
    if (dernier < aujourdhui) continue;
    sortie.push(dernier === debut ? formaterDate(debut) : `du ${formaterDate(debut)} au ${formaterDate(dernier)}`);
  }
  return [...new Set(sortie)];
}

/** Heures d'ouverture en lettres : par jour ouvert (une seule plage si toutes égales), puis dates exceptionnelles à venir. */
function ouvertureEnLettres(aujourdhui: string, joursFermes: readonly JourFerme[], reglement: ReglementCommande): string {
  const fermesChaqueSemaine = new Set(
    joursFermes
      .filter((f) => f.actif !== false && f.nature === 'hebdomadaire' && !f.dateDebut && !f.dateFin)
      .map((f) => String(f.jourSemaineIso)),
  );
  const ouverts = JOURS_ISO_CLES.filter((j) => !fermesChaqueSemaine.has(j));
  const plages = ouverts.map((j) => ({ jour: nomJourIso(j), texte: plage(reglement.horairesOuverture.parJour[j]) }));
  const parJour =
    new Set(plages.map((p) => p.texte)).size <= 1
      ? (plages[0]?.texte ?? '')
      : plages.map((p) => `${p.jour} ${p.texte}`).join(', ');
  const exceptions = reglement.horairesOuverture.exceptions
    .filter((e) => e.date >= aujourdhui)
    .map((e) => `le ${formaterDate(e.date)} ${plage(e)}`);
  return [parJour, ...exceptions].filter((t) => t !== '').join(' ; ');
}

/** Bloc <contexte> de l'IA : date et heure de Bruxelles, jours fermés, ouverture, tailles (données). */
export function contexteDuJour(
  aujourdhui: string,
  heure: string,
  joursFermes: readonly JourFerme[],
  reglement: ReglementCommande,
): ContexteDuJour {
  return {
    date: aujourdhui,
    jourEnLettres: nomJour(aujourdhui),
    heure,
    joursFermes: joursFermesEnLettres(aujourdhui, joursFermes),
    ouverture: ouvertureEnLettres(aujourdhui, joursFermes, reglement),
    tailles: [...reglement.taillesGateau],
  };
}

type RayonsLus = readonly { produits: readonly { produit: ProduitRegle & { retire?: boolean }; prix: PrixRegle }[] }[];

/**
 * `ResoudreProduit` synchrone sur les rayons au tarif du jour (une seule lecture
 * du catalogue en base) : un produit hors des rayons, retiré, ou demandé à une
 * autre date → ERR_PRODUIT_INCONNU, comme `resoudreServeur` des commandes.
 */
export function resoudreDepuisRayons(rayons: RayonsLus, date: string): ResoudreProduit {
  const fiches = new Map<string, { produit: ProduitRegle; prix: PrixRegle }>();
  for (const r of rayons) {
    for (const { produit, prix } of r.produits) {
      if (produit.retire !== true && !fiches.has(produit.id)) fiches.set(produit.id, { produit, prix });
    }
  }
  return (produitId, d) => {
    const fiche = d === date ? fiches.get(produitId) : undefined;
    return fiche ? succes(fiche) : signaler('ERR_PRODUIT_INCONNU', {}, { champ: 'produitId' });
  };
}

/** Échec de lecture (catalogue, correspondances) : levé, la route répond ERR_ASSISTANT_INDISPONIBLE. */
class ContexteIndisponible extends Error {
  constructor(code: string) {
    super(code);
    this.name = 'ContexteIndisponible';
  }
}

/**
 * Catalogue, règles et contexte du jour pour le harnais, lus en base à
 * `maintenant` (jour de Bruxelles). Les correspondances R60 sont contrôlées
 * comme pour une commande (`correspondancesServeur`) ; une table invalide
 * arrête l'assistant plutôt que de montrer un prix douteux.
 */
type ContexteCommandes = Awaited<ReturnType<typeof import('@/app/api/commandes/contexteServeur').chargerContexte>>;

/** Ce que `dependancesServeur` a lu : l'assemblage (`assemblerDependances`) n'accède à rien d'autre. */
export type LecturesDependances = {
  aujourdhui: string;
  heure: string;
  route: string;
  contexte: ContexteCommandes;
  /** Catalogue de base : sa panne arrête l'assistant. */
  rayons: Resultat<RayonsLus & Parameters<typeof lectureDepuisRayons>[1]>;
  /** Lectures des réglages (étape 4) : leur panne ne touche pas les brouillons. */
  ajout: Resultat<ContexteAjout>;
  ajoutesLus: Resultat<readonly { cle: string; prix: readonly { cleCatalogue: string }[] }[]>;
  gateaux: Resultat<GateauReglableVue[]>;
  recettes: string[];
  taillesInterdites: Awaited<ReturnType<typeof lireTaillesInterdites>>;
  /** Correspondances R60 contrôlées sur les clés données (catalogue de base). */
  correspondances: (cles: string[]) => Promise<Resultat<ContexteProposition['correspondancesComptoir']>>;
};

/** Contexte d'ajout de repli : aucun rayon permis, aucune taille standard, tout nom pris : tout est refusé. */
const AJOUT_SUR_REFUS: ContexteAjout = {
  rayons: [],
  taillesStandard: [],
  rayonGateauxComptoir: '',
  rayonGateauxSurCommande: '',
  doublon: () => 'actif',
  nomUtilisable: () => false,
};

/** Une lecture de réglage en panne : notée au journal (code seulement, aucune donnée client), valeur sûre rendue. */
function lectureReglageOuRepli<T>(lecture: Resultat<T>, quoi: string, route: string, repli: T): { valeur: T; enPanne: boolean } {
  if (lecture.ok) return { valeur: lecture.donnees, enPanne: false };
  journaliser({
    niveau: 'avertissement',
    code: 'ERR_ASSISTANT_INDISPONIBLE',
    route,
    piste: 'Lecture des réglages en panne : valeur sûre (tout est refusé), les brouillons continuent.',
    detail: { lecture: quoi, codeErreur: lecture.code },
  });
  return { valeur: repli, enPanne: true };
}

/**
 * Assemble les dépendances du harnais à partir des lectures. Le catalogue de base
 * (rayons, correspondances) est BLOQUANT : une panne lève `ContexteIndisponible`. Une lecture
 * de réglage en panne est remplacée par sa valeur qui REFUSE (jamais une qui accepterait à tort) :
 * `ajoutes` vide et `gateaux` [] (l'outil refuse tailles et actions), contexte d'ajout fermé
 * (aucun rayon). Les brouillons et leur contrôle ne s'en aperçoivent pas.
 */
export async function assemblerDependances(l: LecturesDependances): Promise<Omit<DependancesHarnais, 'fournisseur'>> {
  const { aujourdhui, heure, route, contexte, rayons } = l;
  if (!rayons.ok) throw new ContexteIndisponible(rayons.code);
  const ajout = lectureReglageOuRepli(l.ajout, 'contexte_ajout', route, AJOUT_SUR_REFUS);
  const lus = lectureReglageOuRepli(l.ajoutesLus, 'produits_ajoutes', route, []);
  const gateaux = lectureReglageOuRepli(l.gateaux, 'tailles_reglables', route, [] as GateauReglableVue[]);
  const reglagesEnPanne = ajout.enPanne || lus.enPanne || gateaux.enPanne;
  // Clés du catalogue des produits ajoutés par le manager (R77) : celle du produit et celle de chaque prix.
  const ajoutes = new Set(lus.valeur.flatMap((p) => [p.cle, ...p.prix.map((x) => x.cleCatalogue)]));
  const lecture = lectureDepuisRayons(aujourdhui, rayons.donnees, GOUTS_SUR_COMMANDE, RACCOURCIS_GATEAUX, l.recettes, clesHorsCommande(CORRESPONDANCES_COMPTOIR), ajoutes, gateaux.valeur);
  const correspondances = await l.correspondances(lecture.produits.filter((p) => !p.retire).map((p) => p.cle));
  if (!correspondances.ok) throw new ContexteIndisponible(correspondances.code);
  const resoudre = resoudreDepuisRayons(rayons.donnees, aujourdhui);
  const retiresAjoutes = new Map<string, { produit: ProduitRegle; prix: PrixRegle }>();
  for (const r of rayons.donnees) {
    for (const { produit, prix } of r.produits) {
      if ((produit as { retire?: boolean }).retire === true && ajoutes.has(produit.id)) retiresAjoutes.set(produit.id, { produit, prix });
    }
  }
  const reglages: ContexteReglage = {
    ...ajout.valeur,
    gateaux: gateaux.valeur,
    ficheDe: (id) => {
      const r = resoudre(id, aujourdhui);
      if (r.ok) return r.donnees;
      // Un produit AJOUTÉ puis retiré se remet en vente : sa fiche reste lisible (jamais pour un produit importé).
      return ajoutes.has(id) ? retiresAjoutes.get(id) ?? null : null;
    },
    ajoutes,
  };
  return {
    lecture,
    reglages,
    ...(reglagesEnPanne ? { reglagesEnPanne: true } : {}),
    contexte: {
      resoudre,
      joursFermes: contexte.joursFermes,
      delais: contexte.delais,
      reglement: contexte.reglement,
      correspondancesComptoir: correspondances.donnees,
      goutsSurCommande: GOUTS_SUR_COMMANDE,
      formes: REGLES_FORME,
      taillesInterdites: l.taillesInterdites,
      aujourdhui,
      heure,
      libellesSelonGout: LIBELLES_SELON_GOUT,
    },
    duJour: contexteDuJour(aujourdhui, heure, contexte.joursFermes, contexte.reglement),
  };
}

/**
 * Catalogue, règles et contexte du jour pour le harnais, lus en base à
 * `maintenant` (jour de Bruxelles). Les correspondances R60 sont contrôlées
 * comme pour une commande (`correspondancesServeur`) ; une table invalide
 * arrête l'assistant plutôt que de montrer un prix douteux. Les lectures des
 * réglages sont tolérantes (voir `assemblerDependances`).
 */
export async function dependancesServeur(maintenant: Date, route: string): Promise<Omit<DependancesHarnais, 'fournisseur'>> {
  const [{ chargerContexte, correspondancesServeur, priseBruxelles }, { contexteAjout, listerParCategorieServeur, listerProduitsAjoutes }] = await Promise.all([
    import('@/app/api/commandes/contexteServeur'),
    import('@/catalogue/serveur'),
  ]);
  const { datePrise: aujourdhui, heurePrise: heure } = priseBruxelles(maintenant);
  // Une lecture qui LÈVE (et non « rend un échec ») est une panne aussi : chaque lecture de réglage est protégée.
  const tolerante = <T,>(lire: () => Promise<Resultat<T>>): Promise<Resultat<T>> =>
    lire().catch((): Resultat<T> => signaler('ERR_ASSISTANT_INDISPONIBLE', {}));
  const [contexte, rayons, ajout, ajoutesLus, gateaux] = await Promise.all([
    chargerContexte(route),
    listerParCategorieServeur(aujourdhui),
    tolerante(contexteAjout),
    tolerante(listerProduitsAjoutes),
    tolerante(() => lireGateauxReglables(aujourdhui)),
  ]);
  // Recettes d'entremet du manager (mêmes lignes que GET /api/gateaux) : des mots, aucun prix.
  const { prisma } = await import('@/lib/prisma');
  const recettes = await prisma.optionGateau.findMany({
    where: { actif: true, genre: 'entremet' },
    orderBy: [{ ordre: 'asc' }, { nom: 'asc' }],
    select: { nom: true },
  });
  return assemblerDependances({
    aujourdhui,
    heure,
    route,
    contexte,
    rayons,
    ajout,
    ajoutesLus,
    gateaux,
    recettes: recettes.map((r) => r.nom),
    taillesInterdites: await lireTaillesInterdites(),
    correspondances: (cles) => correspondancesServeur(cles, aujourdhui, contexte.reglement.taillesGateau, route),
  });
}
