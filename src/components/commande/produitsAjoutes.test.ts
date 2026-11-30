// node --test src/components/commande/produitsAjoutes.test.ts
//
// Les produits et gâteaux AJOUTÉS par le manager à l'écran de commande : tuiles,
// recherche, boutons de taille, minimum, produit retiré. Catalogue de test = le
// vrai catalogue (comme raccourcisGateaux.test.ts) + des fiches ajoutées dont les
// prix sont des PARAMÈTRES DE TEST nommés (LOI 1 : aucun prix du métier ici).
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { chargerCatalogueDepuisDossier } from '../../catalogue/chargerFichiers.ts';
import { creerApiCatalogue } from '../../catalogue/catalogue.ts';
import {
  RAYON_GATEAUX_COMPTOIR,
  RAYON_GATEAUX_SUR_COMMANDE,
  correspondancesAvecAjoutes,
  raccourcisAvecAjoutes,
  type GateauAjoute,
} from '../../catalogue/produitsAjoutes.ts';
import { CORRESPONDANCES_COMPTOIR } from '../../catalogue/correspondancesComptoir.ts';
import { RACCOURCIS_GATEAUX } from '../../catalogue/raccourcisGateaux.ts';
import { controlerLigne, type ContexteCommande } from '../../domaine/commande.ts';
import { DELAIS_PAR_DEFAUT, REGLEMENT_COMMANDE, TAILLES_INTERDITES } from '../../domaine/constantes.ts';
import {
  SUPPLEMENT_ECRITURE,
  SUPPLEMENT_PHOTO,
  choisirTaille,
  fichesVisibles,
  ficheComptoirPourTaille,
  ficheDe,
  ligneVide,
  resoudreLocal,
  tailleChoisie,
  tuilesRaccourcis,
  versLigneSaisie,
  type CatalogueCommande,
  type FicheCatalogue,
} from './modele.ts';
import { sortieDe } from './sorties.ts';

const DATE = '2026-11-20';
const PRIX_BRESILIENNE_6P = 1200; // paramètre de test
const PRIX_BRESILIENNE_8P = 1500; // paramètre de test
const PRIX_ANANAS_6P = 2000; // paramètre de test
const PRIX_ANANAS_8P = 2600; // paramètre de test
const PRIX_ANANAS_PERSONNE = 450; // paramètre de test
const PRIX_MANGUE_PERSONNE = 500; // paramètre de test
const MINIMUM_MANGUE = 20;

const api = creerApiCatalogue(chargerCatalogueDepuisDossier().catalogue);
const reelles: FicheCatalogue[] = [];
for (const p of chargerCatalogueDepuisDossier().catalogue.produits.values()) {
  const x = api.getPrix(p.id, DATE);
  if (x.ok) reelles.push({ produit: p, prix: x.donnees } as unknown as FicheCatalogue);
}
const RAYON_REEL = reelles[0].produit.categorie;

function fiche(id: string, nom: string, categorie: string, sousCategorie: string, regime: 'A' | 'C', prixCentimes: number, minQuantite: number | null, retire = false): FicheCatalogue {
  return {
    produit: { id, produit: nom, sousCategorie, unite: 'piece', regimePrix: regime, famille: 'patisserie', categorie, estFavori: false, retire },
    prix: { prixCentimes, basePrix: regime === 'C' ? 'personne' : 'piece', prixEstPlancher: regime === 'C', minQuantite, minParSymbole: null, maxParUnite: null },
  } as unknown as FicheCatalogue;
}

const BR6 = 'gateaux-et-tartes/bresilienne/6p';
const BR8 = 'gateaux-et-tartes/bresilienne/8p';
const AN6 = 'gateaux-et-tartes/ananas/6p';
const AN8 = 'gateaux-et-tartes/ananas/8p';
const AN_C = 'gateaux-sur-commande/ananas';
const MA_C = 'gateaux-sur-commande/mangue-coco';

const ajoutees: FicheCatalogue[] = [
  fiche(BR6, 'Brésilienne', RAYON_GATEAUX_COMPTOIR, '6P', 'A', PRIX_BRESILIENNE_6P, null),
  fiche(BR8, 'Brésilienne', RAYON_GATEAUX_COMPTOIR, '8P', 'A', PRIX_BRESILIENNE_8P, null),
  fiche(AN6, 'Ananas', RAYON_GATEAUX_COMPTOIR, '6P', 'A', PRIX_ANANAS_6P, null),
  fiche(AN8, 'Ananas', RAYON_GATEAUX_COMPTOIR, '8P', 'A', PRIX_ANANAS_8P, null),
  fiche(AN_C, 'Ananas', RAYON_GATEAUX_SUR_COMMANDE, '', 'C', PRIX_ANANAS_PERSONNE, null),
  fiche(MA_C, 'Mangue coco', RAYON_GATEAUX_SUR_COMMANDE, '', 'C', PRIX_MANGUE_PERSONNE, MINIMUM_MANGUE),
];

