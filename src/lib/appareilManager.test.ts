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
  etatApresCodeRetenu,
  etatApresReponse,
  interrogerPourAccord,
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

test('codeRequisPourProfil : fermeture à refaire ⇒ code exigé, même si le serveur dit « oui »', () => {
  // Quitter Manager sur wifi faible : le cookie a pu survivre, on ne le croit pas.
  assert.equal(codeRequisPourProfil('manager', 'vendeur', 'oui', true), true);
  assert.equal(codeRequisPourProfil('manager', null, 'oui', true), true);
  assert.equal(codeRequisPourProfil('manager', 'vendeur', 'inconnu', true), true);
  // Rien ne change pour les profils libres ni pour le profil déjà actif.
  assert.equal(codeRequisPourProfil('vendeur', 'manager', 'oui', true), false);
  assert.equal(codeRequisPourProfil('manager', 'manager', 'oui', true), false);
  // Sans drapeau : comportement d'avant.
  assert.equal(codeRequisPourProfil('manager', 'vendeur', 'oui', false), false);
});

test('etatApresCodeRetenu : code juste et appareil retenu, seul un « non » du serveur l’emporte', () => {
  // GET de confirmation sans réponse : la fenêtre « plus reconnu » se ferme quand même.
  assert.equal(etatApresCodeRetenu('inconnu'), 'oui');
  assert.equal(etatApresCodeRetenu('oui'), 'oui');
  // Cookie refusé par le navigateur : l'appareil n'est pas retenu.
  assert.equal(etatApresCodeRetenu('non'), 'non');
});

test('interrogerPourAccord : tablette de vendeur (« non »), aucun appel au serveur', () => {
  assert.equal(interrogerPourAccord('non'), false);
  assert.equal(interrogerPourAccord('oui'), true);
  assert.equal(interrogerPourAccord('inconnu'), true);
});

test('affichageAccesGerant : réponse fraîche « oui » avec prénom, accord direct', () => {
  assert.equal(affichageAccesGerant('oui', 'oui', 'Karim', false), 'accord-direct');
  assert.equal(affichageAccesGerant('oui', 'oui', 'Karim', true), 'accord-direct');
  assert.equal(affichageAccesGerant('inconnu', 'oui', 'Karim', false), 'accord-direct');
});

test('affichageAccesGerant : réponse fraîche « oui » sans prénom (mémoire effacée), prénom seul', () => {
  assert.equal(affichageAccesGerant('oui', 'oui', '', false), 'prenom-seul');
  assert.equal(affichageAccesGerant('oui', 'oui', '   ', true), 'prenom-seul');
  assert.equal(affichageAccesGerant('oui', 'oui', '!!', true), 'prenom-seul');
});

test('affichageAccesGerant : un « oui » en cache ne suffit jamais, il faut la réponse fraîche', () => {
  // Pas encore de réponse : « Vérification… » 3 s au plus, puis le formulaire.
  assert.equal(affichageAccesGerant('oui', null, 'Karim', false), 'verification');
  assert.equal(affichageAccesGerant('oui', null, 'Karim', true), 'formulaire');
  // Le serveur n'est plus d'accord (Manager fermé ailleurs, code changé) : formulaire.
  assert.equal(affichageAccesGerant('oui', 'non', 'Karim', false), 'formulaire');
  assert.equal(affichageAccesGerant('oui', 'inconnu', 'Karim', false), 'formulaire');
  assert.equal(affichageAccesGerant('oui', 'non', '', true), 'formulaire');
});

test('affichageAccesGerant : état inconnu, vérification 3 s au plus, puis formulaire habituel', () => {
  assert.equal(affichageAccesGerant('inconnu', null, '', false), 'verification');
  assert.equal(affichageAccesGerant('inconnu', null, 'Karim', false), 'verification');
  assert.equal(affichageAccesGerant('inconnu', null, '', true), 'formulaire');
  assert.equal(affichageAccesGerant('inconnu', 'inconnu', 'Karim', false), 'formulaire');
});

test('affichageAccesGerant : tablette de vendeur, formulaire tout de suite', () => {
  assert.equal(affichageAccesGerant('non', null, '', false), 'formulaire');
  assert.equal(affichageAccesGerant('non', null, 'Karim', false), 'formulaire');
});
