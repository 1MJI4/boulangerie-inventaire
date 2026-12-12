// src/components/assistant/images.test.ts — réduction des captures avant l'envoi à l'assistant.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  COTE_MAX_IMAGE_ASSISTANT,
  ESSAIS_REDUCTION,
  POIDS_MAX_IMAGE_ASSISTANT_OCTETS,
  imageAssezLegere,
  refusImageTropLourde,
  tailleDemandeOctets,
} from './images.ts';
import { LIMITE_IMAGES_ASSISTANT, LIMITE_TEXTE_ASSISTANT } from '../../domaine/assistant.ts';
import { TAILLE_MAX_IMAGE_OCTETS } from '../../app/api/assistant/corps.ts';

/** Coupure des corps de requête par le proxy Next. */
const COUPURE_PROXY_OCTETS = 10 * 1024 * 1024;

test('le premier essai garde le plus grand côté demandé, les suivants ne font que réduire', () => {
  assert.equal(ESSAIS_REDUCTION[0].cote, COTE_MAX_IMAGE_ASSISTANT);
  for (let i = 1; i < ESSAIS_REDUCTION.length; i++) {
    const [a, b] = [ESSAIS_REDUCTION[i - 1], ESSAIS_REDUCTION[i]];
    assert.ok(b.cote <= a.cote && b.qualite <= a.qualite && (b.cote < a.cote || b.qualite < a.qualite));
  }
});

test('imageAssezLegere : jusqu’au poids maximal compris', () => {
  assert.equal(imageAssezLegere(POIDS_MAX_IMAGE_ASSISTANT_OCTETS), true);
  assert.equal(imageAssezLegere(POIDS_MAX_IMAGE_ASSISTANT_OCTETS + 1), false);
  assert.equal(imageAssezLegere(0), false);
});

test('une image acceptée passe la lecture du serveur', () => {
  assert.ok(POIDS_MAX_IMAGE_ASSISTANT_OCTETS <= TAILLE_MAX_IMAGE_OCTETS);
});

test('quatre images au poids maximal et le texte le plus long tiennent sous la coupure du proxy', () => {
  const pire = tailleDemandeOctets(LIMITE_TEXTE_ASSISTANT, Array(LIMITE_IMAGES_ASSISTANT).fill(POIDS_MAX_IMAGE_ASSISTANT_OCTETS));
  assert.ok(pire < COUPURE_PROXY_OCTETS, `${pire} octets`);
});

test('refus d’une image trop lourde : message du catalogue, en Mo entiers', () => {
  const r = refusImageTropLourde();
  assert.equal(r.code, 'ERR_PHOTO_TROP_LOURDE');
  assert.match(r.message, /plus de \d+ Mo/);
});
