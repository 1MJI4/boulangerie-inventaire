// node --test src/domaine/assistant.test.ts
//
// Règles des propositions de l'assistant du manager (12/12/2026), sur le VRAI
// catalogue (data/) : aucune clé devinée, aucun prix écrit en dur (LOI 1). Les
// clés sont cherchées par libellé dans le catalogue chargé.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { chargerCatalogueDepuisDossier } from '../catalogue/chargerFichiers.ts';
import { creerApiCatalogue } from '../catalogue/catalogue.ts';
import { CORRESPONDANCES_COMPTOIR } from '../catalogue/correspondancesComptoir.ts';
import { GOUTS_SUR_COMMANDE } from '../catalogue/goutsSurCommande.ts';

import {
  CODES_STADE_FICHE,
  LIGNES_MAX_PROPOSITION,
  MOTIFS_HORS_PORTEE,
  type GenreDemande,
  SUJETS_QUESTION,
  controlerProposition,
  horsPortee,
  lireChampsCorriges,
  lireProposition,
  resumerBrouillon,
  texteQuestion,
  type ContexteProposition,
  type LigneCatalogueProposee,
  type LigneLibreProposee,
  type PropositionBrouillon,
} from './assistant.ts';
import type { JourFerme } from './calendrier.ts';
import { validerDateRetrait } from './calendrier.ts';
import { DELAIS_PAR_DEFAUT, REGLEMENT_COMMANDE, TAILLES_INTERDITES } from './constantes.ts';
import { blocagesCommande, resoudreDepuisCatalogue, type CommandeSaisie, type LigneSaisie } from './commande.ts';

const charge = chargerCatalogueDepuisDossier();
const api = creerApiCatalogue(charge.catalogue);
const resoudre = resoudreDepuisCatalogue(api);

const AUJOURDHUI = '2026-12-12'; // samedi
const OUVERT = '2026-12-18'; // vendredi
const FERME = '2026-12-15'; // jour de fermeture hebdomadaire
const FERMES: JourFerme[] = [{ id: 1, nature: 'hebdomadaire', jourSemaineIso: 2, libelle: 'mardi' }];

const ctx: ContexteProposition = {
  resoudre,
  joursFermes: FERMES,
  delais: DELAIS_PAR_DEFAUT,
  reglement: REGLEMENT_COMMANDE,
  correspondancesComptoir: CORRESPONDANCES_COMPTOIR,
  goutsSurCommande: GOUTS_SUR_COMMANDE,
  taillesInterdites: TAILLES_INTERDITES,
  aujourdhui: AUJOURDHUI,
  heure: '10:00',
};

/** Clé du produit au catalogue, cherchée par libellé (et régime, sous-catégorie). */
function cle(libelle: string, regime: 'A' | 'B' | 'C', sousCategorie = ''): string {
  for (const r of api.listerParCategorie(AUJOURDHUI)) {
    for (const p of r.produits) {
      if (p.produit.produit === libelle && p.produit.regimePrix === regime && (p.produit.sousCategorie ?? '') === sousCategorie) {
        return p.produit.id;
      }
    }
  }
  throw new Error(`${libelle} introuvable au catalogue`);
}

const CROISSANT = cle('Croissant', 'A');
const LAYER = cle('Layer Cake', 'C');
const NUMBER = cle('Number Cake', 'C');
const BURGER = cle('Burger', 'A');
const BAVAROIS_C = cle('Bavarois', 'C');

function ligne(produitId: string, extra: Partial<LigneCatalogueProposee> = {}): LigneCatalogueProposee {
  return {
    type: 'catalogue',
    produitId,
    demande: 'demande',
    quantite: null,
    gouts: [],
    formes: null,
    ecriture: null,
    note: null,
    decorations: [],
    ...extra,
  };
}

