// node --test src/lib/serveur/assistant.test.ts
//
// Parties sans base de src/lib/serveur/assistant.ts : début du jour de
// Bruxelles, enregistrement d'une demande SANS donnée client (client Prisma
// factice), demande remplacée, issue notée, contexte du jour en lettres.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import type { FicheBrouillon, LigneFiche } from '../../domaine/assistant.ts';
import { signaler } from '../../domaine/messages.ts';
import { chargerCatalogueDepuisDossier } from '../../catalogue/chargerFichiers.ts';
import { creerApiCatalogue } from '../../catalogue/catalogue.ts';
import { CORRESPONDANCES_COMPTOIR } from '../../catalogue/correspondancesComptoir.ts';
import { DELAIS_PAR_DEFAUT, TAILLES_INTERDITES } from '../../domaine/constantes.ts';
import { succes } from '../../domaine/resultat.ts';
import type { GateauReglableVue } from '../../domaine/assistantReglages.ts';
import type { LecturesDependances } from './assistant.ts';
import type { PropositionBrouillon, ResumeDemande } from '../../domaine/assistant.ts';
import { controlerPropositionReglage, type PropositionReglage } from '../../domaine/assistantReglages.ts';
import { reglagesEssai } from '../../assistant/essais/contexte.ts';
import { REGLEMENT_COMMANDE } from '../../domaine/constantes.ts';
import { ficheBrouillonAssistant, type ReponseAssistant } from '../../assistant/harnais.ts';
import type { ConfigurationAssistant } from '../../assistant/fournisseurs/index.ts';
import { definirDestination, type LigneJournal } from '../journal.ts';
import { PLAFOND_DEMANDES_PAR_JOUR } from '../../domaine/assistant.ts';
import type { FournisseurIA } from '../../assistant/fournisseur.ts';
import type { CorpsDemande } from '../../app/api/assistant/corps.ts';
import {
  assemblerDependances,
  assistantDisponible,
  completerDemande,
  contexteDuJour,
  debutDuJourBruxelles,
  demandesDuJour,
  executerDemande,
  journaliserEchec,
  journaliserException,
  noterIssue,
  observerFournisseur,
  purgerAnciennesDemandes,
  reserverDemande,
  resoudreDepuisRayons,
  type ClientDemandes,
} from './assistant.ts';

// Valeur de test, sans rapport avec une vraie clé.
const CONFIG: ConfigurationAssistant = { fournisseur: 'claude', modele: 'modele-de-test', cle: 'cle-de-test-0000' };
const APPAREIL = 'tablette-manager-01';

// Données client de la fiche : aucune ne doit sortir vers la base.
const NOM = 'Sarah Benali';
const TELEPHONE = '0470 12 34 56';
const ECRITURE = 'Joyeux anniversaire Yasmine';
const NOTE = 'Sans noix, allergie';
const REMARQUES = 'Passe vers midi avec sa sœur';
const LIBRE = 'Plateau de fruits';

function ligne(extra: Partial<LigneFiche>): LigneFiche {
  return {
    type: 'catalogue',
    produitId: 'gateaux-layer-cake',
    origineSurCommande: null,
    libelle: 'Layer Cake',
    demande: null,
    quantite: 20,
    quantiteAffichee: '20 parts',
    uniteQuantite: 'pièces',
    prixUnitaireCentimes: 600,
    prixDicteCentimes: null,
    gouts: ['Vanille'],
    formes: null,
    ecriture: ECRITURE,
    note: NOTE,
    decorations: [],
    gateau: null,
    unite: null,
    postes: null,
    blocages: [],
    ...extra,
  };
}

const FICHE: FicheBrouillon = {
  client: NOM,
  telephone: TELEPHONE,
  dateRetrait: '2026-12-19',
  dateEnToutesLettres: 'samedi 19 décembre',
  dateDite: 'samedi',
  heureRetrait: '10:00',
  remarques: REMARQUES,
  lignes: [
    ligne({}),
    ligne({
      type: 'libre',
      produitId: null,
      libelle: LIBRE,
      quantite: 8,
      quantiteAffichee: '8 personnes',
      uniteQuantite: 'pièces',
      prixUnitaireCentimes: null,
      gouts: [],
      unite: { valeur: 'personnes', origine: 'propose' },
      blocages: [signaler('ERR_QUANTITE_MIN', { produit: 'x', minimum: 10, unite: 'pièces' } as never)],
    }),
  ],
  blocages: [],
  aCompleter: [],
};

const UNITES = { entree: 1200, sortie: 300 };

function reponseBrouillon(fiches?: Extract<ReponseAssistant, { ok: true }>['fiches']): ReponseAssistant {
  return {
    ok: true,
    fiches: fiches ?? [{ type: 'brouillon', fiche: FICHE }],
    proposition: null,
    reglage: null,
    genre: 'brouillon',
    unites: UNITES,
    tours: 2,
  };
}

type Appel = { methode: string; args: unknown };
type Ligne = Record<string, unknown> & { id: number; appareil: string; issue: string | null };

