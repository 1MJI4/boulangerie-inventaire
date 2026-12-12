// src/components/assistant/preremplissage.test.ts — fiche Brouillon → formulaire prérempli.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { champsCorriges, lirePreremplissage, preremplir, type Preremplissage } from './preremplissage.ts';
import { CHAMPS_CORRIGEABLES, type FicheBrouillon, type LigneFiche } from '../../domaine/assistant.ts';

// Prix fictif (aucun prix du tarif) : un prix dicté par le manager.
const PRIX_DICTE = 1;
const CREME_FRAICHE = 'gateaux-sur-commande/creme-fraiche';
const BAVAROIS = 'gateaux-sur-commande/bavarois';
const BAVAROIS_6P = 'gateaux-et-tartes/bavarois-6p';
const LAYER = 'gateaux-sur-commande/layer-cake';

function ligne(p: Partial<LigneFiche>): LigneFiche {
  return {
    type: 'catalogue', produitId: LAYER, origineSurCommande: null, libelle: 'Layer Cake', demande: null,
    quantite: 20, quantiteAffichee: '20 parts', uniteQuantite: 'personnes', prixUnitaireCentimes: PRIX_DICTE, prixDicteCentimes: null,
    gouts: [], formes: null, ecriture: null, note: null, decorations: [], gateau: null, unite: null, postes: null, blocages: [],
    ...p,
  };
}

function libre(p: Partial<LigneFiche>): LigneFiche {
  return ligne({
    type: 'libre', produitId: null, libelle: 'Plateau fruits', quantite: 8, quantiteAffichee: '8', uniteQuantite: '', prixUnitaireCentimes: null,
    gateau: { valeur: false, origine: 'propose' },
    unite: { valeur: 'personnes', origine: 'propose' },
    postes: { valeur: ['atelier'], origine: 'propose' },
    prixDicteCentimes: PRIX_DICTE,
    ...p,
  });
}

function fiche(lignes: LigneFiche[], p: Partial<FicheBrouillon> = {}): FicheBrouillon {
  return {
    client: 'Nom', telephone: '0470', dateRetrait: '2026-12-19', dateEnToutesLettres: 'samedi 19 décembre', dateDite: null,
    heureRetrait: '10:00', remarques: null, lignes, blocages: [], aCompleter: [], ...p,
  };
}

test('ligne du catalogue : produit, quantité, goût, note, écriture, décorations', () => {
  const p = preremplir(5, fiche([ligne({ gouts: ['Vanille'], note: 'sans noix', ecriture: 'Joyeux anniversaire', decorations: ['Oreo'] })]), []);
  assert.equal(p.demandeId, 5);
  assert.equal(p.client, 'Nom');
  assert.equal(p.telephone, '0470');
  assert.equal(p.dateRetrait, '2026-12-19');
  assert.equal(p.heureRetrait, '10:00');
  assert.equal(p.remarques, '');
  const [l] = p.lignes;
  assert.equal(l.produitId, LAYER);
  assert.equal(l.quantite, 20);
  assert.deepEqual(l.gouts, ['Vanille']);
  assert.equal(l.precision, 'sans noix');
  assert.equal(l.texteGateau, 'Joyeux anniversaire');
  assert.deepEqual(l.decorations, ['Oreo']);
  assert.equal(l.deverrouillage, null);
});

test('champs absents : chaînes vides, date null', () => {
  const p = preremplir(1, fiche([], { client: null, telephone: null, dateRetrait: null, heureRetrait: null }), []);
  assert.deepEqual([p.client, p.telephone, p.dateRetrait, p.heureRetrait], ['', '', null, '']);
});

test('goût par défaut (Crème fraîche → Vanille) gardé si la fiche n’en porte pas, remplacé sinon', () => {
  assert.deepEqual(preremplir(1, fiche([ligne({ produitId: CREME_FRAICHE, gouts: [] })]), []).lignes[0].gouts, ['Vanille']);
  assert.deepEqual(preremplir(1, fiche([ligne({ produitId: CREME_FRAICHE, gouts: ['Fraise'] })]), []).lignes[0].gouts, ['Fraise']);
});

test('Number Cake : les chiffres passent, et le nombre de symboles suit le texte', () => {
  const l = preremplir(1, fiche([ligne({ formes: '25', quantite: 30 })]), []).lignes[0];
  assert.equal(l.formes, '25');
  assert.equal(l.nbSymboles, 2);
});

