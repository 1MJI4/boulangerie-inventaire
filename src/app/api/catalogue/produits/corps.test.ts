// node --test src/app/api/catalogue/produits/corps.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lirePatch, lirePost } from './corps.ts';

const NOM_GERANT = 'Nadia';

function ok<T>(r: { ok: boolean; donnees?: T }): T {
  assert.equal(r.ok, true, JSON.stringify(r));
  return r.donnees as T;
}

test('POST simple : prix tapé converti en centimes, nom déclaré nettoyé', () => {
  const c = ok(lirePost({ type: 'simple', nom: 'Test A', rayon: 'Boulangerie', prix: '1,60', enGrille: true, par: `  ${NOM_GERANT} <b> ` }));
  assert.deepEqual(c, { type: 'simple', par: NOM_GERANT + ' b', saisie: { nom: 'Test A', rayon: 'Boulangerie', prixCentimes: 160, enGrille: true } });
});

test('prix : « 1.6 », « 27 » lus ; vide, 0, texte → null (le domaine répond ERR_PRIX_INVALIDE)', () => {
  const prix = (p: unknown) => {
    const c = ok(lirePost({ type: 'simple', nom: 'x', rayon: 'r', prix: p, enGrille: false, par: NOM_GERANT }));
    return c.type === 'simple' ? c.saisie.prixCentimes : 'autre';
  };
  assert.equal(prix('1.6'), 160);
  assert.equal(prix('27'), 2700);
  assert.equal(prix(''), null);
  assert.equal(prix('0'), null);
  assert.equal(prix('0,00'), null);
  assert.equal(prix('abc'), null);
  assert.equal(prix('-3'), null);
  assert.equal(prix('1,234'), null);
  assert.equal(prix(undefined), null);
  assert.equal(prix(null), null);
});

test('POST gâteau : tailles et prix par personne', () => {
  const c = ok(
    lirePost({
      type: 'gateau',
      nom: 'Gâteau test',
      tailles: [{ parts: 6, prix: '31' }, { parts: '8', prix: 'x' }],
      parPersonne: { prix: '4,5', minimum: '15' },
      par: NOM_GERANT,
    }),
  );
  assert.deepEqual(c, {
    type: 'gateau',
    par: NOM_GERANT,
    saisie: {
      nom: 'Gâteau test',
      tailles: [{ parts: 6, prixCentimes: 3100 }, { parts: 8, prixCentimes: null }],
      parPersonne: { prixCentimes: 450, minimum: 15 },
    },
  });
});

test('POST gâteau : sans prix par personne, minimum vide', () => {
  const a = ok(lirePost({ type: 'gateau', nom: 'g', tailles: [], parPersonne: null, par: NOM_GERANT }));
  assert.equal(a.type === 'gateau' && a.saisie.parPersonne, null);
  const b = ok(lirePost({ type: 'gateau', nom: 'g', tailles: [], parPersonne: { prix: '4', minimum: '' }, par: NOM_GERANT }));
  assert.equal(b.type === 'gateau' && b.saisie.parPersonne?.minimum, null);
});

test('POST : par manquant → ERR_CHAMP_OBLIGATOIRE sur « par »', () => {
  for (const par of [undefined, '', '   ', 42]) {
    const r = lirePost({ type: 'simple', nom: 'x', rayon: 'r', prix: '1', enGrille: false, par });
    assert.equal(r.ok, false);
    if (!r.ok) {
      assert.equal(r.code, 'ERR_CHAMP_OBLIGATOIRE');
      assert.equal(r.champ, 'par');
    }
  }
});

test('POST : corps illisible, type inconnu, champs mal formés → ERR_SAISIE_INVALIDE', () => {
  const mauvais: unknown[] = [
    null, undefined, 'texte', 12, [], {},
    { type: 'autre', par: NOM_GERANT },
    { type: 'simple', nom: 5, rayon: 'r', prix: '1', enGrille: true, par: NOM_GERANT },
    { type: 'simple', nom: 'x', rayon: 'r', prix: '1', enGrille: 'oui', par: NOM_GERANT },
    { type: 'gateau', nom: 'g', tailles: 'x', parPersonne: null, par: NOM_GERANT },
    { type: 'gateau', nom: 'g', tailles: [{ parts: 'six', prix: '1' }], parPersonne: null, par: NOM_GERANT },
    { type: 'gateau', nom: 'g', tailles: [null], parPersonne: null, par: NOM_GERANT },
    { type: 'gateau', nom: 'g', tailles: [], parPersonne: 'x', par: NOM_GERANT },
  ];
  for (const m of mauvais) {
    const r = lirePost(m);
    assert.equal(r.ok, false, JSON.stringify(m));
    if (!r.ok) assert.equal(r.code, 'ERR_SAISIE_INVALIDE', JSON.stringify(m));
  }
});