/**
 * Client Prisma factice EN MÉMOIRE : `demandes` = les lignes de la table ;
 * `count` compte les lignes de l'appareil (la date est vérifiée à part).
 */
function clientFactice(demandes: Ligne[] = []) {
  const appels: Appel[] = [];
  let suivant = 100;
  const demandeAssistant = {
    async count(args: { where: { appareil: string } }) {
      appels.push({ methode: 'count', args });
      return demandes.filter((d) => d.appareil === args.where.appareil).length;
    },
    async create(args: { data: Record<string, unknown> & { appareil: string; issue: string | null } }) {
      appels.push({ methode: 'create', args });
      suivant += 1;
      demandes.push({ ...args.data, id: suivant });
      return { id: suivant };
    },
    async update(args: { where: { id: number }; data: Record<string, unknown> }) {
      appels.push({ methode: 'update', args });
      const d = demandes.find((x) => x.id === args.where.id);
      if (!d) throw new Error('ligne absente');
      Object.assign(d, args.data);
      return { id: d.id };
    },
    async updateMany(args: { where: { id: number; appareil: string; issue: null }; data: Record<string, unknown> & { issue: string } }) {
      appels.push({ methode: 'updateMany', args });
      let count = 0;
      for (const d of demandes) {
        if (d.id === args.where.id && d.appareil === args.where.appareil && d.issue === null) {
          Object.assign(d, args.data);
          count += 1;
        }
      }
      return { count };
    },
    async deleteMany(args: unknown) {
      appels.push({ methode: 'deleteMany', args });
      return { count: 0 };
    },
  };
  let transactions = 0;
  const client: ClientDemandes = {
    demandeAssistant,
    async $transaction(f) {
      transactions += 1;
      return f({ demandeAssistant });
    },
  };
  const ligne = (id: number) => demandes.find((d) => d.id === id)!;
  return { client, appels, demandes, ligne, transactions: () => transactions };
}

const MAINTENANT = new Date('2026-12-12T10:00:00Z');

/** Réserve puis complète, comme la route : rend la ligne finale. */
async function enregistrer(f: ReturnType<typeof clientFactice>, reponse: ReponseAssistant, remplace: number | null = null) {
  const id = await reserverDemande({ appareil: APPAREIL, config: CONFIG, maintenant: MAINTENANT }, f.client);
  assert.ok(id !== null);
  await completerDemande({ id, appareil: APPAREIL, reponse, remplace }, f.client);
  return f.ligne(id);
}

// ---------------------------------------------------------------------------
// Jour de Bruxelles
// ---------------------------------------------------------------------------

test('debutDuJourBruxelles : hiver (UTC+1)', () => {
  assert.equal(debutDuJourBruxelles(new Date('2026-12-12T15:00:00Z')).toISOString(), '2026-12-11T23:00:00.000Z');
  // 23h30 UTC en hiver = 00h30 le lendemain à Bruxelles.
  assert.equal(debutDuJourBruxelles(new Date('2026-12-12T23:30:00Z')).toISOString(), '2026-12-12T23:00:00.000Z');
  assert.equal(debutDuJourBruxelles(new Date('2026-12-12T22:59:59Z')).toISOString(), '2026-12-11T23:00:00.000Z');
});

test('debutDuJourBruxelles : été (UTC+2), 23h30 UTC la veille = déjà le lendemain', () => {
  assert.equal(debutDuJourBruxelles(new Date('2026-07-14T23:30:00Z')).toISOString(), '2026-07-14T22:00:00.000Z');
  assert.equal(debutDuJourBruxelles(new Date('2026-07-14T12:00:00Z')).toISOString(), '2026-07-13T22:00:00.000Z');
});

test('debutDuJourBruxelles : jours de changement d’heure', () => {
  // 29/03/2026 : minuit est encore en heure d'hiver.
  assert.equal(debutDuJourBruxelles(new Date('2026-03-29T12:00:00Z')).toISOString(), '2026-03-28T23:00:00.000Z');
  // 25/10/2026 : minuit est encore en heure d'été.
  assert.equal(debutDuJourBruxelles(new Date('2026-10-25T12:00:00Z')).toISOString(), '2026-10-24T22:00:00.000Z');
});

test('demandesDuJour : compte les demandes de CET appareil depuis minuit à Bruxelles', async () => {
  const f = clientFactice([
    { id: 1, appareil: APPAREIL, issue: null },
    { id: 2, appareil: 'autre-appareil', issue: null },
  ]);
  assert.equal(await demandesDuJour(APPAREIL, new Date('2026-07-14T23:30:00Z'), f.client), 1);
  assert.deepEqual(f.appels[0], {
    methode: 'count',
    args: { where: { appareil: APPAREIL, creeLe: { gte: new Date('2026-07-14T22:00:00Z') } } },
  });
});

// ---------------------------------------------------------------------------
// Réservation et enregistrement
// ---------------------------------------------------------------------------

