// node --no-warnings --test src/app/api/catalogue/tailles/corps.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lireCorpsTaille } from './corps.ts';

const CLE = 'produit-test/4p';
const PRENOM = 'Nadia';

function refus(r: ReturnType<typeof lireCorpsTaille>) {
  assert.equal(r.ok, false);
  return r as Extract<typeof r, { ok: false }>;
}

test('corps absent ou non objet : refus sur le corps', () => {
  for (const c of [undefined, null, 'x', [], 3]) assert.equal(refus(lireCorpsTaille(c)).champ, 'corps');
});

test('champ inconnu : refus (objet strict)', () => {
  const r = refus(lireCorpsTaille({ cle: CLE, fermer: true, par: PRENOM, prix: 100 }));
  assert.equal(r.code, 'ERR_SAISIE_INVALIDE');
  assert.equal(r.champ, 'corps');
});

test('clé vide ou absente : refus sur cle', () => {
  assert.equal(refus(lireCorpsTaille({ cle: '  ', fermer: true, par: PRENOM })).champ, 'cle');
  assert.equal(refus(lireCorpsTaille({ fermer: true, par: PRENOM })).champ, 'cle');
});

test('fermer absent ou non booléen : refus sur fermer', () => {
  for (const fermer of [undefined, 'true', 1, 0, null]) {
    const r = refus(lireCorpsTaille({ cle: CLE, fermer, par: PRENOM }));
    assert.equal(r.code, 'ERR_SAISIE_INVALIDE');
    assert.equal(r.champ, 'fermer');
  }
});

test('prénom vide ou absent : ERR_CHAMP_OBLIGATOIRE sur par', () => {
  for (const p of ['  ', '', undefined]) {
    const r = refus(lireCorpsTaille({ cle: CLE, fermer: false, par: p }));
    assert.equal(r.code, 'ERR_CHAMP_OBLIGATOIRE');
    assert.equal(r.champ, 'par');
  }
});

test('corps complet : fermer et rouvrir lus', () => {
  const f = lireCorpsTaille({ cle: CLE, fermer: true, par: PRENOM });
  assert.deepEqual(f.ok && f.donnees, { cle: CLE, fermer: true, par: PRENOM });
  const o = lireCorpsTaille({ cle: CLE, fermer: false, par: PRENOM });
  assert.deepEqual(o.ok && o.donnees, { cle: CLE, fermer: false, par: PRENOM });
});
