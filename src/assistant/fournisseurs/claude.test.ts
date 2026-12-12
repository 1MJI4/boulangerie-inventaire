// node --test src/assistant/fournisseurs/claude.test.ts
//
// Adaptateur Claude derrière `FournisseurIA` (assistant du manager, 12/12/2026).
// Client factice injecté : jamais le réseau, jamais une vraie clé.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import type Anthropic from '@anthropic-ai/sdk';

import type { DemandeIA, MessageIA, OutilIA } from '../fournisseur.ts';
import {
  MODELE_CLAUDE_PAR_DEFAUT,
  creerFournisseurClaude,
  depuisReponseClaude,
  versMessagesClaude,
  type ClientClaude,
} from './claude.ts';
import { creerFournisseur, lireConfigurationAssistant } from './index.ts';

// Une clé d'essai, manifestement fausse : jamais une vraie clé dans un test.
const CLE_FACTICE = 'cle-factice-de-test';

type Bloc = Record<string, unknown>;

function message(content: Bloc[], stop_reason: string | null, usage: Partial<Record<string, number | null>> = {}): Anthropic.Beta.BetaMessage {
  return {
    id: 'msg_essai',
    type: 'message',
    role: 'assistant',
    model: MODELE_CLAUDE_PAR_DEFAUT,
    content,
    stop_reason,
    stop_sequence: null,
    stop_details: null,
    usage: {
      input_tokens: 10,
      output_tokens: 5,
      cache_creation_input_tokens: null,
      cache_read_input_tokens: null,
      ...usage,
    },
  } as unknown as Anthropic.Beta.BetaMessage;
}

/** Client factice : enregistre chaque appel et rend les réponses fabriquées dans l'ordre. */
function clientFactice(reponses: Anthropic.Beta.BetaMessage[]) {
  const appels: Anthropic.Beta.MessageCreateParamsNonStreaming[] = [];
  const client: ClientClaude = {
    beta: {
      messages: {
        async create(params) {
          appels.push(structuredClone(params));
          const r = reponses.shift();
          if (!r) throw new Error('plus de réponse fabriquée');
          return r;
        },
      },
    },
  };
  return { client, appels };
}

const OUTIL: OutilIA = {
  nom: 'chercher_catalogue',
  description: 'Cherche un produit au catalogue.',
  schema: { type: 'object', properties: { texte: { type: 'string' } }, required: ['texte'], additionalProperties: false },
};

const DEMANDE: DemandeIA = {
  consignes: 'Consignes du harnais.',
  messages: [{ role: 'utilisateur', contenu: [{ type: 'texte', texte: 'Bonjour' }] }],
  outils: [OUTIL],
};

test('paramètres envoyés : modèle par défaut, repli, consignes en cache, outils sans strict', async () => {
  const { client, appels } = clientFactice([message([{ type: 'text', text: 'ok', citations: null }], 'end_turn')]);
  const fournisseur = creerFournisseurClaude({ cle: CLE_FACTICE, client });
  assert.equal(fournisseur.nom, 'claude');
  assert.equal(fournisseur.modele, MODELE_CLAUDE_PAR_DEFAUT);
  assert.equal(MODELE_CLAUDE_PAR_DEFAUT, 'claude-opus-5-5');

  await fournisseur.repondre(DEMANDE);
  assert.equal(appels.length, 1);
  const p = appels[0];
  assert.equal(p.model, 'claude-opus-5-5');
  assert.equal(p.max_tokens, 16000);
  assert.deepEqual(p.betas, ['server-side-fallback-2026-07-01']);
  assert.equal(p.fallbacks, 'default');
  assert.deepEqual(p.output_config, { effort: 'medium' });
  assert.deepEqual(p.system, [{ type: 'text', text: 'Consignes du harnais.', cache_control: { type: 'ephemeral' } }]);
  // Sans `strict` : l'API refuse (400) plus de 16 paramètres à types multiples
  // sur l'ensemble des outils ; notre relecture des appels reste la garantie.
  assert.deepEqual(p.tools, [
    { name: 'chercher_catalogue', description: 'Cherche un produit au catalogue.', input_schema: OUTIL.schema },
  ]);
  for (const outil of p.tools ?? []) assert.equal('strict' in outil, false, '« strict » envoyé sur un outil');
  assert.deepEqual(p.messages, [{ role: 'user', content: [{ type: 'text', text: 'Bonjour' }] }]);
  for (const interdit of ['thinking', 'tool_choice', 'temperature', 'top_p', 'top_k', 'stream']) {
    assert.equal(interdit in p, false, `paramètre « ${interdit} » envoyé`);
  }
});

