// node --test src/app/api/assistant/corps.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { LIMITE_IMAGES_ASSISTANT, LIMITE_TEXTE_ASSISTANT } from '../../../domaine/assistant.ts';
import {
  TAILLE_MAX_IMAGE_OCTETS,
  estCorpsControle,
  estCorpsControleReglage,
  lireCorpsControleReglage,
  verifierClesReglage,
  lireCorpsControle,
  lireCorpsDemande,
  lireCorpsIssue,
  verifierClesPrecedente,
} from './corps.ts';

/** Base64 qui décode en `octets` octets (contenu sans importance). */
function base64De(octets: number): string {
  return Buffer.alloc(octets, 7).toString('base64');
}

const IMAGE = { mediaType: 'image/png', donneesBase64: base64De(30) };

const PROPOSITION_VALIDE = {
  client: null,
  telephone: null,
  dateRetrait: null,
  dateDite: null,
  heureRetrait: null,
  remarques: null,
  lignes: [],
};

test('demande vide : ERR_CHAMP_OBLIGATOIRE', () => {
  for (const brut of [{}, { texte: '   ', images: [], consigne: '  ' }, { texte: '', images: [] }]) {
    const r = lireCorpsDemande(brut);
    assert.equal(r.ok, false);
    if (!r.ok) assert.equal(r.code, 'ERR_CHAMP_OBLIGATOIRE');
  }
});

test('corps illisible : ERR_SAISIE_INVALIDE', () => {
  for (const brut of [undefined, null, 'texte', [1], { texte: 12 }, { images: 'x' }, { consigne: 3 }]) {
    const r = lireCorpsDemande(brut);
    assert.equal(r.ok, false, JSON.stringify(brut));
    if (!r.ok) assert.equal(r.code, 'ERR_SAISIE_INVALIDE');
  }
});

test('texte seul, image seule ou consigne seule : acceptés', () => {
  const texte = lireCorpsDemande({ texte: '30 croissants pour samedi' });
  assert.equal(texte.ok, true);
  if (texte.ok) {
    assert.equal(texte.donnees.texte, '30 croissants pour samedi');
    assert.deepEqual(texte.donnees.images, []);
    assert.equal(texte.donnees.consigne, null);
    assert.equal(texte.donnees.precedente, null);
    assert.equal(texte.donnees.demandePrecedente, null);
  }
  assert.equal(lireCorpsDemande({ texte: '', images: [IMAGE] }).ok, true);
  const consigne = lireCorpsDemande({ texte: '', consigne: 'Mettre 40 croissants.' });
  assert.equal(consigne.ok, true);
  if (consigne.ok) assert.equal(consigne.donnees.consigne, 'Mettre 40 croissants.');
});

test(`texte + consigne : ${LIMITE_TEXTE_ASSISTANT} caractères acceptés, un de plus refusé`, () => {
  const moitie = LIMITE_TEXTE_ASSISTANT / 2;
  const juste = lireCorpsDemande({ texte: 'a'.repeat(moitie), consigne: 'b'.repeat(moitie) });
  assert.equal(juste.ok, true);
  const trop = lireCorpsDemande({ texte: 'a'.repeat(moitie), consigne: 'b'.repeat(moitie + 1) });
  assert.equal(trop.ok, false);
  if (!trop.ok) assert.equal(trop.code, 'ERR_ASSISTANT_DEMANDE_TROP_LONGUE');
  assert.equal(lireCorpsDemande({ texte: 'a'.repeat(LIMITE_TEXTE_ASSISTANT) }).ok, true);
  const texteSeul = lireCorpsDemande({ texte: 'a'.repeat(LIMITE_TEXTE_ASSISTANT + 1) });
  assert.equal(texteSeul.ok, false);
  if (!texteSeul.ok) assert.equal(texteSeul.code, 'ERR_ASSISTANT_DEMANDE_TROP_LONGUE');
});