function libre(extra: Partial<LigneLibreProposee> = {}): LigneLibreProposee {
  return {
    type: 'libre',
    libelle: 'Plateau de fruits',
    quantite: 8,
    gateau: { valeur: false, origine: 'propose' },
    unite: { valeur: 'personnes', origine: 'propose' },
    postes: { valeur: ['atelier'], origine: 'propose' },
    prixDicteCentimes: null,
    gout: null,
    ecriture: null,
    note: null,
    ...extra,
  };
}

function proposition(extra: Partial<PropositionBrouillon> = {}): PropositionBrouillon {
  return {
    client: null,
    telephone: null,
    dateRetrait: null,
    dateDite: null,
    heureRetrait: null,
    remarques: null,
    lignes: [],
    ...extra,
  };
}

/** Proposition complète (nom, date ouverte, heure) autour d'une ligne. */
function complete(l: LigneCatalogueProposee | LigneLibreProposee): PropositionBrouillon {
  return proposition({ client: 'Client', dateRetrait: OUVERT, heureRetrait: '10:00', lignes: [l] });
}

/** Même saisie, écrite à la main, pour la parité avec `blocagesCommande`. */
function saisieComplete(l: LigneSaisie): CommandeSaisie {
  return {
    client: 'Client',
    telephone: '0470 12 34 56',
    parWhatsapp: true,
    datePrise: AUJOURDHUI,
    heurePrise: '10:00',
    dateRetrait: OUVERT,
    heureRetrait: '10:00',
    lignes: [l],
    acompteCentimes: 1,
  };
}

/** `quantiteAvecUnite` met une espace insécable entre le nombre et l'unité : comparée ici comme une espace. */
function espaces(t: string | null): string | null {
  return t === null ? null : t.replace(/\s/g, ' ');
}

function premierCodeStadeFiche(s: CommandeSaisie): string | undefined {
  return blocagesCommande(s, { ...ctx, aujourdhui: AUJOURDHUI }).find((e) => CODES_STADE_FICHE.includes(e.code))?.code;
}

test('le catalogue se charge (pré-requis de ce fichier)', () => {
  assert.equal(charge.ok, true);
});

// ------------------------------------------------------------ lireProposition

test('1. lireProposition accepte une proposition minimale et nettoie les chaînes', () => {
  const r = lireProposition({
    client: '  Mme Martin  ',
    telephone: '',
    dateRetrait: null,
    dateDite: null,
    heureRetrait: '9h30',
    remarques: '   ',
    lignes: [],
  });
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.equal(r.proposition.client, 'Mme Martin');
    assert.equal(r.proposition.telephone, null);
    assert.equal(r.proposition.remarques, null);
    assert.equal(r.proposition.heureRetrait, '09:30');
    assert.deepEqual(r.proposition.lignes, []);
  }
  const vide = lireProposition(proposition());
  assert.equal(vide.ok, true);
});

test('2. lireProposition refuse les valeurs fausses, avec des raisons (jamais corrigées en silence)', () => {
  const base = proposition();
  const cas: [string, unknown][] = [
    ['clé inconnue', { ...base, prix: 100 }],
    ['quantité 0', { ...base, lignes: [ligne(CROISSANT, { quantite: 0 })] }],
    ['quantité décimale', { ...base, lignes: [ligne(CROISSANT, { quantite: 2.5 })] }],
    ['date impossible', { ...base, dateRetrait: '2026-13-40' }],
    ['heure illisible', { ...base, heureRetrait: '25h' }],
    ['41 lignes', { ...base, lignes: Array.from({ length: LIGNES_MAX_PROPOSITION + 1 }, () => ligne(CROISSANT)) }],
    ['poste inconnu', { ...base, lignes: [{ ...libre(), postes: { valeur: ['cuisinier'], origine: 'dit' } }] }],
    ['prix dicté décimal', { ...base, lignes: [libre({ prixDicteCentimes: 12.5 })] }],
    ['pas un objet', 'brouillon'],
    ['clé inconnue sur une ligne', { ...base, lignes: [{ ...ligne(CROISSANT), prixUnitaireCentimes: 1 }] }],
    ['client trop long', { ...base, client: 'x'.repeat(61) }],
  ];
  for (const [nom, brut] of cas) {
    const r = lireProposition(brut);
    assert.equal(r.ok, false, nom);
    if (!r.ok) assert.ok(r.raisons.length > 0, nom);
  }
});

