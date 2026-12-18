// node --test src/lib/serveur/controleAssistant.test.ts
//
// Mode contrôle de POST /api/assistant : la fiche modifiée à l'écran est revérifiée par le
// domaine, SANS fournisseur d'IA, sans ligne en base (la fonction n'en reçoit aucun), avec les
// mêmes refus que la réponse de l'IA. Vrai catalogue (data/), jamais de prix écrit ici.
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { chargerCatalogueDepuisDossier } from '../../catalogue/chargerFichiers.ts';
import { creerApiCatalogue } from '../../catalogue/catalogue.ts';
import { CORRESPONDANCES_COMPTOIR } from '../../catalogue/correspondancesComptoir.ts';
import { GOUTS_SUR_COMMANDE } from '../../catalogue/goutsSurCommande.ts';
import { lectureDepuisRayons } from '../../assistant/catalogue.ts';
import type { ContexteDuJour } from '../../assistant/consignes.ts';
import { lireCorpsControle, lireCorpsControleReglage } from '../../app/api/assistant/corps.ts';
import type { ContexteProposition } from '../../domaine/assistant.ts';
import type { JourFerme } from '../../domaine/calendrier.ts';
import { resoudreDepuisCatalogue } from '../../domaine/commande.ts';
import { DELAIS_PAR_DEFAUT, REGLEMENT_COMMANDE, TAILLES_INTERDITES } from '../../domaine/constantes.ts';
import { controlerDemande } from './assistant.ts';
import { reglagesEssai } from '../../assistant/essais/contexte.ts';

const AUJOURDHUI = '2026-12-12'; // samedi
const MARDI = '2026-12-15';
const VENDREDI = '2026-12-18';
const charge = chargerCatalogueDepuisDossier();
const api = creerApiCatalogue(charge.catalogue);
const lecture = lectureDepuisRayons(AUJOURDHUI, api.listerParCategorie(AUJOURDHUI), GOUTS_SUR_COMMANDE);
const FERMES: JourFerme[] = [{ id: 1, nature: 'hebdomadaire', jourSemaineIso: 2, libelle: 'mardi' }];
const contexte: ContexteProposition = {
  resoudre: resoudreDepuisCatalogue(api),
  joursFermes: FERMES,
  delais: DELAIS_PAR_DEFAUT,
  reglement: REGLEMENT_COMMANDE,
  correspondancesComptoir: CORRESPONDANCES_COMPTOIR,
  goutsSurCommande: GOUTS_SUR_COMMANDE,
  taillesInterdites: TAILLES_INTERDITES,
  aujourdhui: AUJOURDHUI,
  heure: '10:00',
};
const duJour: ContexteDuJour = {
  date: AUJOURDHUI, jourEnLettres: 'samedi', heure: '10:00', joursFermes: ['mardi'], ouverture: '06:00 – 20:00', tailles: REGLEMENT_COMMANDE.taillesGateau,
};
// Aucun fournisseur n'est passé à `controlerDemande` : il n'en reçoit pas, il ne peut pas en appeler un.
const chargerDependances = async () => ({ lecture, contexte, reglages: reglagesEssai(AUJOURDHUI), duJour });

/** Clé d'un produit du catalogue, cherchée par libellé et régime (jamais écrite en dur). */
function cle(libelle: string, regime: 'A' | 'B' | 'C'): string {
  for (const r of api.listerParCategorie(AUJOURDHUI)) {
    for (const p of r.produits) if (p.produit.produit === libelle && p.produit.regimePrix === regime && !p.produit.sousCategorie) return p.produit.id;
  }
  throw new Error(`${libelle} introuvable`);
}

function corps(extra: Record<string, unknown>, lignes: unknown[] = []) {
  const r = lireCorpsControle({
    controle: true,
    demandePrecedente: 42,
    proposition: { client: 'Sarah', telephone: null, dateRetrait: VENDREDI, dateDite: null, heureRetrait: '10:00', remarques: null, lignes, ...extra },
  });
  assert.equal(r.ok, true);
  if (!r.ok) throw new Error('corps de test invalide');
  return r.donnees;
}

const layer = (quantite: number | null) => ({
  type: 'catalogue', produitId: cle('Layer Cake', 'C'), demande: 'layer cake', quantite, gouts: ['Vanille'], formes: null, ecriture: null, note: null, decorations: [],
});

test('contrôle : même forme que la réponse de l’IA, demande rendue, proposition relue', async () => {
  const r = await controlerDemande({ corps: corps({}, [layer(20)]), maintenant: new Date('2026-12-12T10:00:00Z'), route: 'r', chargerDependances });
  assert.equal(r.type, 'reponse');
  if (r.type !== 'reponse') return;
  assert.equal(r.demandeId, 42);
  assert.equal(r.fiches.length, 1);
  assert.equal(r.fiches[0].type, 'brouillon');
  assert.equal(r.proposition?.client, 'Sarah');
  assert.equal(r.reglage, null);
  if (r.fiches[0].type === 'brouillon') {
    const f = r.fiches[0].fiche;
    assert.deepEqual(f.blocages, []);
    assert.equal(f.lignes[0].uniteQuantite, 'personnes', 'le mot de la quantité pour la corriger sur la fiche');
    assert.equal(f.lignes[0].quantite, 20);
  }
});

