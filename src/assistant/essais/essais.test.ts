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
import { OUTIL_ACTION_PRODUIT, OUTIL_BROUILLON, OUTIL_CHERCHER, OUTIL_HORS_PORTEE, OUTIL_PRIX, OUTIL_PRODUIT, OUTIL_QUESTION, OUTIL_TAILLE } from '../outils.ts';
import { comparer } from './comparer.ts';
import { chargerEssais, dependancesEssai } from './contexte.ts';
import type { Essai, LigneAttendue, ReglageAttendu } from './types.ts';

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

/** L'appel d'outil d'une IA qui règle juste : la clé vient de la lecture du tarif, jamais écrite dans l'essai. */
function appelReglage(r: ReglageAttendu, lecture: LectureCatalogue): { nom: string; entree: Record<string, unknown> } {
  switch (r.genre) {
    case 'taille':
      return { nom: OUTIL_TAILLE, entree: { cle: cleDuLibelle(lecture, r.produit), fermer: r.fermer } };
    case 'prix':
      return { nom: OUTIL_PRIX, entree: { produitId: cleDuLibelle(lecture, r.produit), prixDicteCentimes: r.prixCentimes } };
    case 'action_produit':
      return {
        nom: OUTIL_ACTION_PRODUIT,
        entree: { produitId: cleDuLibelle(lecture, r.produit), action: r.action, nouveauNom: r.nouveauNom ?? null, parts: r.parts ?? null },
      };
    case 'produit':
      return {
        nom: OUTIL_PRODUIT,
        entree: {
          nom: r.nom,
          type: r.type ? { valeur: r.type, origine: 'dit' } : null,
          rayon: r.rayon ? { valeur: r.rayon, origine: 'dit' } : null,
          prixDicteCentimes: r.prixCentimes ?? null,
          tailles: (r.tailles ?? []).map((t) => ({ parts: t.parts, prixDicteCentimes: t.prixCentimes })),
          prixParPersonneDicteCentimes: r.prixParPersonneCentimes ?? null,
          minimum: r.minimum ?? null,
        },
      };
  }
}

/** Le script d'une IA qui répond juste : elle cherche chaque ligne, puis propose. */
function scriptJuste(essai: Essai, lecture: LectureCatalogue): TourScripte[] {
  const a = essai.attendu;
  const lignes = a.lignes ?? [];
  if (a.genre === 'reglage') {
    assert.notEqual(a.reglage, undefined, 'un essai de réglage nomme sa proposition');
    const r = a.reglage as ReglageAttendu;
    const recherche = r.genre === 'produit' ? [] : [{ appels: [{ nom: OUTIL_CHERCHER, entree: { recherche: r.produit } }] }];
    return [...recherche, { appels: [appelReglage(r, lecture)] }];
  }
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
  it('contient quatorze discussions (six commandes, huit réglages), chacune avec un nom distinct', () => {
    assert.equal(essais.length, 14);
    assert.equal(new Set(essais.map((e) => e.nom)).size, 14);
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

describe('Jeu d’essai — comparer un attendu de réglage', () => {
  const parNom = (debut: string): Essai => {
    const e = essais.find((x) => x.nom.startsWith(debut));
    assert.notEqual(e, undefined, `essai « ${debut} » introuvable`);
    return e as Essai;
  };
  const fermer = parNom('07 ');
  const ouvrir = parNom('08 ');
  const prix = parNom('09 ');
  const champs = (e: Essai, reponse: ReponseAssistant) => comparer(e, reponse).map((x) => x.champ);

  it('ne rend aucun écart pour un bon résultat (taille, prix, produit)', async () => {
    for (const e of [fermer, ouvrir, prix, parNom('10 '), parNom('11 ')]) assert.deepEqual(comparer(e, await jouer(e)), [], e.nom);
  });

  it('rend un écart quand la taille est fermée au lieu d’être ouverte, et l’inverse', async () => {
    const reponseOuvrir = await jouer(ouvrir);
    const attenduFermer = { ...ouvrir, attendu: { ...ouvrir.attendu, reglage: { genre: 'taille', produit: 'Fraisier 4P', fermer: true } } } as Essai;
    assert.deepEqual(champs(attenduFermer, reponseOuvrir), ['fermer']);
    const reponseFermer = await jouer(fermer);
    const attenduOuvrir = { ...fermer, attendu: { ...fermer.attendu, reglage: { genre: 'taille', produit: 'Fraisier 4P', fermer: false } } } as Essai;
    assert.deepEqual(champs(attenduOuvrir, reponseFermer), ['fermer']);
  });

  it('rend un écart quand la taille visée est une autre clé (autre taille du même gâteau)', async () => {
    const reponse = await jouer(ouvrir);
    const autre = { ...ouvrir, attendu: { ...ouvrir.attendu, reglage: { genre: 'taille', produit: 'Fraisier 6P', fermer: false } } } as Essai;
    assert.deepEqual(champs(autre, reponse), ['taille']);
  });

  it('rend un écart quand le genre de la proposition diffère (prix attendu, taille reçue)', async () => {
    const reponse = await jouer(ouvrir);
    const ecarts = champs({ ...ouvrir, attendu: { ...prix.attendu } }, reponse);
    assert.ok(ecarts.includes('genre'));
    assert.ok(ecarts.includes('proposition'));
  });

  it('rend un écart quand le genre de la réponse n’est pas un réglage (question, hors portée)', async () => {
    const horsPortee = parNom('12 ');
    assert.ok(comparer(fermer, await jouer(horsPortee)).length > 0);
    assert.ok(comparer(horsPortee, await jouer(fermer)).length > 0);
  });

  it('rend un écart quand le prix dicté, le produit ou le refus attendu diffère', async () => {
    const reponse = await jouer(prix);
    const unPrix = (centimes: number): Essai => ({ ...prix, attendu: { ...prix.attendu, reglage: { genre: 'prix', produit: 'Croissant', prixCentimes: centimes } } });
    assert.deepEqual(champs(unPrix(181), reponse), ['prix']);
    const autreProduit = { ...prix, attendu: { ...prix.attendu, reglage: { genre: 'prix', produit: 'Cougnou', prixCentimes: 180 } } } as Essai;
    assert.deepEqual(champs(autreProduit, reponse), ['produit']);
    assert.deepEqual(champs({ ...prix, attendu: { ...prix.attendu, blocages: ['ERR_PRIX_INVALIDE'] } }, reponse), ['blocages']);
  });

  it('rend un écart pour un réglage dont l’attendu manque, ou dont le refus n’était pas attendu', async () => {
    const reponse = await jouer(fermer);
    assert.deepEqual(champs({ ...fermer, attendu: { genre: 'reglage' } }, reponse), ['reglage']);
    assert.deepEqual(champs({ ...fermer, attendu: { ...fermer.attendu, blocages: [] } }, reponse), ['blocages']);
  });
});
