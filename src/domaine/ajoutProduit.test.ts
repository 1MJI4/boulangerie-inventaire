// node --no-warnings --test src/domaine/ajoutProduit.test.ts
// Règles d'ajout d'un produit au tarif par le manager (fixtures fictives).
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  TAILLE_FIXE_MAX_AVEC_PAR_PERSONNE,
  validerGateauAjoute,
  validerProduitSimple,
  type ContexteAjout,
  type SaisieGateau,
  type SaisieProduitSimple,
} from './ajoutProduit.ts';

const PRIX_TEST = 2700;
const PRIX_TEST_B = 3100;
const RAYON_COMPTOIR = 'Rayon comptoir test';
const RAYON_COMMANDE = 'Rayon commande test';

function contexte(surcharge: Partial<ContexteAjout> = {}): ContexteAjout {
  return {
    rayons: ['Viennoiserie', 'Boulangerie'],
    taillesStandard: [4, 6, 8, 10, 15, 20],
    rayonGateauxComptoir: RAYON_COMPTOIR,
    rayonGateauxSurCommande: RAYON_COMMANDE,
    doublon: () => null,
    nomUtilisable: (n) => /[a-z0-9]/i.test(n),
    ...surcharge,
  };
}

const simple = (s: Partial<SaisieProduitSimple> = {}): SaisieProduitSimple => ({
  nom: 'Brioche nature',
  rayon: 'Viennoiserie',
  prixCentimes: PRIX_TEST,
  enGrille: false,
  ...s,
});

const gateau = (s: Partial<SaisieGateau> = {}): SaisieGateau => ({
  nom: 'Tarte test',
  tailles: [{ parts: 6, prixCentimes: PRIX_TEST }, { parts: 8, prixCentimes: PRIX_TEST_B }],
  parPersonne: null,
  ...s,
});

function refus<T>(r: { ok: boolean }): asserts r is { ok: false; code: string; champ?: string; valeurProposee?: unknown; niveau: string } {
  assert.equal(r.ok, false);
}

test('produit simple complet → accepté, nom rogné', () => {
  const r = validerProduitSimple(simple({ nom: '  Brioche   nature ' }), contexte());
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.equal(r.donnees.nom, 'Brioche nature');
    assert.equal(r.donnees.prixCentimes, PRIX_TEST);
    assert.equal(r.donnees.enGrille, false);
  }
});

test('nom vide ou slug vide (« ??? ») → ERR_CHAMP_OBLIGATOIRE, champ nom', () => {
  for (const nom of ['', '   ', '???']) {
    const r = validerProduitSimple(simple({ nom }), contexte());
    refus(r);
    assert.equal(r.code, 'ERR_CHAMP_OBLIGATOIRE');
    assert.equal(r.champ, 'nom');
    assert.equal(r.niveau, 'bloquant');
  }
});

test('rayon hors liste ou « Favoris » → ERR_CHAMP_OBLIGATOIRE, champ rayon', () => {
  for (const rayon of ['Favoris', 'Inconnu', '']) {
    const r = validerProduitSimple(simple({ rayon }), contexte());
    refus(r);
    assert.equal(r.code, 'ERR_CHAMP_OBLIGATOIRE');
    assert.equal(r.champ, 'rayon');
  }
});

test('prix null, 0, négatif, 1.5 → ERR_PRIX_INVALIDE', () => {
  for (const prixCentimes of [null, 0, -100, 1.5, Number.NaN]) {
    const r = validerProduitSimple(simple({ prixCentimes }), contexte());
    refus(r);
    assert.equal(r.code, 'ERR_PRIX_INVALIDE');
    assert.equal(r.champ, 'prixCentimes');
  }
});