// ------------------------------------------------------------ controlerProposition

test('3. fiche incomplète : rien de refusé, tout ce qui manque est « à compléter »', () => {
  const f = controlerProposition(proposition({ lignes: [ligne(CROISSANT, { demande: 'croissant' })] }), ctx);
  assert.deepEqual(f.blocages, []);
  assert.deepEqual(f.lignes[0].blocages, []);
  assert.equal(f.lignes[0].libelle, 'Croissant');
  assert.equal(f.lignes[0].quantiteAffichee, null);
  for (const attendu of ['nom du client', 'date de retrait', 'heure de retrait', 'quantité (Croissant)']) {
    assert.ok(f.aCompleter.includes(attendu), attendu);
  }
  assert.equal(f.dateEnToutesLettres, null);
});

test('4. retrait un jour fermé : le refus habituel, même message et même sortie', () => {
  const f = controlerProposition(proposition({ dateRetrait: FERME, lignes: [ligne(CROISSANT, { quantite: 6 })] }), ctx);
  const attendu = validerDateRetrait(FERME, FERMES, AUJOURDHUI);
  assert.equal(attendu.ok, false);
  const refus = f.blocages.find((b) => b.code === 'ERR_JOUR_FERME');
  assert.ok(refus);
  if (!attendu.ok && refus) {
    assert.equal(refus.message, attendu.message);
    assert.equal(refus.valeurProposee, attendu.valeurProposee);
  }
  assert.ok(f.dateEnToutesLettres);
});

test('5. heure hors ouverture → ERR_HEURE_HORS_OUVERTURE', () => {
  const f = controlerProposition(
    proposition({ dateRetrait: OUVERT, heureRetrait: '22:00', lignes: [ligne(CROISSANT, { quantite: 6 })] }),
    ctx,
  );
  assert.ok(f.blocages.some((b) => b.code === 'ERR_HEURE_HORS_OUVERTURE'));
});

test('6. Layer Cake 12 parts → ERR_QUANTITE_MIN, sortie 20', () => {
  const f = controlerProposition(complete(ligne(LAYER, { quantite: 12, gouts: ['Vanille'] })), ctx);
  assert.equal(f.lignes[0].blocages[0]?.code, 'ERR_QUANTITE_MIN');
  assert.equal(f.lignes[0].blocages[0]?.valeurProposee, 20);
  assert.equal(espaces(f.lignes[0].quantiteAffichee), '12 personnes');
});

test('7. Number Cake « 25 » à 20 parts → minimum 30 ; sans formes → ERR_NB_SYMBOLES_MANQUANT', () => {
  const f = controlerProposition(complete(ligne(NUMBER, { quantite: 20, formes: '25', gouts: ['Vanille'] })), ctx);
  assert.equal(f.lignes[0].blocages[0]?.code, 'ERR_QUANTITE_MIN');
  assert.equal(f.lignes[0].blocages[0]?.valeurProposee, 30);
  const g = controlerProposition(complete(ligne(NUMBER, { quantite: 20, gouts: ['Vanille'] })), ctx);
  assert.equal(g.lignes[0].blocages[0]?.code, 'ERR_NB_SYMBOLES_MANQUANT');
});

test('8. burger sans viande → ERR_VIANDE_MANQUANTE ; gâteau sans goût → ERR_GOUT_MANQUANT', () => {
  const f = controlerProposition(complete(ligne(BURGER, { quantite: 2 })), ctx);
  assert.equal(f.lignes[0].blocages[0]?.code, 'ERR_VIANDE_MANQUANTE');
  const g = controlerProposition(complete(ligne(LAYER, { quantite: 20 })), ctx);
  assert.equal(g.lignes[0].blocages[0]?.code, 'ERR_GOUT_MANQUANT');
});