const GATEAUX: GateauAjoute[] = [
  { cle: 'bresilienne', nom: 'Brésilienne', actif: true, surCommande: null, tailles: [{ parts: 6, comptoir: BR6, actif: true }, { parts: 8, comptoir: BR8, actif: true }] },
  { cle: 'ananas', nom: 'Ananas', actif: true, surCommande: AN_C, tailles: [{ parts: 6, comptoir: AN6, actif: true }, { parts: 8, comptoir: AN8, actif: true }] },
  { cle: 'mangue-coco', nom: 'Mangue coco', actif: true, surCommande: MA_C, tailles: [] },
];

const catalogue: CatalogueCommande = { date: DATE, fiches: [...reelles, ...ajoutees], gateauxAjoutes: GATEAUX };
const RACC = raccourcisAvecAjoutes(GATEAUX);
const T = correspondancesAvecAjoutes(GATEAUX);
const ctx: ContexteCommande = {
  resoudre: resoudreLocal(catalogue),
  joursFermes: [],
  delais: DELAIS_PAR_DEFAUT,
  reglement: { ...REGLEMENT_COMMANDE, acomptePourcentageMin: 0 },
  correspondancesComptoir: T,
  taillesInterdites: TAILLES_INTERDITES,
  supplementEcriture: SUPPLEMENT_ECRITURE,
  supplementPhoto: SUPPLEMENT_PHOTO,
};
const controler = (l: ReturnType<typeof ligneVide>, c: CatalogueCommande = catalogue) =>
  controlerLigne(versLigneSaisie(l, ficheDe(c, l.produitId)), 0, DATE, ctx);

test('tailles fixes seulement : tuile « Brésilienne » dans la famille Gâteau, boutons 6P et 8P, prix lus sur les fiches', () => {
  const t = tuilesRaccourcis(catalogue, [], '', RAYON_GATEAUX_SUR_COMMANDE, RACC).find((x) => x.raccourci.libelle === 'Brésilienne');
  assert.ok(t, 'tuile absente');
  assert.equal(t.raccourci.type, 'comptoir');
  assert.deepEqual(t.tailles.map((x) => [x.parts, x.libelle]), [[6, '6P'], [8, '8P']]);
  assert.deepEqual(t.tailles.map((x) => x.fiche.prix.prixCentimes), [PRIX_BRESILIENNE_6P, PRIX_BRESILIENNE_8P]);
  // Gâteau ajouté AVEC prix par personne : pas de tuile (sa fiche est déjà une carte de la grille).
  assert.equal(tuilesRaccourcis(catalogue, [], '', RAYON_GATEAUX_SUR_COMMANDE, RACC).some((x) => x.raccourci.libelle === 'Ananas'), false);
});

test('recherche « bresil » → la tuile, quel que soit le rayon', () => {
  for (const rayon of [null, RAYON_REEL, RAYON_GATEAUX_SUR_COMMANDE]) {
    const t = tuilesRaccourcis(catalogue, [], 'bresil', rayon, RACC);
    assert.deepEqual(t.map((x) => x.raccourci.libelle), ['Brésilienne'], String(rayon));
  }
  assert.ok(fichesVisibles(catalogue, 'bresil', null).some((f) => f.produit.id === BR6), 'la fiche se trouve aussi dans les résultats');
});

test('fixe puis par personne : choisirTaille(6) → fiche du comptoir ; 4 parts → prix par personne ; 10 parts → prix par personne', () => {
  const base = ligneVide(AN_C);
  assert.equal(ficheComptoirPourTaille(AN_C, 6, catalogue, T)?.prix.prixCentimes, PRIX_ANANAS_6P);
  const six = choisirTaille(base, 6, catalogue, T);
  assert.equal(six.produitId, AN6);
  assert.equal(six.origineSurCommande, AN_C);
  assert.equal(tailleChoisie(six, T), 6);
  const r6 = controler(six);
  assert.ok(r6.ok);
  if (r6.ok) assert.equal(r6.donnees.totalCentimes, PRIX_ANANAS_6P);
  for (const parts of [4, 10]) {
    const l = choisirTaille(base, parts, catalogue, T);
    assert.equal(l.produitId, AN_C, `${parts} parts`);
    assert.equal(l.quantite, parts);
    const r = controler(l);
    assert.ok(r.ok, `${parts} parts : ${JSON.stringify(r)}`);
    if (r.ok) assert.equal(r.donnees.totalCentimes, parts * PRIX_ANANAS_PERSONNE);
  }
});

