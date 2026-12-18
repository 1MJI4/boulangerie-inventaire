// src/components/assistant/etat.test.ts — mémoire de session de l'écran Assistant.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ETAT_VIDE,
  apresControle,
  appliquerSiCourant,
  apresReponse,
  basculerConfirmation,
  consigneAvecReponses,
  lireEtat,
  precedentesAEnvoyer,
  reponsesAEnvoyer,
  sansFiches,
  type EtatAssistant,
} from './etat.ts';
import type { FicheAssistant } from '../../assistant/harnais.ts';
import { horsPortee, type PropositionBrouillon } from '../../domaine/assistant.ts';
import { controlerPropositionReglage, type ContexteReglage, type PropositionReglage } from '../../domaine/assistantReglages.ts';

const PROPOSITION: PropositionBrouillon = {
  client: 'Client', telephone: null, dateRetrait: null, dateDite: null, heureRetrait: null, remarques: null,
  lignes: [{
    type: 'libre', libelle: 'Plateau fruits', quantite: 8, gateau: null,
    unite: { valeur: 'personnes', origine: 'propose' }, postes: null, prixDicteCentimes: null, gout: null, ecriture: null, note: null,
  }],
};

const QUESTION: FicheAssistant = {
  type: 'question', sujet: 'date_retrait', question: 'Pour quel jour ?',
  choix: [{ libelle: 'Samedi', consigne: 'Pour quel jour ? Réponse : Samedi.' }],
};
const HORS_PORTEE: FicheAssistant = { type: 'hors_portee', motif: 'autre', ...horsPortee('autre') };

test('apresReponse : remplace les fiches (jamais d’empilement) et vide les confirmations', () => {
  const avant: EtatAssistant = { texte: 'bonjour', fiches: [QUESTION], proposition: null, reglage: null, demandeId: 3, confirmes: ['0.unite'], reponses: [] };
  const apres = apresReponse(avant, { demandeId: 4, fiches: [HORS_PORTEE], proposition: PROPOSITION });
  assert.deepEqual(apres.fiches, [HORS_PORTEE]);
  assert.deepEqual(apres.confirmes, []);
  assert.equal(apres.demandeId, 4);
  assert.deepEqual(apres.proposition, PROPOSITION);
  assert.equal(apres.texte, 'bonjour', 'la discussion collée reste');
});

test('basculerConfirmation : ajoute puis retire', () => {
  const une = basculerConfirmation(ETAT_VIDE, '0.unite');
  assert.deepEqual(une.confirmes, ['0.unite']);
  const deux = basculerConfirmation(une, '2.postes');
  assert.deepEqual(deux.confirmes, ['0.unite', '2.postes']);
  assert.deepEqual(basculerConfirmation(deux, '0.unite').confirmes, ['2.postes']);
});

test('lireEtat : illisible ou absent → ETAT_VIDE', () => {
  assert.deepEqual(lireEtat('{'), ETAT_VIDE);
  assert.deepEqual(lireEtat(null), ETAT_VIDE);
  assert.deepEqual(lireEtat('[]'), ETAT_VIDE);
});

test('lireEtat : relit ce qui a été écrit', () => {
  const etat: EtatAssistant = { texte: 'x', fiches: [QUESTION], proposition: PROPOSITION, reglage: null, demandeId: 7, confirmes: ['0.unite'], reponses: ['R1', 'R2'] };
  assert.deepEqual(lireEtat(JSON.stringify(etat)), etat);
});

test('lireEtat : proposition invalide → oubliée (jamais renvoyée au serveur), fiche inconnue → écartée', () => {
  const brut = JSON.stringify({ texte: 'x', fiches: [{ type: 'autre' }, QUESTION], proposition: { client: 'X' }, demandeId: 7, confirmes: [1, 'a'] });
  const lu = lireEtat(brut);
  assert.equal(lu.proposition, null);
  assert.deepEqual(lu.fiches, [QUESTION]);
  assert.equal(lu.demandeId, 7);
  assert.deepEqual(lu.confirmes, ['a']);
});