test('reserverDemande : compte puis crée une ligne « echec » vide, dans une transaction', async () => {
  const f = clientFactice();
  const id = await reserverDemande({ appareil: APPAREIL, config: CONFIG, maintenant: new Date('2026-07-14T23:30:00Z') }, f.client);
  assert.equal(id, 101);
  assert.deepEqual(f.appels.map((a) => a.methode), ['count', 'create']);
  assert.deepEqual((f.appels[0].args as { where: unknown }).where, { appareil: APPAREIL, creeLe: { gte: new Date('2026-07-14T22:00:00Z') } });
  assert.equal(f.transactions(), 1);
  assert.deepEqual(f.ligne(101), {
    id: 101,
    appareil: APPAREIL,
    genre: 'echec',
    resume: { lignes: [], champs: [], blocages: [] },
    libellesLibres: [],
    issue: null,
    champsCorriges: [],
    fournisseur: 'claude',
    modele: 'modele-de-test',
    unitesEntree: 0,
    unitesSortie: 0,
    tours: 0,
  });
});

test(`reserverDemande : plafond de ${PLAFOND_DEMANDES_PAR_JOUR} atteint → null, rien n'est créé`, async () => {
  const pleines = Array.from({ length: PLAFOND_DEMANDES_PAR_JOUR }, (_, i): Ligne => ({ id: i + 1, appareil: APPAREIL, issue: null }));
  const f = clientFactice(pleines);
  assert.equal(await reserverDemande({ appareil: APPAREIL, config: CONFIG, maintenant: MAINTENANT }, f.client), null);
  assert.equal(f.appels.filter((a) => a.methode === 'create').length, 0);
  // Un autre appareil a son propre plafond.
  const autre = await reserverDemande({ appareil: 'autre-appareil', config: CONFIG, maintenant: MAINTENANT }, f.client);
  assert.notEqual(autre, null);
});

test('la ligne complétée ne contient aucune donnée client', async () => {
  const f = clientFactice();
  const data = await enregistrer(f, reponseBrouillon());
  const texte = JSON.stringify(f.appels.map((a) => a.args));
  for (const interdit of [NOM, 'Sarah', TELEPHONE, '0470', ECRITURE, 'Yasmine', NOTE, 'allergie', REMARQUES, CONFIG.cle]) {
    assert.ok(!texte.includes(interdit), `« ${interdit} » ne doit pas être enregistré`);
  }
  assert.equal(data.appareil, APPAREIL);
  assert.equal(data.genre, 'brouillon');
  assert.equal(data.issue, null);
  assert.deepEqual(data.libellesLibres, [LIBRE]);
  assert.deepEqual(data.champsCorriges, []);
  assert.equal(data.fournisseur, 'claude');
  assert.equal(data.modele, 'modele-de-test');
  assert.equal(data.unitesEntree, 1200);
  assert.equal(data.unitesSortie, 300);
  assert.equal(data.tours, 2);
  const resume = data.resume as { lignes: unknown[]; champs: string[]; blocages: string[] };
  assert.equal(resume.lignes.length, 2);
  assert.ok(resume.champs.includes('client') && resume.champs.includes('ecriture'), 'NOMS des champs remplis, jamais leur valeur');
  assert.deepEqual(resume.blocages, ['ERR_QUANTITE_MIN']);
});

test('ligne complétée : question, hors portée seule, échec', async () => {
  const f = clientFactice();
  const question: ReponseAssistant = {
    ok: true,
    fiches: [{ type: 'question', sujet: 'date_retrait', question: 'Pour quel jour ?', choix: [] }],
    proposition: null,
    reglage: null,
    genre: 'question',
    unites: UNITES,
    tours: 1,
  };
  const q = await enregistrer(f, question);
  const horsPortee: ReponseAssistant = {
    ok: true,
    fiches: [{ type: 'hors_portee', motif: 'annulation', information: signaler('INFO_ASSISTANT_HORS_PORTEE', { quoi: 'q', chemin: 'c.' }), chemin: null }],
    proposition: null,
    reglage: null,
    genre: 'hors_portee',
    unites: UNITES,
    tours: 1,
  };
  const h = await enregistrer(f, horsPortee);
  const echec: ReponseAssistant = { ok: false, echec: signaler('ERR_ASSISTANT_INDISPONIBLE', {}), unites: UNITES, tours: 6 };
  const e = await enregistrer(f, echec);

  assert.equal(q.genre, 'question');
  assert.deepEqual(q.resume, { lignes: [], champs: [], blocages: [], sujet: 'date_retrait' });
  assert.equal(q.issue, null);
  assert.equal(h.genre, 'hors_portee');
  assert.deepEqual(h.resume, { lignes: [], champs: [], blocages: [], motif: 'annulation' });
  assert.equal(h.issue, 'hors_portee', 'une fiche hors portée seule : issue posée tout de suite');
  assert.equal(e.genre, 'echec', 'un échec est enregistré : il compte dans le plafond');
  assert.deepEqual(e.resume, { lignes: [], champs: [], blocages: [] });
  assert.equal(e.tours, 6);
  assert.equal(e.unitesEntree, 1200, 'unités payées gardées même en échec');
  assert.deepEqual(e.libellesLibres, []);
});