test('modèle choisi repris', async () => {
  const { client, appels } = clientFactice([message([], 'end_turn')]);
  const fournisseur = creerFournisseurClaude({ cle: CLE_FACTICE, modele: 'claude-autre-modele', client });
  assert.equal(fournisseur.modele, 'claude-autre-modele');
  await fournisseur.repondre(DEMANDE);
  assert.equal(appels[0].model, 'claude-autre-modele');
});

test('images avant le texte, en base64', () => {
  const messages: MessageIA[] = [
    {
      role: 'utilisateur',
      contenu: [
        { type: 'texte', texte: 'Voici la discussion' },
        { type: 'image', mediaType: 'image/png', donneesBase64: 'AAAA' },
        { type: 'image', mediaType: 'image/jpeg', donneesBase64: 'BBBB' },
      ],
    },
  ];
  assert.deepEqual(versMessagesClaude(messages), [
    {
      role: 'user',
      content: [
        { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AAAA' } },
        { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: 'BBBB' } },
        { type: 'text', text: 'Voici la discussion' },
      ],
    },
  ]);
});

test('le tour de l’assistant est rejoué à l’identique au tour suivant (réflexion comprise)', async () => {
  const contenu: Bloc[] = [
    { type: 'thinking', thinking: '', signature: 'sig-opaque' },
    { type: 'text', text: 'Je cherche.', citations: null },
    { type: 'tool_use', id: 'toolu_1', name: 'chercher_catalogue', input: { texte: 'croissant' }, caller: { type: 'direct' } },
  ];
  const premier = message(contenu, 'tool_use');
  const { client, appels } = clientFactice([premier, message([{ type: 'text', text: 'Fini.', citations: null }], 'end_turn')]);
  const fournisseur = creerFournisseurClaude({ cle: CLE_FACTICE, client });

  const r1 = await fournisseur.repondre(DEMANDE);
  assert.equal(r1.opaque, premier.content);

  await fournisseur.repondre({
    ...DEMANDE,
    messages: [
      ...DEMANDE.messages,
      { role: 'assistant', texte: r1.texte, appels: r1.appels, opaque: r1.opaque },
      { role: 'outils', resultats: [{ appelId: 'toolu_1', contenu: '[]' }] },
    ],
  });
  assert.deepEqual(appels[1].messages[1], { role: 'assistant', content: contenu });
});

test('sans opaque, le tour de l’assistant est reconstruit : texte puis appels', () => {
  assert.deepEqual(
    versMessagesClaude([
      {
        role: 'assistant',
        texte: 'Je cherche.',
        appels: [
          { id: 'toolu_1', nom: 'chercher_catalogue', entree: { texte: 'croissant' } },
          { id: 'toolu_2', nom: 'chercher_catalogue', entree: { texte: 'layer' } },
        ],
      },
    ]),
    [
      {
        role: 'assistant',
        content: [
          { type: 'text', text: 'Je cherche.' },
          { type: 'tool_use', id: 'toolu_1', name: 'chercher_catalogue', input: { texte: 'croissant' } },
          { type: 'tool_use', id: 'toolu_2', name: 'chercher_catalogue', input: { texte: 'layer' } },
        ],
      },
    ],
  );
  // Texte vide : pas de bloc texte vide (refusé par l'API).
  assert.deepEqual(versMessagesClaude([{ role: 'assistant', texte: '', appels: [{ id: 'a', nom: 'x', entree: {} }] }]), [
    { role: 'assistant', content: [{ type: 'tool_use', id: 'a', name: 'x', input: {} }] },
  ]);
});

test('tous les résultats d’outils dans un seul message user, is_error sur une erreur', () => {
  const rendu = versMessagesClaude([
    {
      role: 'outils',
      resultats: [
        { appelId: 'toolu_1', contenu: '[{"cle":"a"}]' },
        { appelId: 'toolu_2', contenu: 'Clé inconnue.', erreur: true },
        { appelId: 'toolu_3', contenu: 'ok', erreur: false },
      ],
    },
  ]);
  assert.deepEqual(rendu, [
    {
      role: 'user',
      content: [
        { type: 'tool_result', tool_use_id: 'toolu_1', content: '[{"cle":"a"}]' },
        { type: 'tool_result', tool_use_id: 'toolu_2', content: 'Clé inconnue.', is_error: true },
        { type: 'tool_result', tool_use_id: 'toolu_3', content: 'ok' },
      ],
    },
  ]);
});

