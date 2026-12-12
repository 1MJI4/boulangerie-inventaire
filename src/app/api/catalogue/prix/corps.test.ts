// node --no-warnings --test src/app/api/catalogue/prix/corps.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lirePatchPrix } from './corps.ts';

const CLE = 'produit-test';
const PRENOM = 'Nadia';

function refus(r: ReturnType<typeof lirePatchPrix>) {
  assert.equal(r.ok, false);
  return r as Extract<typeof r, { ok: false }>;
}

test('corps absent ou non objet : refus sur le corps', () => {
  for (const c of [undefined, null, 'x', [], 3]) assert.equal(refus(lirePatchPrix(c)).champ, 'corps');
});

test('clé vide ou absente : refus sur cleCatalogue', () => {
  assert.equal(refus(lirePatchPrix({ cleCatalogue: '  ', prix: '2,50', par: PRENOM })).champ, 'cleCatalogue');
  assert.equal(refus(lirePatchPrix({ prix: '2,50', par: PRENOM })).champ, 'cleCatalogue');
});

test('prix vide, texte, zéro : ERR_PRIX_INVALIDE sur prix', () => {
  for (const prix of ['', 'abc', '0', undefined]) {
    const r = refus(lirePatchPrix({ cleCatalogue: CLE, prix, par: PRENOM }));
    assert.equal(r.code, 'ERR_PRIX_INVALIDE');
    assert.equal(r.champ, 'prix');
  }
});

test('prénom vide : ERR_CHAMP_OBLIGATOIRE sur par', () => {
  const r = refus(lirePatchPrix({ cleCatalogue: CLE, prix: '2,50', par: '  ' }));
  assert.equal(r.code, 'ERR_CHAMP_OBLIGATOIRE');
  assert.equal(r.champ, 'par');
});

test('corps complet : « 2,50 » et nombre lus en centimes', () => {
  const r = lirePatchPrix({ cleCatalogue: CLE, prix: '2,50', par: PRENOM });
  assert.deepEqual(r.ok && r.donnees, { cleCatalogue: CLE, prixCentimes: 250, par: PRENOM });
  const n = lirePatchPrix({ cleCatalogue: CLE, prix: 3, par: PRENOM });
  assert.equal(n.ok && n.donnees.prixCentimes, 300);
});
