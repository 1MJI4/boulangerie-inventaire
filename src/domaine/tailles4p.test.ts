// node --test src/domaine/tailles4p.test.ts
//
// Propriétaire (07/12/2026) : pas de Fraisier ni de Crème fraîche en 4 parts —
// case grisée à l'écran, et refus du domaine avec sa sortie.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { chargerCatalogueDepuisDossier } from '../catalogue/chargerFichiers.ts';
import { creerApiCatalogue } from '../catalogue/catalogue.ts';
import { CORRESPONDANCES_COMPTOIR } from '../catalogue/correspondancesComptoir.ts';
import { TAILLES_INTERDITES } from './constantes.ts';
import { tailleGrisee, validerTailleAutorisee } from './taillesInterdites.ts';
import type { FicheTarifee } from './types.ts';

const BAV = 'gateaux-sur-commande/bavarois';
const CREME = 'gateaux-sur-commande/creme-fraiche';
const api = creerApiCatalogue(chargerCatalogueDepuisDossier().catalogue);
const fiche = (id: string): FicheTarifee => {
  const p = api.getProduit(id);
  const x = api.getPrix(id, '2026-12-07');
  assert.ok(p.ok && x.ok, id);
  return { produit: p.donnees, prix: x.donnees } as unknown as FicheTarifee;
};
const grisee = (gateau: string, parts: number, gout?: string) =>
  tailleGrisee(gateau, parts, gout ?? null, TAILLES_INTERDITES, CORRESPONDANCES_COMPTOIR);

test('case grisée : Fraisier 4 et Crème fraîche 4, rien d’autre', () => {
  assert.equal(grisee(BAV, 4, 'Fraisier'), true);
  assert.equal(grisee(CREME, 4), true);
  assert.equal(grisee(BAV, 6, 'Fraisier'), false);
  assert.equal(grisee(CREME, 6), false);
  assert.equal(grisee(BAV, 4), false);
  assert.equal(grisee(BAV, 4, 'Framboise'), false);
  // Matadi chocolat 4P garde son refus à deux boutons (R65), pas de case grisée.
  assert.equal(grisee(BAV, 4, 'Matadi chocolat'), false);
});

test('Fraisier 4P refusé, sortie « Passer en Fraisier 6P »', () => {
  const r = validerTailleAutorisee(fiche('gateaux-et-tartes/fraisier/4p'), 1, TAILLES_INTERDITES, fiche);
  assert.ok(!r.ok);
  assert.equal(r.code, 'ERR_TAILLE_INTERDITE');
  assert.deepEqual((r.valeurProposee as { produitId: string }[]).map((x) => x.produitId), ['gateaux-et-tartes/fraisier/6p']);
});

test('Crème fraîche : minimum 6 parts, sortie vers 6', () => {
  const r = validerTailleAutorisee(fiche(CREME), 4, TAILLES_INTERDITES, fiche);
  assert.ok(!r.ok);
  assert.equal(r.code, 'ERR_QUANTITE_MIN');
  assert.equal(r.valeurProposee, 6);
  assert.ok(validerTailleAutorisee(fiche(CREME), 6, TAILLES_INTERDITES, fiche).ok);
  assert.ok(validerTailleAutorisee(fiche(CREME), 15, TAILLES_INTERDITES, fiche).ok);
});