test('PATCH prix : centimes lus ; prix illisible refusé tout de suite', () => {
  const c = ok(lirePatch({ action: 'prix', cleCatalogue: 'k1', prix: '2,5', par: NOM_GERANT }));
  assert.deepEqual(c, { action: 'prix', cleCatalogue: 'k1', prixCentimes: 250, par: NOM_GERANT });
  for (const prix of ['', '0', 'abc', undefined]) {
    const r = lirePatch({ action: 'prix', cleCatalogue: 'k1', prix, par: NOM_GERANT });
    assert.equal(r.ok, false);
    if (!r.ok) {
      assert.equal(r.code, 'ERR_PRIX_INVALIDE');
      assert.equal(r.champ, 'prix');
    }
  }
});

test('PATCH retirer / remettre', () => {
  assert.deepEqual(ok(lirePatch({ action: 'retirer', cle: 'k', type: 'simple' })), { action: 'basculer', cle: 'k', type: 'simple', actif: false });
  assert.deepEqual(ok(lirePatch({ action: 'remettre', cle: 'k', type: 'gateau' })), { action: 'basculer', cle: 'k', type: 'gateau', actif: true });
  assert.equal(lirePatch({ action: 'retirer', cle: 'k', type: 'kg' }).ok, false);
  assert.equal(lirePatch({ action: 'retirer', cle: '', type: 'simple' }).ok, false);
});

test('PATCH ajouterTaille / retirerTaille / remettreTaille', () => {
  assert.deepEqual(ok(lirePatch({ action: 'ajouterTaille', cle: 'g', parts: '10', prix: '40', par: NOM_GERANT })), {
    action: 'ajouterTaille', cle: 'g', parts: 10, prixCentimes: 4000, par: NOM_GERANT,
  });
  assert.deepEqual(ok(lirePatch({ action: 'retirerTaille', cle: 'g', parts: 6 })), { action: 'basculerTaille', cle: 'g', parts: 6, actif: false });
  assert.deepEqual(ok(lirePatch({ action: 'remettreTaille', cle: 'g', parts: 6 })), { action: 'basculerTaille', cle: 'g', parts: 6, actif: true });
  assert.equal(lirePatch({ action: 'retirerTaille', cle: 'g', parts: 6.5 }).ok, false);
  const sansPrix = lirePatch({ action: 'ajouterTaille', cle: 'g', parts: 6, prix: '', par: NOM_GERANT });
  assert.equal(!sansPrix.ok && sansPrix.code, 'ERR_PRIX_INVALIDE');
});

test('PATCH parPersonne', () => {
  assert.deepEqual(ok(lirePatch({ action: 'parPersonne', cle: 'g', prix: '4,50', minimum: 15, par: NOM_GERANT })), {
    action: 'parPersonne', cle: 'g', prixCentimes: 450, minimum: 15, par: NOM_GERANT,
  });
  assert.equal(ok(lirePatch({ action: 'parPersonne', cle: 'g', prix: '4', minimum: null, par: NOM_GERANT })).action, 'parPersonne');
  assert.equal(lirePatch({ action: 'parPersonne', cle: 'g', prix: '4', minimum: 'beaucoup', par: NOM_GERANT }).ok, false);
});

test('PATCH renommer', () => {
  assert.deepEqual(ok(lirePatch({ action: 'renommer', cle: 'k', type: 'simple', nom: 'Nouveau' })), { action: 'renommer', cle: 'k', type: 'simple', nom: 'Nouveau' });
  assert.equal(lirePatch({ action: 'renommer', cle: 'k', type: 'simple', nom: 3 }).ok, false);
});

test('PATCH : par manquant pour les actions qui écrivent un prix', () => {
  for (const corps of [
    { action: 'prix', cleCatalogue: 'k', prix: '1' },
    { action: 'ajouterTaille', cle: 'g', parts: 6, prix: '1' },
    { action: 'parPersonne', cle: 'g', prix: '1', minimum: 15 },
  ]) {
    const r = lirePatch(corps);
    assert.equal(r.ok, false);
    if (!r.ok) {
      assert.equal(r.code, 'ERR_CHAMP_OBLIGATOIRE');
      assert.equal(r.champ, 'par');
    }
  }
});

test('PATCH : action inconnue, corps qui n’est pas un objet → ERR_SAISIE_INVALIDE', () => {
  for (const m of [{ action: 'supprimer', cle: 'k' }, {}, null, undefined, 'x', 3, []]) {
    const r = lirePatch(m);
    assert.equal(r.ok, false, JSON.stringify(m));
    if (!r.ok) assert.equal(r.code, 'ERR_SAISIE_INVALIDE');
  }
});
