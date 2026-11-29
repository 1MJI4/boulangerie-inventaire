import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adressePublique } from './adressePublique.ts';

test('adresse publique : un domaine en HTTPS est repris sans barre finale', () => {
  assert.equal(adressePublique('https://photo.exemple.be'), 'https://photo.exemple.be');
  assert.equal(adressePublique(' https://photo.exemple.be/ '), 'https://photo.exemple.be');
});

test('adresse publique : absente, pas en HTTPS, avec chemin ou identifiants → ignorée', () => {
  for (const v of [undefined, '', 'photo.exemple.be', 'http://photo.exemple.be', 'https://photo.exemple.be/photo', 'https://a:b@photo.exemple.be', 'https://photo.exemple.be/?x=1']) {
    assert.equal(adressePublique(v ?? ''), null, String(v));
  }
});
