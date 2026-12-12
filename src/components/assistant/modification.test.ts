// node --test src/components/assistant/modification.test.ts
//
// Ce que le manager change directement sur la fiche : la proposition modifiée, rien d'autre.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { lireProposition, type PropositionBrouillon } from '../../domaine/assistant.ts';
import { appliquerModification } from './modification.ts';

const BASE: PropositionBrouillon = {
  client: null,
  telephone: null,
  dateRetrait: '2026-12-19',
  dateDite: 'samedi',
  heureRetrait: null,
  remarques: 'Passe vers midi',
  lignes: [
    { type: 'catalogue', produitId: 'viennoiserie-croissant', demande: 'croissants', quantite: null, gouts: [], formes: null, ecriture: null, note: null, decorations: [] },
    { type: 'libre', libelle: 'Plateau de fruits', quantite: 8, gateau: null, unite: null, postes: null, prixDicteCentimes: null, gout: null, ecriture: null, note: null },
  ],
};

test('nom et téléphone : espaces de bord retirés, vide → champ de nouveau « à compléter »', () => {
  assert.equal(appliquerModification(BASE, { champ: 'client', valeur: '  Sarah Benali ' }).client, 'Sarah Benali');
  assert.equal(appliquerModification({ ...BASE, client: 'Sarah' }, { champ: 'client', valeur: '   ' }).client, null);
  assert.equal(appliquerModification(BASE, { champ: 'telephone', valeur: '0470 12 34 56' }).telephone, '0470 12 34 56');
  assert.equal(appliquerModification({ ...BASE, telephone: '0470' }, { champ: 'telephone', valeur: '' }).telephone, null);
});

test('retrait : une autre date oublie les mots de la date, la même date les garde', () => {
  const autre = appliquerModification(BASE, { champ: 'retrait', date: '2026-12-22', heure: '09:30' });
  assert.equal(autre.dateRetrait, '2026-12-22');
  assert.equal(autre.dateDite, null);
  assert.equal(autre.heureRetrait, '09:30');
  const meme = appliquerModification(BASE, { champ: 'retrait', date: '2026-12-19', heure: null });
  assert.equal(meme.dateDite, 'samedi');
  assert.equal(meme.heureRetrait, null, '« sans heure » : l’heure redevient à compléter');
});

test('quantité : seule la ligne visée change ; ligne inconnue → proposition inchangée', () => {
  const p = appliquerModification(BASE, { champ: 'quantite', ligne: 0, valeur: 30 });
  assert.equal(p.lignes[0].quantite, 30);
  assert.equal(p.lignes[1].quantite, 8);
  assert.equal(appliquerModification(BASE, { champ: 'quantite', ligne: 5, valeur: 30 }), BASE);
});

test('la proposition d’origine n’est jamais modifiée sur place, et le résultat reste lisible par le serveur', () => {
  const copie = structuredClone(BASE);
  const p = appliquerModification(
    appliquerModification(appliquerModification(BASE, { champ: 'client', valeur: 'Sarah' }), { champ: 'retrait', date: '2026-12-22', heure: '10:00' }),
    { champ: 'quantite', ligne: 0, valeur: 30 },
  );
  assert.deepEqual(BASE, copie);
  const lue = lireProposition(p);
  assert.equal(lue.ok, true);
  if (lue.ok) assert.deepEqual(lue.proposition, p);
});

test('aucun prix ne se modifie sur la fiche : pas de champ de prix dans les modifications', () => {
  const p = appliquerModification(BASE, { champ: 'quantite', ligne: 1, valeur: 12 });
  assert.equal((p.lignes[1] as { prixDicteCentimes: number | null }).prixDicteCentimes, null);
});
