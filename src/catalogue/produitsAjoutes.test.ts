// Fiches et fusion des produits ajoutés par le manager. Prix = paramètres de test (LOI 1).
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  RAYON_GATEAUX_COMPTOIR,
  RAYON_GATEAUX_SUR_COMMANDE,
  ficheDuProduitSimple,
  fichesDuGateau,
  raccourcisAvecAjoutes,
  correspondancesAvecAjoutes,
  type GateauAjoute,
} from './produitsAjoutes.ts';
import { RACCOURCIS_GATEAUX } from './raccourcisGateaux.ts';
import { CORRESPONDANCES_COMPTOIR, controlerCorrespondancesComptoir, type FicheCorrespondance } from './correspondancesComptoir.ts';
import { chargerCatalogueDepuisDossier } from './chargerFichiers.ts';
import { creerApiCatalogue } from './catalogue.ts';
import { REGLEMENT_COMMANDE } from '../domaine/constantes.ts';

const PRIX_TEST = 345;
const PRIX_PERSONNE_TEST = 450;
const MIN_TEST = 12;

test('clé d’un produit simple = rayon/nom', () => {
  const f = ficheDuProduitSimple({ nom: 'Brioche nature', rayon: 'Viennoiserie', prixCentimes: PRIX_TEST, enGrille: true });
  assert.equal(f.cle, 'viennoiserie/brioche-nature');
  assert.equal(f.regimePrix, 'A');
  assert.equal(f.basePrix, 'piece');
  assert.equal(f.prixCentimes, PRIX_TEST);
  assert.equal(f.estFavori, true);
  assert.equal(f.sousCategorie, null);
});

test('prix absent : erreur de programmation, aucun prix inventé', () => {
  assert.throws(() => ficheDuProduitSimple({ nom: 'X', rayon: 'Viennoiserie', prixCentimes: null, enGrille: false }));
});

test('Brésilienne 6P/8P → clés gateaux-et-tartes/bresilienne/6p et /8p, régime A, pas de fiche par personne', () => {
  const r = fichesDuGateau({
    nom: 'Brésilienne',
    tailles: [{ parts: 6, prixCentimes: PRIX_TEST }, { parts: 8, prixCentimes: PRIX_TEST + 1 }],
    parPersonne: null,
  });
  assert.equal(r.cleGateau, 'bresilienne');
  assert.deepEqual(r.tailles.map((t) => t.fiche.cle), ['gateaux-et-tartes/bresilienne/6p', 'gateaux-et-tartes/bresilienne/8p']);
  assert.equal(r.tailles[0].fiche.sousCategorie, '6P');
  assert.equal(r.tailles[0].fiche.categorie, RAYON_GATEAUX_COMPTOIR);
  assert.equal(r.tailles[0].fiche.regimePrix, 'A');
  assert.equal(r.tailles[0].fiche.basePrix, 'piece');
  assert.equal(r.tailles[0].fiche.estFavori, false);
  assert.equal(r.tailles[1].fiche.prixCentimes, PRIX_TEST + 1);
  assert.equal(r.surCommande, null);
});

test('gâteau avec par personne → fiche gateaux-sur-commande/<nom>, régime C, base personne, minimum repris', () => {
  const r = fichesDuGateau({ nom: 'Brésilienne', tailles: [], parPersonne: { prixCentimes: PRIX_PERSONNE_TEST, minimum: MIN_TEST } });
  assert.ok(r.surCommande);
  assert.equal(r.surCommande.cle, 'gateaux-sur-commande/bresilienne');
  assert.equal(r.surCommande.regimePrix, 'C');
  assert.equal(r.surCommande.basePrix, 'personne');
  assert.equal(r.surCommande.categorie, RAYON_GATEAUX_SUR_COMMANDE);
  assert.equal(r.surCommande.minimum, MIN_TEST);
  assert.equal(r.surCommande.prixCentimes, PRIX_PERSONNE_TEST);
  assert.equal(r.surCommande.estFavori, false);
});

test('sans ajout : les deux fusions rendent exactement les listes du code', () => {
  assert.deepEqual(raccourcisAvecAjoutes([]), [...RACCOURCIS_GATEAUX]);
  assert.deepEqual(correspondancesAvecAjoutes([]), [...CORRESPONDANCES_COMPTOIR]);
});

const FIXE: GateauAjoute = {
  cle: 'bresilienne', nom: 'Brésilienne', actif: true, surCommande: null,
  tailles: [
    { parts: 8, comptoir: 'gateaux-et-tartes/bresilienne/8p', actif: true },
    { parts: 6, comptoir: 'gateaux-et-tartes/bresilienne/6p', actif: true },
    { parts: 4, comptoir: 'gateaux-et-tartes/bresilienne/4p', actif: false },
  ],
};
const MIXTE: GateauAjoute = { ...FIXE, surCommande: 'gateaux-sur-commande/bresilienne', tailles: FIXE.tailles.slice(0, 2) };

test('tailles fixes seulement → une tuile comptoir en fin de liste, aucune correspondance', () => {
  const r = raccourcisAvecAjoutes([FIXE]);
  assert.equal(r.length, RACCOURCIS_GATEAUX.length + 1);
  assert.deepEqual(r.slice(0, -1), [...RACCOURCIS_GATEAUX]);
  const t = r[r.length - 1];
  assert.equal(t.type, 'comptoir');
  assert.equal(t.cle, 'ajoute-bresilienne');
  assert.equal(t.libelle, 'Brésilienne');
  if (t.type === 'comptoir') assert.deepEqual(t.tailles, [
    { parts: 6, comptoir: 'gateaux-et-tartes/bresilienne/6p' },
    { parts: 8, comptoir: 'gateaux-et-tartes/bresilienne/8p' },
  ]);
  assert.deepEqual(correspondancesAvecAjoutes([FIXE]), [...CORRESPONDANCES_COMPTOIR]);
});

