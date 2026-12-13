// node --test src/components/commande/depuisBrouillon.test.ts
//
// « Modifier un brouillon » (propriétaire, 13/12/2026) : la saisie gardée dans le brouillon
// redevient l'état du formulaire, SANS rien deviner. Preuve par l'aller-retour : une saisie
// rouverte puis renvoyée sans y toucher est la même saisie (le serveur recevrait la même chose).
// Sur le VRAI catalogue : aucun prix écrit en dur (LOI 1).
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { chargerCatalogueDepuisDossier } from '../../catalogue/chargerFichiers.ts';
import { creerApiCatalogue } from '../../catalogue/catalogue.ts';
import { ficheDe, ligneVide, SUPPLEMENT_ECRITURE, versLigneSaisie, type CatalogueCommande, type FicheCatalogue, type LigneEcran } from './modele.ts';
import { ecranDepuisSaisie, ecrireNoteBrouillonModifie, lireNoteBrouillonModifie } from './depuisBrouillon.ts';

const DATE = '2026-12-13';
const cat = chargerCatalogueDepuisDossier().catalogue;
const api = creerApiCatalogue(cat);
const catalogue: CatalogueCommande = {
  date: DATE,
  fiches: [...cat.produits.values()].flatMap((p) => {
    const x = api.getPrix(p.id, DATE);
    return x.ok ? [{ produit: p, prix: x.donnees } as unknown as FicheCatalogue] : [];
  }),
};

const LAYER = 'gateaux-sur-commande/layer-cake';
const NUMBER = 'gateaux-sur-commande/number-cake';
const BURGER = 'sur-commande/mini-burger';

/** Ce que le formulaire envoie pour une ligne (voir `valider` dans FormulaireCommande). */
function ligneEnvoyee(l: LigneEcran) {
  return {
    ...versLigneSaisie(l, ficheDe(catalogue, l.produitId)),
    precision: l.precision || null,
    formes: l.formes.trim() || null,
    decorations: l.decorations,
    photoModele: l.photoModele ?? null,
  };
}

/** Saisie telle que gardée en base : passée par JSON, comme `BrouillonCommande.corps`. */
function garder(lignes: LigneEcran[], reste: Record<string, unknown> = {}): unknown {
  return JSON.parse(
    JSON.stringify({
      client: 'Mme Dupont',
      telephone: '0470 11 22 33',
      origine: 'whatsapp',
      vendeur: 'Sara',
      modePaiement: 'virement',
      dateRetrait: '2026-12-19',
      heureRetrait: '14:30',
      acompteCentimes: 1,
      totalConvenuCentimes: null,
      remise: null,
      accordSansAcompte: null,
      photoWhatsapp: true,
      depotsPhotos: [],
      demandeInhabituelle: true,
      zoneDessin: true,
      remarques: 'sans noix',
      lignes: lignes.map(ligneEnvoyee),
      ...reste,
    }),
  );
}

const sansCle = (l: LigneEcran) => Object.fromEntries(Object.entries(l).filter(([k]) => k !== 'cle'));

const layer: LigneEcran = {
  ...ligneVide(LAYER),
  quantite: 25,
  gouts: ['Chocolat'],
  decorations: ['Oreo'],
  forme: 'rond',
  texteGateau: 'Bon anniversaire Lina',
  photoImprimee: true,
  photoModele: 'G043',
  precision: 'bords dorés',
  deverrouillageTaille: { par: 'Nadia', le: '2026-12-13T10:00:00.000Z' },
};
const numberCake: LigneEcran = { ...ligneVide(NUMBER), quantite: 30, nbSymboles: 2, formes: '25', gouts: ['Vanille'], sansEcriture: true };
const burgers: LigneEcran = { ...ligneVide(BURGER), quantite: 15, gouts: ['Kefta'] };
const libre: LigneEcran = {
  ...ligneVide(null),
  libelleLibre: 'Plateau fruits',
  quantite: 8,
  prixUnitaireCentimes: ficheDe(catalogue, BURGER)!.prix.prixCentimes,
  gateauLibre: false,
  uniteLibre: 'personnes',
  postesLibres: ['atelier', 'patissier'],
  precision: 'sans kiwi',
  deverrouillage: { par: 'Nadia', le: '2026-12-13T10:05:00.000Z' },
};
const gateauLibre: LigneEcran = {
  ...ligneVide(null),
  libelleLibre: 'Gâteau licorne',
  quantite: 12,
  prixUnitaireCentimes: ficheDe(catalogue, LAYER)!.prix.prixCentimes,
  gateauLibre: true,
  uniteLibre: 'parts',
  postesLibres: ['tous'],
  gouts: ['Fraise'],
  texteGateau: 'Lina 6 ans',
};
const ecriture: LigneEcran = { ...ligneVide(SUPPLEMENT_ECRITURE), quantite: 2, supplementAuto: true };

