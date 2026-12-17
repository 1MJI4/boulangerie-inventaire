// node --test src/domaine/taillesReglablesCommande.test.ts
//
// R87 (propriétaire, 18/12/2026) : une ligne DÉJÀ enregistrée dans une taille fermée
// depuis est gardée à la modification de la commande (même produit, quantité libre) ;
// une ligne ajoutée ou changée de produit est jugée comme une ligne neuve.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { chargerCatalogueDepuisDossier } from '../catalogue/chargerFichiers.ts';
import { creerApiCatalogue } from '../catalogue/catalogue.ts';
import { CORRESPONDANCES_COMPTOIR } from '../catalogue/correspondancesComptoir.ts';
import { GOUTS_SUR_COMMANDE } from '../catalogue/goutsSurCommande.ts';
import { DELAIS_PAR_DEFAUT, REGLEMENT_COMMANDE, TAILLES_INTERDITES } from './constantes.ts';
import { blocagesCommande, resoudreDepuisCatalogue, type CommandeSaisie, type ContexteCommande, type LigneSaisie } from './commande.ts';

const api = creerApiCatalogue(chargerCatalogueDepuisDossier().catalogue);

const PRISE = '2026-12-09'; // mercredi
const RETRAIT = '2026-12-11'; // vendredi
const F4 = 'gateaux-et-tartes/fraisier/4p';
const F6 = 'gateaux-et-tartes/fraisier/6p';
const CREME = 'gateaux-sur-commande/creme-fraiche';

const ctx: ContexteCommande = {
  resoudre: resoudreDepuisCatalogue(api),
  joursFermes: [{ id: 1, nature: 'hebdomadaire', jourSemaineIso: 2, libelle: 'mardi' }],
  delais: DELAIS_PAR_DEFAUT,
  reglement: { ...REGLEMENT_COMMANDE, acomptePourcentageMin: 0 },
  correspondancesComptoir: CORRESPONDANCES_COMPTOIR,
  goutsSurCommande: GOUTS_SUR_COMMANDE,
  taillesInterdites: TAILLES_INTERDITES,
  joursAvantArchivage: 2,
};

const ligne = (produitId: string, quantite: number): LigneSaisie => ({
  produitId,
  quantite,
  gouts: GOUTS_SUR_COMMANDE[produitId] ? ['Vanille'] : undefined,
});
const commande = (lignes: LigneSaisie[]): CommandeSaisie => ({
  client: 'Dupont',
  telephone: '0470 12 34 56',
  datePrise: PRISE,
  heurePrise: '10:15',
  dateRetrait: RETRAIT,
  heureRetrait: '14:00',
  lignes,
});
const existante = (...produits: string[]) => ({
  statut: 'a_imprimer' as const,
  retraitLe: RETRAIT,
  lignes: produits.map((produitId) => ({ produitId, quantite: produitId === CREME ? 4 : 1 })),
});
const codes = (c: CommandeSaisie, extra: Partial<ContexteCommande> = {}) =>
  blocagesCommande(c, { ...ctx, ...extra }).map((b) => `${b.code}@${b.champ}`);

test('création : Fraisier 4P refusé (ERR_TAILLE_INTERDITE), comme avant', () => {
  assert.deepEqual(codes(commande([ligne(F4, 1)])), ['ERR_TAILLE_INTERDITE@lignes[0].produitId']);
});

test('modification : la ligne Fraisier 4P déjà enregistrée est gardée (un gâteau par ligne : même ligne renvoyée)', () => {
  assert.deepEqual(codes(commande([ligne(F4, 1)]), { existante: existante(F4) }), []);
});

test('modification : une SECONDE ligne Fraisier 4P, absente de la commande enregistrée, est refusée', () => {
  assert.deepEqual(codes(commande([ligne(F4, 1), ligne(F4, 1)]), { existante: existante(F4) }), [
    'ERR_TAILLE_INTERDITE@lignes[1].produitId',
  ]);
});

test('modification : une nouvelle ligne Fraisier 4P ajoutée à côté d’une autre ligne est refusée', () => {
  assert.deepEqual(codes(commande([ligne(F6, 1), ligne(F4, 1)]), { existante: existante(F6) }), [
    'ERR_TAILLE_INTERDITE@lignes[1].produitId',
  ]);
});

test('modification : la ligne Fraisier 6P changée en Fraisier 4P est jugée comme neuve', () => {
  assert.deepEqual(codes(commande([ligne(F4, 1)]), { existante: existante(F6) }), ['ERR_TAILLE_INTERDITE@lignes[0].produitId']);
});

test('modification : Crème fraîche 4 parts déjà enregistrée (seuil) est gardée, une neuve est refusée', () => {
  assert.deepEqual(codes(commande([ligne(CREME, 4)]), { existante: existante(CREME) }).filter((c) => /TAILLE|MIN/.test(c)), []);
  assert.ok(codes(commande([ligne(CREME, 4)])).some((c) => c.startsWith('ERR_QUANTITE_MIN')));
  assert.ok(codes(commande([ligne(CREME, 4)]), { existante: existante() }).some((c) => c.startsWith('ERR_QUANTITE_MIN')));
});

test('modification sans lignes connues (ancien appelant) : tout est jugé comme neuf', () => {
  const sansLignes = { statut: 'a_imprimer' as const, retraitLe: RETRAIT };
  assert.deepEqual(codes(commande([ligne(F4, 1)]), { existante: sansLignes }), ['ERR_TAILLE_INTERDITE@lignes[0].produitId']);
});

test('Crème fraîche (seuil) : 4 → 4 accepté, 4 → 3 refusé (ERR_QUANTITE_MIN), 4 → 6 accepté', () => {
  const garde = (q: number) => codes(commande([ligne(CREME, q)]), { existante: existante(CREME) }).filter((c) => /TAILLE|MIN/.test(c));
  assert.deepEqual(garde(4), []);
  assert.deepEqual(garde(3), ['ERR_QUANTITE_MIN@lignes[0].quantite']);
  assert.deepEqual(garde(6), []);
});

test('Crème fraîche : ligne enregistrée sans quantité connue → jugée comme neuve', () => {
  const sans = { statut: 'a_imprimer' as const, retraitLe: RETRAIT, lignes: [{ produitId: CREME }] };
  assert.ok(codes(commande([ligne(CREME, 4)]), { existante: sans }).some((c) => c.startsWith('ERR_QUANTITE_MIN')));
});