test('fixe puis par personne → aucune tuile, une correspondance par taille', () => {
  assert.deepEqual(raccourcisAvecAjoutes([MIXTE]), [...RACCOURCIS_GATEAUX]);
  const c = correspondancesAvecAjoutes([MIXTE]);
  assert.deepEqual(c.slice(CORRESPONDANCES_COMPTOIR.length), [
    { surCommande: 'gateaux-sur-commande/bresilienne', parts: 8, comptoir: 'gateaux-et-tartes/bresilienne/8p' },
    { surCommande: 'gateaux-sur-commande/bresilienne', parts: 6, comptoir: 'gateaux-et-tartes/bresilienne/6p' },
  ]);
});

test('gâteau retiré → pas de tuile, correspondances marquées retiree', () => {
  assert.deepEqual(raccourcisAvecAjoutes([{ ...FIXE, actif: false }]), [...RACCOURCIS_GATEAUX]);
  const c = correspondancesAvecAjoutes([{ ...MIXTE, actif: false }]).slice(CORRESPONDANCES_COMPTOIR.length);
  assert.equal(c.length, 2);
  assert.ok(c.every((x) => x.retiree === true));
  // une seule taille retirée
  const d = correspondancesAvecAjoutes([{ ...MIXTE, tailles: [MIXTE.tailles[0], { ...MIXTE.tailles[1], actif: false }] }]).slice(CORRESPONDANCES_COMPTOIR.length);
  assert.equal(d[0].retiree, undefined);
  assert.equal(d[1].retiree, true);
});

test('la liste fusionnée passe controlerCorrespondancesComptoir sur un catalogue qui contient les fiches', () => {
  const api = creerApiCatalogue(chargerCatalogueDepuisDossier().catalogue);
  const f = fichesDuGateau({
    nom: 'Brésilienne',
    tailles: [{ parts: 6, prixCentimes: PRIX_TEST }, { parts: 8, prixCentimes: PRIX_TEST }],
    parPersonne: { prixCentimes: PRIX_PERSONNE_TEST, minimum: null },
  });
  const ajoutes = new Map<string, FicheCorrespondance>();
  for (const t of f.tailles) {
    ajoutes.set(t.fiche.cle, { produit: { produit: t.fiche.nom, regimePrix: 'A', unite: 'piece' }, prix: { basePrix: 'piece' } });
  }
  assert.ok(f.surCommande);
  ajoutes.set(f.surCommande.cle, { produit: { produit: f.surCommande.nom, regimePrix: 'C', unite: 'piece' }, prix: { basePrix: 'personne' } });
  const lire = (cle: string): FicheCorrespondance | null => {
    const a = ajoutes.get(cle);
    if (a) return a;
    const p = api.getProduit(cle);
    if (!p.ok) return null;
    const x = api.getPrix(cle, '2026-11-20');
    return { produit: p.donnees, prix: x.ok ? x.donnees : null };
  };
  const g: GateauAjoute = {
    cle: f.cleGateau, nom: 'Brésilienne', actif: true, surCommande: f.surCommande.cle,
    tailles: f.tailles.map((t) => ({ parts: t.parts, comptoir: t.fiche.cle, actif: true })),
  };
  assert.deepEqual(controlerCorrespondancesComptoir(correspondancesAvecAjoutes([g]), lire, REGLEMENT_COMMANDE.taillesGateau), []);
});

// --- ajoutesAuTarif : les gâteaux ajoutés tels qu'ils existaient à une date ---
const G_AU_TARIF: GateauAjoute[] = [
  { cle: 'a', nom: 'A', actif: true, surCommande: 'sc/a', tailles: [{ parts: 6, comptoir: 'c/a6', actif: true }, { parts: 8, comptoir: 'c/a8', actif: true }] },
  { cle: 'b', nom: 'B', actif: true, surCommande: null, tailles: [{ parts: 6, comptoir: 'c/b6', actif: true }] },
];

test('ajoutesAuTarif : tout est au tarif → rien ne change ; liste vide → liste vide', async () => {
  const { ajoutesAuTarif } = await import('./produitsAjoutes.ts');
  assert.deepEqual(ajoutesAuTarif(G_AU_TARIF, () => true), G_AU_TARIF);
  assert.deepEqual(ajoutesAuTarif([], () => false), []);
});

test('ajoutesAuTarif : une taille sans prix à la date est retirée, le gâteau reste', async () => {
  const { ajoutesAuTarif } = await import('./produitsAjoutes.ts');
  const r = ajoutesAuTarif(G_AU_TARIF, (cle) => cle !== 'c/a8');
  assert.deepEqual(r[0].tailles.map((t) => t.parts), [6]);
  assert.equal(r.length, 2);
});

test('ajoutesAuTarif : fiche sur commande sans prix à la date → gâteau écarté en entier ; sans prix par personne, ses tailles pricées restent', async () => {
  const { ajoutesAuTarif } = await import('./produitsAjoutes.ts');
  const r = ajoutesAuTarif(G_AU_TARIF, (cle) => cle !== 'sc/a');
  assert.deepEqual(r.map((g) => g.cle), ['b']);
});