test(`plus de ${LIMITE_IMAGES_ASSISTANT} images : refus`, () => {
  const quatre = lireCorpsDemande({ texte: '', images: Array(LIMITE_IMAGES_ASSISTANT).fill(IMAGE) });
  assert.equal(quatre.ok, true);
  const cinq = lireCorpsDemande({ texte: '', images: Array(LIMITE_IMAGES_ASSISTANT + 1).fill(IMAGE) });
  assert.equal(cinq.ok, false);
  if (!cinq.ok) assert.equal(cinq.code, 'ERR_ASSISTANT_DEMANDE_TROP_LONGUE');
});

test('type d’image non admis : refus ; jpeg, png, webp acceptés', () => {
  const gif = lireCorpsDemande({ texte: '', images: [{ ...IMAGE, mediaType: 'image/gif' }] });
  assert.equal(gif.ok, false);
  if (!gif.ok) assert.equal(gif.code, 'ERR_ASSISTANT_DEMANDE_TROP_LONGUE');
  for (const mediaType of ['image/jpeg', 'image/png', 'image/webp']) {
    assert.equal(lireCorpsDemande({ texte: '', images: [{ ...IMAGE, mediaType }] }).ok, true, mediaType);
  }
});

test('image de plus de 4 Mo : refus ; 4 Mo tout juste : acceptée', () => {
  const juste = lireCorpsDemande({ texte: '', images: [{ ...IMAGE, donneesBase64: base64De(TAILLE_MAX_IMAGE_OCTETS) }] });
  assert.equal(juste.ok, true);
  const lourde = lireCorpsDemande({ texte: '', images: [{ ...IMAGE, donneesBase64: base64De(TAILLE_MAX_IMAGE_OCTETS + 1) }] });
  assert.equal(lourde.ok, false);
  if (!lourde.ok) assert.equal(lourde.code, 'ERR_ASSISTANT_DEMANDE_TROP_LONGUE');
});

test('image mal formée (pas du base64, vide) : ERR_SAISIE_INVALIDE', () => {
  for (const image of [{ ...IMAGE, donneesBase64: 'pas du base64 !' }, { ...IMAGE, donneesBase64: '' }, { mediaType: 'image/png' }, 'image']) {
    const r = lireCorpsDemande({ texte: '', images: [image] });
    assert.equal(r.ok, false);
    if (!r.ok) assert.equal(r.code, 'ERR_SAISIE_INVALIDE');
  }
});

test('precedente : relue par lireProposition ; absente → null', () => {
  const r = lireCorpsDemande({ texte: 'x', consigne: 'Plutôt 40.', precedente: { ...PROPOSITION_VALIDE, client: '  Sarah  ' }, demandePrecedente: 12 });
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.equal(r.donnees.precedente?.client, 'Sarah', 'valeur relue (espaces retirés), pas celle reçue');
    assert.equal(r.donnees.demandePrecedente, 12);
  }
  const sans = lireCorpsDemande({ texte: 'x', precedente: null });
  assert.equal(sans.ok, true);
  if (sans.ok) assert.equal(sans.donnees.precedente, null);
});

test('precedente invalide : jamais transmise (null), la demande est refusée', () => {
  // Décision du contrôleur (12/12/2026) : la proposition renvoyée par le navigateur
  // n'est jamais crue ; invalide → la demande est refusée, rien ne part à l'IA.
  for (const precedente of [{ ...PROPOSITION_VALIDE, prixTotal: 100 }, { ...PROPOSITION_VALIDE, lignes: [{ type: 'catalogue' }] }, 'texte']) {
    const r = lireCorpsDemande({ texte: 'x', consigne: 'Plutôt 40.', precedente });
    assert.equal(r.ok, false);
    if (!r.ok) assert.equal(r.code, 'ERR_SAISIE_INVALIDE');
  }
});