test('9. gâteau simple 7 parts → ERR_TAILLE_NON_STANDARD', () => {
  const f = controlerProposition(complete(ligne(BAVAROIS_C, { quantite: 7, gouts: ['Vanille'] })), ctx);
  assert.equal(f.lignes[0].blocages[0]?.code, 'ERR_TAILLE_NON_STANDARD');
});

test('10. produit inconnu → ERR_PRODUIT_INCONNU, la ligne porte les mots de la demande', () => {
  const f = controlerProposition(complete(ligne('rayon/produit-qui-nexiste-pas', { demande: 'gâteau licorne', quantite: 1 })), ctx);
  assert.equal(f.lignes[0].blocages[0]?.code, 'ERR_PRODUIT_INCONNU');
  assert.equal(f.lignes[0].libelle, 'gâteau licorne');
  assert.equal(f.lignes[0].demande, null);
  assert.equal(f.lignes[0].prixUnitaireCentimes, null);
});

test('11. R60 : Bavarois sur commande 6 parts → le gâteau du comptoir, à son prix', () => {
  const f = controlerProposition(complete(ligne(BAVAROIS_C, { quantite: 6, gouts: ['Framboise'] })), ctx);
  const attendu = CORRESPONDANCES_COMPTOIR.find((c) => c.surCommande === BAVAROIS_C && c.parts === 6 && c.gout === 'Framboise');
  assert.ok(attendu);
  const l = f.lignes[0];
  assert.equal(l.produitId, attendu?.comptoir);
  assert.equal(l.origineSurCommande, BAVAROIS_C);
  assert.equal(l.quantite, 1);
  assert.equal(espaces(l.quantiteAffichee), '6 personnes');
  const prix = resoudre(attendu?.comptoir ?? '', AUJOURDHUI);
  assert.ok(prix.ok);
  if (prix.ok) assert.equal(l.prixUnitaireCentimes, prix.donnees.prix.prixCentimes);
  assert.deepEqual(l.blocages, []);
  assert.deepEqual(f.blocages, []);
});

test('12. ligne libre complète en « proposé » : aucun refus, le prix reste à compléter', () => {
  const f = controlerProposition(complete(libre()), ctx);
  assert.deepEqual(f.blocages, []);
  assert.deepEqual(f.lignes[0].blocages, []);
  assert.ok(f.aCompleter.includes('prix (Plateau de fruits)'));
  assert.equal(espaces(f.lignes[0].quantiteAffichee), '8 personnes');
  assert.equal(f.lignes[0].prixUnitaireCentimes, null);
  assert.equal(f.lignes[0].unite?.origine, 'propose');

  const vide = controlerProposition(complete(libre({ gateau: null, unite: null, postes: null })), ctx);
  for (const attendu of ['gâteau ou non (Plateau de fruits)', 'unité (Plateau de fruits)', 'qui le fait (Plateau de fruits)']) {
    assert.ok(vide.aCompleter.includes(attendu), attendu);
  }
  assert.deepEqual(vide.lignes[0].blocages, []);
});

test('13. demande gardée seulement si elle diffère du libellé (casse, accents, espaces ignorés)', () => {
  const f = controlerProposition(complete(ligne(CROISSANT, { demande: 'croissants', quantite: 6 })), ctx);
  assert.equal(f.lignes[0].demande, 'croissants');
  const g = controlerProposition(complete(ligne(CROISSANT, { demande: 'CROISSANT', quantite: 6 })), ctx);
  assert.equal(g.lignes[0].demande, null);
});