test('brouillon accompagné d’une fiche hors portée → pas d’issue, motif gardé', async () => {
  const f = clientFactice();
  const data = await enregistrer(
    f,
    reponseBrouillon([
      { type: 'brouillon', fiche: FICHE },
      { type: 'hors_portee', motif: 'unite_ligne_catalogue', information: signaler('INFO_ASSISTANT_HORS_PORTEE', { quoi: 'q', chemin: 'c.' }), chemin: null },
    ]),
  );
  assert.equal(data.issue, null);
  assert.equal((data.resume as { motif?: string }).motif, 'unite_ligne_catalogue');
});

test('demande remplacée seulement si même appareil et sans issue, dans la transaction de complétion', async () => {
  const f = clientFactice([
    { id: 1, appareil: APPAREIL, issue: null },
    { id: 2, appareil: 'autre-appareil', issue: null },
    { id: 3, appareil: APPAREIL, issue: 'confirmee' },
  ]);
  for (const remplace of [1, 2, 3]) await enregistrer(f, reponseBrouillon(), remplace);
  assert.deepEqual(
    [1, 2, 3].map((id) => f.ligne(id).issue),
    ['remplacee', null, 'confirmee'],
  );
  assert.equal(f.transactions(), 6, 'une transaction pour la réservation, une pour la complétion et le remplacement');
  const maj = f.appels.filter((a) => a.methode === 'updateMany');
  assert.ok(maj.every((a) => JSON.stringify(a.args).includes(APPAREIL)), 'toujours filtré sur l’appareil');
});

test('un échec ne remplace pas la demande précédente (sa fiche reste à l’écran)', async () => {
  const f = clientFactice([{ id: 1, appareil: APPAREIL, issue: null }]);
  const echec: ReponseAssistant = { ok: false, echec: signaler('ERR_ASSISTANT_INDISPONIBLE', {}), unites: UNITES, tours: 1 };
  await enregistrer(f, echec, 1);
  assert.equal(f.ligne(1).issue, null);
});

// ---------------------------------------------------------------------------
// executerDemande : ordre catalogue → clés → réservation → IA → complétion
// ---------------------------------------------------------------------------

const DEPS = {
  lecture: { date: '2026-12-12', produits: [{ cle: 'viennoiserie-croissant' } as never] },
  contexte: {} as never,
  reglages: {} as never,
  duJour: { date: '2026-12-12', jourEnLettres: 'samedi', heure: '11:00', joursFermes: [], ouverture: '06:00 – 20:00', tailles: [] },
};
const chargerDependances = async () => DEPS;

function corps(extra: Partial<CorpsDemande> = {}): CorpsDemande {
  return { texte: 'trente croissants samedi', images: [], consigne: null, precedente: null, precedenteReglage: null, demandePrecedente: null, ...extra };
}

/** Fournisseur qui note l'état de la table à chaque appel, puis lève (panne) ou refuse. */
function fournisseurTemoin(f: ReturnType<typeof clientFactice>, comportement: 'panne' | 'refus') {
  const vues: { lignes: number; genres: unknown[] }[] = [];
  const fournisseur: FournisseurIA = {
    nom: 'temoin',
    modele: 'temoin',
    async repondre() {
      vues.push({ lignes: f.demandes.length, genres: f.demandes.map((d) => d.genre) });
      if (comportement === 'panne') throw new Error('panne');
      return { texte: '', appels: [], fin: 'refus', unites: { entree: 10, sortie: 2 } };
    },
  };
  return { fournisseur, vues };
}

test('executerDemande : la ligne est réservée AVANT l’appel au fournisseur', async () => {
  const f = clientFactice();
  const t = fournisseurTemoin(f, 'refus');
  const r = await executerDemande(
    { appareil: APPAREIL, corps: corps(), config: CONFIG, maintenant: MAINTENANT, route: 'r', fournisseur: t.fournisseur, chargerDependances },
    f.client,
  );
  assert.equal(r.type, 'reponse');
  assert.deepEqual(t.vues[0], { lignes: 1, genres: ['echec'] }, 'ligne réservée, encore « echec », quand l’IA est appelée');
  if (r.type === 'reponse') {
    assert.equal(r.demandeId, 101);
    assert.equal(f.ligne(101).genre, 'hors_portee', 'complétée après la réponse');
  }
});

test('executerDemande : une panne du fournisseur laisse la ligne « echec », comptée', async () => {
  const f = clientFactice();
  const t = fournisseurTemoin(f, 'panne');
  const r = await executerDemande(
    { appareil: APPAREIL, corps: corps(), config: CONFIG, maintenant: MAINTENANT, route: 'r', fournisseur: t.fournisseur, chargerDependances },
    f.client,
  );
  assert.equal(r.type, 'reponse');
  if (r.type === 'reponse') assert.equal(r.reponse.ok, false);
  assert.equal(f.ligne(101).genre, 'echec');
  assert.equal(await demandesDuJour(APPAREIL, MAINTENANT, f.client), 1);
});