test('lireEtat : demande illisible → fiches, proposition et confirmations oubliées, la discussion reste', () => {
  for (const demandeId of [-1, 0, 1.5, 'x', null]) {
    const brut: string = JSON.stringify({ texte: 'x', fiches: [QUESTION], proposition: PROPOSITION, demandeId, confirmes: ['0.unite'] });
    assert.deepEqual(lireEtat(brut), { ...ETAT_VIDE, texte: 'x' }, String(demandeId));
  }
});

// ---------------------------------------------------------------------------
// Réponses aux questions (essai réel du 12/12/2026 : la 1re question revenait)
// ---------------------------------------------------------------------------

const BROUILLON: FicheAssistant = {
  type: 'brouillon',
  fiche: {
    client: null, telephone: null, dateRetrait: null, dateEnToutesLettres: null, dateDite: null, heureRetrait: null,
    remarques: null, lignes: [], blocages: [], aCompleter: [],
  },
};
const etatQuestion = (reponses: string[]): EtatAssistant => ({ ...ETAT_VIDE, texte: 'discussion', fiches: [QUESTION], demandeId: 2, reponses });

test('consigneAvecReponses : une réponse par ligne, la plus ancienne d’abord', () => {
  const reponses = reponsesAEnvoyer(etatQuestion(['Mini burgers : le produit A.']), 'Croissants : le produit B.');
  assert.deepEqual(reponses, ['Mini burgers : le produit A.', 'Croissants : le produit B.']);
  assert.equal(consigneAvecReponses(reponses), 'Mini burgers : le produit A.\nCroissants : le produit B.');
  assert.equal(consigneAvecReponses(reponsesAEnvoyer(etatQuestion([]), 'Seule.')), 'Seule.');
});

test('réponses : gardées tant que l’assistant pose des questions', () => {
  const apres = apresReponse(etatQuestion(['R1']), { demandeId: 3, fiches: [QUESTION], proposition: null }, ['R1', 'R2']);
  assert.deepEqual(apres.reponses, ['R1', 'R2']);
});

test('réponses : vidées par un « Envoyer » simple, par l’arrivée d’un brouillon, par « Écarter »', () => {
  assert.deepEqual(apresReponse(etatQuestion(['R1']), { demandeId: 3, fiches: [QUESTION], proposition: null }).reponses, []);
  assert.deepEqual(apresReponse(etatQuestion(['R1']), { demandeId: 3, fiches: [BROUILLON], proposition: PROPOSITION }, ['R1', 'R2']).reponses, []);
  const ecarte = sansFiches(etatQuestion(['R1']));
  assert.deepEqual(ecarte, { ...ETAT_VIDE, texte: 'discussion' });
});

test('réponses : gardées à la sauvegarde et relues', () => {
  const e = etatQuestion(['R1', 'R2']);
  assert.deepEqual(lireEtat(JSON.stringify(e)).reponses, ['R1', 'R2']);
  assert.deepEqual(lireEtat(JSON.stringify({ ...e, reponses: [1, 'R2'] })).reponses, ['R2']);
  assert.deepEqual(lireEtat(JSON.stringify({ ...e, reponses: undefined })).reponses, []);
});

test('apresControle : fiches et proposition remplacées, tout le reste gardé (confirmations, demande, réponses, texte)', () => {
  const avant: EtatAssistant = { texte: 'bonjour', fiches: [HORS_PORTEE], proposition: null, reglage: null, demandeId: 5, confirmes: ['0.unite'], reponses: ['Samedi'] };
  const apres = apresControle(avant, { fiches: [QUESTION], proposition: PROPOSITION });
  assert.deepEqual(apres.fiches, [QUESTION]);
  assert.deepEqual(apres.proposition, PROPOSITION);
  assert.equal(apres.demandeId, 5);
  assert.deepEqual(apres.confirmes, ['0.unite']);
  assert.deepEqual(apres.reponses, ['Samedi']);
  assert.equal(apres.texte, 'bonjour');
});

test('mémoire de session : la proposition modifiée sur la fiche est celle relue (et renvoyée en `precedente`)', () => {
  const modifiee: PropositionBrouillon = { ...PROPOSITION, client: 'Sarah', telephone: '0470 12 34 56', dateRetrait: '2026-12-18', heureRetrait: '10:00' };
  const etat = apresControle(
    { texte: 't', fiches: [], proposition: PROPOSITION, reglage: null, demandeId: 5, confirmes: [], reponses: [] },
    { fiches: [], proposition: modifiee },
  );
  const relu = lireEtat(JSON.stringify(etat));
  assert.deepEqual(relu.proposition, modifiee);
  assert.equal(relu.demandeId, 5);
});

