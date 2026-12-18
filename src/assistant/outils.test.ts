// node --test src/assistant/outils.test.ts
//
// Outils offerts à l'IA et relecture de ses appels (assistant du manager,
// 12/12/2026), sur le VRAI catalogue (data/) : aucune clé devinée.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { chargerCatalogueDepuisDossier } from '../catalogue/chargerFichiers.ts';
import { creerApiCatalogue } from '../catalogue/catalogue.ts';
import { GOUTS_SUR_COMMANDE } from '../catalogue/goutsSurCommande.ts';
import { CORRESPONDANCES_COMPTOIR } from '../catalogue/correspondancesComptoir.ts';
import { MOTIFS_HORS_PORTEE } from '../domaine/assistant.ts';
import { TAILLES_INTERDITES } from '../domaine/constantes.ts';
import { etatsDOrigine, gateauxReglables } from '../domaine/taillesReglables.ts';
import { chercherAuCatalogue, clesHorsCommande, lectureDepuisRayons, produitDeLaLecture } from './catalogue.ts';
import type { AppelOutil } from './fournisseur.ts';
import {
  OUTILS_ASSISTANT,
  OUTIL_ACTION_PRODUIT,
  OUTIL_BROUILLON,
  OUTIL_CHERCHER,
  OUTIL_HORS_PORTEE,
  OUTIL_PRIX,
  OUTIL_PRODUIT,
  OUTIL_QUESTION,
  OUTIL_TAILLE,
  lireAppel,
  resultatRecherche,
} from './outils.ts';

const charge = chargerCatalogueDepuisDossier();
const api = creerApiCatalogue(charge.catalogue);
const AUJOURDHUI = '2026-12-12';
const rayons = api.listerParCategorie(AUJOURDHUI);
const lecturePlate = lectureDepuisRayons(AUJOURDHUI, rayons, GOUTS_SUR_COMMANDE);

const CROISSANT = chercherAuCatalogue(lecturePlate, 'croissant')[0].cle;
const LAYER = chercherAuCatalogue(lecturePlate, 'layer cake')[0].cle;
// Étape 4 : le Layer Cake joue ici le « produit ajouté par le manager » ; les tailles réglables sont les vraies.
const lecture = lectureDepuisRayons(
  AUJOURDHUI,
  rayons,
  GOUTS_SUR_COMMANDE,
  [],
  [],
  clesHorsCommande(CORRESPONDANCES_COMPTOIR),
  new Set([LAYER]),
  gateauxReglables(CORRESPONDANCES_COMPTOIR, TAILLES_INTERDITES, etatsDOrigine(TAILLES_INTERDITES)),
);
const FRAISIER_4P = 'gateaux-et-tartes/fraisier/4p';
const CROUTE = 'gateaux-et-tartes/croute/fruits-6p';
const BUCHE = 'special-fin-dannee/buches-6p';
const BAVAROIS_10P = 'gateaux-et-tartes/bavarois/10p';
const BAVAROIS = lecture.produits.filter((p) => p.libelle.startsWith('Bavarois')).map((p) => p.cle);

function appel(nom: string, entree: unknown): AppelOutil {
  return { id: 'appel_1', nom, entree };
}

function brouillon(lignes: unknown[]): Record<string, unknown> {
  return {
    client: null,
    telephone: null,
    dateRetrait: null,
    dateDite: null,
    heureRetrait: null,
    remarques: null,
    lignes,
  };
}

function ligneCatalogue(produitId: string): Record<string, unknown> {
  return {
    type: 'catalogue',
    produitId,
    demande: 'croissants',
    quantite: 30,
    gouts: [],
    formes: null,
    ecriture: null,
    note: null,
    decorations: [],
  };
}