test('prix forcé sur la taille du comptoir : même comportement que le Bavarois 6P du comptoir (le prix forcé est ignoré, le total reste celui du catalogue)', () => {
  const BAV = 'gateaux-sur-commande/bavarois';
  const BAV6 = 'gateaux-et-tartes/bavarois/6p';
  const ecart = 100; // paramètre de test
  const issue = (surCommande: string, comptoir: string) => {
    const six = choisirTaille(ligneVide(surCommande), 6, catalogue, T);
    assert.equal(six.produitId, comptoir);
    const prixCatalogue = ficheDe(catalogue, comptoir)?.prix.prixCentimes ?? 0;
    const normal = controler(six);
    const force = controler({ ...six, prixUnitaireCentimes: prixCatalogue + ecart });
    const forme = (r: typeof normal) => (r.ok ? { ok: true, ecartAuCatalogue: r.donnees.totalCentimes - prixCatalogue } : { ok: false, code: r.code });
    return { normal: forme(normal), force: forme(force) };
  };
  const bavarois = issue(BAV, BAV6);
  const ajoute = issue(AN_C, AN6);
  assert.deepEqual(ajoute, bavarois);
  assert.deepEqual(ajoute.normal, { ok: true, ecartAuCatalogue: 0 });
  assert.deepEqual(ajoute.force, { ok: true, ecartAuCatalogue: 0 });
});

test('par personne avec minimum 20 : 12 parts → ERR_QUANTITE_MIN, propose 20', () => {
  const r = controler({ ...ligneVide(MA_C), quantite: 12 });
  assert.equal(r.ok, false);
  if (r.ok) return;
  assert.equal(r.code, 'ERR_QUANTITE_MIN');
  assert.equal(r.valeurProposee, MINIMUM_MANGUE);
  assert.equal(sortieDe(r, 'parts').avecValeur, true);
  assert.equal(sortieDe(r, 'parts').libelle, `Passer à ${MINIMUM_MANGUE} parts`);
});

test('fiche retire: true → absente de fichesVisibles et de la recherche ; une ligne existante qui la porte reste résolue et son total inchangé', () => {
  const retiree = ajoutees.map((f) => (f.produit.id === BR6 || f.produit.id === BR8 ? { ...f, produit: { ...f.produit, retire: true } } : f));
  const c: CatalogueCommande = { date: DATE, fiches: [...reelles, ...retiree], gateauxAjoutes: GATEAUX };
  for (const [recherche, rayon] of [['', RAYON_GATEAUX_COMPTOIR], ['bresil', null], ['', null]] as const) {
    assert.equal(fichesVisibles(c, recherche, rayon).some((f) => f.produit.id === BR6 || f.produit.id === BR8), false, `« ${recherche} » ${rayon}`);
  }
  // Les autres fiches ajoutées restent visibles.
  assert.ok(fichesVisibles(c, 'ananas', null).some((f) => f.produit.id === AN6));
  // Plus de bouton pour une taille dont la fiche est retirée : la tuile disparaît.
  assert.equal(tuilesRaccourcis(c, [], 'bresil', null, RACC).length, 0);
  // Mais la ligne déjà prise la porte toujours : fiche résolue, total inchangé.
  const ligne = { ...ligneVide(BR6), quantite: 1 };
  assert.equal(ficheDe(c, BR6)?.prix.prixCentimes, PRIX_BRESILIENNE_6P);
  const r = controlerLigne(versLigneSaisie(ligne, ficheDe(c, BR6)), 0, DATE, { ...ctx, resoudre: resoudreLocal(c) });
  assert.ok(r.ok, JSON.stringify(r));
  if (r.ok) assert.equal(r.donnees.totalCentimes, PRIX_BRESILIENNE_6P);
});

test('gâteau retiré : une ligne déjà prise en 6P reste reconnue comme ce gâteau (correspondance retiree)', () => {
  const retire: GateauAjoute[] = GATEAUX.map((g) => (g.cle === 'ananas' ? { ...g, actif: false } : g));
  const table = correspondancesAvecAjoutes(retire);
  const ligne = { ...ligneVide(AN6), origineSurCommande: AN_C, quantite: 1 };
  assert.equal(tailleChoisie(ligne, table), 6, 'la ligne garde sa taille');
  assert.ok(table.some((c) => c.comptoir === AN6 && c.retiree === true));
  // Le bouton, lui, n'est plus proposé pour ce gâteau : taille 6 → plus d'équivalent comptoir.
  assert.equal(ficheComptoirPourTaille(AN_C, 6, catalogue, table), null);
  const r = controlerLigne(versLigneSaisie(ligne, ficheDe(catalogue, AN6)), 0, DATE, { ...ctx, correspondancesComptoir: table });
  assert.ok(r.ok, JSON.stringify(r));
  if (r.ok) assert.equal(r.donnees.totalCentimes, PRIX_ANANAS_6P);
});

test('sans aucun ajout : tuilesRaccourcis rend exactement le résultat d’avant', () => {
  const c: CatalogueCommande = { date: DATE, fiches: reelles };
  const rayons = [null, ...new Set(reelles.map((f) => f.produit.categorie))];
  for (const rayon of rayons) {
    for (const recherche of ['', 'frais', 'bavarois']) {
      assert.deepEqual(
        tuilesRaccourcis(c, [], recherche, rayon, raccourcisAvecAjoutes([])),
        tuilesRaccourcis(c, [], recherche, rayon),
        `${rayon} / ${recherche}`,
      );
    }
  }
  assert.deepEqual(correspondancesAvecAjoutes([]), [...CORRESPONDANCES_COMPTOIR]);
  assert.deepEqual(raccourcisAvecAjoutes([]), [...RACCOURCIS_GATEAUX]);
});
