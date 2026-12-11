// node --test src/lib/appareilManager.test.ts
//
// Appareil manager sans code (11/12/2026) : l'iPhone ou le Mac du manager est
// reconnu par le serveur ; le code n'est plus redemandé au choix du profil.
// Les tablettes des vendeurs ne changent pas de comportement.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  affichageAccesGerant,
  codeRequisPourProfil,
  doitRedemanderCode,
  etatApresReponse,
  signatureAccord,
} from './appareilManager.ts';
import { nomDeclare } from './auth/identite.ts';

test('codeRequisPourProfil : le code reste demandé tant que l’appareil n’est pas reconnu', () => {
  assert.equal(codeRequisPourProfil('manager', 'vendeur', 'non'), true);
  assert.equal(codeRequisPourProfil('manager', 'vendeur', 'inconnu'), true);
  assert.equal(codeRequisPourProfil('manager', null, 'non'), true);
});

test('codeRequisPourProfil : appareil reconnu, profil déjà actif ou profil libre', () => {
  // Mémoire locale effacée par Safari, cookie encore valable : pas de code.
  assert.equal(codeRequisPourProfil('manager', null, 'oui'), false);
  assert.equal(codeRequisPourProfil('manager', 'vendeur', 'oui'), false);
  assert.equal(codeRequisPourProfil('manager', 'manager', 'non'), false);
  assert.equal(codeRequisPourProfil('patissier', 'manager', 'non'), false);
  assert.equal(codeRequisPourProfil('vendeur', null, 'inconnu'), false);
});

test('signatureAccord : prénom + « appareil manager », intact après nomDeclare', () => {
  assert.equal(signatureAccord('Karim'), 'Karim - appareil manager');
  assert.equal(signatureAccord('  Karim  '), 'Karim - appareil manager');
  const longue = signatureAccord('Jean-François-Emmanuel-Alexandre');
  assert.equal(nomDeclare(longue), longue);
  assert.ok(longue.length <= 40);
  assert.equal(longue, 'Jean-François-Emmanu - appareil manager');
  assert.equal(signatureAccord('  '), '');
  assert.equal(signatureAccord(''), '');
});

test('doitRedemanderCode : seulement un manager retenu ici que le serveur ne reconnaît plus', () => {
  assert.equal(doitRedemanderCode('manager', true, 'non'), true);
  // Hors réseau : ne pas harceler.
  assert.equal(doitRedemanderCode('manager', true, 'inconnu'), false);
  assert.equal(doitRedemanderCode('manager', true, 'oui'), false);
  assert.equal(doitRedemanderCode('manager', false, 'non'), false);
  assert.equal(doitRedemanderCode('vendeur', true, 'non'), false);
  assert.equal(doitRedemanderCode(null, true, 'non'), false);
});

test('etatApresReponse : un serveur injoignable ne fait pas oublier « non »', () => {
  assert.equal(etatApresReponse('non', 'inconnu'), 'non');
  assert.equal(etatApresReponse('oui', 'inconnu'), 'inconnu');
  assert.equal(etatApresReponse('inconnu', 'inconnu'), 'inconnu');
  assert.equal(etatApresReponse('non', 'oui'), 'oui');
  assert.equal(etatApresReponse('oui', 'non'), 'non');
});

test('affichageAccesGerant : appareil reconnu avec prénom, accord direct', () => {
  assert.equal(affichageAccesGerant('oui', 'Karim', false), 'accord-direct');
  assert.equal(affichageAccesGerant('oui', 'Karim', true), 'accord-direct');
});

test('affichageAccesGerant : appareil reconnu sans prénom (mémoire effacée), prénom seul', () => {
  assert.equal(affichageAccesGerant('oui', '', false), 'prenom-seul');
  assert.equal(affichageAccesGerant('oui', '   ', true), 'prenom-seul');
  assert.equal(affichageAccesGerant('oui', '!!', true), 'prenom-seul');
});

test('affichageAccesGerant : vérification 3 s au plus, puis formulaire habituel', () => {
  assert.equal(affichageAccesGerant('inconnu', '', false), 'verification');
  assert.equal(affichageAccesGerant('inconnu', 'Karim', false), 'verification');
  assert.equal(affichageAccesGerant('inconnu', '', true), 'formulaire');
});

test('affichageAccesGerant : tablette de vendeur, formulaire tout de suite', () => {
  assert.equal(affichageAccesGerant('non', '', false), 'formulaire');
  assert.equal(affichageAccesGerant('non', 'Karim', false), 'formulaire');
});
