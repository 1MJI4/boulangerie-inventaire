// node --test src/catalogue/correspondancesCommande.test.ts
//
// Décision serveur « quelle table de correspondances pour cette commande », sans base :
// la lecture des fiches est injectée. Prix = paramètres de test (LOI 1).
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { correspondancesPourCommande } from './correspondancesCommande.ts';
import { CORRESPONDANCES_COMPTOIR, type FicheCorrespondance } from './correspondancesComptoir.ts';
import { chargerCatalogueDepuisDossier } from './chargerFichiers.ts';
import { creerApiCatalogue } from './catalogue.ts';
import type { GateauAjoute } from './produitsAjoutes.ts';
import { REGLEMENT_COMMANDE } from '../domaine/constantes.ts';

const TAILLES = REGLEMENT_COMMANDE.taillesGateau;
const DATE_ANCIENNE = '2026-11-10';
const DATE_RECENTE = '2026-11-20';
const SC = 'gateaux-sur-commande/test-ajoute';
const C6 = 'gateaux-et-tartes/test-ajoute/6p';
const BAV = 'gateaux-sur-commande/bavarois';
const BAV6 = 'gateaux-et-tartes/bavarois/6p';
const AJOUTE: GateauAjoute = { cle: 'test-ajoute', nom: 'Test ajouté', actif: true, surCommande: SC, tailles: [{ parts: 6, comptoir: C6, actif: true }] };

const api = creerApiCatalogue(chargerCatalogueDepuisDossier().catalogue);
/** Lecteur : catalogue du code à la date + fiches ajoutées, avec leur prix seulement à partir de `ajouteDepuis`. */
const lecteur = (date: string, ajouteDepuis: string, cassee?: string) => async (cle: string): Promise<FicheCorrespondance | null> => {
  if (cle === SC) return { produit: { produit: 'Test ajouté', regimePrix: 'C', unite: 'piece' }, prix: date >= ajouteDepuis ? { basePrix: 'personne' } : null };
  if (cle === C6) return { produit: { produit: 'Test ajouté', regimePrix: 'A', unite: 'piece' }, prix: date >= ajouteDepuis ? { basePrix: 'piece' } : null };
  if (cle === cassee) return null;
  const p = api.getProduit(cle);
  if (!p.ok) return null;
  const x = api.getPrix(cle, date);
  return { produit: p.donnees, prix: x.ok ? x.donnees : null };
};

test('commande ancienne (avant l’ajout) sur une clé du code : acceptée, l’ajout sans prix est écarté de la table', async () => {
  const r = await correspondancesPourCommande([BAV6], TAILLES, [AJOUTE], lecteur(DATE_ANCIENNE, DATE_RECENTE));
  assert.deepEqual(r.erreurs, []);
  assert.deepEqual(r.table, [...CORRESPONDANCES_COMPTOIR]);
});

test('commande récente : le gâteau ajouté est dans la table et sa ligne au comptoir est acceptée', async () => {
  const r = await correspondancesPourCommande([C6], TAILLES, [AJOUTE], lecteur(DATE_RECENTE, DATE_RECENTE));
  assert.deepEqual(r.erreurs, []);
  assert.ok(r.table.some((c) => c.surCommande === SC && c.parts === 6 && c.comptoir === C6));
});

test('clé du code cassée : refus comme avant, même avec des ajouts', async () => {
  const r = await correspondancesPourCommande([BAV], TAILLES, [AJOUTE], lecteur(DATE_RECENTE, DATE_RECENTE, BAV6));
  assert.ok(r.erreurs.length > 0);
  assert.match(r.erreurs.join(' '), /inconnu/);
});

test('aucune ligne ne touche la table : rien n’est lu', async () => {
  let lectures = 0;
  const r = await correspondancesPourCommande(['viennoiserie/croissant'], TAILLES, [AJOUTE], async () => { lectures++; return null; });
  assert.equal(lectures, 0);
  assert.deepEqual(r.erreurs, []);
});

test('sans aucun ajout : même table et même contrôle qu’avant', async () => {
  const r = await correspondancesPourCommande([BAV6], TAILLES, [], lecteur(DATE_RECENTE, DATE_RECENTE));
  assert.deepEqual(r.table, [...CORRESPONDANCES_COMPTOIR]);
  assert.deepEqual(r.erreurs, []);
});