/** Parcourt un schéma JSON et rend chaque objet (type « object »). */
function objetsDuSchema(s: unknown, sortie: Record<string, unknown>[] = []): Record<string, unknown>[] {
  if (Array.isArray(s)) {
    for (const x of s) objetsDuSchema(x, sortie);
  } else if (typeof s === 'object' && s !== null) {
    const o = s as Record<string, unknown>;
    if (o.type === 'object') sortie.push(o);
    for (const v of Object.values(o)) objetsDuSchema(v, sortie);
  }
  return sortie;
}

test('les huit outils, dans cet ordre', () => {
  const noms = [OUTIL_CHERCHER, OUTIL_BROUILLON, OUTIL_QUESTION, OUTIL_HORS_PORTEE, OUTIL_PRODUIT, OUTIL_PRIX, OUTIL_ACTION_PRODUIT, OUTIL_TAILLE];
  assert.deepEqual(OUTILS_ASSISTANT.map((o) => o.nom), noms);
  assert.deepEqual(noms, [
    'chercher_catalogue', 'proposer_brouillon', 'poser_question', 'signaler_hors_portee',
    'proposer_produit', 'proposer_prix', 'proposer_action_produit', 'proposer_taille',
  ]);
});

test('chaque objet de chaque schéma : additionalProperties false, toutes ses propriétés requises', () => {
  for (const outil of OUTILS_ASSISTANT) {
    assert.equal(outil.schema.type, 'object', outil.nom);
    assert.equal(outil.schema.additionalProperties, false, outil.nom);
    assert.ok(outil.description.length > 0, outil.nom);
    for (const o of objetsDuSchema(outil.schema)) {
      assert.equal(o.additionalProperties, false, `${outil.nom} : ${JSON.stringify(o).slice(0, 80)}`);
      const proprietes = Object.keys((o.properties ?? {}) as object).sort();
      assert.deepEqual([...((o.required ?? []) as string[])].sort(), proprietes, outil.nom);
    }
  }
});

test('le schéma de proposer_brouillon n’offre aucun champ de prix sur une ligne catalogue', () => {
  const brouillonSchema = OUTILS_ASSISTANT.find((o) => o.nom === OUTIL_BROUILLON)!.schema;
  const lignes = (brouillonSchema.properties as Record<string, { items: { anyOf: Record<string, unknown>[] } }>).lignes;
  const formes = lignes.items.anyOf;
  assert.equal(formes.length, 2);
  const catalogue = formes.find((f) => JSON.stringify(f.properties).includes('"catalogue"'))!;
  assert.ok(!Object.keys(catalogue.properties as object).some((k) => /prix/i.test(k)));
});

test('le schéma de proposer_brouillon a exactement les champs de PropositionBrouillon (et de ses deux lignes)', () => {
  const s = OUTILS_ASSISTANT.find((o) => o.nom === OUTIL_BROUILLON)!.schema;
  assert.deepEqual(Object.keys(s.properties as object).sort(), Object.keys(brouillon([])).sort());
  const formes = (s.properties as Record<string, { items: { anyOf: Record<string, unknown>[] } }>).lignes.items.anyOf;
  const parType = (t: string) => formes.find((f) => JSON.stringify((f.properties as Record<string, unknown>).type).includes(`"${t}"`))!;
  assert.deepEqual(Object.keys(parType('catalogue').properties as object).sort(), Object.keys(ligneCatalogue(CROISSANT)).sort());
  assert.deepEqual(Object.keys(parType('libre').properties as object).sort(), Object.keys(ligneLibre()).sort());
});

function ligneLibre(): Record<string, unknown> {
  return {
    type: 'libre',
    libelle: 'Plateau de fruits',
    quantite: 8,
    gateau: { valeur: false, origine: 'propose' },
    unite: { valeur: 'personnes', origine: 'dit' },
    postes: { valeur: ['atelier'], origine: 'propose' },
    prixDicteCentimes: null,
    gout: null,
    ecriture: null,
    note: null,
  };
}

test('lireAppel accepte une ligne libre (aucune clé à vérifier)', () => {
  const r = lireAppel(appel(OUTIL_BROUILLON, brouillon([ligneLibre()])), lecture);
  assert.equal(r.ok, true);
});