test('appliquerSiCourant : appliquée si la fiche est celle qui a été envoyée, ignorée sinon', () => {
  const etat: EtatAssistant = { texte: '', fiches: [HORS_PORTEE], proposition: PROPOSITION, reglage: null, demandeId: 5, confirmes: [], reponses: [] };
  const reponse = { fiches: [QUESTION], proposition: { ...PROPOSITION, client: 'Sarah' } };
  const envoye = { proposition: structuredClone(PROPOSITION), demandeId: 5 };
  assert.deepEqual(appliquerSiCourant(etat, envoye, reponse).proposition, reponse.proposition);
  // Autre demande, autre proposition (une modification est passée entre-temps), fiche écartée : état rendu tel quel.
  assert.equal(appliquerSiCourant(etat, { ...envoye, demandeId: 6 }, reponse), etat);
  assert.equal(appliquerSiCourant(etat, { ...envoye, proposition: { ...PROPOSITION, client: 'Autre' } }, reponse), etat);
  // Fiche écartée entre-temps (plus de demande) : rien n'est appliqué.
  const ecartee = { ...etat, demandeId: null, proposition: null };
  assert.equal(appliquerSiCourant(ecartee, { proposition: null, demandeId: null }, reponse), ecartee);
});

test('lireEtat : une fiche sans uniteQuantite (session d’avant) est écartée, jamais corrigée avec le mauvais pavé', () => {
  const sans: FicheAssistant = { type: 'brouillon', fiche: { lignes: [{ quantite: 2 }], aCompleter: [] } as never };
  const avec: FicheAssistant = { type: 'brouillon', fiche: { lignes: [{ quantite: 2, uniteQuantite: 'kg' }], aCompleter: [] } as never };
  const brut = (f: FicheAssistant) => JSON.stringify({ texte: '', fiches: [f], proposition: null, demandeId: 3, confirmes: [], reponses: [] });
  assert.deepEqual(lireEtat(brut(sans)).fiches, []);
  assert.equal(lireEtat(brut(avec)).fiches.length, 1);
});

// ---------------------------------------------------------------------------
// Étape 4 : fiches de réglage
// ---------------------------------------------------------------------------

const CLE_TAILLE = 'catalogue/fraisier/4p';
const REGLAGE_TAILLE: PropositionReglage = { genre: 'taille', cle: CLE_TAILLE, fermer: false };
const REGLAGE_PRIX: PropositionReglage = { genre: 'prix', produitId: 'catalogue/exemple', prixDicteCentimes: 123 };
const CONTEXTE_VIDE = {
  gateaux: [],
  ficheDe: () => null,
  ajoutes: new Set<string>(),
  rayons: [],
  taillesStandard: [],
  nomUtilisable: () => ({ ok: true }),
} as unknown as ContexteReglage;
const ficheReglage = (p: PropositionReglage): FicheAssistant => ({ type: 'reglage', fiche: controlerPropositionReglage(p, CONTEXTE_VIDE) });

test('apresReponse : une réponse « réglage » remplace la fiche précédente, la proposition ancienne est oubliée', () => {
  const avant: EtatAssistant = { ...ETAT_VIDE, texte: 'bonjour', fiches: [BROUILLON], proposition: PROPOSITION, demandeId: 3, confirmes: ['0.unite'], reponses: ['R1'] };
  const fiche = ficheReglage(REGLAGE_TAILLE);
  // Le serveur peut renvoyer l'ancienne proposition en même temps : l'écran se fie à `fiches`.
  const apres = apresReponse(avant, { demandeId: 4, fiches: [fiche], proposition: PROPOSITION, reglage: REGLAGE_TAILLE }, ['R1', 'R2']);
  assert.deepEqual(apres.fiches, [fiche]);
  assert.deepEqual(apres.reglage, REGLAGE_TAILLE);
  assert.equal(apres.proposition, null);
  assert.equal(apres.demandeId, 4);
  assert.deepEqual(apres.confirmes, []);
  assert.deepEqual(apres.reponses, []);
  assert.equal(apres.texte, 'bonjour');
});

