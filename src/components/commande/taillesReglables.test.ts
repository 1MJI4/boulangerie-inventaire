// node --test src/components/commande/taillesReglables.test.ts
//
// R87 côté tablette et route : la table des tailles fermées vient du catalogue reçu (champ
// `taillesInterdites`, absent d'une copie de 3 h d'avant la mise à jour = liste d'origine),
// et les lignes enregistrées d'une commande modifiée sont transmises au domaine.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { chargerCatalogueDepuisDossier } from '../../catalogue/chargerFichiers.ts';
import { creerApiCatalogue } from '../../catalogue/catalogue.ts';
import { CORRESPONDANCES_COMPTOIR } from '../../catalogue/correspondancesComptoir.ts';
import { GOUTS_SUR_COMMANDE } from '../../catalogue/goutsSurCommande.ts';
import { DELAIS_PAR_DEFAUT, REGLEMENT_COMMANDE, TAILLES_INTERDITES } from '../../domaine/constantes.ts';
import { blocagesCommande, resoudreDepuisCatalogue, type CommandeSaisie, type ContexteCommande } from '../../domaine/commande.ts';
import { etatExistantPourControle, lignesDejaEnregistrees, taillesInterditesDuCatalogue } from './modele.ts';

const F4 = 'gateaux-et-tartes/fraisier/4p';

test('catalogue sans le champ `taillesInterdites` (copie d’avant) : liste d’origine, pas de plantage', () => {
  assert.deepEqual(taillesInterditesDuCatalogue({ date: '2026-12-09', fiches: [] }), TAILLES_INTERDITES);
  assert.deepEqual(taillesInterditesDuCatalogue(null), TAILLES_INTERDITES);
});

test('catalogue avec `taillesInterdites: []` : tout ouvert, c’est la décision du serveur', () => {
  assert.deepEqual(taillesInterditesDuCatalogue({ date: '2026-12-09', fiches: [], taillesInterdites: [] }), []);
});

test('lignes enregistrées : produit du catalogue = cleCatalogue, ligne libre = null, quantité gardée', () => {
  assert.deepEqual(
    lignesDejaEnregistrees([
      { quantite: 1, produitCatalogue: { cleCatalogue: F4 } },
      { quantite: 8 },
    ]),
    [
      { produitId: F4, quantite: 1 },
      { produitId: null, quantite: 8 },
    ],
  );
});

test('branchement : les lignes enregistrées d’une commande modifiée gardent Fraisier 4P fermé depuis', () => {
  const api = creerApiCatalogue(chargerCatalogueDepuisDossier().catalogue);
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
  const saisie: CommandeSaisie = {
    client: 'Dupont',
    telephone: '0470 12 34 56',
    datePrise: '2026-12-09',
    heurePrise: '10:15',
    dateRetrait: '2026-12-11',
    heureRetrait: '14:00',
    lignes: [{ produitId: F4, quantite: 1 }],
  };
  const enregistrees = lignesDejaEnregistrees([
    { quantite: 1, produitCatalogue: { cleCatalogue: F4 } },
  ]);
  const base = { statut: 'a_imprimer' as const, retraitLe: '2026-12-11' };
  const codes = (existante: ContexteCommande['existante']) =>
    blocagesCommande(saisie, { ...ctx, existante }).map((b) => b.code);
  assert.deepEqual(codes({ ...base, lignes: enregistrees }), []);
  assert.deepEqual(codes(base), ['ERR_TAILLE_INTERDITE']);
});

test('état existant : commande enregistrée complète -> lignes transmises au domaine (rouge si `lignes` disparaît)', () => {
  const etat = etatExistantPourControle({
    statut: 'a_imprimer',
    retraitLe: '2026-12-11',
    anonymiseeLe: null,
    lignes: [{ quantite: 1, produitCatalogue: { cleCatalogue: F4 } }],
  });
  assert.deepEqual(etat, {
    statut: 'a_imprimer',
    retraitLe: '2026-12-11',
    anonymiseeLe: null,
    lignes: [{ produitId: F4, quantite: 1 }],
  });
});
