// node --test src/domaine/alerteFournil.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  alerteFournilDue,
  ecartsFournil,
  notifFournilAModifier,
  phraseAlerteFournil,
  relanceFournilDue,
  texteEcarts,
} from './alerteFournil.ts';
import { partCommandeeParBase, type LigneCommandee } from './commandesFournil.ts';
import { BASES_FOURNIL } from '../catalogue/basesFournil.ts';

const part = (fournil: string, pieces: number) => ({ fournil, pieces, detail: [] });
const JEUDI = '2026-12-03';

test('après 13h seulement : 12h59 non, 13h00 oui', () => {
  assert.equal(alerteFournilDue({ date: JEUDI, minutes: 12 * 60 + 59 }, JEUDI), false);
  assert.equal(alerteFournilDue({ date: JEUDI, minutes: 13 * 60 }, JEUDI), true);
});

test('retrait le jour même ou le lendemain ; pas au-delà, pas dans le passé', () => {
  const m = { date: JEUDI, minutes: 15 * 60 };
  assert.equal(alerteFournilDue(m, '2026-12-03'), true);
  assert.equal(alerteFournilDue(m, '2026-12-04'), true);
  assert.equal(alerteFournilDue(m, '2026-12-05'), false);
  assert.equal(alerteFournilDue(m, '2026-12-02'), false);
});

test('R86 : ticket déjà imprimé → alerte à toute heure, même pour un retrait lointain, jamais pour le passé', () => {
  const matin = { date: JEUDI, minutes: 11 * 60 };
  assert.equal(alerteFournilDue(matin, JEUDI, true), true);
  assert.equal(alerteFournilDue(matin, '2026-12-04', true), true);
  assert.equal(alerteFournilDue(matin, '2026-12-07', true), true);
  assert.equal(alerteFournilDue(matin, '2026-12-02', true), false);
  assert.equal(alerteFournilDue(matin, '2026-12-04', false), false, 'sans ticket : toujours 13h');
});

test('R86 : la notification dit que le ticket est sorti et qu’il faut le réimprimer', () => {
  const a = { id: 8, numero: '2026-0500', journee: '2026-12-04', ecarts: [{ fournil: 'Maton fromage', pieces: 10 }] };
  const n = notifFournilAModifier(a, JEUDI, { ticketImprime: true });
  assert.equal(n.titre, 'URGENT — Commande après le ticket');
  assert.equal(n.corps, 'Commande n° 2026-0500 pour demain : + 10 Maton fromage. Le ticket du fournil est déjà imprimé : touchez pour corriger, puis réimprimez-le.');
  assert.equal(notifFournilAModifier(a, JEUDI, { ticketImprime: true, relance: true }).titre, 'RAPPEL — Commande après le ticket');
});

test('aucune tolérance : 1 seule couque alerte (propriétaire, 03/12/2026)', () => {
  const ligne: LigneCommandee = { cleCatalogue: 'viennoiserie/couque-au-beurre', libelle: 'Couque au beurre', quantite: 1, unite: 'piece', statutCommande: 'a_imprimer' };
  const ecarts = ecartsFournil([], partCommandeeParBase([ligne], BASES_FOURNIL));
  assert.deepEqual(ecarts, [{ fournil: 'Couque au beurre', pieces: 1 }]);
});

test('tous les produits reliés au fournil, dérivés compris ; rien pour un produit non relié', () => {
  const l = (cleCatalogue: string, quantite: number): LigneCommandee => ({ cleCatalogue, libelle: cleCatalogue, quantite, unite: 'piece', statutCommande: 'a_imprimer' });
  const apres = partCommandeeParBase(
    [l('viennoiserie/croissant', 20), l('viennoiserie/croissant-a-la-pate-damande', 10), l('gateaux-sur-commande/bavarois', 10)],
    BASES_FOURNIL,
  );
  assert.deepEqual(ecartsFournil([], apres), [{ fournil: 'Croissant', pieces: 30 }]);
});

test('modification : seule la différence ; annulation : en moins ; rien si rien ne change', () => {
  assert.deepEqual(ecartsFournil([part('Croissant', 30)], [part('Croissant', 40), part('Torsade', 5)]), [
    { fournil: 'Croissant', pieces: 10 },
    { fournil: 'Torsade', pieces: 5 },
  ]);
  assert.deepEqual(ecartsFournil([part('Croissant', 30)], []), [{ fournil: 'Croissant', pieces: -30 }]);
  assert.deepEqual(ecartsFournil([part('Croissant', 30)], [part('Croissant', 30)]), []);
});

test('texte : « + 30 Croissant, − 12 Couque au chocolat », aujourd’hui / demain', () => {
  const ecarts = [{ fournil: 'Croissant', pieces: 30 }, { fournil: 'Couque au chocolat', pieces: -12 }];
  assert.equal(texteEcarts(ecarts), '+ 30 Croissant, − 12 Couque au chocolat');
  assert.equal(phraseAlerteFournil({ numero: '2026-0412', journee: '2026-12-04', ecarts }, JEUDI), 'Commande n° 2026-0412 pour demain : + 30 Croissant, − 12 Couque au chocolat.');
  assert.match(phraseAlerteFournil({ numero: '1', journee: JEUDI, ecarts }, JEUDI), /pour aujourd’hui/);
});

test('notification : urgente, ouvre les prévisions du bon jour, sans nom de client', () => {
  const n = notifFournilAModifier({ id: 7, numero: '2026-0412', journee: '2026-12-04', ecarts: [{ fournil: 'Croissant', pieces: 30 }] }, JEUDI);
  assert.equal(n.urgente, true);
  assert.equal(n.type, 'fournil_a_modifier');
  assert.equal(n.url, '/saisie-prevue?journee=2026-12-04');
  assert.equal(n.titre, 'URGENT — Fournil à modifier');
  const relance = notifFournilAModifier({ id: 7, numero: '2026-0412', journee: '2026-12-04', ecarts: [] }, JEUDI, { relance: true });
  assert.notEqual(relance.cle, n.cle, 'la relance a sa propre clé, sinon elle ne partirait pas');
});

test('relance : une fois, à 20h le jour même, seulement si personne n’a répondu', () => {
  const a = { creeA: { date: JEUDI, minutes: 14 * 60 }, relanceLe: null, traiteeLe: null };
  assert.equal(relanceFournilDue(a, { date: JEUDI, minutes: 19 * 60 + 59 }), false);
  assert.equal(relanceFournilDue(a, { date: JEUDI, minutes: 20 * 60 }), true);
  assert.equal(relanceFournilDue({ ...a, traiteeLe: new Date() }, { date: JEUDI, minutes: 20 * 60 }), false, 'corrigée : pas de relance');
  assert.equal(relanceFournilDue({ ...a, relanceLe: new Date() }, { date: JEUDI, minutes: 20 * 60 + 5 }), false, 'déjà relancée');
  assert.equal(relanceFournilDue(a, { date: JEUDI, minutes: 21 * 60 }), false, 'périmée');
  assert.equal(relanceFournilDue(a, { date: '2026-12-04', minutes: 20 * 60 }), false, 'pas le lendemain');
  assert.equal(relanceFournilDue({ ...a, creeA: { date: JEUDI, minutes: 20 * 60 + 10 } }, { date: JEUDI, minutes: 20 * 60 + 11 }), false, 'née après 20h : elle vient de partir');
});