test('brouillon rouvert : client, téléphone, retrait, remarques et cases reviennent tels quels', () => {
  const e = ecranDepuisSaisie(garder([burgers]));
  assert.ok(e);
  assert.equal(e.client, 'Mme Dupont');
  assert.equal(e.telephone, '0470 11 22 33');
  assert.equal(e.dateRetrait, '2026-12-19');
  assert.equal(e.heureRetrait, '14:30');
  assert.equal(e.remarques, 'sans noix');
  assert.equal(e.modePaiement, 'virement');
  assert.equal(e.photoWhatsapp, true);
  assert.equal(e.demandeInhabituelle, true);
  assert.equal(e.zoneDessin, true);
  assert.equal(e.totalConvenu, null);
});

test('brouillon rouvert : chaque ligne revient avec goûts, forme, note, écriture, unité libre, postes et accords', () => {
  const lignes = [layer, numberCake, burgers, libre, gateauLibre, ecriture];
  const e = ecranDepuisSaisie(garder(lignes));
  assert.ok(e);
  assert.equal(e.lignes.length, lignes.length);
  // Champs de l'écran qui ne sont pas un prix : identiques, un par un.
  const sansPrix = (l: LigneEcran) => {
    const reste = Object.fromEntries(Object.entries(sansCle(l)).filter(([k]) => k !== 'prixUnitaireCentimes')) as Omit<LigneEcran, 'cle' | 'prixUnitaireCentimes'>;
    return { ...reste, origineSurCommande: reste.origineSurCommande ?? null, deverrouillageGout: reste.deverrouillageGout ?? null, uniteLibre: reste.uniteLibre ?? null, supplementAuto: reste.supplementAuto === true };
  };
  lignes.forEach((l, i) => assert.deepEqual(sansPrix(e.lignes[i]), sansPrix(l), `ligne ${i}`));
  // Prix saisi d'une ligne libre : relu tel quel.
  assert.equal(e.lignes[3].prixUnitaireCentimes, libre.prixUnitaireCentimes);
});

test('brouillon rouvert puis renvoyé sans y toucher : la saisie envoyée est la même', () => {
  const lignes = [layer, numberCake, burgers, libre, gateauLibre, ecriture];
  const gardee = garder(lignes) as { lignes: unknown[] };
  const e = ecranDepuisSaisie(gardee);
  assert.ok(e);
  assert.deepEqual(JSON.parse(JSON.stringify(e.lignes.map(ligneEnvoyee))), gardee.lignes);
});

test('brouillon rouvert : un champ absent ou illisible revient VIDE, jamais deviné', () => {
  const e = ecranDepuisSaisie({
    lignes: [{ produitId: null, libelle: 'Plateau', quantite: 0, gouts: 'Vanille', forme: 'triangle', postesLibres: ['cuisine', 'atelier'] }],
    dateRetrait: '19/12/2026',
  });
  assert.ok(e);
  const l = e.lignes[0];
  assert.equal(l.quantite, null);
  assert.deepEqual(l.gouts, []);
  assert.equal(l.forme, null);
  assert.equal(l.gateauLibre, null); // « C'est un gâteau ? » sera reposée
  assert.equal(l.uniteLibre, null); // « 8 quoi ? » sera reposée
  assert.deepEqual(l.postesLibres, ['atelier']); // poste inconnu écarté, jamais remplacé
  assert.equal(l.prixUnitaireCentimes, null);
  assert.equal(e.dateRetrait, null);
  assert.equal(e.client, '');
});

test('brouillon illisible : pas de formulaire à moitié rempli', () => {
  assert.equal(ecranDepuisSaisie(null), null);
  assert.equal(ecranDepuisSaisie({}), null);
  assert.equal(ecranDepuisSaisie({ lignes: 'x' }), null);
  assert.equal(ecranDepuisSaisie({ lignes: [{ produitId: BURGER, quantite: 10 }, 'pas une ligne'] }), null);
});

test('note « brouillon modifié » : relue telle quelle, sans total ni message ; illisible → rien', () => {
  const note = { id: 12, totalModifie: true, ancienTotalCentimes: ficheDe(catalogue, BURGER)!.prix.prixCentimes };
  const ecrite = ecrireNoteBrouillonModifie(note);
  assert.deepEqual(lireNoteBrouillonModifie(ecrite), note);
  assert.deepEqual(Object.keys(JSON.parse(ecrite)).sort(), ['ancienTotalCentimes', 'id', 'totalModifie']);
  assert.equal(lireNoteBrouillonModifie(null), null);
  assert.equal(lireNoteBrouillonModifie('{'), null);
  assert.equal(lireNoteBrouillonModifie('{"id":0,"totalModifie":true,"ancienTotalCentimes":1}'), null);
  assert.equal(lireNoteBrouillonModifie('{"id":3,"totalModifie":"oui","ancienTotalCentimes":1}'), null);
});