test('doublon actif → ERR_PRODUIT_DEJA_AU_TARIF ; archivé → même code, sortie « remettre »', () => {
  const actif = validerProduitSimple(simple(), contexte({ doublon: () => 'actif' }));
  refus(actif);
  assert.equal(actif.code, 'ERR_PRODUIT_DEJA_AU_TARIF');
  assert.equal(actif.champ, 'nom');
  assert.match(actif.message, /existe déjà/);
  const archive = validerProduitSimple(simple(), contexte({ doublon: () => 'archive' }));
  refus(archive);
  assert.equal(archive.code, 'ERR_PRODUIT_DEJA_AU_TARIF');
  assert.match(archive.message, /retiré/);
  assert.notDeepEqual(actif.valeurProposee, archive.valeurProposee);
});

test('le doublon d’un produit simple est cherché dans son rayon, sans sous-catégorie', () => {
  const vus: unknown[][] = [];
  validerProduitSimple(simple(), contexte({ doublon: (...a) => (vus.push(a), null) }));
  assert.deepEqual(vus, [['Viennoiserie', 'Brioche nature', null]]);
});

test('gâteau 6P + 8P sans par personne → accepté', () => {
  const r = validerGateauAjoute(gateau(), contexte());
  assert.equal(r.ok, true);
  if (r.ok) assert.deepEqual(r.donnees.tailles.map((t) => t.parts), [6, 8]);
});

test('gâteau sans taille ni par personne → ERR_CHAMP_OBLIGATOIRE', () => {
  const r = validerGateauAjoute(gateau({ tailles: [], parPersonne: null }), contexte());
  refus(r);
  assert.equal(r.code, 'ERR_CHAMP_OBLIGATOIRE');
});

test('gâteau : nom vide → ERR_CHAMP_OBLIGATOIRE, champ nom', () => {
  const r = validerGateauAjoute(gateau({ nom: '??' }), contexte());
  refus(r);
  assert.equal(r.champ, 'nom');
});

test('taille 7 → ERR_TAILLE_NON_STANDARD, propose 6 et 8', () => {
  const r = validerGateauAjoute(gateau({ tailles: [{ parts: 7, prixCentimes: PRIX_TEST }] }), contexte());
  refus(r);
  assert.equal(r.code, 'ERR_TAILLE_AJOUT_NON_STANDARD');
  assert.match(r.message, /6 ou 8/);
  assert.doesNotMatch(r.message, /manager|accord/i);
  assert.equal(r.valeurProposee, 8);
});

test('taille 0, négative ou décimale → ERR_TAILLE_NON_STANDARD', () => {
  for (const parts of [0, -4, 6.5]) {
    const r = validerGateauAjoute(gateau({ tailles: [{ parts, prixCentimes: PRIX_TEST }] }), contexte());
    refus(r);
    assert.equal(r.code, 'ERR_TAILLE_AJOUT_NON_STANDARD');
  }
});

test('liste de tailles standard vide → toute taille refusée, message qui dit quoi faire', () => {
  const r = validerGateauAjoute(gateau(), contexte({ taillesStandard: [] }));
  refus(r);
  assert.equal(r.code, 'ERR_TAILLE_AJOUT_NON_STANDARD');
  assert.match(r.message, /Choisissez une taille de la liste/);
  assert.doesNotMatch(r.message, /manager|accord/i);
  assert.equal(r.valeurProposee, undefined);
});

test('deux fois 6P → ERR_TAILLE_EN_DOUBLE', () => {
  const r = validerGateauAjoute(
    gateau({ tailles: [{ parts: 6, prixCentimes: PRIX_TEST }, { parts: 6, prixCentimes: PRIX_TEST_B }] }),
    contexte(),
  );
  refus(r);
  assert.equal(r.code, 'ERR_TAILLE_EN_DOUBLE');
  assert.equal(r.valeurProposee, 6);
});