test('lireAppel accepte un brouillon valide dont la clé existe', () => {
  const r = lireAppel(appel(OUTIL_BROUILLON, brouillon([ligneCatalogue(CROISSANT)])), lecture);
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.equal(r.sortie.outil, 'brouillon');
    if (r.sortie.outil === 'brouillon') assert.equal(r.sortie.proposition.lignes[0].type, 'catalogue');
  }
});

test('lireAppel refuse une clé de produit inconnue : l’IA doit chercher d’abord', () => {
  const r = lireAppel(appel(OUTIL_BROUILLON, brouillon([ligneCatalogue('viennoiserie/croissant-invente')])), lecture);
  assert.equal(r.ok, false);
  if (!r.ok) assert.ok(r.raisons.some((x) => x.includes('chercher_catalogue')), r.raisons.join(' | '));
});

test('lireAppel refuse un prix glissé sur une ligne catalogue (champ inconnu)', () => {
  const r = lireAppel(appel(OUTIL_BROUILLON, brouillon([{ ...ligneCatalogue(CROISSANT), prixCentimes: 1 }])), lecture);
  assert.equal(r.ok, false);
});

test('lireAppel rend les raisons de lireProposition', () => {
  const r = lireAppel(appel(OUTIL_BROUILLON, { ...brouillon([]), dateRetrait: 'samedi' }), lecture);
  assert.equal(r.ok, false);
  if (!r.ok) assert.ok(r.raisons.some((x) => x.startsWith('dateRetrait')));
});

test('lireAppel refuse un outil inconnu', () => {
  const r = lireAppel(appel('enregistrer_commande', {}), lecture);
  assert.equal(r.ok, false);
  if (!r.ok) assert.ok(r.raisons[0].includes('enregistrer_commande'));
});

test('chercher_catalogue : une recherche lue, nettoyée ; vide ou champ en trop refusés', () => {
  const ok = lireAppel(appel(OUTIL_CHERCHER, { recherche: '  croissant ' }), lecture);
  assert.deepEqual(ok, { ok: true, sortie: { outil: 'chercher', recherche: 'croissant' } });
  assert.equal(lireAppel(appel(OUTIL_CHERCHER, { recherche: '' }), lecture).ok, false);
  assert.equal(lireAppel(appel(OUTIL_CHERCHER, { recherche: 'x', date: AUJOURDHUI }), lecture).ok, false);
  assert.equal(lireAppel(appel(OUTIL_CHERCHER, 'croissant'), lecture).ok, false);
});

test('signaler_hors_portee : motif de la liste accepté, motif hors liste refusé', () => {
  for (const motif of MOTIFS_HORS_PORTEE) {
    assert.deepEqual(lireAppel(appel(OUTIL_HORS_PORTEE, { motif }), lecture), { ok: true, sortie: { outil: 'hors_portee', motif } });
  }
  assert.equal(lireAppel(appel(OUTIL_HORS_PORTEE, { motif: 'supprimer_tout' }), lecture).ok, false);
});

test('poser_question candidats : 2 à 6 clés du catalogue', () => {
  assert.ok(BAVAROIS.length >= 2);
  const ok = lireAppel(appel(OUTIL_QUESTION, { question: { genre: 'candidats', pour: 'bavarois', candidats: BAVAROIS.slice(0, 2) } }), lecture);
  assert.equal(ok.ok, true);
  const une = lireAppel(appel(OUTIL_QUESTION, { question: { genre: 'candidats', pour: 'bavarois', candidats: [BAVAROIS[0]] } }), lecture);
  assert.equal(une.ok, false);
  const sept = lireAppel(appel(OUTIL_QUESTION, { question: { genre: 'candidats', pour: 'x', candidats: lecture.produits.slice(0, 7).map((p) => p.cle) } }), lecture);
  assert.equal(sept.ok, false);
  const inconnue = lireAppel(appel(OUTIL_QUESTION, { question: { genre: 'candidats', pour: 'x', candidats: [BAVAROIS[0], 'x/inconnu'] } }), lecture);
  assert.equal(inconnue.ok, false);
  if (!inconnue.ok) assert.ok(inconnue.raisons.some((x) => x.includes('chercher_catalogue')));
  const doublon = lireAppel(appel(OUTIL_QUESTION, { question: { genre: 'candidats', pour: 'x', candidats: [BAVAROIS[0], BAVAROIS[0]] } }), lecture);
  assert.equal(doublon.ok, false);
});