test('R60 : gâteau devenu gâteau du comptoir → origineSurCommande et quantité 1', () => {
  const l = preremplir(1, fiche([ligne({ produitId: BAVAROIS_6P, origineSurCommande: BAVAROIS, quantite: 1, gouts: ['Framboise'] })]), []).lignes[0];
  assert.equal(l.produitId, BAVAROIS_6P);
  assert.equal(l.origineSurCommande, BAVAROIS);
  assert.equal(l.quantite, 1);
});

test('ligne libre « proposée » sans confirmation : rien des champs jamais déduits', () => {
  const l = preremplir(1, fiche([libre({ gouts: ['Chocolat'], note: 'joli' })]), []).lignes[0];
  assert.equal(l.produitId, null);
  assert.equal(l.libelleLibre, 'Plateau fruits');
  assert.equal(l.quantite, 8);
  assert.equal(l.uniteLibre, null);
  assert.equal(l.gateauLibre, null);
  assert.deepEqual(l.postesLibres, []);
  assert.equal(l.prixUnitaireCentimes, null);
  assert.deepEqual(l.gouts, ['Chocolat']);
  assert.equal(l.precision, 'joli');
  assert.equal(l.deverrouillage, null);
});

test('ligne libre : confirmes [0.unite, 0.prix] → unité et prix posés, le reste vide', () => {
  const l = preremplir(1, fiche([libre({})]), ['0.unite', '0.prix']).lignes[0];
  assert.equal(l.uniteLibre, 'personnes');
  assert.equal(l.prixUnitaireCentimes, PRIX_DICTE);
  assert.equal(l.gateauLibre, null);
  assert.deepEqual(l.postesLibres, []);
  assert.equal(l.deverrouillage, null, 'aucun accord posé : le formulaire le demandera');
});

test('ligne libre : la confirmation vise SA ligne (1.unite ne confirme pas la ligne 0)', () => {
  const p = preremplir(1, fiche([libre({}), libre({ libelle: 'Autre' })]), ['1.unite']);
  assert.equal(p.lignes[0].uniteLibre, null);
  assert.equal(p.lignes[1].uniteLibre, 'personnes');
});

test('ligne libre : origine « dit » → posé sans confirmation ; le prix dicté reste à confirmer', () => {
  const l = preremplir(1, fiche([libre({
    gateau: { valeur: true, origine: 'dit' },
    unite: { valeur: 'parts', origine: 'dit' },
    postes: { valeur: ['patissier'], origine: 'dit' },
  })]), []).lignes[0];
  assert.equal(l.gateauLibre, true);
  assert.equal(l.uniteLibre, 'parts');
  assert.deepEqual(l.postesLibres, ['patissier']);
  assert.equal(l.prixUnitaireCentimes, null);
});

test('aucun accord n’est jamais posé', () => {
  const p = preremplir(1, fiche([ligne({}), libre({})]), ['1.unite', '1.prix', '1.gateau', '1.postes']);
  for (const l of p.lignes) {
    assert.equal(l.deverrouillage, null);
    assert.equal(l.deverrouillageTaille, null);
    assert.ok(!l.deverrouillageGout);
  }
});

// ---------------------------------------------------------------------------
// Champs corrigés
// ---------------------------------------------------------------------------

function initial(): Preremplissage {
  return preremplir(9, fiche([ligne({ gouts: ['Vanille'] }), libre({})]), ['1.unite']);
}
function sansId(p: Preremplissage): Omit<Preremplissage, 'demandeId'> {
  const { demandeId: _, ...reste } = p;
  void _;
  return reste;
}

test('champsCorriges : rien changé → []', () => {
  const i = initial();
  assert.deepEqual(champsCorriges(i, sansId(structuredClone(i))), []);
});

test('champsCorriges : nom changé → [client]', () => {
  const i = initial();
  assert.deepEqual(champsCorriges(i, { ...sansId(i), client: 'Autre nom' }), ['client']);
});

test('champsCorriges : ligne ajoutée → [ligne_ajoutee] ; ligne retirée → [ligne_retiree]', () => {
  const i = initial();
  const ajout = { ...i.lignes[0], cle: 'nouvelle' };
  assert.deepEqual(champsCorriges(i, { ...sansId(i), lignes: [...i.lignes, ajout] }), ['ligne_ajoutee']);
  assert.deepEqual(champsCorriges(i, { ...sansId(i), lignes: [i.lignes[0]] }), ['ligne_retiree']);
});