test('executerDemande : une demande arrivée pendant qu’une autre attend l’IA voit la ligne réservée', async () => {
  const pleines = Array.from({ length: PLAFOND_DEMANDES_PAR_JOUR - 1 }, (_, i): Ligne => ({ id: i + 1, appareil: APPAREIL, issue: null, genre: 'brouillon' }));
  const f = clientFactice(pleines);
  let liberer: () => void = () => {};
  let appelee: () => void = () => {};
  const enAttente = new Promise<void>((r) => (appelee = r));
  const lente: FournisseurIA = {
    nom: 'lente',
    modele: 'lente',
    async repondre() {
      appelee();
      await new Promise<void>((r) => (liberer = r));
      return { texte: '', appels: [], fin: 'refus', unites: { entree: 1, sortie: 1 } };
    },
  };
  const premiere = executerDemande(
    { appareil: APPAREIL, corps: corps(), config: CONFIG, maintenant: MAINTENANT, route: 'r', fournisseur: lente, chargerDependances },
    f.client,
  );
  await enAttente;
  const appelsSeconde: unknown[] = [];
  const seconde = await executerDemande(
    {
      appareil: APPAREIL,
      corps: corps(),
      config: CONFIG,
      maintenant: MAINTENANT,
      route: 'r',
      fournisseur: { nom: 'x', modele: 'x', repondre: async (d) => (appelsSeconde.push(d), Promise.reject(new Error('jamais'))) },
      chargerDependances,
    },
    f.client,
  );
  assert.equal(seconde.type, 'refus');
  if (seconde.type === 'refus') assert.equal(seconde.echec.code, 'ERR_ASSISTANT_PLAFOND');
  assert.equal(appelsSeconde.length, 0, 'la seconde n’appelle pas l’IA');
  liberer();
  const r = await premiere;
  assert.equal(r.type, 'reponse');
  assert.equal(f.demandes.length, PLAFOND_DEMANDES_PAR_JOUR);
});

test('executerDemande : clé inconnue dans la precedente → ERR_SAISIE_INVALIDE, rien réservé, IA pas appelée', async () => {
  const f = clientFactice();
  const t = fournisseurTemoin(f, 'refus');
  const ligneCle = (produitId: string) => ({
    type: 'catalogue' as const, produitId, demande: 'croissants', quantite: 30, gouts: [], formes: null, ecriture: null, note: null, decorations: [],
  });
  const precedente = (produitId: string) => ({
    client: null, telephone: null, dateRetrait: null, dateDite: null, heureRetrait: null, remarques: null, lignes: [ligneCle(produitId)],
  });
  const refus = await executerDemande(
    {
      appareil: APPAREIL,
      corps: corps({ consigne: 'Plutôt 40.', precedente: precedente('produit-invente') }),
      config: CONFIG,
      maintenant: MAINTENANT,
      route: 'r',
      fournisseur: t.fournisseur,
      chargerDependances,
    },
    f.client,
  );
  assert.equal(refus.type, 'refus');
  if (refus.type === 'refus') assert.equal(refus.echec.code, 'ERR_SAISIE_INVALIDE');
  assert.equal(f.demandes.length, 0);
  assert.equal(t.vues.length, 0);

  const ok = await executerDemande(
    {
      appareil: APPAREIL,
      corps: corps({ consigne: 'Plutôt 40.', precedente: precedente('viennoiserie-croissant') }),
      config: CONFIG,
      maintenant: MAINTENANT,
      route: 'r',
      fournisseur: t.fournisseur,
      chargerDependances,
    },
    f.client,
  );
  assert.equal(ok.type, 'reponse');
});

test('assistantDisponible : seulement sur l’appareil du manager, et si le serveur est configuré', () => {
  assert.equal(assistantDisponible(true, CONFIG), true);
  assert.equal(assistantDisponible(false, CONFIG), false, 'tablette de vendeur : false');
  assert.equal(assistantDisponible(true, null), false);
  assert.equal(assistantDisponible(false, null), false);
});

test('noterIssue : seulement à cet appareil et sans issue', async () => {
  const f = clientFactice([
    { id: 1, appareil: APPAREIL, issue: null },
    { id: 2, appareil: 'autre-appareil', issue: null },
  ]);
  assert.equal(await noterIssue(APPAREIL, { id: 1, issue: 'confirmee_corrigee', champsCorriges: ['quantite'] }, f.client), true);
  assert.equal(await noterIssue(APPAREIL, { id: 1, issue: 'abandonnee', champsCorriges: [] }, f.client), false, 'déjà notée');
  assert.equal(await noterIssue(APPAREIL, { id: 2, issue: 'confirmee', champsCorriges: [] }, f.client), false, 'autre appareil');
  const premier = f.appels[0].args as { data: Record<string, unknown> };
  assert.equal(premier.data.issue, 'confirmee_corrigee');
  assert.deepEqual(premier.data.champsCorriges, ['quantite']);
  assert.ok(premier.data.issueLe instanceof Date);
});