test('les raisons d’arrêt (une réponse coupée n’est jamais une fin valable)', () => {
  const cas: [string | null, string][] = [
    ['tool_use', 'outils'],
    ['end_turn', 'fin'],
    ['max_tokens', 'limite'],
    ['model_context_window_exceeded', 'limite'],
    ['refusal', 'refus'],
    ['pause_turn', 'fin'],
    [null, 'fin'],
  ];
  for (const [stop, fin] of cas) {
    assert.equal(depuisReponseClaude(message([], stop)).fin, fin, `stop_reason ${stop}`);
  }
});

test('unités : entrée = jetons d’entrée + écriture et lecture du cache ; sortie = jetons de sortie', () => {
  const avecCache = depuisReponseClaude(
    message([], 'end_turn', { input_tokens: 100, cache_creation_input_tokens: 2000, cache_read_input_tokens: 300, output_tokens: 42 }),
  );
  assert.deepEqual(avecCache.unites, { entree: 2400, sortie: 42 });
  const sansCache = depuisReponseClaude(message([], 'end_turn', { input_tokens: 7, output_tokens: 3 }));
  assert.deepEqual(sansCache.unites, { entree: 7, sortie: 3 });
});

test('appels et texte lus depuis les blocs ; les autres blocs ignorés', () => {
  const contenu: Bloc[] = [
    { type: 'thinking', thinking: 'résumé', signature: 's' },
    { type: 'text', text: 'Premier.', citations: null },
    { type: 'tool_use', id: 'toolu_1', name: 'proposer_brouillon', input: { lignes: [] } },
    { type: 'text', text: 'Second.', citations: null },
  ];
  const r = depuisReponseClaude(message(contenu, 'tool_use'));
  assert.deepEqual(r.appels, [{ id: 'toolu_1', nom: 'proposer_brouillon', entree: { lignes: [] } }]);
  assert.equal(r.texte, 'Premier.\nSecond.');
  assert.equal(r.fin, 'outils');
  assert.equal(r.opaque, contenu);
});

test('la clé n’est jamais exposée : le fournisseur ne porte que nom, modele et repondre', () => {
  const { client } = clientFactice([]);
  const fournisseur = creerFournisseurClaude({ cle: CLE_FACTICE, client });
  assert.deepEqual(Reflect.ownKeys(fournisseur).sort(), ['modele', 'nom', 'repondre']);
  const sansClient = creerFournisseurClaude({ cle: CLE_FACTICE });
  assert.deepEqual(Reflect.ownKeys(sansClient).sort(), ['modele', 'nom', 'repondre']);
});

test('lireConfigurationAssistant : clé absente, vide ou fournisseur inconnu → null', () => {
  assert.equal(lireConfigurationAssistant({}), null);
  assert.equal(lireConfigurationAssistant({ ANTHROPIC_API_KEY: '' }), null);
  assert.equal(lireConfigurationAssistant({ ANTHROPIC_API_KEY: '   ' }), null);
  assert.equal(lireConfigurationAssistant({ ANTHROPIC_API_KEY: CLE_FACTICE, ASSISTANT_FOURNISSEUR: 'autre' }), null);
});

test('lireConfigurationAssistant : clé seule → claude et modèle par défaut, clé coupée de ses espaces', () => {
  assert.deepEqual(lireConfigurationAssistant({ ANTHROPIC_API_KEY: `  ${CLE_FACTICE}\n` }), {
    fournisseur: 'claude',
    modele: MODELE_CLAUDE_PAR_DEFAUT,
    cle: CLE_FACTICE,
  });
  // Variables présentes mais vides : valeurs par défaut.
  assert.deepEqual(lireConfigurationAssistant({ ANTHROPIC_API_KEY: CLE_FACTICE, ASSISTANT_FOURNISSEUR: '', ASSISTANT_MODELE: '' }), {
    fournisseur: 'claude',
    modele: MODELE_CLAUDE_PAR_DEFAUT,
    cle: CLE_FACTICE,
  });
});

test('lireConfigurationAssistant : ASSISTANT_FOURNISSEUR et ASSISTANT_MODELE repris', () => {
  assert.deepEqual(
    lireConfigurationAssistant({ ANTHROPIC_API_KEY: CLE_FACTICE, ASSISTANT_FOURNISSEUR: 'claude', ASSISTANT_MODELE: 'claude-autre-modele' }),
    { fournisseur: 'claude', modele: 'claude-autre-modele', cle: CLE_FACTICE },
  );
});

test('creerFournisseur : un fournisseur Claude au modèle configuré', () => {
  const f = creerFournisseur({ fournisseur: 'claude', modele: 'claude-autre-modele', cle: CLE_FACTICE });
  assert.equal(f.nom, 'claude');
  assert.equal(f.modele, 'claude-autre-modele');
  assert.deepEqual(Reflect.ownKeys(f).sort(), ['modele', 'nom', 'repondre']);
});