test('poser_question variante : produit du tarif + variante demandée', () => {
  const ok = lireAppel(appel(OUTIL_QUESTION, { question: { genre: 'variante', produit: LAYER, variante: 'sans gluten', demande: 'layer sans gluten' } }), lecture);
  assert.deepEqual(ok, {
    ok: true,
    sortie: { outil: 'question', question: { genre: 'variante', produit: LAYER, variante: 'sans gluten', demande: 'layer sans gluten' } },
  });
  const inconnu = lireAppel(appel(OUTIL_QUESTION, { question: { genre: 'variante', produit: 'x/inconnu', variante: 'v', demande: 'd' } }), lecture);
  assert.equal(inconnu.ok, false);
});

test('poser_question autre : sujet de la liste, au plus 6 choix de 60 caractères', () => {
  const ok = lireAppel(appel(OUTIL_QUESTION, { question: { genre: 'autre', sujet: 'heure_retrait', objet: null, choix: ['10:00', '14:00'] } }), lecture);
  assert.equal(ok.ok, true);
  const long = lireAppel(appel(OUTIL_QUESTION, { question: { genre: 'autre', sujet: 'gout', objet: 'Layer Cake', choix: ['x'.repeat(61)] } }), lecture);
  assert.equal(long.ok, false);
  const soixante = lireAppel(appel(OUTIL_QUESTION, { question: { genre: 'autre', sujet: 'gout', objet: 'Layer Cake', choix: ['x'.repeat(60)] } }), lecture);
  assert.equal(soixante.ok, true);
  const sept = lireAppel(appel(OUTIL_QUESTION, { question: { genre: 'autre', sujet: 'gout', objet: null, choix: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] } }), lecture);
  assert.equal(sept.ok, false);
  const sujet = lireAppel(appel(OUTIL_QUESTION, { question: { genre: 'autre', sujet: 'prix', objet: null, choix: [] } }), lecture);
  assert.equal(sujet.ok, false);
  const genre = lireAppel(appel(OUTIL_QUESTION, { question: { genre: 'libre', texte: 'Quel prix ?' } }), lecture);
  assert.equal(genre.ok, false);
});

test('resultatRecherche([]) dit qu’aucun produit n’a été trouvé', () => {
  assert.match(resultatRecherche([]), /aucun produit/i);
});

test('resultatRecherche : JSON des produits trouvés, prix lu au catalogue', () => {
  const trouves = chercherAuCatalogue(lecture, 'croissant');
  const lu = JSON.parse(resultatRecherche(trouves)) as { produits: { cle: string; prixCentimes: number }[] };
  assert.equal(lu.produits.length, trouves.length);
  assert.equal(lu.produits[0].cle, CROISSANT);
  const prix = api.getPrix(CROISSANT, AUJOURDHUI);
  assert.ok(prix.ok);
  assert.equal(lu.produits[0].prixCentimes, prix.donnees.prixCentimes);
});

test('resultatRecherche : les champs vides (null, faux, texte vide) ne sont pas envoyés à l’IA', () => {
  const texte = resultatRecherche(chercherAuCatalogue(lecture, 'croissant'));
  assert.doesNotMatch(texte, /:null|:false|:""|:\[\]/);
  assert.match(texte, /"cle":/);
  assert.match(texte, /"prixCentimes":\d+/);
});