test('purgerAnciennesDemandes : efface ce qui a plus de 6 mois', async () => {
  const f = clientFactice();
  await purgerAnciennesDemandes(new Date('2026-12-12T10:00:00Z'), f.client);
  assert.deepEqual(f.appels[0], { methode: 'deleteMany', args: { where: { creeLe: { lt: new Date('2026-06-12T10:00:00Z') } } } });
});

// ---------------------------------------------------------------------------
// Journal des échecs
// ---------------------------------------------------------------------------

test('échec du fournisseur : une ligne de journal, classe et statut, jamais le message ni la clé', async () => {
  class RateLimitError extends Error {
    status = 429;
  }
  const lignes: LigneJournal[] = [];
  const retablir = definirDestination((l) => lignes.push(l));
  try {
    const { fournisseur, observation } = observerFournisseur({
      nom: 'faux',
      modele: 'scripte',
      async repondre() {
        throw new RateLimitError(`Trop de demandes pour ${NOM} ${TELEPHONE}`);
      },
    });
    assert.equal(fournisseur.nom, 'faux');
    await assert.rejects(fournisseur.repondre({ consignes: '', messages: [], outils: [] }));
    journaliserEchec({ route: 'POST /api/assistant', appareil: APPAREIL, config: CONFIG, tours: 1, observation: observation() });
  } finally {
    retablir();
  }
  assert.equal(lignes.length, 1);
  assert.equal(lignes[0].code, 'ERR_ASSISTANT_INDISPONIBLE');
  assert.equal(lignes[0].niveau, 'avertissement');
  assert.deepEqual(lignes[0].detail, { fournisseur: 'claude', modele: 'modele-de-test', tours: 1, genre: 'RateLimitError', statut: 429 });
  const texte = JSON.stringify(lignes);
  for (const interdit of [NOM, TELEPHONE, 'Trop de demandes', CONFIG.cle]) assert.ok(!texte.includes(interdit), interdit);
});

test('échec sans exception : la dernière fin (limite) ou les tours épuisés', () => {
  const lignes: LigneJournal[] = [];
  const retablir = definirDestination((l) => lignes.push(l));
  try {
    journaliserEchec({ route: 'r', appareil: APPAREIL, config: CONFIG, tours: 1, observation: { genre: null, statut: null, fin: 'limite' } });
    journaliserEchec({ route: 'r', appareil: APPAREIL, config: CONFIG, tours: 6, observation: { genre: null, statut: null, fin: 'fin' } });
  } finally {
    retablir();
  }
  assert.deepEqual(lignes.map((l) => (l.detail as { genre: string }).genre), ['limite', 'tours_epuises']);
});

test('exception imprévue : la classe seulement, jamais le message', () => {
  const lignes: LigneJournal[] = [];
  const retablir = definirDestination((l) => lignes.push(l));
  try {
    journaliserException('POST /api/assistant', APPAREIL, Object.assign(new TypeError(`échec pour ${NOM}`), { code: 'P2024' }));
  } finally {
    retablir();
  }
  assert.deepEqual(lignes[0].detail, { genre: 'TypeError', codeErreur: 'P2024' });
  assert.ok(!JSON.stringify(lignes).includes(NOM));
});

// ---------------------------------------------------------------------------
// Catalogue du jour
// ---------------------------------------------------------------------------

test('resoudreDepuisRayons : produit au tarif du jour ; inconnu, retiré ou autre date → ERR_PRODUIT_INCONNU', () => {
  const prix = { prixCentimes: 130, basePrix: 'piece', prixEstPlancher: false, minQuantite: null, minParSymbole: null, maxParUnite: null } as const;
  const produit = (id: string, retire = false) => ({ id, produit: id, unite: 'piece', regimePrix: 'A', famille: 'viennoiserie', retire }) as const;
  const resoudre = resoudreDepuisRayons(
    [{ produits: [{ produit: produit('croissant'), prix }, { produit: produit('retire', true), prix }] }],
    '2026-12-12',
  );
  const ok = resoudre('croissant', '2026-12-12');
  assert.equal(ok.ok, true);
  if (ok.ok) assert.equal(ok.donnees.prix.prixCentimes, 130);
  for (const [cle, date] of [['inconnu', '2026-12-12'], ['retire', '2026-12-12'], ['croissant', '2026-12-13']]) {
    const r = resoudre(cle, date);
    assert.equal(r.ok, false, `${cle} ${date}`);
    if (!r.ok) assert.equal(r.code, 'ERR_PRODUIT_INCONNU');
  }
});

// ---------------------------------------------------------------------------
// Contexte du jour (bloc <contexte> de l'IA)
// ---------------------------------------------------------------------------