test('demandePrecedente : entier > 0 ou null', () => {
  for (const demandePrecedente of [0, -1, 1.5, '12', true]) {
    const r = lireCorpsDemande({ texte: 'x', demandePrecedente });
    assert.equal(r.ok, false, String(demandePrecedente));
  }
});

test('lireCorpsIssue : issue connue, id entier, champs inconnus filtrés', () => {
  const r = lireCorpsIssue({ id: 4, issue: 'confirmee_corrigee', champsCorriges: ['quantite', 'inconnu', 'postes', 'quantite', 3] });
  assert.equal(r.ok, true);
  if (r.ok) assert.deepEqual(r.donnees, { id: 4, issue: 'confirmee_corrigee', champsCorriges: ['quantite', 'postes'] });
  const sansChamps = lireCorpsIssue({ id: 4, issue: 'abandonnee' });
  assert.equal(sansChamps.ok, true);
  if (sansChamps.ok) assert.deepEqual(sansChamps.donnees.champsCorriges, []);
  assert.equal(lireCorpsIssue({ id: 4, issue: 'confirmee', champsCorriges: [] }).ok, true);
});

test('lireCorpsIssue refuse remplacee, hors_portee, une issue inconnue, un id non entier', () => {
  for (const brut of [
    { id: 4, issue: 'remplacee' },
    { id: 4, issue: 'hors_portee' },
    { id: 4, issue: 'gagnee' },
    { id: 4.5, issue: 'confirmee' },
    { id: '4', issue: 'confirmee' },
    { id: 0, issue: 'confirmee' },
    { issue: 'confirmee' },
    null,
  ]) {
    const r = lireCorpsIssue(brut);
    assert.equal(r.ok, false, JSON.stringify(brut));
    if (!r.ok) assert.equal(r.code, 'ERR_SAISIE_INVALIDE');
  }
});

test('verifierClesPrecedente : clé de ligne catalogue absente du catalogue du jour → ERR_SAISIE_INVALIDE', () => {
  const lecture = { date: '2026-12-12', produits: [{ cle: 'viennoiserie-croissant' } as never] };
  const ligne = (produitId: string) => ({
    type: 'catalogue', produitId, demande: 'croissants', quantite: 30, gouts: [], formes: null, ecriture: null, note: null, decorations: [],
  });
  const libre = {
    type: 'libre', libelle: 'Plateau de fruits', quantite: 8, gateau: null, unite: null, postes: null, prixDicteCentimes: null, gout: null, ecriture: null, note: null,
  };
  const lire = (lignes: unknown[]) => {
    const r = lireCorpsDemande({ texte: 'x', consigne: 'Plutôt 40.', precedente: { ...PROPOSITION_VALIDE, lignes } });
    assert.equal(r.ok, true);
    return r.ok ? r.donnees.precedente : null;
  };
  assert.equal(verifierClesPrecedente(null, lecture), null);
  assert.equal(verifierClesPrecedente(lire([ligne('viennoiserie-croissant'), libre]), lecture), null, 'clé connue et ligne libre : accepté');
  const refus = verifierClesPrecedente(lire([ligne('viennoiserie-croissant'), ligne('produit-invente')]), lecture);
  assert.equal(refus?.code, 'ERR_SAISIE_INVALIDE');
  assert.equal(refus?.champ, 'precedente');
});

// ---------------------------------------------------------------------------
// Mode contrôle : fiche modifiée à l'écran, revérifiée sans IA
// ---------------------------------------------------------------------------

const LIGNE_CROISSANT = {
  type: 'catalogue', produitId: 'viennoiserie-croissant', demande: 'croissants', quantite: 30, gouts: [], formes: null, ecriture: null, note: null, decorations: [],
};

test('estCorpsControle : seulement { controle: true }', () => {
  assert.equal(estCorpsControle({ controle: true, proposition: PROPOSITION_VALIDE }), true);
  for (const brut of [undefined, null, 'x', [], {}, { controle: false }, { controle: 'true' }, { texte: 'x' }]) {
    assert.equal(estCorpsControle(brut), false, JSON.stringify(brut));
  }
});