test('question de goût sans réponse possible : refusée, l’IA doit donner les choix', () => {
  const lu = lireAppel({ id: 'q', nom: OUTIL_QUESTION, entree: { question: { genre: 'autre', sujet: 'gout', objet: 'Tarte 6P', choix: [] } } }, lecture);
  assert.equal(lu.ok, false);
  const avec = lireAppel({ id: 'q', nom: OUTIL_QUESTION, entree: { question: { genre: 'autre', sujet: 'gout', objet: 'Tarte 6P', choix: ['riz', 'pommes'] } } }, lecture);
  assert.equal(avec.ok, true);
  // « Pouvez-vous préciser ? » sans aucun bouton (rejeu du 13/12/2026) : refusée aussi.
  const vague = lireAppel({ id: 'q', nom: OUTIL_QUESTION, entree: { question: { genre: 'autre', sujet: 'autre', objet: 'Mousse 4P', choix: [] } } }, lecture);
  assert.equal(vague.ok, false);
});

// --- Étape 4 : propositions de réglage ----------------------------------------

const ecart = 'prixDicteCentimes';
const prixDuTarif = (cle: string): number => {
  const p = api.getPrix(cle, AUJOURDHUI);
  assert.ok(p.ok);
  return p.donnees.prixCentimes;
};

test('la lecture dit quels produits sont ajoutés et quelles tailles se règlent (clé, parts, état)', () => {
  const f = produitDeLaLecture(lecture, FRAISIER_4P)!;
  assert.equal(f.ajoute, false);
  assert.deepEqual(f.taillesReglables.map((t) => [t.cle, t.parts, t.fermee]), [
    [FRAISIER_4P, 4, true],
    ['gateaux-et-tartes/fraisier/6p', 6, false],
    ['gateaux-et-tartes/fraisier/8p', 8, false],
  ]);
  assert.equal(produitDeLaLecture(lecture, LAYER)!.ajoute, true);
  assert.deepEqual(produitDeLaLecture(lecture, CROISSANT)!.taillesReglables, []);
  assert.deepEqual(produitDeLaLecture(lecture, CROUTE)!.taillesReglables, []);
});

test('le schéma de proposer_prix n’a qu’un champ de prix : celui que le manager a dicté', () => {
  const s = OUTILS_ASSISTANT.find((o) => o.nom === OUTIL_PRIX)!.schema;
  assert.deepEqual(Object.keys(s.properties as object).sort(), [ecart, 'produitId'].sort());
});

test('proposer_taille : une taille réglable du tarif est lue', () => {
  const r = lireAppel(appel(OUTIL_TAILLE, { cle: FRAISIER_4P, fermer: false }), lecture);
  assert.deepEqual(r, { ok: true, sortie: { outil: 'reglage', proposition: { genre: 'taille', cle: FRAISIER_4P, fermer: false } } });
});

test('proposer_taille : clé absente de la lecture → l’IA doit chercher d’abord', () => {
  const r = lireAppel(appel(OUTIL_TAILLE, { cle: 'gateaux-et-tartes/inventee/4p', fermer: true }), lecture);
  assert.ok(!r.ok && r.raisons.some((x) => x.includes('chercher_catalogue')), JSON.stringify(r));
});

test('proposer_taille : croûte, bûche, Bavarois 10P, gâteau ajouté → signaler_hors_portee taille_non_reglable', () => {
  for (const cle of [CROUTE, BUCHE, BAVAROIS_10P, LAYER]) {
    const r = lireAppel(appel(OUTIL_TAILLE, { cle, fermer: true }), lecture);
    assert.equal(r.ok, false, cle);
    if (!r.ok) assert.ok(r.raisons.some((x) => x.includes(OUTIL_HORS_PORTEE) && x.includes('taille_non_reglable')), `${cle} : ${r.raisons.join(' | ')}`);
  }
});

