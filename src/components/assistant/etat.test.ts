// src/components/assistant/etat.test.ts — mémoire de session de l'écran Assistant.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ETAT_VIDE, apresReponse, basculerConfirmation, lireEtat, type EtatAssistant } from './etat.ts';
import type { FicheAssistant } from '../../assistant/harnais.ts';
import { horsPortee, type PropositionBrouillon } from '../../domaine/assistant.ts';

const PROPOSITION: PropositionBrouillon = {
  client: 'Client', telephone: null, dateRetrait: null, dateDite: null, heureRetrait: null, remarques: null,
  lignes: [{
    type: 'libre', libelle: 'Plateau fruits', quantite: 8, gateau: null,
    unite: { valeur: 'personnes', origine: 'propose' }, postes: null, prixDicteCentimes: null, gout: null, ecriture: null, note: null,
  }],
};

const QUESTION: FicheAssistant = {
  type: 'question', sujet: 'date_retrait', question: 'Pour quel jour ?',
  choix: [{ libelle: 'Samedi', consigne: 'Pour quel jour ? Réponse : Samedi.' }],
};
const HORS_PORTEE: FicheAssistant = { type: 'hors_portee', motif: 'autre', ...horsPortee('autre') };

test('apresReponse : remplace les fiches (jamais d’empilement) et vide les confirmations', () => {
  const avant: EtatAssistant = { texte: 'bonjour', fiches: [QUESTION], proposition: null, demandeId: 3, confirmes: ['0.unite'] };
  const apres = apresReponse(avant, { demandeId: 4, fiches: [HORS_PORTEE], proposition: PROPOSITION });
  assert.deepEqual(apres.fiches, [HORS_PORTEE]);
  assert.deepEqual(apres.confirmes, []);
  assert.equal(apres.demandeId, 4);
  assert.deepEqual(apres.proposition, PROPOSITION);
  assert.equal(apres.texte, 'bonjour', 'la discussion collée reste');
});

test('basculerConfirmation : ajoute puis retire', () => {
  const une = basculerConfirmation(ETAT_VIDE, '0.unite');
  assert.deepEqual(une.confirmes, ['0.unite']);
  const deux = basculerConfirmation(une, '2.postes');
  assert.deepEqual(deux.confirmes, ['0.unite', '2.postes']);
  assert.deepEqual(basculerConfirmation(deux, '0.unite').confirmes, ['2.postes']);
});

test('lireEtat : illisible ou absent → ETAT_VIDE', () => {
  assert.deepEqual(lireEtat('{'), ETAT_VIDE);
  assert.deepEqual(lireEtat(null), ETAT_VIDE);
  assert.deepEqual(lireEtat('[]'), ETAT_VIDE);
});

test('lireEtat : relit ce qui a été écrit', () => {
  const etat: EtatAssistant = { texte: 'x', fiches: [QUESTION], proposition: PROPOSITION, demandeId: 7, confirmes: ['0.unite'] };
  assert.deepEqual(lireEtat(JSON.stringify(etat)), etat);
});

test('lireEtat : proposition invalide → oubliée (jamais renvoyée au serveur), fiche inconnue → écartée', () => {
  const brut = JSON.stringify({ texte: 'x', fiches: [{ type: 'autre' }, QUESTION], proposition: { client: 'X' }, demandeId: 7, confirmes: [1, 'a'] });
  const lu = lireEtat(brut);
  assert.equal(lu.proposition, null);
  assert.deepEqual(lu.fiches, [QUESTION]);
  assert.equal(lu.demandeId, 7);
  assert.deepEqual(lu.confirmes, ['a']);
});

test('lireEtat : demande illisible → fiches, proposition et confirmations oubliées, la discussion reste', () => {
  for (const demandeId of [-1, 0, 1.5, 'x', null]) {
    const brut: string = JSON.stringify({ texte: 'x', fiches: [QUESTION], proposition: PROPOSITION, demandeId, confirmes: ['0.unite'] });
    assert.deepEqual(lireEtat(brut), { ...ETAT_VIDE, texte: 'x' }, String(demandeId));
  }
});