test('14. parité : la fiche montre le même premier refus que blocagesCommande', () => {
  const cas: [LigneCatalogueProposee, LigneSaisie][] = [
    [ligne(LAYER, { quantite: 12, gouts: ['Vanille'] }), { produitId: LAYER, quantite: 12, gouts: ['Vanille'] }],
    [ligne(NUMBER, { quantite: 20, formes: '25', gouts: ['Vanille'] }), { produitId: NUMBER, quantite: 20, formes: '25', gouts: ['Vanille'] }],
    [ligne(BURGER, { quantite: 2 }), { produitId: BURGER, quantite: 2 }],
    [ligne(BAVAROIS_C, { quantite: 7, gouts: ['Vanille'] }), { produitId: BAVAROIS_C, quantite: 7, gouts: ['Vanille'] }],
  ];
  for (const [proposee, saisie] of cas) {
    const f = controlerProposition(complete(proposee), ctx);
    const attendu = premierCodeStadeFiche(saisieComplete(saisie));
    assert.ok(attendu, proposee.produitId);
    assert.equal(f.lignes[0].blocages[0]?.code, attendu, proposee.produitId);
  }
});

// ------------------------------------------------------------ résumé, champs, hors portée, questions

test('15. resumerBrouillon ne garde aucune donnée client', () => {
  const valeurs = ['Mme Dupont', '0470 99 88 77', 'sonner deux fois', 'Joyeux anniversaire Lina', 'sans noix svp'];
  const f = controlerProposition(
    proposition({
      client: valeurs[0],
      telephone: valeurs[1],
      dateRetrait: OUVERT,
      heureRetrait: '10:00',
      remarques: valeurs[2],
      lignes: [ligne(LAYER, { quantite: 20, gouts: ['Vanille'], ecriture: valeurs[3], note: valeurs[4] }), libre()],
    }),
    ctx,
  );
  const r = resumerBrouillon(f);
  const json = JSON.stringify(r);
  for (const v of valeurs) assert.ok(!json.includes(v), v);
  assert.deepEqual(r.libellesLibres, ['Plateau de fruits']);
  assert.ok(r.resume.champs.includes('ecriture'));
  assert.ok(r.resume.champs.includes('note'));
  assert.equal(r.resume.lignes.length, 2);
  assert.equal(r.resume.lignes[0].produit, LAYER);
  assert.equal(r.resume.lignes[1].libre, true);
  assert.equal(r.resume.lignes[1].produit, null);
});

test('16. lireChampsCorriges ne garde que les champs connus, sans doublon', () => {
  assert.deepEqual(lireChampsCorriges(['prix', 'prix', 'nom', 12]), ['prix']);
  assert.deepEqual(lireChampsCorriges('prix'), []);
});

test('17. horsPortee et texteQuestion : textes à nous', () => {
  for (const motif of MOTIFS_HORS_PORTEE) {
    const h = horsPortee(motif);
    assert.equal(h.information.code, 'INFO_ASSISTANT_HORS_PORTEE', motif);
    assert.equal(h.information.niveau, 'information', motif);
    assert.ok(h.information.message.endsWith('.'), motif);
  }
  assert.equal(horsPortee('unite_ligne_catalogue').chemin?.href, '/brouillons/nouveau');
  assert.equal(horsPortee('produit_ou_prix').chemin?.href, '/commandes/reglages');
  assert.equal(horsPortee('reglage').chemin?.href, '/commandes/reglages');
  assert.equal(horsPortee('annulation').chemin?.href, '/commandes');
  assert.equal(horsPortee('autre').chemin, null);
  for (const sujet of SUJETS_QUESTION) {
    assert.ok(texteQuestion(sujet, null).endsWith('?'), sujet);
    assert.ok(texteQuestion(sujet, 'Layer Cake').endsWith('?'), sujet);
  }
  assert.ok(texteQuestion('gout', 'x'.repeat(200)).length < 140);
});