test('proposer_taille : champ en trop ou fermer qui n’est pas un booléen refusés', () => {
  assert.equal(lireAppel(appel(OUTIL_TAILLE, { cle: FRAISIER_4P, fermer: 'oui' }), lecture).ok, false);
  assert.equal(lireAppel(appel(OUTIL_TAILLE, { cle: FRAISIER_4P, fermer: true, genre: 'prix' }), lecture).ok, false);
});

test('proposer_prix : une clé de la lecture et un prix entier > 0, dicté par le manager', () => {
  const dicte = prixDuTarif(CROISSANT) + 1;
  const r = lireAppel(appel(OUTIL_PRIX, { produitId: CROISSANT, [ecart]: dicte }), lecture);
  assert.deepEqual(r, { ok: true, sortie: { outil: 'reglage', proposition: { genre: 'prix', produitId: CROISSANT, [ecart]: dicte } } });
});

test('proposer_prix : clé inconnue, prix non entier, nul ou absent refusés', () => {
  const dicte = prixDuTarif(CROISSANT) + 1;
  const inconnue = lireAppel(appel(OUTIL_PRIX, { produitId: 'x/inconnu', [ecart]: dicte }), lecture);
  assert.ok(!inconnue.ok && inconnue.raisons.some((x) => x.includes('chercher_catalogue')));
  for (const mauvais of [dicte + 0.5, 0, -dicte, null, String(dicte)]) {
    assert.equal(lireAppel(appel(OUTIL_PRIX, { produitId: CROISSANT, [ecart]: mauvais }), lecture).ok, false, String(mauvais));
  }
});

test('proposer_action_produit : un produit ajouté oui ; un produit importé → utilisez proposer_taille ou produit_importe', () => {
  const ok = lireAppel(appel(OUTIL_ACTION_PRODUIT, { produitId: LAYER, action: 'retirer', nouveauNom: null, parts: null }), lecture);
  assert.equal(ok.ok, true);
  const importe = lireAppel(appel(OUTIL_ACTION_PRODUIT, { produitId: CROISSANT, action: 'renommer', nouveauNom: 'Autre', parts: null }), lecture);
  assert.ok(!importe.ok && importe.raisons.some((x) => x.includes(OUTIL_TAILLE) && x.includes('produit_importe')), JSON.stringify(importe));
  const inconnu = lireAppel(appel(OUTIL_ACTION_PRODUIT, { produitId: 'x/inconnu', action: 'retirer', nouveauNom: null, parts: null }), lecture);
  assert.ok(!inconnu.ok && inconnu.raisons.some((x) => x.includes('chercher_catalogue')));
});

test('proposer_produit : relu par le domaine (type, rayon, tailles) ; une clé de produit n’y a pas sa place', () => {
  const entree = {
    nom: 'Cookie',
    type: { valeur: 'simple', origine: 'dit' },
    rayon: null,
    [ecart]: null,
    tailles: [],
    prixParPersonneDicteCentimes: null,
    minimum: null,
  };
  const ok = lireAppel(appel(OUTIL_PRODUIT, entree), lecture);
  assert.equal(ok.ok, true);
  if (ok.ok && ok.sortie.outil === 'reglage') assert.equal(ok.sortie.proposition.genre, 'produit');
  assert.equal(lireAppel(appel(OUTIL_PRODUIT, { ...entree, produitId: CROISSANT }), lecture).ok, false);
  assert.equal(lireAppel(appel(OUTIL_PRODUIT, { ...entree, type: { valeur: 'kilo', origine: 'dit' } }), lecture).ok, false);
});

test('les outils de réglage rendent leurs raisons à l’IA : genre glissé dans l’entrée refusé', () => {
  const r = lireAppel(appel(OUTIL_PRODUIT, { genre: 'taille', cle: FRAISIER_4P, fermer: true }), lecture);
  assert.equal(r.ok, false);
});

