import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DUREE_DEPOT_COMPTOIR_MINUTES,
  DUREE_DEPOT_LIEN_HEURES,
  PHOTOS_MAX_PAR_DEPOT,
  echeanceDepot,
  estJetonDepot,
  estModeDepot,
  limiteEffacementPhotos,
  photoAEffacer,
  validerDepotOuvert,
  validerPlacePhoto,
} from './photosClient.ts';

const T0 = Date.UTC(2026, 10, 29, 10, 0, 0);

test('dépôt de photo : le QR du comptoir se referme vite, le lien envoyé dure deux jours', () => {
  assert.equal(echeanceDepot('comptoir', T0) - T0, DUREE_DEPOT_COMPTOIR_MINUTES * 60_000);
  assert.equal(echeanceDepot('lien', T0) - T0, DUREE_DEPOT_LIEN_HEURES * 3_600_000);
  assert.ok(estModeDepot('comptoir') && estModeDepot('lien') && !estModeDepot('autre') && !estModeDepot(undefined));
});

test('dépôt de photo : ouvert jusqu’à l’échéance, refusé à la seconde où elle tombe', () => {
  const fin = echeanceDepot('comptoir', T0);
  assert.ok(validerDepotOuvert(fin, fin - 1, true).ok);
  const r = validerDepotOuvert(fin, fin, true);
  assert.ok(!r.ok && r.code === 'ERR_LIEN_PHOTO_EXPIRE' && r.niveau === 'bloquant');
  assert.ok(!validerDepotOuvert(Number.NaN, T0, true).ok);
});

test('dépôt de photo : plusieurs photos acceptées, jusqu’au maximum', () => {
  const premiere = validerPlacePhoto(0);
  assert.ok(premiere.ok && premiere.donnees === PHOTOS_MAX_PAR_DEPOT);
  const derniere = validerPlacePhoto(PHOTOS_MAX_PAR_DEPOT - 1);
  assert.ok(derniere.ok && derniere.donnees === 1);
  const trop = validerPlacePhoto(PHOTOS_MAX_PAR_DEPOT);
  assert.ok(!trop.ok && trop.code === 'ERR_TROP_DE_PHOTOS');
  assert.ok(!validerPlacePhoto(-1).ok);
});

test('jeton du lien : 32 caractères hexadécimaux, rien d’autre', () => {
  assert.ok(estJetonDepot('0123456789abcdef0123456789abcdef'));
  for (const v of ['', 'abc', '0123456789ABCDEF0123456789ABCDEF', '../0123456789abcdef0123456789ab', 12, null]) {
    assert.equal(estJetonDepot(v), false, String(v));
  }
});

test('effacement : une semaine après le retrait, pas avant', () => {
  assert.equal(limiteEffacementPhotos('2026-11-29'), '2026-11-22');
  // Retrait le 22 : encore gardée le 29 (7 jours pile), effacée le 30.
  assert.equal(photoAEffacer({ retraitLe: '2026-11-22', recueLe: '2026-11-01' }, '2026-11-29'), false);
  assert.equal(photoAEffacer({ retraitLe: '2026-11-22', recueLe: '2026-11-01' }, '2026-11-30'), true);
  // Reçue il y a un mois pour un gâteau à venir : gardée.
  assert.equal(photoAEffacer({ retraitLe: '2026-12-20', recueLe: '2026-11-01' }, '2026-11-29'), false);
});

test('effacement : photo jamais rattachée à une commande → une semaine après sa réception', () => {
  assert.equal(photoAEffacer({ retraitLe: null, recueLe: '2026-11-22' }, '2026-11-29'), false);
  assert.equal(photoAEffacer({ retraitLe: null, recueLe: '2026-11-21' }, '2026-11-29'), true);
});

test('réception des photos en pause : même un lien encore valable est refusé', () => {
  const fin = echeanceDepot('lien', T0);
  const r = validerDepotOuvert(fin, T0, false);
  assert.ok(!r.ok && r.code === 'ERR_LIEN_PHOTO_EXPIRE');
});