test('contrôle : un mardi → ERR_JOUR_FERME sur la fiche, avec son message habituel', async () => {
  const r = await controlerDemande({ corps: corps({ dateRetrait: MARDI }, [layer(20)]), maintenant: new Date(), route: 'r', chargerDependances });
  assert.equal(r.type, 'reponse');
  if (r.type === 'reponse' && r.fiches[0].type === 'brouillon') {
    const refus = r.fiches[0].fiche.blocages.find((b) => b.code === 'ERR_JOUR_FERME');
    assert.ok(refus, 'le refus apparaît sur la fiche');
    assert.match(refus.message, /Fermé le mardi/);
  }
});

test('contrôle : 12 parts de Layer Cake → ERR_QUANTITE_MIN sur la ligne, avec le minimum à proposer', async () => {
  const r = await controlerDemande({ corps: corps({}, [layer(12)]), maintenant: new Date(), route: 'r', chargerDependances });
  assert.equal(r.type, 'reponse');
  if (r.type === 'reponse' && r.fiches[0].type === 'brouillon') {
    const refus = r.fiches[0].fiche.lignes[0].blocages.find((b) => b.code === 'ERR_QUANTITE_MIN');
    assert.ok(refus);
    assert.equal(typeof refus.valeurProposee, 'number', '« Passer à N » : la valeur est dans le refus');
  }
});

test('contrôle : quantité vide = « à compléter », jamais un refus ; heure hors ouverture refusée', async () => {
  const vide = await controlerDemande({ corps: corps({}, [layer(null)]), maintenant: new Date(), route: 'r', chargerDependances });
  if (vide.type === 'reponse' && vide.fiches[0].type === 'brouillon') {
    assert.deepEqual(vide.fiches[0].fiche.lignes[0].blocages, []);
    assert.ok(vide.fiches[0].fiche.aCompleter.some((t) => t.startsWith('quantité')));
  }
  const tard = await controlerDemande({ corps: corps({ heureRetrait: '23:00' }, [layer(20)]), maintenant: new Date(), route: 'r', chargerDependances });
  if (tard.type === 'reponse' && tard.fiches[0].type === 'brouillon') {
    assert.ok(tard.fiches[0].fiche.blocages.some((b) => b.code === 'ERR_HEURE_HORS_OUVERTURE'));
  }
});

test('contrôle : clé de produit inconnue du catalogue → refus ERR_SAISIE_INVALIDE sur « proposition »', async () => {
  const inconnue = { ...layer(20), produitId: 'produit-invente' };
  const r = await controlerDemande({ corps: corps({}, [inconnue]), maintenant: new Date(), route: 'r', chargerDependances });
  assert.equal(r.type, 'refus');
  if (r.type === 'refus') {
    assert.equal(r.echec.code, 'ERR_SAISIE_INVALIDE');
    assert.equal(r.echec.champ, 'proposition');
  }
});

test('route : le mode contrôle passe APRÈS la garde du manager, sans réservation ni fournisseur', () => {
  const route = readFileSync(new URL('../../app/api/assistant/route.ts', import.meta.url), 'utf8');
  const post = route.slice(route.indexOf('export async function POST'), route.indexOf('export async function PATCH'));
  assert.ok(post.indexOf('refuserSiPasManager') < post.indexOf('estCorpsControle'), 'garde manager d’abord');
  const branche = post.slice(post.indexOf('estCorpsControle'), post.indexOf('configurationAssistant()'));
  for (const interdit of ['executerDemande', 'reserverDemande', 'creerFournisseur', 'journaliserEchec']) {
    assert.ok(!branche.includes(interdit), `${interdit} n’a rien à faire en mode contrôle`);
  }
});

test('contrôle d’un réglage : fiche « reglage » revérifiée sans IA, la proposition rendue, brouillon null', async () => {
  const prix = { genre: 'prix', produitId: cle('Layer Cake', 'C'), prixDicteCentimes: 700 };
  const lu = lireCorpsControleReglage({ controle: true, reglage: prix, demandePrecedente: 42 });
  assert.ok(lu.ok);
  if (!lu.ok) return;
  const r = await controlerDemande({ corps: lu.donnees, maintenant: new Date(), route: 'r', chargerDependances });
  assert.equal(r.type, 'reponse');
  if (r.type !== 'reponse') return;
  assert.equal(r.demandeId, 42);
  assert.deepEqual(r.fiches.map((f) => f.type), ['reglage']);
  assert.deepEqual(r.reglage, prix);
  assert.equal(r.proposition, null);
  const f = r.fiches[0];
  if (f.type === 'reglage') assert.ok(f.fiche.lignes.some((l) => l.libelle === 'Nouveau prix' && l.aConfirmer));
});

test('contrôle d’un réglage : clé inconnue du catalogue → ERR_SAISIE_INVALIDE sur « reglage »', async () => {
  const lu = lireCorpsControleReglage({ controle: true, reglage: { genre: 'prix', produitId: 'produit-invente', prixDicteCentimes: 700 }, demandePrecedente: 42 });
  assert.ok(lu.ok);
  if (!lu.ok) return;
  const r = await controlerDemande({ corps: lu.donnees, maintenant: new Date(), route: 'r', chargerDependances });
  assert.equal(r.type, 'refus');
  if (r.type === 'refus') {
    assert.equal(r.echec.code, 'ERR_SAISIE_INVALIDE');
    assert.equal(r.echec.champ, 'reglage');
  }
});