test('lireCorpsControle : proposition valide et demandePrecedente → acceptés', () => {
  const r = lireCorpsControle({ controle: true, proposition: { ...PROPOSITION_VALIDE, client: ' Sarah ', lignes: [LIGNE_CROISSANT] }, demandePrecedente: 7 });
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.equal(r.donnees.proposition.client, 'Sarah', 'relue par lireProposition : espaces de bord retirés');
    assert.equal(r.donnees.proposition.lignes.length, 1);
    assert.equal(r.donnees.demandePrecedente, 7);
  }
});

test('lireCorpsControle : proposition invalide → ERR_SAISIE_INVALIDE sur « proposition »', () => {
  const invalides: unknown[] = [
    undefined,
    null,
    'x',
    { ...PROPOSITION_VALIDE, dateRetrait: '2026-02-31' },
    { ...PROPOSITION_VALIDE, heureRetrait: '25:00' },
    { ...PROPOSITION_VALIDE, inconnu: 1 },
    { ...PROPOSITION_VALIDE, lignes: [{ ...LIGNE_CROISSANT, quantite: -3 }] },
  ];
  for (const proposition of invalides) {
    const r = lireCorpsControle({ controle: true, proposition, demandePrecedente: 7 });
    assert.equal(r.ok, false, JSON.stringify(proposition));
    if (!r.ok) {
      assert.equal(r.code, 'ERR_SAISIE_INVALIDE');
      assert.equal(r.champ, 'proposition');
    }
  }
});

test('lireCorpsControle : demandePrecedente absente ou fausse, ou champ en trop → ERR_SAISIE_INVALIDE', () => {
  for (const extra of [{}, { demandePrecedente: null }, { demandePrecedente: 0 }, { demandePrecedente: 1.5 }, { demandePrecedente: '7' }, { demandePrecedente: 7, texte: 'x' }, { demandePrecedente: 7, consigne: 'y' }]) {
    const r = lireCorpsControle({ controle: true, proposition: PROPOSITION_VALIDE, ...extra });
    assert.equal(r.ok, false, JSON.stringify(extra));
    if (!r.ok) assert.equal(r.code, 'ERR_SAISIE_INVALIDE');
  }
  assert.equal(lireCorpsControle(null).ok, false);
});

test('verifierClesPrecedente en mode contrôle : clé inconnue → ERR_SAISIE_INVALIDE sur « proposition »', () => {
  const lecture = { date: '2026-12-12', produits: [{ cle: 'viennoiserie-croissant' } as never] };
  const lue = (produitId: string) => {
    const r = lireCorpsControle({ controle: true, proposition: { ...PROPOSITION_VALIDE, lignes: [{ ...LIGNE_CROISSANT, produitId }] }, demandePrecedente: 7 });
    assert.equal(r.ok, true);
    return r.ok ? r.donnees.proposition : null;
  };
  assert.equal(verifierClesPrecedente(lue('viennoiserie-croissant'), lecture, 'proposition'), null);
  const refus = verifierClesPrecedente(lue('produit-invente'), lecture, 'proposition');
  assert.equal(refus?.code, 'ERR_SAISIE_INVALIDE');
  assert.equal(refus?.champ, 'proposition');
});

// --- Étape 4 : réglages ------------------------------------------------------

const TAILLE = { genre: 'taille', cle: 'gateaux-et-tartes/fraisier/4p', fermer: false };