test('apresReponse : un brouillon qui arrive remplace une fiche de réglage (la proposition de réglage est oubliée)', () => {
  const avant: EtatAssistant = { ...ETAT_VIDE, fiches: [ficheReglage(REGLAGE_TAILLE)], reglage: REGLAGE_TAILLE, demandeId: 3 };
  const apres = apresReponse(avant, { demandeId: 4, fiches: [BROUILLON], proposition: PROPOSITION, reglage: REGLAGE_TAILLE });
  assert.deepEqual(apres.fiches, [BROUILLON]);
  assert.deepEqual(apres.proposition, PROPOSITION);
  assert.equal(apres.reglage, null);
});

test('apresReponse : une question garde les propositions telles que le serveur les renvoie', () => {
  const apres = apresReponse(ETAT_VIDE, { demandeId: 4, fiches: [QUESTION], proposition: null, reglage: REGLAGE_PRIX }, ['Samedi']);
  assert.deepEqual(apres.reglage, REGLAGE_PRIX);
  assert.deepEqual(apres.reponses, ['Samedi']);
});

test('precedentesAEnvoyer : jamais les deux, celle de la fiche affichée', () => {
  const deux = { ...ETAT_VIDE, proposition: PROPOSITION, reglage: REGLAGE_PRIX, demandeId: 3 };
  assert.deepEqual(precedentesAEnvoyer({ ...deux, fiches: [ficheReglage(REGLAGE_PRIX)] }), { precedente: null, precedenteReglage: REGLAGE_PRIX });
  assert.deepEqual(precedentesAEnvoyer({ ...deux, fiches: [BROUILLON] }), { precedente: PROPOSITION, precedenteReglage: null });
  // Question en cours : celle qui existe ; les deux existant, le réglage.
  assert.deepEqual(precedentesAEnvoyer({ ...deux, fiches: [QUESTION], reglage: null }), { precedente: PROPOSITION, precedenteReglage: null });
  assert.deepEqual(precedentesAEnvoyer({ ...deux, fiches: [QUESTION], proposition: null }), { precedente: null, precedenteReglage: REGLAGE_PRIX });
  assert.deepEqual(precedentesAEnvoyer({ ...deux, fiches: [QUESTION] }), { precedente: null, precedenteReglage: REGLAGE_PRIX });
  assert.deepEqual(precedentesAEnvoyer(ETAT_VIDE), { precedente: null, precedenteReglage: null });
});

test('lireEtat : une fiche et une proposition de réglage sont relues ; une fiche abîmée ou une proposition fausse est écartée', () => {
  const fiche = ficheReglage(REGLAGE_TAILLE);
  const etat: EtatAssistant = { ...ETAT_VIDE, texte: 'x', fiches: [fiche], reglage: REGLAGE_TAILLE, demandeId: 7 };
  assert.deepEqual(lireEtat(JSON.stringify(etat)), etat);
  const abimee = { type: 'reglage', fiche: { titre: 'x', lignes: [{ libelle: 'a' }], refus: [], aCompleter: [], proposition: {} } };
  const lu = lireEtat(JSON.stringify({ ...etat, fiches: [abimee, fiche], reglage: { genre: 'taille', cle: 1 } }));
  assert.deepEqual(lu.fiches, [fiche]);
  assert.equal(lu.reglage, null);
});

test('lireEtat : une session d’avant l’étape 4 (sans réglage) se relit', () => {
  const ancien = { texte: 'x', fiches: [QUESTION], proposition: PROPOSITION, demandeId: 7, confirmes: [], reponses: [] };
  assert.equal(lireEtat(JSON.stringify(ancien)).reglage, null);
});

test('lireEtat : une fiche de réglage dont la proposition est fausse ou sans type est écartée (sans exception)', () => {
  const fiche = ficheReglage(REGLAGE_TAILLE);
  const sansType = { genre: 'produit', nom: 'Exemple', rayon: null, prixDicteCentimes: null, tailles: [], prixParPersonneDicteCentimes: null, minimum: null };
  const f = (proposition: unknown) => ({ type: 'reglage', fiche: { ...(fiche as { fiche: object }).fiche, proposition } });
  const etat = { ...ETAT_VIDE, fiches: [f(sansType), f({ genre: 'taille' }), fiche], demandeId: 7 };
  assert.doesNotThrow(() => lireEtat(JSON.stringify(etat)));
  assert.deepEqual(lireEtat(JSON.stringify(etat)).fiches, [fiche]);
});