test('taille 10 seule → acceptée ; taille 10 avec par personne → ERR_TAILLE_FIXE_TROP_GRANDE', () => {
  assert.equal(TAILLE_FIXE_MAX_AVEC_PAR_PERSONNE, 8);
  const seule = validerGateauAjoute(gateau({ tailles: [{ parts: 10, prixCentimes: PRIX_TEST }] }), contexte());
  assert.equal(seule.ok, true);
  const avec = validerGateauAjoute(
    gateau({
      tailles: [{ parts: 10, prixCentimes: PRIX_TEST }],
      parPersonne: { prixCentimes: PRIX_TEST, minimum: 10 },
    }),
    contexte(),
  );
  refus(avec);
  assert.equal(avec.code, 'ERR_TAILLE_FIXE_TROP_GRANDE');
  assert.equal(avec.champ, 'tailles');
  assert.equal(avec.valeurProposee, 10);
  assert.match(avec.message, /Au-delà de 8 parts.*prix par personne.*10 parts/);
  assert.doesNotMatch(avec.message, /manager|accord/i);
});

test('taille 8 avec par personne → acceptée (limite incluse)', () => {
  const r = validerGateauAjoute(
    gateau({ tailles: [{ parts: 8, prixCentimes: PRIX_TEST }], parPersonne: { prixCentimes: PRIX_TEST, minimum: null } }),
    contexte(),
  );
  assert.equal(r.ok, true);
});

test('par personne seul, minimum 20 → accepté ; minimum 0 ou 2.5 → ERR_CHAMP_OBLIGATOIRE', () => {
  const ok = validerGateauAjoute(gateau({ tailles: [], parPersonne: { prixCentimes: PRIX_TEST, minimum: 20 } }), contexte());
  assert.equal(ok.ok, true);
  const sansMin = validerGateauAjoute(gateau({ tailles: [], parPersonne: { prixCentimes: PRIX_TEST, minimum: null } }), contexte());
  assert.equal(sansMin.ok, true);
  for (const minimum of [0, 2.5, -3]) {
    const r = validerGateauAjoute(gateau({ tailles: [], parPersonne: { prixCentimes: PRIX_TEST, minimum } }), contexte());
    refus(r);
    assert.equal(r.code, 'ERR_CHAMP_OBLIGATOIRE');
    assert.equal(r.champ, 'minimum');
  }
});

test('prix invalide : d’une taille ou du par personne → ERR_PRIX_INVALIDE', () => {
  const t = validerGateauAjoute(gateau({ tailles: [{ parts: 6, prixCentimes: 0 }] }), contexte());
  refus(t);
  assert.equal(t.code, 'ERR_PRIX_INVALIDE');
  const p = validerGateauAjoute(gateau({ tailles: [], parPersonne: { prixCentimes: null, minimum: 20 } }), contexte());
  refus(p);
  assert.equal(p.code, 'ERR_PRIX_INVALIDE');
});

test('une taille fixe déjà au tarif (doublon sur « 6P ») → ERR_PRODUIT_DEJA_AU_TARIF', () => {
  const vus: unknown[][] = [];
  const r = validerGateauAjoute(
    gateau(),
    contexte({ doublon: (rayon, nom, sc) => (vus.push([rayon, nom, sc]), sc === '6P' ? 'actif' : null) }),
  );
  refus(r);
  assert.equal(r.code, 'ERR_PRODUIT_DEJA_AU_TARIF');
  assert.deepEqual(vus[0], [RAYON_COMPTOIR, 'Tarte test', '6P']);
});

test('un par personne déjà sur commande → ERR_PRODUIT_DEJA_AU_TARIF (rayon sur commande, sans sous-catégorie)', () => {
  const vus: unknown[][] = [];
  const r = validerGateauAjoute(
    gateau({ tailles: [], parPersonne: { prixCentimes: PRIX_TEST, minimum: 20 } }),
    contexte({ doublon: (rayon, nom, sc) => (vus.push([rayon, nom, sc]), 'archive') }),
  );
  refus(r);
  assert.equal(r.code, 'ERR_PRODUIT_DEJA_AU_TARIF');
  assert.deepEqual(vus, [[RAYON_COMMANDE, 'Tarte test', null]]);
});
