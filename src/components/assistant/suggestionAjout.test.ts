// node --test src/components/assistant/suggestionAjout.test.ts
//
// Carte « L'ajouter aux produits » (étape 4, tâche 8) : ce qui part vers Réglages, et « Non merci ».
// Le préremplissage doit être relu sans perte par la page Réglages (`lirePreremplissageReglage`).
import { test } from 'node:test';
import assert from 'node:assert/strict';

import type { SuggestionAjout } from '../../domaine/assistantReglages.ts';
import { LONGUEUR_MAX_NOM } from '../../domaine/ajoutProduit.ts';
import { lirePreremplissageReglage } from './preremplissageReglage.ts';
import { ajouterRefus, cleRefus, cleTypeSuggestion, libelleMontre, lireRefus, preremplirSuggestion } from './suggestionAjout.ts';

const PRIX_DIT = 7; // centimes : valeur d'essai, jamais un tarif
const S = (extra: Partial<SuggestionAjout> = {}): SuggestionAjout => ({ libelle: 'Cougnou chocolat', prixDicteCentimes: null, gateau: null, nomProche: null, ...extra });

test('« L’ajouter » : nom proposé = libellé de la ligne, rien d’autre n’est rempli (rayon, tailles, prix par personne)', () => {
  const p = preremplirSuggestion(S(), 0, 12, []);
  assert.equal(p.demandeId, 12);
  assert.deepEqual(p.proposition, {
    genre: 'produit', nom: 'Cougnou chocolat', type: null, rayon: null, prixDicteCentimes: null, tailles: [], prixParPersonneDicteCentimes: null, minimum: null,
  });
  assert.deepEqual(p.confirmes, []);
  assert.equal(p.suggestion, 0);
});

test('le type (simple ou gâteau) est PROPOSÉ : retiré tant qu’il n’est pas confirmé sur la carte, gardé « proposé » une fois confirmé', () => {
  const rang = 1;
  const nonConfirme = preremplirSuggestion(S({ gateau: true }), rang, 3, []);
  assert.equal((nonConfirme.proposition as { type: unknown }).type, null);
  const confirme = preremplirSuggestion(S({ gateau: true }), rang, 3, [cleTypeSuggestion(rang)]);
  assert.deepEqual((confirme.proposition as { type: unknown }).type, { valeur: 'par_personne', origine: 'propose' });
  assert.deepEqual(confirme.confirmes, ['type'], 'la page Réglages ne retient un type proposé que confirmé');
  const simple = preremplirSuggestion(S({ gateau: false }), rang, 3, [cleTypeSuggestion(rang)]);
  assert.deepEqual((simple.proposition as { type: unknown }).type, { valeur: 'simple', origine: 'propose' });
  // La confirmation d'une autre carte ne vaut pas pour celle-ci.
  assert.equal((preremplirSuggestion(S({ gateau: false }), rang, 3, [cleTypeSuggestion(0)]).proposition as { type: unknown }).type, null);
});

test('prix dicté : gardé pour un produit à la pièce ou de type inconnu, jamais pour un gâteau (par part ? par taille ?)', () => {
  assert.equal((preremplirSuggestion(S({ prixDicteCentimes: PRIX_DIT }), 0, 1, []).proposition as { prixDicteCentimes: unknown }).prixDicteCentimes, PRIX_DIT);
  assert.equal((preremplirSuggestion(S({ prixDicteCentimes: PRIX_DIT, gateau: false }), 0, 1, []).proposition as { prixDicteCentimes: unknown }).prixDicteCentimes, PRIX_DIT);
  assert.equal((preremplirSuggestion(S({ prixDicteCentimes: PRIX_DIT, gateau: true }), 0, 1, []).proposition as { prixDicteCentimes: unknown }).prixDicteCentimes, null);
});

test('ce qui est écrit en session est relu tel quel par la page Réglages (même chemin que les fiches de réglage)', () => {
  const avant = preremplirSuggestion(S({ prixDicteCentimes: PRIX_DIT, gateau: false }), 0, 5, [cleTypeSuggestion(0)]);
  const relu = lirePreremplissageReglage(JSON.stringify(avant));
  assert.deepEqual(relu, avant);
  assert.equal(avant.suggestion, 0, 'le passage porte le rang de la carte : Réglages n\'écrit aucune issue');
});

test('« Non merci » : une clé « demande:rang » en mémoire de session, sans doublon, sans nom ; une mémoire illisible ne ferme rien', () => {
  assert.equal(cleRefus(4, 1), '4:1');
  const un = ajouterRefus(null, 4, 1);
  assert.deepEqual(un, ['4:1']);
  assert.deepEqual(ajouterRefus(JSON.stringify(un), 4, 1), ['4:1']);
  assert.deepEqual(ajouterRefus(JSON.stringify(un), 4, 2), ['4:1', '4:2']);
  assert.deepEqual(lireRefus('pas du json'), []);
  assert.deepEqual(lireRefus(JSON.stringify(['4:1', 'Cougnou', 3, '4:x'])), ['4:1']);
});

test('un libellé trop long est borné à l’affichage (jamais plus de 60 caractères montrés)', () => {
  assert.equal(libelleMontre('Cougnou', LONGUEUR_MAX_NOM), 'Cougnou');
  assert.equal(libelleMontre('x'.repeat(LONGUEUR_MAX_NOM + 10), LONGUEUR_MAX_NOM).length, LONGUEUR_MAX_NOM);
});
