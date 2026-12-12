// node --test src/lib/serveur/assistant.test.ts
//
// Parties sans base de src/lib/serveur/assistant.ts : début du jour de
// Bruxelles, enregistrement d'une demande SANS donnée client (client Prisma
// factice), demande remplacée, issue notée, contexte du jour en lettres.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import type { FicheBrouillon, LigneFiche } from '../../domaine/assistant.ts';
import { signaler } from '../../domaine/messages.ts';
import { REGLEMENT_COMMANDE } from '../../domaine/constantes.ts';
import type { ReponseAssistant } from '../../assistant/harnais.ts';
import type { ConfigurationAssistant } from '../../assistant/fournisseurs/index.ts';
import { definirDestination, type LigneJournal } from '../journal.ts';
import {
  contexteDuJour,
  debutDuJourBruxelles,
  demandesDuJour,
  enregistrerDemande,
  journaliserEchec,
  journaliserException,
  noterIssue,
  observerFournisseur,
  purgerAnciennesDemandes,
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
    genre: 'brouillon',
    unites: UNITES,
    tours: 2,
  };
}

type Appel = { methode: string; args: unknown };

/** Client Prisma factice : note chaque appel ; `demandes` = lignes existantes pour updateMany. */
function clientFactice(demandes: { id: number; appareil: string; issue: string | null }[] = []) {
  const appels: Appel[] = [];
  let suivant = 100;
  const demandeAssistant = {
    async count(args: unknown) {
      appels.push({ methode: 'count', args });
      return 7;
    },
    async create(args: { data: unknown }) {
      appels.push({ methode: 'create', args });
      suivant += 1;
      return { id: suivant };
    },
    async updateMany(args: { where: { id: number; appareil: string; issue: null }; data: { issue: string } }) {
      appels.push({ methode: 'updateMany', args });
      let count = 0;
      for (const d of demandes) {
        if (d.id === args.where.id && d.appareil === args.where.appareil && d.issue === null) {
          d.issue = args.data.issue;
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
  return { client, appels, demandes, transactions: () => transactions };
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
  const f = clientFactice();
  assert.equal(await demandesDuJour(APPAREIL, new Date('2026-07-14T23:30:00Z'), f.client), 7);
  assert.deepEqual(f.appels[0], {
    methode: 'count',
    args: { where: { appareil: APPAREIL, creeLe: { gte: new Date('2026-07-14T22:00:00Z') } } },
  });
});

// ---------------------------------------------------------------------------
// Enregistrement
// ---------------------------------------------------------------------------

test('enregistrerDemande : la ligne créée ne contient aucune donnée client', async () => {
  const f = clientFactice();
  const id = await enregistrerDemande({ appareil: APPAREIL, reponse: reponseBrouillon(), config: CONFIG, remplace: null }, f.client);
  assert.equal(id, 101);
  const create = f.appels.find((a) => a.methode === 'create');
  assert.ok(create);
  const texte = JSON.stringify(create.args);
  for (const interdit of [NOM, 'Sarah', TELEPHONE, '0470', ECRITURE, 'Yasmine', NOTE, 'allergie', REMARQUES, CONFIG.cle]) {
    assert.ok(!texte.includes(interdit), `« ${interdit} » ne doit pas être enregistré`);
  }
  const data = (create.args as { data: Record<string, unknown> }).data;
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

test('enregistrerDemande : question, hors portée seule, échec', async () => {
  const f = clientFactice();
  const question: ReponseAssistant = {
    ok: true,
    fiches: [{ type: 'question', sujet: 'date_retrait', question: 'Pour quel jour ?', choix: [] }],
    proposition: null,
    genre: 'question',
    unites: UNITES,
    tours: 1,
  };
  await enregistrerDemande({ appareil: APPAREIL, reponse: question, config: CONFIG, remplace: null }, f.client);
  const horsPortee: ReponseAssistant = {
    ok: true,
    fiches: [{ type: 'hors_portee', motif: 'annulation', information: signaler('INFO_ASSISTANT_HORS_PORTEE', { quoi: 'q', chemin: 'c.' }), chemin: null }],
    proposition: null,
    genre: 'hors_portee',
    unites: UNITES,
    tours: 1,
  };
  await enregistrerDemande({ appareil: APPAREIL, reponse: horsPortee, config: CONFIG, remplace: null }, f.client);
  const echec: ReponseAssistant = { ok: false, echec: signaler('ERR_ASSISTANT_INDISPONIBLE', {}), unites: UNITES, tours: 6 };
  await enregistrerDemande({ appareil: APPAREIL, reponse: echec, config: CONFIG, remplace: null }, f.client);

  const [q, h, e] = f.appels.filter((a) => a.methode === 'create').map((a) => (a.args as { data: Record<string, unknown> }).data);
  assert.equal(q.genre, 'question');
  assert.deepEqual(q.resume, { lignes: [], champs: [], blocages: [], sujet: 'date_retrait' });
  assert.equal(q.issue, null);
  assert.equal(h.genre, 'hors_portee');
  assert.deepEqual(h.resume, { lignes: [], champs: [], blocages: [], motif: 'annulation' });
  assert.equal(h.issue, 'hors_portee', 'une fiche hors portée seule : issue posée tout de suite');
  assert.equal(e.genre, 'echec', 'un échec est enregistré : il compte dans le plafond');
  assert.deepEqual(e.resume, { lignes: [], champs: [], blocages: [] });
  assert.equal(e.tours, 6);
  assert.deepEqual(e.libellesLibres, []);
});

test('enregistrerDemande : brouillon accompagné d’une fiche hors portée → pas d’issue, motif gardé', async () => {
  const f = clientFactice();
  const reponse = reponseBrouillon([
    { type: 'brouillon', fiche: FICHE },
    { type: 'hors_portee', motif: 'unite_ligne_catalogue', information: signaler('INFO_ASSISTANT_HORS_PORTEE', { quoi: 'q', chemin: 'c.' }), chemin: null },
  ]);
  await enregistrerDemande({ appareil: APPAREIL, reponse, config: CONFIG, remplace: null }, f.client);
  const data = (f.appels.find((a) => a.methode === 'create')!.args as { data: Record<string, unknown> }).data;
  assert.equal(data.issue, null);
  assert.equal((data.resume as { motif?: string }).motif, 'unite_ligne_catalogue');
});

test('demande remplacée seulement si même appareil et sans issue, dans la même transaction', async () => {
  const f = clientFactice([
    { id: 1, appareil: APPAREIL, issue: null },
    { id: 2, appareil: 'autre-appareil', issue: null },
    { id: 3, appareil: APPAREIL, issue: 'confirmee' },
  ]);
  for (const remplace of [1, 2, 3]) {
    await enregistrerDemande({ appareil: APPAREIL, reponse: reponseBrouillon(), config: CONFIG, remplace }, f.client);
  }
  assert.deepEqual(
    f.demandes.map((d) => d.issue),
    ['remplacee', null, 'confirmee'],
  );
  assert.equal(f.transactions(), 3, 'création et remplacement dans une transaction');
  const maj = f.appels.filter((a) => a.methode === 'updateMany');
  assert.ok(maj.every((a) => JSON.stringify(a.args).includes(APPAREIL)), 'toujours filtré sur l’appareil');
});

test('un échec ne remplace pas la demande précédente (sa fiche reste à l’écran)', async () => {
  const f = clientFactice([{ id: 1, appareil: APPAREIL, issue: null }]);
  const echec: ReponseAssistant = { ok: false, echec: signaler('ERR_ASSISTANT_INDISPONIBLE', {}), unites: UNITES, tours: 1 };
  await enregistrerDemande({ appareil: APPAREIL, reponse: echec, config: CONFIG, remplace: 1 }, f.client);
  assert.equal(f.demandes[0].issue, null);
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