test('champsCorriges : supplément proposé puis marqué « d’office » par l’écran → rien de retiré', () => {
  const i = initial();
  const lignes = [i.lignes[0], { ...i.lignes[1], supplementAuto: true }];
  assert.deepEqual(champsCorriges(i, { ...sansId(i), lignes }), []);
  // Supplément ajouté d'office par l'écran (nouvelle clé) : pas une ligne ajoutée non plus.
  const ajoute = { ...i.lignes[0], cle: 'auto', supplementAuto: true };
  assert.deepEqual(champsCorriges(i, { ...sansId(i), lignes: [...i.lignes, ajoute] }), []);
});

test('champsCorriges : quantité et goût changés → [quantite, gout]', () => {
  const i = initial();
  const lignes = [{ ...i.lignes[0], gouts: ['Chocolat'], quantite: 25 }, i.lignes[1]];
  assert.deepEqual(champsCorriges(i, { ...sansId(i), lignes }), ['quantite', 'gout']);
});

test('champsCorriges : date, heure, unité, prix, postes, gâteau, produit, note, écriture', () => {
  const i = initial();
  const lignes = [
    { ...i.lignes[0], produitId: 'autre', precision: 'x', texteGateau: 'y' },
    { ...i.lignes[1], uniteLibre: 'pièces', prixUnitaireCentimes: PRIX_DICTE, postesLibres: ['tous' as const], gateauLibre: false },
  ];
  const r = champsCorriges(i, { ...sansId(i), dateRetrait: '2026-12-20', heureRetrait: '11:00', lignes });
  assert.deepEqual(r, ['date', 'heure', 'produit', 'ecriture', 'note', 'unite', 'gateau', 'postes', 'prix']);
});

test('champsCorriges : ne rend que des valeurs de CHAMPS_CORRIGEABLES', () => {
  const i = initial();
  const r = champsCorriges(i, { client: 'a', telephone: 'b', dateRetrait: null, heureRetrait: '', remarques: 'c', lignes: [] });
  assert.ok(r.length > 0);
  for (const c of r) assert.ok((CHAMPS_CORRIGEABLES as readonly string[]).includes(c));
});

test('lirePreremplissage : relit ce qui a été écrit ; illisible → null', () => {
  const i = initial();
  assert.deepEqual(lirePreremplissage(JSON.stringify(i)), i);
  assert.equal(lirePreremplissage('{'), null);
  assert.equal(lirePreremplissage(null), null);
  assert.equal(lirePreremplissage(JSON.stringify({ ...i, demandeId: 0 })), null);
  assert.equal(lirePreremplissage(JSON.stringify({ ...i, lignes: [{}] })), null);
});

test('R63 : un gâteau qui prend une forme est prérempli en carré (modifiable) ; un autre produit ne reçoit pas de forme', () => {
  const p = preremplir(1, fiche([ligne({ produitId: BAVAROIS, quantite: 10, gouts: ['Matadi chocolat'] }), ligne({ produitId: LAYER })]), []);
  assert.equal(p.lignes[0].forme, 'carre');
  assert.equal(p.lignes[0].gouts[0], 'Matadi chocolat');
  assert.ok(p.lignes[1].forme == null);
});

test('R63 + R60 : le gâteau commandé devenu gâteau du comptoir (4 à 8 parts) est aussi prérempli en carré', () => {
  const l = preremplir(1, fiche([ligne({ produitId: BAVAROIS_6P, origineSurCommande: BAVAROIS, quantite: 1, gouts: ['Framboise'] })]), []).lignes[0];
  assert.equal(l.produitId, BAVAROIS_6P);
  assert.equal(l.forme, 'carre');
});

test('R70 + R60 : Crème fraîche 6 parts sans goût garde le goût Vanille posé d’office', () => {
  const l = preremplir(
    1,
    fiche([ligne({ produitId: 'gateaux-et-tartes/creme-fraiche/6p', origineSurCommande: CREME_FRAICHE, quantite: 1, gouts: [] })]),
    [],
  ).lignes[0];
  assert.equal(l.produitId, 'gateaux-et-tartes/creme-fraiche/6p');
  assert.deepEqual(l.gouts, ['Vanille']);
});