test('lireCorpsDemande : precedenteReglage relue par lirePropositionReglage ; absente → null ; fausse → ERR_SAISIE_INVALIDE', () => {
  const sans = lireCorpsDemande({ texte: 'x' });
  assert.ok(sans.ok && sans.donnees.precedenteReglage === null);
  const avec = lireCorpsDemande({ texte: 'x', precedenteReglage: TAILLE });
  assert.ok(avec.ok);
  if (avec.ok) assert.deepEqual(avec.donnees.precedenteReglage, TAILLE);
  for (const fausse of [{ ...TAILLE, fermer: 'oui' }, { ...TAILLE, reduction: 1 }, 'x']) {
    const r = lireCorpsDemande({ texte: 'x', precedenteReglage: fausse });
    assert.equal(r.ok, false);
    if (!r.ok) assert.equal(r.champ, 'precedenteReglage');
  }
});

test('lireCorpsControleReglage : réglage valide + demandePrecedente → accepté ; faux ou champ en trop → refusé', () => {
  const brut = { controle: true, reglage: TAILLE, demandePrecedente: 7 };
  assert.equal(estCorpsControleReglage(brut), true);
  assert.equal(estCorpsControleReglage({ controle: true, proposition: PROPOSITION_VALIDE, demandePrecedente: 7 }), false);
  const r = lireCorpsControleReglage(brut);
  assert.ok(r.ok);
  if (r.ok) assert.deepEqual(r.donnees, { reglage: TAILLE, demandePrecedente: 7 });
  for (const mauvais of [
    { ...brut, reglage: { ...TAILLE, fermer: 1 } },
    { ...brut, demandePrecedente: 0 },
    { ...brut, texte: 'x' },
    { ...brut, proposition: PROPOSITION_VALIDE },
  ]) assert.equal(lireCorpsControleReglage(mauvais).ok, false, JSON.stringify(mauvais));
  // Un contrôle de brouillon ne laisse pas passer un réglage.
  assert.equal(lireCorpsControle({ ...brut }).ok, false);
});

test('verifierClesReglage : mêmes règles que l’outil (retirés, ajoutés, tailles réglables)', () => {
  const produit = (cle: string, ajoute: boolean, retire: boolean, reglable: boolean) =>
    ({ cle, ajoute, retire, taillesReglables: reglable ? [{ cle, parts: 4, fermee: true }] : [] }) as never;
  const lecture = {
    date: '2026-12-12',
    produits: [produit('vendu', true, false, true), produit('retire', true, true, false), produit('importe', false, false, false)],
  };
  const action = (produitId: string, a: 'remettre' | 'retirer' | 'renommer') =>
    ({ genre: 'action_produit', produitId, action: a, nouveauNom: a === 'renommer' ? 'Nom' : null, parts: null }) as const;
  const prix = (produitId: string) => ({ genre: 'prix', produitId, prixDicteCentimes: 100 }) as const;
  const taille = (cle: string) => ({ genre: 'taille', cle, fermer: true }) as const;
  const ok = [
    action('retire', 'remettre'), // seul « remettre » lit un produit ajouté retiré
    action('vendu', 'retirer'),
    action('vendu', 'renommer'),
    prix('vendu'),
    prix('importe'),
    taille('vendu'),
    { genre: 'produit', nom: 'Cookie', type: null, rayon: null, prixDicteCentimes: null, tailles: [], prixParPersonneDicteCentimes: null, minimum: null },
  ] as const;
  const refus = [
    action('vendu', 'remettre'), // déjà en vente
    action('retire', 'retirer'),
    action('retire', 'renommer'),
    action('importe', 'retirer'), // produit importé
    prix('retire'),
    taille('retire'),
    taille('importe'), // ne se règle pas
    prix('inconnu'),
  ] as const;
  for (const r of ok) assert.equal(verifierClesReglage(r as never, lecture, 'reglage'), null, JSON.stringify(r));
  for (const r of refus) {
    const e = verifierClesReglage(r as never, lecture, 'precedenteReglage');
    assert.equal(e?.code, 'ERR_SAISIE_INVALIDE', JSON.stringify(r));
    assert.equal(e?.champ, 'precedenteReglage');
  }
  assert.equal(verifierClesReglage(null, lecture, 'reglage'), null);
});
