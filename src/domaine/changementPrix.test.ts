// node --no-warnings --test src/domaine/changementPrix.test.ts
// R81 — règle du changement de prix (fixtures fictives).
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { planifierChangementPrix, type VersionPourChangement } from './changementPrix.ts';

const PRIX_EN_COURS = 1111;
const NOUVEAU_PRIX = 2222;
const PRIX_PREVU = 3333;
const AUJOURDHUI = '2026-12-12';
const DEMAIN = '2026-12-13';

const enCours = (extra: Partial<VersionPourChangement> = {}): VersionPourChangement => ({
  id: 1, prixCentimes: PRIX_EN_COURS, valideDu: '2026-09-01', valideAu: null, duManager: false, ...extra,
});
const future = (id: number, valideDu: string, prixCentimes = PRIX_PREVU, duManager = false): VersionPourChangement => ({
  id, prixCentimes, valideDu, valideAu: null, duManager,
});

test('sans version en vigueur : ERR_PRODUIT_INCONNU', () => {
  const r = planifierChangementPrix([future(2, '2026-12-20')], AUJOURDHUI, NOUVEAU_PRIX);
  assert.equal(r.ok, false);
  if (!r.ok) {
    assert.equal(r.code, 'ERR_PRODUIT_INCONNU');
    assert.equal(r.champ, 'cleCatalogue');
  }
});

test('prix invalide : ERR_PRIX_INVALIDE', () => {
  for (const p of [0, -5, 12.5, 'abc']) {
    const r = planifierChangementPrix([enCours()], AUJOURDHUI, p as unknown as number);
    assert.equal(r.ok, false);
    if (!r.ok) assert.equal(r.code, 'ERR_PRIX_INVALIDE');
  }
});

test('cas simple : fermer aujourd\'hui puis insérer demain', () => {
  const r = planifierChangementPrix([enCours()], AUJOURDHUI, NOUVEAU_PRIX);
  assert.ok(r.ok);
  if (r.ok) {
    assert.deepEqual(r.donnees.operations, [
      { type: 'fermer', versionId: 1, valideAu: AUJOURDHUI },
      { type: 'inserer', prixCentimes: NOUVEAU_PRIX, valideDu: DEMAIN, valideAu: null, copierDe: 1 },
    ]);
    assert.equal(r.donnees.remplacePrixPrevuCentimes, null);
    assert.equal(r.donnees.effetLe, DEMAIN);
  }
});

test('même prix qu\'en cours, sans future : aucune opération', () => {
  const r = planifierChangementPrix([enCours()], AUJOURDHUI, PRIX_EN_COURS);
  assert.ok(r.ok);
  if (r.ok) {
    assert.deepEqual(r.donnees.operations, []);
    assert.equal(r.donnees.remplacePrixPrevuCentimes, null);
    assert.equal(r.donnees.effetLe, DEMAIN);
  }
});

test('future du manager commençant demain : une seule reprise, aucune fermeture', () => {
  const versions = [enCours({ valideAu: AUJOURDHUI }), future(2, DEMAIN, PRIX_PREVU, true)];
  const r = planifierChangementPrix(versions, AUJOURDHUI, NOUVEAU_PRIX);
  assert.ok(r.ok);
  if (r.ok) {
    assert.deepEqual(r.donnees.operations, [
      { type: 'reprendre', versionId: 2, prixCentimes: NOUVEAU_PRIX, valideDu: null },
    ]);
    assert.equal(r.donnees.remplacePrixPrevuCentimes, PRIX_PREVU);
  }
});

test('future importée dans 10 jours : fermer puis reprendre à demain', () => {
  const versions = [enCours({ valideAu: '2026-12-21' }), future(2, '2026-12-22')];
  const r = planifierChangementPrix(versions, AUJOURDHUI, NOUVEAU_PRIX);
  assert.ok(r.ok);
  if (r.ok) {
    assert.deepEqual(r.donnees.operations, [
      { type: 'fermer', versionId: 1, valideAu: AUJOURDHUI },
      { type: 'reprendre', versionId: 2, prixCentimes: NOUVEAU_PRIX, valideDu: DEMAIN },
    ]);
    assert.equal(r.donnees.remplacePrixPrevuCentimes, PRIX_PREVU);
  }
});