test('resultatRecherche : « ajoute » et « taillesReglables » sont envoyés, seulement quand ils disent quelque chose', () => {
  const f = JSON.parse(resultatRecherche([produitDeLaLecture(lecture, FRAISIER_4P)!])) as { produits: { taillesReglables: unknown[] }[] };
  assert.equal(f.produits[0].taillesReglables.length, 3);
  assert.doesNotMatch(resultatRecherche([produitDeLaLecture(lecture, CROISSANT)!]), /taillesReglables|ajoute/);
  assert.match(resultatRecherche([produitDeLaLecture(lecture, LAYER)!]), /"ajoute":true/);
});

// --- Tour de correction 1 : remettre en vente un produit ajouté puis retiré ------

/** Même lecture, mais le Layer Cake (ajouté) et le Croissant (importé) sont retirés de la vente. */
const lectureRetires = lectureDepuisRayons(
  AUJOURDHUI,
  rayons.map((r) => ({
    ...r,
    produits: r.produits.map((x) => (x.produit.id === LAYER || x.produit.id === CROISSANT ? { ...x, produit: { ...x.produit, retire: true } } : x)),
  })),
  GOUTS_SUR_COMMANDE,
  [],
  [],
  clesHorsCommande(CORRESPONDANCES_COMPTOIR),
  new Set([LAYER]),
);
const actionSur = (id: string, action: string) => appel(OUTIL_ACTION_PRODUIT, { produitId: id, action, nouveauNom: null, parts: null });

test('un produit ajouté retiré reste dans la lecture, avec son indicateur ; un produit importé retiré est invisible', () => {
  const trouve = chercherAuCatalogue(lectureRetires, 'layer cake')[0];
  assert.equal(trouve.cle, LAYER);
  assert.equal(trouve.retire, true);
  assert.match(resultatRecherche([trouve]), /"retire":true/);
  assert.equal(produitDeLaLecture(lectureRetires, CROISSANT, true), null);
  assert.equal(produitDeLaLecture(lecture, LAYER)!.retire, false);
});

test('remettre un produit ajouté retiré → accepté', () => {
  const r = lireAppel(actionSur(LAYER, 'remettre'), lectureRetires);
  assert.equal(r.ok, true, JSON.stringify(r));
});

test('ce même produit retiré est refusé comme inconnu dans un brouillon, un prix, une taille, une question', () => {
  const brouillonRetire = lireAppel(appel(OUTIL_BROUILLON, brouillon([ligneCatalogue(LAYER)])), lectureRetires);
  const prix = lireAppel(appel(OUTIL_PRIX, { produitId: LAYER, [ecart]: 1 + prixDuTarif(CROISSANT) }), lectureRetires);
  const taille = lireAppel(appel(OUTIL_TAILLE, { cle: LAYER, fermer: true }), lectureRetires);
  const question = lireAppel(appel(OUTIL_QUESTION, { question: { genre: 'variante', produit: LAYER, variante: 'v', demande: 'd' } }), lectureRetires);
  for (const r of [brouillonRetire, prix, taille, question]) {
    assert.ok(!r.ok && r.raisons.some((x) => x.includes('retiré de la vente') && x.includes('remettre')), JSON.stringify(r));
  }
});

test('retirer ou renommer un produit déjà retiré, remettre un produit en vente → raison', () => {
  for (const a of ['retirer', 'fermer_taille']) {
    const r = lireAppel(appel(OUTIL_ACTION_PRODUIT, { produitId: LAYER, action: a, nouveauNom: null, parts: a === 'fermer_taille' ? 6 : null }), lectureRetires);
    assert.ok(!r.ok && r.raisons.some((x) => x.includes('retiré') && x.includes('remettre')), a);
  }
  const renommer = lireAppel(appel(OUTIL_ACTION_PRODUIT, { produitId: LAYER, action: 'renommer', nouveauNom: 'Autre', parts: null }), lectureRetires);
  assert.equal(renommer.ok, false);
  const enVente = lireAppel(actionSur(LAYER, 'remettre'), lecture);
  assert.ok(!enVente.ok && enVente.raisons.some((x) => x.includes('déjà en vente')));
});