test('étape 4 : sujet « rayon », trois nouveaux motifs « je ne sais pas faire », genre de demande « taille »', () => {
  assert.match(texteQuestion('rayon', null), /^Dans quel rayon.\?$/);
  assert.ok(texteQuestion('rayon', 'Cookie').includes('Cookie'));
  assert.equal(horsPortee('produit_importe').chemin?.href, '/commandes/reglages');
  assert.equal(horsPortee('taille_non_reglable').chemin?.href, '/commandes/reglages');
  assert.equal(horsPortee('produit_non_gere').chemin, null);
  for (const m of ['produit_importe', 'taille_non_reglable', 'produit_non_gere'] as const) {
    assert.equal(horsPortee(m).information.code, 'INFO_ASSISTANT_HORS_PORTEE', m);
  }
  const genre: GenreDemande = 'taille';
  assert.equal(genre, 'taille');
});

// ------------------------------------------------------------ revue du 12/12/2026 (fix round 1)

const BAVAROIS_6P = cle('Bavarois', 'A', '6P');
const PIECE_MONTEE_2 = cle('Pièce montée 2 étages', 'C');

test('18. une clé de produit inconnue n’entre jamais dans le résumé (texte libre de l’IA)', () => {
  const cleInventee = 'Mme Dupont 0470 99 88 77';
  const f = controlerProposition(complete(ligne(cleInventee, { demande: 'gâteau', quantite: 1 })), ctx);
  assert.equal(f.lignes[0].blocages[0]?.code, 'ERR_PRODUIT_INCONNU');
  const r = resumerBrouillon(f);
  const json = JSON.stringify(r);
  assert.ok(!json.includes('Dupont'));
  assert.ok(!json.includes('0470'));
  assert.equal(r.resume.lignes[0].produit, null);
  assert.deepEqual(r.resume.blocages, ['ERR_PRODUIT_INCONNU']);
});

test('19. 2 × un gâteau du comptoir sur une ligne → le refus habituel sur la fiche', () => {
  const f = controlerProposition(complete(ligne(BAVAROIS_6P, { quantite: 2 })), ctx);
  assert.equal(f.lignes[0].blocages[0]?.code, 'ERR_QUANTITE_INVALIDE');
  assert.equal(f.lignes[0].blocages[0]?.code, premierCodeStadeFiche(saisieComplete({ produitId: BAVAROIS_6P, quantite: 2 })));
});

test('20. quantité vide : aucun ERR_QUANTITE_INVALIDE, seulement « à compléter »', () => {
  for (const id of [BAVAROIS_6P, CROISSANT, LAYER]) {
    const f = controlerProposition(complete(ligne(id, { gouts: ['Vanille'] })), ctx);
    assert.deepEqual(f.lignes[0].blocages, [], id);
    assert.ok(f.aCompleter.some((t) => t.startsWith('quantité (')), id);
  }
});

test('21. délai d’un gâteau à étages (réglé par le manager) → ERR_DELAI_TROP_COURT sur la fiche', () => {
  const ctxEtages: ContexteProposition = { ...ctx, delais: { ...DELAIS_PAR_DEFAUT, gateauAEtages: 5 } };
  const p = proposition({
    client: 'Client',
    dateRetrait: '2026-12-14',
    heureRetrait: '10:00',
    lignes: [ligne(PIECE_MONTEE_2, { quantite: 40, gouts: ['Vanille', 'Chocolat'] })],
  });
  const f = controlerProposition(p, ctxEtages);
  assert.ok(f.blocages.some((b) => b.code === 'ERR_DELAI_TROP_COURT'));
  // Sans date, le délai ne se juge pas : rien à montrer.
  const g = controlerProposition({ ...p, dateRetrait: null }, ctxEtages);
  assert.deepEqual(g.blocages, []);
});

test('22. lireProposition : un goût vide au milieu des étages est une raison, jamais retiré', () => {
  const r = lireProposition(proposition({ lignes: [ligne(PIECE_MONTEE_2, { gouts: ['Vanille', '', 'Chocolat'] })] }));
  assert.equal(r.ok, false);
  if (!r.ok) assert.ok(r.raisons.some((x) => x.includes('gouts[1]')));
});
