import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lireDemandeGestion } from './demandeGestion.ts';

test('lireDemandeGestion : code et appareilManager vrai', () => {
  assert.deepEqual(lireDemandeGestion({ code: '123456', appareilManager: true }), {
    code: '123456',
    appareilManager: true,
  });
});

test('lireDemandeGestion : appareilManager vrai uniquement pour le booléen true', () => {
  for (const v of ['true', 1, {}, null, undefined, false]) {
    assert.equal(lireDemandeGestion({ code: 'x', appareilManager: v }).appareilManager, false);
  }
});

test('lireDemandeGestion : corps illisible', () => {
  assert.deepEqual(lireDemandeGestion('illisible'), { code: null, appareilManager: false });
  assert.deepEqual(lireDemandeGestion(null), { code: null, appareilManager: false });
});
