// node --test src/domaine/garage.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { alerteGarageActive, etatBoutonGarage, DUREE_ALERTE_GARAGE_MINUTES, RETOUR_MANAGER_GARAGE_MINUTES } from './garage.ts';

const T0 = new Date('2026-12-04T10:00:00.000Z');
const plus = (minutes: number) => new Date(T0.getTime() + minutes * 60_000);
const alerte = (vuLe: string | null = null) => ({ id: 1, creeLe: T0.toISOString(), vuLe });

test('R80 : une demande sans réponse reste active, puis s’éteint seule', () => {
  assert.equal(alerteGarageActive(null, T0), false);
  assert.equal(alerteGarageActive(alerte(), plus(0)), true);
  assert.equal(alerteGarageActive(alerte(), plus(DUREE_ALERTE_GARAGE_MINUTES - 1)), true);
  assert.equal(alerteGarageActive(alerte(), plus(DUREE_ALERTE_GARAGE_MINUTES)), false);
});

test('R80 : « J’ai appuyé » arrête l’alerte tout de suite', () => {
  assert.equal(alerteGarageActive(alerte(plus(2).toISOString()), plus(2)), false);
});

test('R80 : le bouton du manager suit la dernière demande', () => {
  assert.deepEqual(etatBoutonGarage(null, T0), { etat: 'repos' });
  assert.deepEqual(etatBoutonGarage(alerte(), plus(1)), { etat: 'envoyee' });
  const vu = plus(2).toISOString();
  assert.deepEqual(etatBoutonGarage(alerte(vu), plus(3)), { etat: 'vue', vuLe: vu });
  assert.deepEqual(etatBoutonGarage(alerte(vu), plus(2 + RETOUR_MANAGER_GARAGE_MINUTES)), { etat: 'repos' });
  assert.deepEqual(etatBoutonGarage(alerte(), plus(DUREE_ALERTE_GARAGE_MINUTES + 1)), { etat: 'sans_reponse' });
  assert.deepEqual(etatBoutonGarage(alerte(), plus(DUREE_ALERTE_GARAGE_MINUTES + RETOUR_MANAGER_GARAGE_MINUTES)), { etat: 'repos' });
});