test('lireEtat : suggestions mal formées ignorées, la fiche Brouillon et les cartes valides sont gardées (jamais de plantage)', () => {
  const bonne = { libelle: 'Cougnou chocolat', prixDicteCentimes: null, gateau: null, nomProche: 'Cougnou' };
  const fiche = (suggestions: unknown) => ({ type: 'brouillon', fiche: { lignes: [], aCompleter: [] }, suggestions });
  const lire = (suggestions: unknown) =>
    lireEtat(JSON.stringify({ texte: 't', fiches: [fiche(suggestions)], proposition: null, demandeId: 3, confirmes: [], reponses: [] })).fiches;
  const mauvaises = [{ libelle: 12 }, { libelle: 'x', prixDicteCentimes: 'a', gateau: null, nomProche: null }, { libelle: 'x', prixDicteCentimes: null, gateau: 'oui', nomProche: null }, null, 'texte', 4];
  const gardees = lire([...mauvaises, bonne]);
  assert.equal(gardees.length, 1, 'la fiche Brouillon reste');
  assert.deepEqual((gardees[0] as { suggestions: unknown }).suggestions, [bonne]);
  for (const brut of ['pas une liste', 7, null, { libelle: 'x' }]) {
    assert.deepEqual((lire(brut)[0] as { suggestions: unknown }).suggestions, []);
  }
});

test('apresReponse : brouillon ET réglage dans la même réponse, chaque fiche garde sa proposition', () => {
  const fiche = ficheReglage(REGLAGE_PRIX);
  const apres = apresReponse(ETAT_VIDE, { demandeId: 5, fiches: [BROUILLON, fiche], proposition: PROPOSITION, reglage: REGLAGE_PRIX });
  assert.deepEqual(apres.fiches, [BROUILLON, fiche]);
  assert.deepEqual(apres.proposition, PROPOSITION);
  assert.deepEqual(apres.reglage, REGLAGE_PRIX);
  assert.deepEqual(apres.reponses, []);
});

test('apresReponse : une seule fiche, l’autre proposition reste oubliée (brouillon seul, réglage seul)', () => {
  const seulBrouillon = apresReponse(ETAT_VIDE, { demandeId: 5, fiches: [BROUILLON], proposition: PROPOSITION, reglage: REGLAGE_PRIX });
  assert.deepEqual(seulBrouillon.proposition, PROPOSITION);
  assert.equal(seulBrouillon.reglage, null);
  const seulReglage = apresReponse(ETAT_VIDE, { demandeId: 5, fiches: [ficheReglage(REGLAGE_PRIX)], proposition: PROPOSITION, reglage: REGLAGE_PRIX });
  assert.equal(seulReglage.proposition, null);
  assert.deepEqual(seulReglage.reglage, REGLAGE_PRIX);
});

test('deux fiches à l’écran : le contrôle d’un champ du brouillon s’applique, et seule la proposition du réglage repart avec une phrase', () => {
  const fiche = ficheReglage(REGLAGE_PRIX);
  const etat = apresReponse(ETAT_VIDE, { demandeId: 5, fiches: [BROUILLON, fiche], proposition: PROPOSITION, reglage: REGLAGE_PRIX });
  // Le contrôle du brouillon part de `etat.proposition` (non nulle) et revient s'appliquer à la même demande.
  const envoye = { proposition: etat.proposition, demandeId: etat.demandeId };
  const nouvelle = appliquerSiCourant(etat, envoye, { fiches: [BROUILLON, fiche], proposition: PROPOSITION });
  assert.notEqual(nouvelle, etat);
  // Jamais brouillon ET réglage ensemble : le réglage (la fiche la plus récente des deux genres) l'emporte.
  assert.deepEqual(precedentesAEnvoyer(etat), { precedente: null, precedenteReglage: REGLAGE_PRIX });
});
