// node --test src/assistant/essais/essais.test.ts
//
// Jeu d'essai de l'assistant du manager (12/12/2026). Pour chaque discussion
// inventée, un FAUX fournisseur dont le script est dérivé de ce qui est attendu
// (une recherche par ligne du tarif, puis l'outil de proposition). On prouve
// ainsi que le harnais, les règles du domaine et le catalogue réel donnent la
// réponse attendue QUAND L'IA RÉPOND JUSTE ; ce test ne juge pas l'IA (c'est le
// rôle de lancer.ts, payant et manuel). Jamais le réseau, jamais l'heure réelle.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { fauxFournisseur, type TourScripte } from '../fauxFournisseur.ts';
import { traiterDemande, type ReponseAssistant } from '../harnais.ts';
import type { LectureCatalogue } from '../catalogue.ts';
import { OUTIL_BROUILLON, OUTIL_CHERCHER, OUTIL_HORS_PORTEE, OUTIL_QUESTION } from '../outils.ts';
import { comparer } from './comparer.ts';
import { chargerEssais, dependancesEssai } from './contexte.ts';
import type { Essai, LigneAttendue } from './types.ts';

/** Libellé affiché d'un produit : libellé du tarif + sous-catégorie (« Bavarois 6P »), comme le formulaire. */
function cleDuLibelle(lecture: LectureCatalogue, libelle: string): string {
  const trouves = lecture.produits.filter((p) => [p.libelle, p.sousCategorie].filter((x) => x !== '').join(' ') === libelle);
  assert.equal(trouves.length, 1, `« ${libelle} » : exactement un produit du tarif attendu, ${trouves.length} trouvé(s)`);
  return trouves[0].cle;
}

function ligneProposee(l: LigneAttendue, lecture: LectureCatalogue): Record<string, unknown> {
  if (l.libre) {
    return {
      type: 'libre', libelle: l.libelle, quantite: l.quantite, gateau: null, unite: null, postes: null,
      prixDicteCentimes: null, gout: null, ecriture: null, note: null,
    };
  }
  return {
    type: 'catalogue', produitId: cleDuLibelle(lecture, l.libelle), demande: l.libelle, quantite: l.quantite,
    gouts: l.gouts ?? [], formes: null, ecriture: null, note: null, decorations: [],
  };
}

/** Le script d'une IA qui répond juste : elle cherche chaque ligne, puis propose. */
function scriptJuste(essai: Essai, lecture: LectureCatalogue): TourScripte[] {
  const a = essai.attendu;
  const lignes = a.lignes ?? [];
  const recherches = lignes.map((l) => ({ nom: OUTIL_CHERCHER, entree: { recherche: l.libelle } }));
  const tours: TourScripte[] = recherches.length > 0 ? [{ appels: recherches }] : [];

  if (a.genre === 'hors_portee') {
    assert.notEqual(a.motif, undefined, 'un essai hors portée nomme son motif');
    return [...tours, { appels: [{ nom: OUTIL_HORS_PORTEE, entree: { motif: a.motif } }] }];
  }
  if (a.genre === 'question') {
    assert.equal(a.question, 'variante', 'le jeu ne sait écrire que la question « variante »');
    assert.equal(lignes.length, 1);
    const question = { genre: 'variante', produit: cleDuLibelle(lecture, lignes[0].libelle), variante: a.variante, demande: essai.texte.slice(0, 100) };
    return [...tours, { appels: [{ nom: OUTIL_QUESTION, entree: { question } }] }];
  }
  const brouillon = {
    client: null,
    telephone: null,
    dateRetrait: a.dateRetrait ?? null,
    dateDite: null,
    heureRetrait: a.heureRetrait ?? null,
    remarques: null,
    lignes: lignes.map((l) => ligneProposee(l, lecture)),
  };
  return [...tours, { appels: [{ nom: OUTIL_BROUILLON, entree: brouillon }] }];
}

async function jouer(essai: Essai): Promise<ReponseAssistant> {
  const deps = dependancesEssai(essai);
  const fournisseur = fauxFournisseur(scriptJuste(essai, deps.lecture));
  return traiterDemande(
    { texte: essai.texte, images: [], consigne: essai.consigne ?? null, precedente: null, precedenteReglage: null },
    { ...deps, fournisseur },
  );
}

const essais = chargerEssais();

describe('Jeu d’essai — l’assistant donne la réponse attendue quand l’IA répond juste', () => {
  it('contient six discussions, chacune avec un nom distinct', () => {
    assert.equal(essais.length, 6);
    assert.equal(new Set(essais.map((e) => e.nom)).size, 6);
  });

  it('les discussions ne contiennent ni numéro de téléphone ni adresse e-mail', () => {
    for (const e of essais) {
      const t = `${e.texte} ${e.consigne ?? ''}`;
      assert.doesNotMatch(t, /\d[\d .\/-]{7,}\d/, `${e.nom} : un numéro ?`);
      assert.doesNotMatch(t, /@/, `${e.nom} : une adresse ?`);
    }
  });

  for (const essai of essais) {
    it(essai.nom, async () => {
      const reponse = await jouer(essai);
      assert.deepEqual(comparer(essai, reponse), []);
    });
  }
});

describe('Jeu d’essai — comparer', () => {
  const premier = essais[0];

  it('ne rend aucun écart pour une réponse conforme', async () => {
    assert.deepEqual(comparer(premier, await jouer(premier)), []);
  });

  it('rend un écart quand une quantité diffère', async () => {
    const reponse = await jouer(premier);
    const modifie: Essai = { ...premier, attendu: { ...premier.attendu, lignes: premier.attendu.lignes!.map((l, i) => (i === 0 ? { ...l, quantite: 31 } : l)) } };
    const ecarts = comparer(modifie, reponse);
    assert.equal(ecarts.length, 1);
    assert.match(ecarts[0].champ, /quantité/);
  });

  it('rend un écart quand un produit attendu manque ou est en trop', async () => {
    const reponse = await jouer(premier);
    const autre: Essai = { ...premier, attendu: { ...premier.attendu, lignes: [...premier.attendu.lignes!.slice(1), { libelle: 'Mini Croissant', quantite: 5 }] } };
    const champs = comparer(autre, reponse).map((e) => e.champ);
    assert.equal(champs.length, 2);
  });

  it('rend un écart quand un code de refus diffère', async () => {
    const reponse = await jouer(premier);
    const ecarts = comparer({ ...premier, attendu: { ...premier.attendu, blocages: ['ERR_JOUR_FERME'] } }, reponse);
    assert.deepEqual(ecarts.map((e) => e.champ), ['blocages']);
  });

  it('rend un écart quand la date diffère, et quand le genre diffère', async () => {
    const reponse = await jouer(premier);
    assert.deepEqual(comparer({ ...premier, attendu: { ...premier.attendu, dateRetrait: '2026-12-20' } }, reponse).map((e) => e.champ), ['dateRetrait']);
    assert.ok(comparer({ ...premier, attendu: { genre: 'question' } }, reponse).length > 0);
  });

  it('rend un écart pour une réponse en échec', async () => {
    const deps = dependancesEssai(premier);
    const reponse = await traiterDemande(
      { texte: premier.texte, images: [], consigne: null, precedente: null, precedenteReglage: null },
      { ...deps, fournisseur: fauxFournisseur([{ leve: true }]) },
    );
    assert.equal(comparer(premier, reponse).length, 1);
  });
});