test('contexteDuJour : jours fermés et heures d’ouverture en lettres, lus des données', () => {
  const c = contexteDuJour(
    '2026-12-12',
    '10:05',
    [
      { nature: 'hebdomadaire', jourSemaineIso: 2, libelle: 'Fermeture hebdomadaire' },
      { nature: 'exceptionnel', dateDebut: '2026-12-26', dateFin: null, libelle: 'Inventaire' },
      { nature: 'exceptionnel', dateDebut: '2026-01-02', dateFin: null, libelle: 'Passé' },
      { nature: 'exceptionnel', dateDebut: '2026-12-30', dateFin: null, libelle: 'Désactivé', actif: false },
    ],
    REGLEMENT_COMMANDE,
  );
  assert.equal(c.date, '2026-12-12');
  assert.equal(c.jourEnLettres, 'samedi');
  assert.equal(c.heure, '10:05');
  assert.equal(c.joursFermes.length, 2, 'ni les fermetures passées ni les désactivées');
  assert.equal(c.joursFermes[0], 'mardi');
  assert.match(c.joursFermes[1], /26 décembre/);
  assert.match(c.ouverture, /\d\d:\d\d – \d\d:\d\d/);
  assert.deepEqual(c.tailles, REGLEMENT_COMMANDE.taillesGateau);
});

// ---------------------------------------------------------------------------
// Étape 4 : demande de réglage enregistrée sans donnée client
// ---------------------------------------------------------------------------

type LigneResume = { genre: string; resume: ResumeDemande; libellesLibres: string[] };
async function enregistrerResume(f: ReturnType<typeof clientFactice>, reponse: ReponseAssistant): Promise<LigneResume> {
  return (await enregistrer(f, reponse)) as unknown as LigneResume;
}

function reponseReglage(p: PropositionReglage, ajoutes: string[] = []): ReponseAssistant {
  const ctx = { ...reglagesEssai('2026-12-18'), ajoutes: new Set(ajoutes) };
  return {
    ok: true,
    fiches: [{ type: 'reglage', fiche: controlerPropositionReglage(p, ctx) }],
    proposition: null,
    reglage: p,
    genre: p.genre === 'prix' ? 'prix' : p.genre === 'taille' ? 'taille' : 'produit',
    unites: UNITES,
    tours: 1,
  };
}

test('une demande de taille est enregistrée : genre « taille », libellé du tarif, aucune clé ni texte libre', async () => {
  const f = clientFactice();
  const ligne = await enregistrerResume(f, reponseReglage({ genre: 'taille', cle: 'gateaux-et-tartes/fraisier/4p', fermer: false }));
  assert.equal(ligne.genre, 'taille');
  assert.deepEqual(ligne.resume.lignes, [{ produit: 'Fraisier 4P', libre: false, quantite: null, unite: 'ouvrir_taille' }]);
  assert.deepEqual(ligne.libellesLibres, []);
  assert.ok(!JSON.stringify(ligne).includes('gateaux-et-tartes'), 'pas de clé de catalogue');
});

test('un nouveau produit : le nom dicté est gardé, borné à 60 caractères ; jamais un prix', async () => {
  const f = clientFactice();
  const long = 'Cookie ' + 'x'.repeat(100);
  const ligne = await enregistrerResume(
    f,
    reponseReglage({
      genre: 'produit', nom: long, type: { valeur: 'simple', origine: 'dit' }, rayon: { valeur: 'Boulangerie', origine: 'dit' },
      prixDicteCentimes: 123, tailles: [], prixParPersonneDicteCentimes: null, minimum: null,
    }),
  );
  assert.equal(ligne.genre, 'produit');
  assert.equal(ligne.resume.lignes[0].produit?.length, 60);
  assert.deepEqual(ligne.resume.champs, ['type', 'rayon', 'prix']);
  assert.ok(!JSON.stringify(ligne.resume).includes('123'));
});

test('un renommage : le nouveau nom dicté n’est jamais enregistré ; refus gardés par code', async () => {
  const f = clientFactice();
  const secret = 'Gâteau de Sarah Benali';
  const croissant = 'viennoiserie/croissant';
  const ligne = await enregistrerResume(f, reponseReglage({ genre: 'action_produit', produitId: croissant, action: 'renommer', nouveauNom: secret, parts: null }));
  assert.ok(!JSON.stringify(ligne).includes('Sarah'));
  assert.deepEqual(ligne.resume.blocages, ['ERR_PRODUIT_INCONNU'], 'produit absent des produits ajoutés : refus gardé par son code');
  assert.equal(ligne.resume.lignes[0].unite, 'renommer');
});

// ---------------------------------------------------------------------------
// Assemblage des dépendances : une panne des lectures de réglage ne coupe pas les brouillons
// ---------------------------------------------------------------------------

const DATE_ASSEMBLAGE = '2026-12-18';
const charge = chargerCatalogueDepuisDossier();
const apiAssemblage = creerApiCatalogue(charge.catalogue);
const PANNE = signaler('ERR_ASSISTANT_INDISPONIBLE', {});

function lectures(sur: Partial<LecturesDependances> = {}): LecturesDependances {
  const base = reglagesEssai(DATE_ASSEMBLAGE);
  return {
    aujourdhui: DATE_ASSEMBLAGE,
    heure: '10:00',
    route: 'r',
    contexte: { joursFermes: [], delais: DELAIS_PAR_DEFAUT, reglement: REGLEMENT_COMMANDE } as never,
    rayons: succes(apiAssemblage.listerParCategorie(DATE_ASSEMBLAGE)) as never,
    ajout: succes(base),
    ajoutesLus: succes([]),
    gateaux: succes(base.gateaux as GateauReglableVue[]),
    recettes: [],
    taillesInterdites: [...TAILLES_INTERDITES],
    correspondances: async () => succes(CORRESPONDANCES_COMPTOIR) as never,
    ...sur,
  };
}