test('version en cours déjà fermée aujourd\'hui : pas de seconde fermeture', () => {
  const versions = [enCours({ valideAu: AUJOURDHUI }), future(2, '2026-12-22')];
  const r = planifierChangementPrix(versions, AUJOURDHUI, NOUVEAU_PRIX);
  assert.ok(r.ok);
  if (r.ok) {
    assert.deepEqual(r.donnees.operations, [
      { type: 'reprendre', versionId: 2, prixCentimes: NOUVEAU_PRIX, valideDu: DEMAIN },
    ]);
  }
});

test('deux futures : les deux reprises au nouveau prix', () => {
  const versions = [enCours({ valideAu: AUJOURDHUI }), future(3, '2027-02-01'), future(2, DEMAIN)];
  const r = planifierChangementPrix(versions, AUJOURDHUI, NOUVEAU_PRIX);
  assert.ok(r.ok);
  if (r.ok) {
    assert.deepEqual(r.donnees.operations, [
      { type: 'reprendre', versionId: 2, prixCentimes: NOUVEAU_PRIX, valideDu: null },
      { type: 'reprendre', versionId: 3, prixCentimes: NOUVEAU_PRIX, valideDu: null },
    ]);
  }
});

test('future au même prix commençant demain : aucune opération', () => {
  const versions = [enCours({ valideAu: AUJOURDHUI }), future(2, DEMAIN, NOUVEAU_PRIX)];
  const r = planifierChangementPrix(versions, AUJOURDHUI, NOUVEAU_PRIX);
  assert.ok(r.ok);
  if (r.ok) {
    assert.deepEqual(r.donnees.operations, []);
    assert.equal(r.donnees.remplacePrixPrevuCentimes, null);
  }
});

test('passage de mois et d\'année', () => {
  const r = planifierChangementPrix([enCours()], '2026-12-31', NOUVEAU_PRIX);
  assert.ok(r.ok);
  if (r.ok) {
    assert.equal(r.donnees.effetLe, '2027-01-01');
    assert.equal(r.donnees.operations[1].type === 'inserer' && r.donnees.operations[1].valideDu, '2027-01-01');
  }
});

// ------------------------------------------------------------ Fin déjà prévue de la version en cours (I3)

const DANS_DIX_JOURS = '2026-12-22';

test('fin prévue dans 10 jours, sans future : la nouvelle version garde cette fin', () => {
  const r = planifierChangementPrix([enCours({ valideAu: DANS_DIX_JOURS })], AUJOURDHUI, NOUVEAU_PRIX);
  assert.ok(r.ok);
  if (r.ok) {
    assert.deepEqual(r.donnees.operations, [
      { type: 'fermer', versionId: 1, valideAu: AUJOURDHUI },
      { type: 'inserer', prixCentimes: NOUVEAU_PRIX, valideDu: DEMAIN, valideAu: DANS_DIX_JOURS, copierDe: 1 },
    ]);
  }
});

test('fin prévue demain : version d\'un seul jour (début = fin = demain)', () => {
  const r = planifierChangementPrix([enCours({ valideAu: DEMAIN })], AUJOURDHUI, NOUVEAU_PRIX);
  assert.ok(r.ok);
  if (r.ok) {
    assert.deepEqual(r.donnees.operations, [
      { type: 'fermer', versionId: 1, valideAu: AUJOURDHUI },
      { type: 'inserer', prixCentimes: NOUVEAU_PRIX, valideDu: DEMAIN, valideAu: DEMAIN, copierDe: 1 },
    ]);
  }
});

test('fin prévue aujourd\'hui, rien après : pas de prix demain → ERR_PRODUIT_INCONNU, même au prix actuel', () => {
  for (const prix of [NOUVEAU_PRIX, PRIX_EN_COURS]) {
    const r = planifierChangementPrix([enCours({ valideAu: AUJOURDHUI })], AUJOURDHUI, prix);
    assert.equal(r.ok, false, String(prix));
    if (!r.ok) {
      assert.equal(r.code, 'ERR_PRODUIT_INCONNU');
      assert.equal(r.champ, 'cleCatalogue');
    }
  }
});

test('fin prévue mais même prix : aucune opération (la fin reste celle prévue)', () => {
  const r = planifierChangementPrix([enCours({ valideAu: DANS_DIX_JOURS })], AUJOURDHUI, PRIX_EN_COURS);
  assert.ok(r.ok);
  if (r.ok) assert.deepEqual(r.donnees.operations, []);
});