test('assemblage : tout va bien → réglages ouverts, pas de drapeau de panne', async () => {
  const d = await assemblerDependances(lectures());
  assert.equal(d.reglagesEnPanne, undefined);
  assert.ok(d.reglages.gateaux.length > 0);
  assert.ok(d.reglages.rayons.length > 0);
});

test('assemblage : une lecture de réglage en panne → brouillons intacts, réglages refusés, panne journalisée', async () => {
  const normal = await assemblerDependances(lectures());
  const lignes: LigneJournal[] = [];
  const restaurer = definirDestination((l) => lignes.push(l));
  try {
    for (const panne of [{ ajout: PANNE }, { ajoutesLus: PANNE }, { gateaux: PANNE }] as Partial<LecturesDependances>[]) {
      const d = await assemblerDependances(lectures(panne));
      assert.equal(d.reglagesEnPanne, true);
      assert.deepEqual(d.lecture.produits.map((p) => p.cle), normal.lecture.produits.map((p) => p.cle), 'même catalogue pour les brouillons');
      assert.deepEqual(d.contexte.correspondancesComptoir, normal.contexte.correspondancesComptoir);
    }
    const sans = await assemblerDependances(lectures({ gateaux: PANNE }));
    assert.deepEqual(sans.reglages.gateaux, []);
    assert.ok(sans.lecture.produits.every((p) => p.taillesReglables.length === 0), 'l’outil refusera les tailles');
    const sansAjout = await assemblerDependances(lectures({ ajout: PANNE }));
    assert.deepEqual(sansAjout.reglages.rayons, []);
    assert.equal(sansAjout.reglages.doublon('x', 'y', null), 'actif', 'rien ne s’accepte');
    const sansAjoutes = await assemblerDependances(lectures({ ajoutesLus: PANNE }));
    assert.equal(sansAjoutes.reglages.ajoutes.size, 0);
  } finally {
    restaurer();
  }
  assert.equal(lignes.length, 6, "une ligne par lecture en panne");
  assert.ok(lignes.every((l) => l.code === 'ERR_ASSISTANT_INDISPONIBLE' && l.niveau === 'avertissement'));
});

test('assemblage : les trois lectures de réglage en panne → même chose, brouillons intacts', async () => {
  const normal = await assemblerDependances(lectures());
  const d = await assemblerDependances(lectures({ ajout: PANNE, ajoutesLus: PANNE, gateaux: PANNE }));
  assert.equal(d.reglagesEnPanne, true);
  assert.deepEqual(d.lecture.produits.length, normal.lecture.produits.length);
  assert.deepEqual(d.reglages.gateaux, []);
  assert.equal(d.reglages.ajoutes.size, 0);
});

test('assemblage : le catalogue de base en panne (rayons ou correspondances) → toujours ContexteIndisponible', async () => {
  await assert.rejects(assemblerDependances(lectures({ rayons: PANNE as never })), { name: 'ContexteIndisponible' });
  await assert.rejects(assemblerDependances(lectures({ correspondances: async () => PANNE as never })), { name: 'ContexteIndisponible' });
});

// ---------------------------------------------------------------------------
// Suggestion d'ajout (tâche 8) : même modèle que les autres lectures de réglage
// ---------------------------------------------------------------------------

const PROPOSITION_LIBRE: PropositionBrouillon = {
  client: null,
  telephone: null,
  dateRetrait: null,
  dateDite: null,
  heureRetrait: null,
  remarques: null,
  lignes: [
    {
      type: 'libre',
      libelle: 'Cougnou chocolat',
      quantite: 2,
      gateau: null,
      unite: null,
      postes: null,
      prixDicteCentimes: null,
      gout: null,
      ecriture: null,
      note: null,
    },
  ],
};

test('suggestion : lectures normales → une carte ; une lecture de réglage en panne → aucune carte, la fiche du brouillon est la même', async () => {
  const normal = await assemblerDependances(lectures());
  const avec = ficheBrouillonAssistant(PROPOSITION_LIBRE, normal);
  assert.deepEqual(avec.suggestions.map((x) => x.libelle), ['Cougnou chocolat']);
  const restaurer = definirDestination(() => {});
  try {
    for (const panne of [{ ajout: PANNE }, { ajoutesLus: PANNE }, { gateaux: PANNE }] as Partial<LecturesDependances>[]) {
      const enPanne = ficheBrouillonAssistant(PROPOSITION_LIBRE, await assemblerDependances(lectures(panne)));
      assert.deepEqual(enPanne.suggestions, [], 'une lecture de réglage en panne : aucune carte');
      assert.deepEqual(enPanne.fiche, avec.fiche, 'le brouillon ne s’en aperçoit pas');
    }
  } finally {
    restaurer();
  }
});
