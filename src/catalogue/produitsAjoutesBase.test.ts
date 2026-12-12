// Produits ajoutés par le manager (src/catalogue/produitsAjoutesBase.ts), sur un
// faux dépôt en mémoire : création, doublons, changement de prix daté, retrait,
// compléments, renommage. Aucun prix écrit en dur dans le code : les montants
// sont des paramètres de test nommés (LOI 1).

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  creerProduitsAjoutes,
  type DepotProduitsAjoutes,
  type FicheBase,
  type GateauBase,
  type NouvelleFiche,
  type ProduitsAjoutesBase,
  type VersionPrixBase,
} from "./produitsAjoutesBase.ts";
import { RAYON_GATEAUX_COMPTOIR, RAYON_GATEAUX_SUR_COMMANDE } from "./produitsAjoutes.ts";
import { definirDestination } from "../lib/journal.ts";

definirDestination(() => {});

const AUJOURDHUI = "2026-11-30";
const DEMAIN = "2026-12-01";
const TAILLES = [4, 6, 8, 10, 15, 20, 25, 30];
const PAR = "Salma";
const RAYON_COMPTOIR_SIMPLE = "Viennoiserie";

const PRIX_6P = 2400;
const PRIX_8P = 3100;
const PRIX_4P = 1700;
const PRIX_10P = 4000;
const PRIX_PERSONNE = 450;
const PRIX_PERSONNE_BIS = 480;
const PRIX_PERSONNE_TER = 500;
const PRIX_PIECE = 190;
const PRIX_PIECE_BIS = 210;
const MINIMUM = 20;
const MINIMUM_BIS = 25;

interface Table {
  fiches: Map<string, FicheBase>;
  gateaux: Map<string, GateauBase>;
  commandees: Set<string>;
  /** Lignes que rend `rayons(jour)` : une par fiche du catalogue (catégorie, régime, unité, actif, prix en vigueur). */
  rayonsBrut: { categorie: string; regimePrix: "A" | "B" | "C"; unite: "piece" | "kg"; actif: boolean; prixEnVigueur: boolean }[];
  compteur: { version: number };
  /** En-tête des versions créées par le dépôt : source, versionCode, creePar. */
  meta: Map<number, { source: string; versionCode: string | null; creePar: string }>;
}

interface Journal {
  fermetures: { id: number; valideAu: string }[];
  insertionsVersion: string[];
  modificationsFutures: number[];
  fichesCreees: string[];
  reprises: number[];
}

/** Déclencheur PrixProduit_controler : deux versions d'une fiche ne se chevauchent jamais (bornes incluses). */
function sansChevauchement(f: FicheBase): void {
  const fin = (v: VersionPrixBase) => v.valideAu ?? "9999-12-31";
  for (const a of f.prix) {
    for (const b of f.prix) {
      if (a.id < b.id && a.valideDu <= fin(b) && b.valideDu <= fin(a)) throw new Error(`ERR_TARIF_CHEVAUCHEMENT ${f.cle}`);
    }
  }
}

/** Source d'une version importée (nom du fichier du tarif). */
const SOURCE_IMPORT = "catalogue_prix_2026-09.csv";

function version(id: number, prixCentimes: number, valideDu: string, minimum: number | null = null): VersionPrixBase {
  return {
    id,
    prixCentimes,
    basePrix: "piece",
    valideDu,
    valideAu: null,
    minimum,
    minimumParSymbole: null,
    maximum: null,
    tauxTvaEmporterPb: null,
    tauxTvaSurPlacePb: null,
    source: SOURCE_IMPORT,
  };
}

/** Catalogue de départ : un produit importé par rayon, dont « Favoris » et le rayon par personne. */
function tableDepart(): Table {
  const fiches = new Map<string, FicheBase>();
  const importee = (cle: string, categorie: string, id: number): void => {
    fiches.set(cle, { cle, nom: cle, categorie, sousCategorie: null, regimePrix: "A", unite: "piece", actif: true, ajoutePar: null, prix: [version(id, PRIX_PIECE, "2026-09-01")] });
  };
  importee("viennoiserie/croissant", RAYON_COMPTOIR_SIMPLE, 1);
  importee("favoris/croissant", "Favoris", 2);
  importee("gateaux-sur-commande/bavarois", RAYON_GATEAUX_SUR_COMMANDE, 3);
  importee("gateaux-et-tartes/fraisier/6p", RAYON_GATEAUX_COMPTOIR, 4);
  return {
    fiches,
    gateaux: new Map(),
    commandees: new Set(),
    rayonsBrut: [RAYON_COMPTOIR_SIMPLE, "Favoris", RAYON_GATEAUX_SUR_COMMANDE, RAYON_GATEAUX_COMPTOIR].map((categorie) => ({
      categorie,
      regimePrix: categorie === RAYON_GATEAUX_SUR_COMMANDE ? "C" : "A",
      unite: "piece",
      actif: true,
      prixEnVigueur: true,
    })),
    compteur: { version: 100 },
    meta: new Map(),
  };
}

function copie<T>(x: T): T {
  return structuredClone(x);
}

function fauxDepot(table: Table, options: { panneCreerGateau?: unknown; panneCreerFiche?: unknown } = {}): { depot: DepotProduitsAjoutes; j: Journal } {
  const j: Journal = { fermetures: [], insertionsVersion: [], modificationsFutures: [], fichesCreees: [], reprises: [] };
  const fiche = (cle: string): FicheBase => {
    const f = table.fiches.get(cle);
    if (!f) throw new Error(`fiche absente ${cle}`);
    return f;
  };
  const gateau = (cle: string): GateauBase => {
    const g = table.gateaux.get(cle);
    if (!g) throw new Error(`gâteau absent ${cle}`);
    return g;
  };
  /** Clés uniques de la base : même erreur que le vrai client. */
  const unique = (): never => {
    throw Object.assign(new Error("Unique constraint failed"), { code: "P2002" });
  };
  const comptoirPris = (comptoir: string): boolean => [...table.gateaux.values()].some((g) => g.tailles.some((t) => t.comptoir === comptoir));
  const depot: DepotProduitsAjoutes = {
    async rayons() {
      return table.rayonsBrut.map((r) => ({ ...r }));
    },
    async identitesDesFiches() {
      return [...table.fiches.values()].map((f) => ({ cle: f.cle, nom: f.nom, categorie: f.categorie, sousCategorie: f.sousCategorie, actif: f.actif }));
    },
    async lireFiches(cles) {
      return cles.flatMap((c) => (table.fiches.has(c) ? [copie(fiche(c))] : []));
    },
    async lireFichesAjoutees() {
      return [...table.fiches.values()].filter((f) => f.ajoutePar !== null).map(copie);
    },
    async lireGateaux() {
      return [...table.gateaux.values()].map(copie);
    },
    async lireGateau(cle) {
      const g = table.gateaux.get(cle);
      return g ? copie(g) : null;
    },
    async ficheCommandee(cles) {
      return cles.some((c) => table.commandees.has(c));
    },
    async creerFiche(n: NouvelleFiche) {
      if (options.panneCreerFiche) throw options.panneCreerFiche;
      if (table.fiches.has(n.cle)) unique();
      j.fichesCreees.push(n.cle);
      table.fiches.set(n.cle, {
        cle: n.cle,
        nom: n.nom,
        categorie: n.categorie,
        sousCategorie: n.sousCategorie,
        regimePrix: n.regimePrix,
        unite: "piece",
        actif: n.actif,
        ajoutePar: n.ajoutePar,
        prix: [
          {
            id: table.compteur.version + 1,
            prixCentimes: n.prixCentimes,
            basePrix: n.basePrix,
            valideDu: n.valideDu,
            valideAu: null,
            minimum: n.minimum,
            minimumParSymbole: null,
            maximum: null,
            tauxTvaEmporterPb: null,
            tauxTvaSurPlacePb: null,
            source: n.source,
          },
        ],
      });
      table.meta.set(++table.compteur.version, { source: n.source, versionCode: n.versionCode, creePar: n.creePar });
    },
    async creerGateau(g) {
      if (options.panneCreerGateau) throw options.panneCreerGateau;
      if (table.gateaux.has(g.cle) || g.tailles.some((t) => comptoirPris(t.comptoir))) unique();
      table.gateaux.set(g.cle, { cle: g.cle, nom: g.nom, actif: true, creePar: g.creePar, surCommande: g.surCommande, tailles: g.tailles.map((t) => ({ ...t, actif: true })) });
    },
    async ajouterTaille(cleGateau, parts, comptoir) {
      const g = gateau(cleGateau);
      if (g.tailles.some((t) => t.parts === parts) || comptoirPris(comptoir)) unique();
      g.tailles.push({ parts, comptoir, actif: true });
    },
    async lierSurCommande(cleGateau, cleFiche) {
      gateau(cleGateau).surCommande = cleFiche;
    },
    async changerEtatFiche(cle, actif) {
      fiche(cle).actif = actif;
    },
    async changerEtatGateau(cle, actif) {
      gateau(cle).actif = actif;
    },
    async changerEtatTaille(cleGateau, parts, actif) {
      const t = gateau(cleGateau).tailles.find((x) => x.parts === parts);
      if (t) t.actif = actif;
    },
    async renommerFiche(cle, nom) {
      fiche(cle).nom = nom;
    },
    async renommerGateau(cle, nom) {
      gateau(cle).nom = nom;
    },
    async fermerVersion(id, valideAu) {
      j.fermetures.push({ id, valideAu });
      for (const f of table.fiches.values()) for (const v of f.prix) if (v.id === id) v.valideAu = valideAu;
      for (const f of table.fiches.values()) sansChevauchement(f);
    },
    async reprendreVersionFuture(id, champs) {
      j.reprises.push(id);
      for (const f of table.fiches.values()) {
        for (const v of f.prix) {
          if (v.id !== id) continue;
          // Déclencheur : une version commencée ne change que par sa date de fin.
          if (v.valideDu <= AUJOURDHUI) throw new Error("ERR_TARIF_IMMUABLE");
          v.prixCentimes = champs.prixCentimes;
          if (champs.valideDu !== null) v.valideDu = champs.valideDu;
          v.source = champs.source;
          table.meta.set(id, { source: champs.source, versionCode: champs.versionCode, creePar: champs.creePar });
        }
        sansChevauchement(f);
      }
    },
    async modifierVersionFuture(id, champs) {
      j.modificationsFutures.push(id);
      for (const f of table.fiches.values()) for (const v of f.prix) if (v.id === id) Object.assign(v, champs);
    },
    async insererVersion(cle, v) {
      j.insertionsVersion.push(cle);
      if (fiche(cle).prix.some((x) => x.valideDu === v.valideDu)) unique();
      // Déclencheur : un prix au kilo pour un produit au kilo, et seulement lui (LOI 2).
      if ((v.basePrix === "kg") !== (fiche(cle).unite === "kg")) throw new Error("ERR_UNITE_INCOHERENTE");
      table.meta.set(table.compteur.version + 1, { source: v.source, versionCode: v.versionCode, creePar: v.creePar });
      fiche(cle).prix.push({
        id: ++table.compteur.version,
        prixCentimes: v.prixCentimes,
        basePrix: v.basePrix,
        valideDu: v.valideDu,
        // Comme le vrai dépôt : la fin reçue est écrite (absente = ouverte).
        valideAu: v.valideAu ?? null,
        minimum: v.minimum,
        minimumParSymbole: v.minimumParSymbole,
        maximum: v.maximum,
        tauxTvaEmporterPb: v.tauxTvaEmporterPb,
        tauxTvaSurPlacePb: v.tauxTvaSurPlacePb,
        source: v.source,
      });
      sansChevauchement(fiche(cle));
    },
    async transaction(travail) {
      // Tout ou rien : l'état d'avant est rétabli si le travail échoue.
      const avant = { fiches: copie(table.fiches), gateaux: copie(table.gateaux) };
      try {
        return await travail(depot);
      } catch (e) {
        table.fiches = avant.fiches;
        table.gateaux = avant.gateaux;
        throw e;
      }
    },
  };
  return { depot, j };
}

function service(table: Table = tableDepart(), options: Parameters<typeof fauxDepot>[1] = {}): { s: ProduitsAjoutesBase; table: Table; j: Journal } {
  const { depot, j } = fauxDepot(table, options);
  return { s: creerProduitsAjoutes(depot, { aujourdhui: () => AUJOURDHUI, taillesStandard: async () => TAILLES }), table, j };
}

const BRESILIENNE = {
  nom: "Brésilienne",
  tailles: [
    { parts: 6, prixCentimes: PRIX_6P },
    { parts: 8, prixCentimes: PRIX_8P },
  ],
  parPersonne: null,
};

test("ajouterGateau Brésilienne 6P/8P → 2 fiches régime A, 2 prix source « reglages » valides du jour, creePar, 1 gâteau, 2 tailles", async () => {
  const { s, table } = service();
  const r = await s.ajouterGateau(BRESILIENNE, PAR);
  assert.ok(r.ok);
  assert.equal(r.donnees.type, "gateau");
  assert.equal(r.donnees.cle, "bresilienne");
  assert.equal(r.donnees.ajoutePar, PAR);
  assert.deepEqual(r.donnees.prix.map((p) => [p.libelle, p.prixCentimes, p.base]), [["6P", PRIX_6P, "piece"], ["8P", PRIX_8P, "piece"]]);
  const fiches = [...table.fiches.values()].filter((f) => f.ajoutePar === PAR);
  assert.equal(fiches.length, 2);
  for (const f of fiches) {
    assert.equal(f.regimePrix, "A");
    assert.equal(f.categorie, RAYON_GATEAUX_COMPTOIR);
    assert.equal(f.prix.length, 1);
    assert.equal(f.prix[0].valideDu, AUJOURDHUI);
    assert.equal(f.prix[0].valideAu, null);
    const m = table.meta.get(f.prix[0].id);
    assert.deepEqual(m, { source: "reglages", versionCode: null, creePar: PAR });
  }
  assert.equal(table.gateaux.size, 1);
  assert.deepEqual([...table.gateaux.get("bresilienne")!.tailles.map((t) => t.parts)], [6, 8]);
  assert.equal(table.gateaux.get("bresilienne")!.surCommande, null);
});

test("ajouterGateau avec prix par personne → fiche régime C liée, base personne, minimum gardé", async () => {
  const { s, table } = service();
  // Sans taille fixe : un minimum avec des tailles fixes est refusé depuis l'essai réel du 30/11/2026 (D1).
  const r = await s.ajouterGateau({ nom: "Charlotte", tailles: [], parPersonne: { prixCentimes: PRIX_PERSONNE, minimum: MINIMUM } }, PAR);
  assert.ok(r.ok);
  const par = r.donnees.prix.find((p) => p.libelle === "Par personne");
  assert.ok(par);
  assert.equal(par.base, "personne");
  assert.equal(par.minimum, MINIMUM);
  assert.equal(table.fiches.get(par.cleCatalogue)!.regimePrix, "C");
  assert.equal(table.gateaux.get("charlotte")!.surCommande, par.cleCatalogue);
});

test("ajouter deux fois le même produit → le second : ERR_PRODUIT_DEJA_AU_TARIF, une seule fiche", async () => {
  const { s, table } = service();
  const un = await s.ajouterProduitSimple({ nom: "Brioche nature", rayon: RAYON_COMPTOIR_SIMPLE, prixCentimes: PRIX_PIECE, enGrille: false }, PAR);
  assert.ok(un.ok);
  const deux = await s.ajouterProduitSimple({ nom: "  BRIOCHE   nature ", rayon: RAYON_COMPTOIR_SIMPLE, prixCentimes: PRIX_PIECE_BIS, enGrille: false }, PAR);
  assert.ok(!deux.ok);
  assert.equal(deux.code, "ERR_PRODUIT_DEJA_AU_TARIF");
  assert.equal([...table.fiches.values()].filter((f) => f.ajoutePar !== null).length, 1);
});

test("ajouterProduitSimple : régime A, à la pièce, favori transmis ; rayon inconnu, « Favoris » et rayon par personne refusés", async () => {
  const { s, table } = service();
  const r = await s.ajouterProduitSimple({ nom: "Brioche nature", rayon: RAYON_COMPTOIR_SIMPLE, prixCentimes: PRIX_PIECE, enGrille: true }, PAR);
  assert.ok(r.ok);
  assert.equal(r.donnees.type, "simple");
  assert.equal(r.donnees.prix[0].libelle, "Pièce");
  assert.equal(table.fiches.get(r.donnees.cle)!.regimePrix, "A");
  for (const rayon of ["Rayon inventé", "Favoris", RAYON_GATEAUX_SUR_COMMANDE]) {
    const refus = await s.ajouterProduitSimple({ nom: "Autre chose", rayon, prixCentimes: PRIX_PIECE, enGrille: false }, PAR);
    assert.ok(!refus.ok, rayon);
  }
});

test("P2002 du dépôt → ERR_PRODUIT_DEJA_AU_TARIF (pas de texte technique)", async () => {
  const { s } = service(tableDepart(), { panneCreerFiche: Object.assign(new Error("Unique constraint failed on cleCatalogue"), { code: "P2002" }) });
  const r = await s.ajouterProduitSimple({ nom: "Brioche nature", rayon: RAYON_COMPTOIR_SIMPLE, prixCentimes: PRIX_PIECE, enGrille: false }, PAR);
  assert.ok(!r.ok);
  assert.equal(r.code, "ERR_PRODUIT_DEJA_AU_TARIF");
  assert.ok(!/Unique|P2002/.test(r.message));
});

test("autre panne du dépôt → échec typé, jamais le texte brut", async () => {
  const { s } = service(tableDepart(), { panneCreerFiche: new Error("connection refused 10.0.0.1") });
  const r = await s.ajouterProduitSimple({ nom: "Brioche nature", rayon: RAYON_COMPTOIR_SIMPLE, prixCentimes: PRIX_PIECE, enGrille: false }, PAR);
  assert.ok(!r.ok);
  assert.ok(!/10\.0\.0\.1/.test(r.message));
});

test("collision de clé de gâteau (autres tailles, même nom au slug près) → ERR_PRODUIT_DEJA_AU_TARIF, rien d'écrit", async () => {
  const { s, table } = service();
  assert.ok((await s.ajouterGateau(BRESILIENNE, PAR)).ok);
  const avant = table.fiches.size;
  const r = await s.ajouterGateau({ nom: "BRESILIENNE", tailles: [{ parts: 10, prixCentimes: PRIX_10P }], parPersonne: null }, PAR);
  assert.ok(!r.ok);
  assert.equal(r.code, "ERR_PRODUIT_DEJA_AU_TARIF");
  assert.equal(table.fiches.size, avant);
  assert.equal(table.gateaux.size, 1);
});

test("panne en cours de création d'un gâteau → rien d'écrit (une transaction)", async () => {
  const { s, table } = service(tableDepart(), { panneCreerGateau: new Error("coupure") });
  const avant = table.fiches.size;
  const r = await s.ajouterGateau(BRESILIENNE, PAR);
  assert.ok(!r.ok);
  assert.equal(table.fiches.size, avant);
  assert.equal(table.gateaux.size, 0);
});

test("changerPrixAjoute : version en cours fermée aujourd'hui, nouvelle demain ; deuxième changement le même jour → une seule version future, au dernier prix", async () => {
  const { s, table, j } = service();
  const cree = await s.ajouterProduitSimple({ nom: "Brioche nature", rayon: RAYON_COMPTOIR_SIMPLE, prixCentimes: PRIX_PIECE, enGrille: false }, PAR);
  assert.ok(cree.ok);
  const cle = cree.donnees.cle;

  const un = await s.changerPrixAjoute(cle, PRIX_PIECE_BIS, PAR);
  assert.ok(un.ok);
  const prix = table.fiches.get(cle)!.prix;
  assert.equal(prix.length, 2);
  assert.equal(prix[0].valideAu, AUJOURDHUI);
  assert.equal(prix[0].prixCentimes, PRIX_PIECE);
  assert.equal(prix[1].valideDu, DEMAIN);
  assert.equal(prix[1].valideAu, null);
  assert.deepEqual(table.meta.get(prix[1].id), { source: "reglages", versionCode: null, creePar: PAR });
  assert.equal(un.donnees.prix[0].prixCentimes, PRIX_PIECE);
  assert.equal(un.donnees.prix[0].prochainPrixCentimes, PRIX_PIECE_BIS);

  const deux = await s.changerPrixAjoute(cle, PRIX_PERSONNE_TER, PAR);
  assert.ok(deux.ok);
  const apres = table.fiches.get(cle)!.prix;
  assert.equal(apres.length, 2, "toujours une seule version future");
  assert.equal(apres[1].prixCentimes, PRIX_PERSONNE_TER);
  assert.equal(j.fermetures.length, 1);
  assert.equal(j.modificationsFutures.length, 1);
});

test("changerPrixAjoute au même prix que celui en cours → rien n'est écrit", async () => {
  const { s, table, j } = service();
  const cree = await s.ajouterProduitSimple({ nom: "Brioche nature", rayon: RAYON_COMPTOIR_SIMPLE, prixCentimes: PRIX_PIECE, enGrille: false }, PAR);
  assert.ok(cree.ok);
  const r = await s.changerPrixAjoute(cree.donnees.cle, PRIX_PIECE, PAR);
  assert.ok(r.ok);
  assert.equal(table.fiches.get(cree.donnees.cle)!.prix.length, 1);
  assert.deepEqual([j.fermetures.length, j.insertionsVersion.length, j.modificationsFutures.length], [0, 0, 0]);
});

test("changerPrixAjoute : revenir au prix en cours avec un changement déjà prévu → le prévu est ramené à ce prix", async () => {
  const { s, table } = service();
  const cree = await s.ajouterProduitSimple({ nom: "Brioche nature", rayon: RAYON_COMPTOIR_SIMPLE, prixCentimes: PRIX_PIECE, enGrille: false }, PAR);
  assert.ok(cree.ok);
  assert.ok((await s.changerPrixAjoute(cree.donnees.cle, PRIX_PIECE_BIS, PAR)).ok);
  const r = await s.changerPrixAjoute(cree.donnees.cle, PRIX_PIECE, PAR);
  assert.ok(r.ok);
  assert.equal(table.fiches.get(cree.donnees.cle)!.prix[1].prixCentimes, PRIX_PIECE);
});

test("changerPrixAjoute sur un produit importé → ERR_DROIT_INSUFFISANT, rien d'écrit", async () => {
  const { s, table, j } = service();
  const r = await s.changerPrixAjoute("viennoiserie/croissant", PRIX_PIECE_BIS, PAR);
  assert.ok(!r.ok);
  assert.equal(r.code, "ERR_DROIT_INSUFFISANT");
  assert.equal(table.fiches.get("viennoiserie/croissant")!.prix.length, 1);
  assert.equal(j.fermetures.length + j.insertionsVersion.length, 0);
});

test("changerPrixAjoute : prix invalide ou clé inconnue refusés", async () => {
  const { s } = service();
  const cree = await s.ajouterProduitSimple({ nom: "Brioche nature", rayon: RAYON_COMPTOIR_SIMPLE, prixCentimes: PRIX_PIECE, enGrille: false }, PAR);
  assert.ok(cree.ok);
  for (const prix of [0, -5, 1.5, Number.NaN]) {
    const r = await s.changerPrixAjoute(cree.donnees.cle, prix, PAR);
    assert.ok(!r.ok && r.code === "ERR_PRIX_INVALIDE", String(prix));
  }
  const inconnu = await s.changerPrixAjoute("rien/du-tout", PRIX_PIECE, PAR);
  assert.ok(!inconnu.ok && inconnu.code === "ERR_PRODUIT_INCONNU");
});

test("completerGateau avec prix par personne sur un gâteau qui en a déjà un → nouveau prix demain, minimum porté par la nouvelle version", async () => {
  const { s, table } = service();
  // Sans taille fixe : un minimum avec des tailles fixes est refusé depuis l'essai réel du 30/11/2026 (D1).
  const cree = await s.ajouterGateau({ nom: "Charlotte", tailles: [], parPersonne: { prixCentimes: PRIX_PERSONNE, minimum: MINIMUM } }, PAR);
  assert.ok(cree.ok);
  const cle = cree.donnees.prix.find((p) => p.libelle === "Par personne")!.cleCatalogue;
  const r = await s.completerGateau("charlotte", { parPersonne: { prixCentimes: PRIX_PERSONNE_BIS, minimum: MINIMUM_BIS } }, PAR);
  assert.ok(r.ok);
  const prix = table.fiches.get(cle)!.prix;
  assert.equal(prix.length, 2);
  assert.equal(prix[0].valideAu, AUJOURDHUI);
  assert.equal(prix[0].minimum, MINIMUM);
  assert.equal(prix[1].valideDu, DEMAIN);
  assert.equal(prix[1].prixCentimes, PRIX_PERSONNE_BIS);
  assert.equal(prix[1].minimum, MINIMUM_BIS);
  assert.equal(prix[1].basePrix, "personne");
});

test("changerPrixAjoute sur la fiche par personne garde le minimum de la version en cours", async () => {
  const { s, table } = service();
  const cree = await s.ajouterGateau({ nom: "Charlotte", tailles: [], parPersonne: { prixCentimes: PRIX_PERSONNE, minimum: MINIMUM } }, PAR);
  assert.ok(cree.ok);
  const cle = cree.donnees.prix[0].cleCatalogue;
  assert.ok((await s.changerPrixAjoute(cle, PRIX_PERSONNE_BIS, PAR)).ok);
  const prix = table.fiches.get(cle)!.prix;
  assert.equal(prix[1].minimum, MINIMUM);
  assert.equal(prix[1].basePrix, "personne");
});

test("basculerProduitAjoute(false) → fiches et gâteau inactifs, rien de supprimé ; (true) → remis", async () => {
  const { s, table } = service();
  assert.ok((await s.ajouterGateau(BRESILIENNE, PAR)).ok);
  const taillesAvant = table.fiches.size;
  const retire = await s.basculerProduitAjoute("bresilienne", "gateau", false);
  assert.ok(retire.ok);
  assert.equal(retire.donnees.actif, false);
  assert.equal(table.gateaux.get("bresilienne")!.actif, false);
  assert.ok([...table.fiches.values()].filter((f) => f.ajoutePar !== null).every((f) => !f.actif));
  assert.equal(table.fiches.size, taillesAvant);
  const remis = await s.basculerProduitAjoute("bresilienne", "gateau", true);
  assert.ok(remis.ok);
  assert.ok([...table.fiches.values()].filter((f) => f.ajoutePar !== null).every((f) => f.actif));
});

test("remettre un gâteau ne remet pas une taille retirée à part", async () => {
  const { s, table } = service();
  assert.ok((await s.ajouterGateau(BRESILIENNE, PAR)).ok);
  assert.ok((await s.basculerTaille("bresilienne", 8, false)).ok);
  assert.ok((await s.basculerProduitAjoute("bresilienne", "gateau", false)).ok);
  assert.ok((await s.basculerProduitAjoute("bresilienne", "gateau", true)).ok);
  const g = table.gateaux.get("bresilienne")!;
  assert.equal(table.fiches.get(g.tailles.find((t) => t.parts === 6)!.comptoir)!.actif, true);
  assert.equal(table.fiches.get(g.tailles.find((t) => t.parts === 8)!.comptoir)!.actif, false);
});

test("basculerProduitAjoute sur un produit simple, et refus pour un produit importé", async () => {
  const { s, table } = service();
  const cree = await s.ajouterProduitSimple({ nom: "Brioche nature", rayon: RAYON_COMPTOIR_SIMPLE, prixCentimes: PRIX_PIECE, enGrille: false }, PAR);
  assert.ok(cree.ok);
  const r = await s.basculerProduitAjoute(cree.donnees.cle, "simple", false);
  assert.ok(r.ok && !r.donnees.actif);
  assert.equal(table.fiches.get(cree.donnees.cle)!.actif, false);
  const importe = await s.basculerProduitAjoute("viennoiserie/croissant", "simple", false);
  assert.ok(!importe.ok && importe.code === "ERR_DROIT_INSUFFISANT");
  assert.equal(table.fiches.get("viennoiserie/croissant")!.actif, true);
});

test("completerGateau : ajoute 4P ; ajoute un prix par personne → fiche régime C créée et liée", async () => {
  const { s, table } = service();
  assert.ok((await s.ajouterGateau(BRESILIENNE, PAR)).ok);
  const quatre = await s.completerGateau("bresilienne", { taille: { parts: 4, prixCentimes: PRIX_4P } }, PAR);
  assert.ok(quatre.ok);
  assert.deepEqual(quatre.donnees.prix.map((p) => p.libelle), ["4P", "6P", "8P"]);
  const g = table.gateaux.get("bresilienne")!;
  assert.deepEqual(g.tailles.map((t) => t.parts).sort(), [4, 6, 8]);
  const fiche4 = table.fiches.get(g.tailles.find((t) => t.parts === 4)!.comptoir)!;
  assert.equal(fiche4.ajoutePar, PAR);
  assert.equal(fiche4.prix[0].valideDu, AUJOURDHUI);

  const par = await s.completerGateau("bresilienne", { parPersonne: { prixCentimes: PRIX_PERSONNE, minimum: null } }, PAR);
  assert.ok(par.ok);
  const lie = table.gateaux.get("bresilienne")!.surCommande;
  assert.ok(lie);
  assert.equal(table.fiches.get(lie)!.regimePrix, "C");
  assert.equal(table.fiches.get(lie)!.categorie, RAYON_GATEAUX_SUR_COMMANDE);
});

test("completerGateau : taille déjà présente, non standard ou vide → refus", async () => {
  const { s } = service();
  assert.ok((await s.ajouterGateau(BRESILIENNE, PAR)).ok);
  const double = await s.completerGateau("bresilienne", { taille: { parts: 6, prixCentimes: PRIX_6P } }, PAR);
  assert.ok(!double.ok && double.code === "ERR_TAILLE_EN_DOUBLE");
  const bizarre = await s.completerGateau("bresilienne", { taille: { parts: 7, prixCentimes: PRIX_6P } }, PAR);
  assert.ok(!bizarre.ok && bizarre.code === "ERR_TAILLE_AJOUT_NON_STANDARD");
  const vide = await s.completerGateau("bresilienne", {}, PAR);
  assert.ok(!vide.ok);
});

test("completerGateau avec un prix par personne sur un gâteau qui a une taille active au-dessus de 8 → ERR_TAILLE_FIXE_TROP_GRANDE", async () => {
  const { s, table } = service();
  assert.ok((await s.ajouterGateau({ nom: "Grand gâteau", tailles: [{ parts: 10, prixCentimes: PRIX_10P }], parPersonne: null }, PAR)).ok);
  const r = await s.completerGateau("grand-gateau", { parPersonne: { prixCentimes: PRIX_PERSONNE, minimum: null } }, PAR);
  assert.ok(!r.ok);
  assert.equal(r.code, "ERR_TAILLE_FIXE_TROP_GRANDE");
  assert.equal(table.gateaux.get("grand-gateau")!.surCommande, null);
});

test("completerGateau : une taille au-dessus de 8 sur un gâteau qui a un prix par personne → ERR_TAILLE_FIXE_TROP_GRANDE", async () => {
  const { s } = service();
  assert.ok((await s.ajouterGateau({ nom: "Charlotte", tailles: [{ parts: 6, prixCentimes: PRIX_6P }], parPersonne: { prixCentimes: PRIX_PERSONNE, minimum: null } }, PAR)).ok);
  const r = await s.completerGateau("charlotte", { taille: { parts: 10, prixCentimes: PRIX_10P } }, PAR);
  assert.ok(!r.ok && r.code === "ERR_TAILLE_FIXE_TROP_GRANDE");
});

test("basculerTaille : retirer une taille puis la remettre ; la dernière taille d'un gâteau sans prix par personne → ERR_DERNIERE_TAILLE", async () => {
  const { s, table } = service();
  assert.ok((await s.ajouterGateau(BRESILIENNE, PAR)).ok);
  const retiree = await s.basculerTaille("bresilienne", 6, false);
  assert.ok(retiree.ok);
  assert.equal(retiree.donnees.prix.find((p) => p.libelle === "6P")!.actif, false);
  const derniere = await s.basculerTaille("bresilienne", 8, false);
  assert.ok(!derniere.ok);
  assert.equal(derniere.code, "ERR_DERNIERE_TAILLE");
  assert.equal(table.gateaux.get("bresilienne")!.tailles.find((t) => t.parts === 8)!.actif, true);
  assert.ok((await s.basculerTaille("bresilienne", 6, true)).ok);
  assert.ok((await s.basculerTaille("bresilienne", 8, false)).ok, "6P est de nouveau active : 8P peut partir");
  const inconnue = await s.basculerTaille("bresilienne", 30, false);
  assert.ok(!inconnue.ok);
});

test("basculerTaille : avec un prix par personne, la dernière taille peut être retirée", async () => {
  const { s } = service();
  assert.ok((await s.ajouterGateau({ nom: "Charlotte", tailles: [{ parts: 6, prixCentimes: PRIX_6P }], parPersonne: { prixCentimes: PRIX_PERSONNE, minimum: null } }, PAR)).ok);
  assert.ok((await s.basculerTaille("charlotte", 6, false)).ok);
});

test("renommer un produit déjà commandé → refusé ; la clé ne change jamais quand on renomme", async () => {
  const { s, table } = service();
  const simple = await s.ajouterProduitSimple({ nom: "Brioche nature", rayon: RAYON_COMPTOIR_SIMPLE, prixCentimes: PRIX_PIECE, enGrille: false }, PAR);
  assert.ok(simple.ok);
  table.commandees.add(simple.donnees.cle);
  const refus = await s.renommerProduitAjoute(simple.donnees.cle, "simple", "Brioche au sucre");
  assert.ok(!refus.ok);
  assert.equal(refus.code, "ERR_PRODUIT_DEJA_COMMANDE");
  assert.match(refus.message, /a déjà été commandé : retirez-le et ajoutez le bon produit/);
  assert.equal(table.fiches.get(simple.donnees.cle)!.nom, "Brioche nature");

  assert.ok((await s.ajouterGateau(BRESILIENNE, PAR)).ok);
  const ok = await s.renommerProduitAjoute("bresilienne", "gateau", "Brésilienne  maison");
  assert.ok(ok.ok);
  assert.equal(ok.donnees.cle, "bresilienne");
  assert.equal(ok.donnees.nom, "Brésilienne maison");
  for (const t of table.gateaux.get("bresilienne")!.tailles) assert.equal(table.fiches.get(t.comptoir)!.nom, "Brésilienne maison");
  assert.ok([...table.fiches.keys()].includes("gateaux-et-tartes/bresilienne/6p"), "les clés ne bougent pas");

  const gateauCommande = service();
  assert.ok((await gateauCommande.s.ajouterGateau(BRESILIENNE, PAR)).ok);
  gateauCommande.table.commandees.add("gateaux-et-tartes/bresilienne/8p");
  const r = await gateauCommande.s.renommerProduitAjoute("bresilienne", "gateau", "Autre nom");
  assert.ok(!r.ok && r.code === "ERR_PRODUIT_DEJA_COMMANDE");
});

test("renommer vers un nom déjà pris, ou vide → refusé", async () => {
  const { s } = service();
  const a = await s.ajouterProduitSimple({ nom: "Brioche nature", rayon: RAYON_COMPTOIR_SIMPLE, prixCentimes: PRIX_PIECE, enGrille: false }, PAR);
  const b = await s.ajouterProduitSimple({ nom: "Brioche sucre", rayon: RAYON_COMPTOIR_SIMPLE, prixCentimes: PRIX_PIECE, enGrille: false }, PAR);
  assert.ok(a.ok && b.ok);
  const pris = await s.renommerProduitAjoute(b.donnees.cle, "simple", "brioche NATURE");
  assert.ok(!pris.ok && pris.code === "ERR_PRODUIT_DEJA_AU_TARIF");
  const vide = await s.renommerProduitAjoute(b.donnees.cle, "simple", "   ");
  assert.ok(!vide.ok);
  const memeNomAutreCasse = await s.renommerProduitAjoute(b.donnees.cle, "simple", "Brioche SUCRE");
  assert.ok(memeNomAutreCasse.ok);
});

test("lireGateauxAjoutes rend aussi les retirés, actif: false", async () => {
  const { s } = service();
  assert.ok((await s.ajouterGateau(BRESILIENNE, PAR)).ok);
  assert.ok((await s.ajouterGateau({ nom: "Charlotte", tailles: [{ parts: 6, prixCentimes: PRIX_6P }], parPersonne: null }, PAR)).ok);
  assert.ok((await s.basculerProduitAjoute("charlotte", "gateau", false)).ok);
  const r = await s.lireGateauxAjoutes();
  assert.ok(r.ok);
  assert.deepEqual(r.donnees.map((g) => [g.cle, g.actif]), [["bresilienne", true], ["charlotte", false]]);
  assert.deepEqual(r.donnees[0].tailles.map((t) => t.parts), [6, 8]);
  assert.equal(r.donnees[0].surCommande, null);
});

test("listerProduitsAjoutes : simples et gâteaux, sans les produits importés, avec le prochain prix", async () => {
  const { s } = service();
  const simple = await s.ajouterProduitSimple({ nom: "Brioche nature", rayon: RAYON_COMPTOIR_SIMPLE, prixCentimes: PRIX_PIECE, enGrille: false }, PAR);
  assert.ok(simple.ok);
  assert.ok((await s.ajouterGateau(BRESILIENNE, PAR)).ok);
  assert.ok((await s.changerPrixAjoute(simple.donnees.cle, PRIX_PIECE_BIS, PAR)).ok);
  const r = await s.listerProduitsAjoutes();
  assert.ok(r.ok);
  assert.deepEqual(r.donnees.map((p) => [p.type, p.cle]), [["simple", simple.donnees.cle], ["gateau", "bresilienne"]]);
  assert.equal(r.donnees[0].prix[0].prochainPrixCentimes, PRIX_PIECE_BIS);
  assert.equal(r.donnees[1].prix[0].prochainPrixCentimes, null);
  assert.equal(r.donnees[1].rayon, RAYON_GATEAUX_COMPTOIR);
  // Champ structuré `parts` : la taille des lignes « 6P » / « 8P », null pour une pièce.
  assert.equal(r.donnees[0].prix[0].parts, null);
  assert.deepEqual(r.donnees[1].prix.map((l) => l.parts), [6, 8]);
});

test("contexteAjout : rayons sans « Favoris » ni rayon par personne ; doublon actif / archive / libre ; tailles du réglage", async () => {
  const { s, table } = service();
  assert.ok((await s.ajouterGateau(BRESILIENNE, PAR)).ok);
  assert.ok((await s.basculerProduitAjoute("bresilienne", "gateau", false)).ok);
  const r = await s.contexteAjout();
  assert.ok(r.ok);
  const c = r.donnees;
  assert.deepEqual([...c.rayons].sort(), [RAYON_COMPTOIR_SIMPLE, RAYON_GATEAUX_COMPTOIR].sort());
  assert.deepEqual(c.taillesStandard, TAILLES);
  assert.equal(c.rayonGateauxComptoir, RAYON_GATEAUX_COMPTOIR);
  assert.equal(c.rayonGateauxSurCommande, RAYON_GATEAUX_SUR_COMMANDE);
  assert.equal(c.doublon(RAYON_COMPTOIR_SIMPLE, "CROISSANT", null), "actif");
  assert.equal(c.doublon(RAYON_GATEAUX_COMPTOIR, "Fraisier", "6P"), "actif");
  assert.equal(c.doublon(RAYON_GATEAUX_COMPTOIR, "Fraisier", "8P"), null);
  assert.equal(c.doublon(RAYON_GATEAUX_COMPTOIR, "brésilienne", "6P"), "archive");
  assert.equal(c.doublon(RAYON_GATEAUX_SUR_COMMANDE, "Bavarois", null), "actif");
  assert.equal(c.doublon(RAYON_COMPTOIR_SIMPLE, "Inconnu", null), null);
  assert.equal(c.nomUtilisable("Éclair"), true);
  assert.equal(c.nomUtilisable("  ?! "), false);
  assert.ok(table.fiches.size > 0);
});

test("un produit importé n'est jamais modifié par les écritures sur un autre produit", async () => {
  const { s, table } = service();
  const avant = JSON.stringify([...table.fiches.values()].filter((f) => f.ajoutePar === null));
  assert.ok((await s.ajouterGateau(BRESILIENNE, PAR)).ok);
  assert.ok((await s.completerGateau("bresilienne", { taille: { parts: 4, prixCentimes: PRIX_4P } }, PAR)).ok);
  assert.ok((await s.basculerProduitAjoute("bresilienne", "gateau", false)).ok);
  assert.equal(JSON.stringify([...table.fiches.values()].filter((f) => f.ajoutePar === null)), avant);
});

test("prénom du manager obligatoire pour une écriture", async () => {
  const { s, table } = service();
  const r = await s.ajouterGateau(BRESILIENNE, "  ");
  assert.ok(!r.ok);
  assert.equal(r.code, "ERR_CHAMP_OBLIGATOIRE");
  assert.equal(table.gateaux.size, 0);
});

test("basculerTaille : remettre une taille au-dessus de 8 à côté d'un prix par personne → ERR_TAILLE_FIXE_TROP_GRANDE", async () => {
  const { s, table } = service();
  assert.ok((await s.ajouterGateau({ nom: "Grand gâteau", tailles: [{ parts: 6, prixCentimes: PRIX_6P }, { parts: 10, prixCentimes: PRIX_10P }], parPersonne: null }, PAR)).ok);
  assert.ok((await s.basculerTaille("grand-gateau", 10, false)).ok);
  assert.ok((await s.completerGateau("grand-gateau", { parPersonne: { prixCentimes: PRIX_PERSONNE, minimum: null } }, PAR)).ok);
  const r = await s.basculerTaille("grand-gateau", 10, true);
  assert.ok(!r.ok);
  assert.equal(r.code, "ERR_TAILLE_FIXE_TROP_GRANDE");
  assert.equal(table.gateaux.get("grand-gateau")!.tailles.find((t) => t.parts === 10)!.actif, false);
  const petite = await s.basculerTaille("grand-gateau", 6, true);
  assert.ok(petite.ok, "une taille jusqu'à 8 parts reste remettable");
});

test("contexteAjout : seuls les rayons du comptoir (régime A, à la pièce, actifs, au tarif) sont offerts ; « Sur commande » refusé, rien d'écrit", async () => {
  const table = tableDepart();
  const ligne = (categorie: string, regimePrix: "A" | "B" | "C", unite: "piece" | "kg", actif = true, prixEnVigueur = true) => ({ categorie, regimePrix, unite, actif, prixEnVigueur });
  table.rayonsBrut = [
    ligne("Sur commande", "B", "piece"),
    ligne("Gâteaux sur mesure", "C", "piece"),
    ligne("Oriental au poids", "A", "kg"),
    ligne("Rayon archivé", "A", "piece", false),
    ligne("Rayon sans tarif du jour", "A", "piece", true, false),
    ligne("Favoris", "A", "piece"),
    ligne(RAYON_COMPTOIR_SIMPLE, "A", "piece"),
    ligne(RAYON_COMPTOIR_SIMPLE, "A", "piece"),
  ];
  const { s } = service(table);
  const c = await s.contexteAjout();
  assert.ok(c.ok);
  assert.deepEqual([...c.donnees.rayons], [RAYON_COMPTOIR_SIMPLE]);
  const avant = table.fiches.size;
  const r = await s.ajouterProduitSimple({ nom: "Mini quiche maison", rayon: "Sur commande", prixCentimes: PRIX_PIECE, enGrille: false }, PAR);
  assert.ok(!r.ok);
  assert.equal(r.code, "ERR_CHAMP_OBLIGATOIRE");
  assert.equal(r.champ, "rayon");
  assert.equal(table.fiches.size, avant);
});

// ------------------------------------------------------------ Revue finale : garde-fous

/** Service dont les tailles standard sont lues par `lire` ; `pendantTransaction` dit si une transaction était ouverte à la lecture. */
function serviceTailles(lire: () => Promise<readonly number[]>): { s: ProduitsAjoutesBase; table: Table; lecturesPendantTransaction: () => number } {
  const table = tableDepart();
  const { depot } = fauxDepot(table);
  let ouverte = false;
  let pendant = 0;
  const transaction = depot.transaction.bind(depot);
  depot.transaction = async (travail) => {
    ouverte = true;
    try {
      return await transaction(travail);
    } finally {
      ouverte = false;
    }
  };
  const s = creerProduitsAjoutes(depot, {
    aujourdhui: () => AUJOURDHUI,
    taillesStandard: async () => {
      if (ouverte) pendant++;
      return lire();
    },
  });
  return { s, table, lecturesPendantTransaction: () => pendant };
}

test("tailles standard lues AVANT la transaction (jamais une 2e connexion pendant qu'elle est ouverte)", async () => {
  const { s, lecturesPendantTransaction } = serviceTailles(async () => TAILLES);
  assert.ok((await s.ajouterGateau(BRESILIENNE, PAR)).ok);
  assert.ok((await s.completerGateau("bresilienne", { taille: { parts: 4, prixCentimes: PRIX_4P } }, PAR)).ok);
  assert.ok((await s.ajouterProduitSimple({ nom: "Brioche nature", rayon: RAYON_COMPTOIR_SIMPLE, prixCentimes: PRIX_PIECE, enGrille: false }, PAR)).ok);
  assert.equal(lecturesPendantTransaction(), 0);
});

test("lecture des tailles standard en échec → écriture refusée (échec typé, pas de tailles par défaut), rien d'écrit", async () => {
  const { s, table } = serviceTailles(async () => {
    throw new Error("pool timeout 10.0.0.1");
  });
  const avant = { fiches: table.fiches.size, gateaux: table.gateaux.size };
  const g = await s.ajouterGateau(BRESILIENNE, PAR);
  assert.ok(!g.ok);
  assert.ok(!/10\.0\.0\.1|pool/.test(g.message));
  const p = await s.ajouterProduitSimple({ nom: "Brioche nature", rayon: RAYON_COMPTOIR_SIMPLE, prixCentimes: PRIX_PIECE, enGrille: false }, PAR);
  assert.ok(!p.ok);
  assert.deepEqual({ fiches: table.fiches.size, gateaux: table.gateaux.size }, avant);
});

test("lecture des tailles en échec → completerGateau refusé, rien d'écrit", async () => {
  let enPanne = false;
  const { s, table } = serviceTailles(async () => {
    if (enPanne) throw new Error("coupure");
    return TAILLES;
  });
  assert.ok((await s.ajouterGateau(BRESILIENNE, PAR)).ok);
  enPanne = true;
  const avant = table.fiches.size;
  const r = await s.completerGateau("bresilienne", { taille: { parts: 4, prixCentimes: PRIX_4P } }, PAR);
  assert.ok(!r.ok);
  assert.equal(table.fiches.size, avant);
  assert.equal(table.gateaux.get("bresilienne")!.tailles.length, 2);
});

/** Plus grand entier d'une colonne INTEGER de la base (limite de stockage, pas un prix du métier). */
const AU_DELA_DE_LA_COLONNE = 2 ** 31;

test("prix au-delà de la colonne de la base → ERR_PRIX_INVALIDE à l'ajout, au changement de prix et au complément", async () => {
  const { s, table } = service();
  const simple = await s.ajouterProduitSimple({ nom: "Brioche nature", rayon: RAYON_COMPTOIR_SIMPLE, prixCentimes: AU_DELA_DE_LA_COLONNE, enGrille: false }, PAR);
  assert.ok(!simple.ok);
  assert.equal(simple.code, "ERR_PRIX_INVALIDE");
  const cree = await s.ajouterProduitSimple({ nom: "Brioche nature", rayon: RAYON_COMPTOIR_SIMPLE, prixCentimes: PRIX_PIECE, enGrille: false }, PAR);
  assert.ok(cree.ok);
  const prix = await s.changerPrixAjoute(cree.donnees.cle, AU_DELA_DE_LA_COLONNE, PAR);
  assert.ok(!prix.ok);
  assert.equal(prix.code, "ERR_PRIX_INVALIDE");
  assert.equal(table.fiches.get(cree.donnees.cle)!.prix.length, 1);
  assert.ok((await s.ajouterGateau(BRESILIENNE, PAR)).ok);
  const taille = await s.completerGateau("bresilienne", { taille: { parts: 4, prixCentimes: AU_DELA_DE_LA_COLONNE } }, PAR);
  assert.ok(!taille.ok);
  assert.equal(taille.code, "ERR_PRIX_INVALIDE");
  const parPersonne = await s.completerGateau("bresilienne", { parPersonne: { prixCentimes: AU_DELA_DE_LA_COLONNE, minimum: null } }, PAR);
  assert.ok(!parPersonne.ok);
  assert.equal(parPersonne.code, "ERR_PRIX_INVALIDE");
  assert.equal(table.gateaux.get("bresilienne")!.surCommande, null);
});

test("nom de plus de 60 caractères → ERR_NOM_TROP_LONG à l'ajout et au renommage, rien d'écrit", async () => {
  const { s, table } = service();
  const long = "Brioche " + "x".repeat(60);
  const simple = await s.ajouterProduitSimple({ nom: long, rayon: RAYON_COMPTOIR_SIMPLE, prixCentimes: PRIX_PIECE, enGrille: false }, PAR);
  assert.ok(!simple.ok);
  assert.equal(simple.code, "ERR_NOM_TROP_LONG");
  assert.equal(simple.champ, "nom");
  const gateau = await s.ajouterGateau({ ...BRESILIENNE, nom: long }, PAR);
  assert.ok(!gateau.ok);
  assert.equal(gateau.code, "ERR_NOM_TROP_LONG");
  const b = await s.ajouterProduitSimple({ nom: "Brioche nature", rayon: RAYON_COMPTOIR_SIMPLE, prixCentimes: PRIX_PIECE, enGrille: false }, PAR);
  assert.ok(b.ok);
  assert.ok((await s.ajouterGateau(BRESILIENNE, PAR)).ok);
  for (const [cle, type] of [[b.donnees.cle, "simple"], ["bresilienne", "gateau"]] as const) {
    const r = await s.renommerProduitAjoute(cle, type, long);
    assert.ok(!r.ok, type);
    assert.equal(r.code, "ERR_NOM_TROP_LONG", type);
  }
  assert.equal(table.fiches.get(b.donnees.cle)!.nom, "Brioche nature");
  assert.equal(table.gateaux.get("bresilienne")!.nom, "Brésilienne");
  // 60 caractères tout juste, espaces de bord retirés : accepté.
  const juste = "B".repeat(60);
  assert.ok((await s.renommerProduitAjoute(b.donnees.cle, "simple", `  ${juste}  `)).ok);
});

test("fiche lue sans la propriété ajoutePar → traitée comme importée : ERR_DROIT_INSUFFISANT, rien d'écrit", async () => {
  const table = tableDepart();
  const f = table.fiches.get("viennoiserie/croissant")!;
  delete (f as Partial<FicheBase>).ajoutePar;
  const { s, j } = service(table);
  const r = await s.changerPrixAjoute("viennoiserie/croissant", PRIX_PIECE_BIS, PAR);
  assert.ok(!r.ok);
  assert.equal(r.code, "ERR_DROIT_INSUFFISANT");
  assert.equal(j.insertionsVersion.length, 0);
});

// ------------------------------------------------------------ Essai réel (30/11/2026) — D1 : minimum + tailles fixes

const MINIMUM_ESSAI = 10;

test("D1 chemin 1 : ajouterGateau avec tailles fixes ET minimum → ERR_MINIMUM_AVEC_TAILLES_FIXES, rien d'écrit", async () => {
  const { s, table } = service();
  const avant = table.fiches.size;
  const r = await s.ajouterGateau({ nom: "Royal chocolat", tailles: BRESILIENNE.tailles, parPersonne: { prixCentimes: PRIX_PERSONNE_TER, minimum: MINIMUM_ESSAI } }, PAR);
  assert.ok(!r.ok);
  assert.equal(r.code, "ERR_MINIMUM_AVEC_TAILLES_FIXES");
  assert.equal(r.champ, "minimum");
  assert.equal(r.valeurProposee, null);
  assert.equal(table.fiches.size, avant);
  assert.equal(table.gateaux.size, 0);
  // Même gâteau sans minimum (« Opéra ») : accepté.
  assert.ok((await s.ajouterGateau({ nom: "Opéra", tailles: BRESILIENNE.tailles, parPersonne: { prixCentimes: PRIX_PERSONNE_TER, minimum: null } }, PAR)).ok);
});

test("D1 chemin 2 : prix par personne AVEC minimum sur un gâteau à tailles fixes (même retirée) → refus, rien d'écrit ; sans minimum : accepté", async () => {
  const { s, table } = service();
  assert.ok((await s.ajouterGateau(BRESILIENNE, PAR)).ok);
  const avant = table.fiches.size;
  const r = await s.completerGateau("bresilienne", { parPersonne: { prixCentimes: PRIX_PERSONNE, minimum: MINIMUM } }, PAR);
  assert.ok(!r.ok);
  assert.equal(r.code, "ERR_MINIMUM_AVEC_TAILLES_FIXES");
  assert.equal(table.fiches.size, avant);
  assert.equal(table.gateaux.get("bresilienne")!.surCommande, null);

  // Une taille retirée compte encore : elle se remet en vente.
  assert.ok((await s.basculerTaille("bresilienne", 8, false)).ok);
  const retiree = await s.completerGateau("bresilienne", { parPersonne: { prixCentimes: PRIX_PERSONNE, minimum: MINIMUM } }, PAR);
  assert.ok(!retiree.ok && retiree.code === "ERR_MINIMUM_AVEC_TAILLES_FIXES");

  assert.ok((await s.completerGateau("bresilienne", { parPersonne: { prixCentimes: PRIX_PERSONNE, minimum: null } }, PAR)).ok);
  // Prix par personne déjà là : un nouveau minimum est refusé de la même façon, rien d'écrit.
  const cle = table.gateaux.get("bresilienne")!.surCommande!;
  const versions = table.fiches.get(cle)!.prix.length;
  const encore = await s.completerGateau("bresilienne", { parPersonne: { prixCentimes: PRIX_PERSONNE_BIS, minimum: MINIMUM } }, PAR);
  assert.ok(!encore.ok && encore.code === "ERR_MINIMUM_AVEC_TAILLES_FIXES");
  assert.equal(table.fiches.get(cle)!.prix.length, versions);
});

test("D1 chemin 3 : ajouter une taille à un gâteau par personne qui a un minimum → ERR_TAILLE_AVEC_MINIMUM, rien d'écrit", async () => {
  const { s, table } = service();
  assert.ok((await s.ajouterGateau({ nom: "Trianon", tailles: [], parPersonne: { prixCentimes: PRIX_PERSONNE, minimum: MINIMUM } }, PAR)).ok);
  const avant = table.fiches.size;
  const r = await s.completerGateau("trianon", { taille: { parts: 6, prixCentimes: PRIX_6P } }, PAR);
  assert.ok(!r.ok);
  assert.equal(r.code, "ERR_TAILLE_AVEC_MINIMUM");
  assert.match(r.message, /« Trianon » se vend par personne à partir de 20 parts/);
  assert.equal(table.fiches.size, avant);
  assert.equal(table.gateaux.get("trianon")!.tailles.length, 0);
});

test("D1 chemin 3 : un minimum prévu pour demain compte aussi ; sans minimum, la taille s'ajoute", async () => {
  const { s, table } = service();
  assert.ok((await s.ajouterGateau({ nom: "Trianon", tailles: [], parPersonne: { prixCentimes: PRIX_PERSONNE, minimum: null } }, PAR)).ok);
  assert.ok((await s.completerGateau("trianon", { parPersonne: { prixCentimes: PRIX_PERSONNE_BIS, minimum: MINIMUM } }, PAR)).ok);
  const demain = await s.completerGateau("trianon", { taille: { parts: 6, prixCentimes: PRIX_6P } }, PAR);
  assert.ok(!demain.ok && demain.code === "ERR_TAILLE_AVEC_MINIMUM");

  const libre = service();
  assert.ok((await libre.s.ajouterGateau({ nom: "Trianon", tailles: [], parPersonne: { prixCentimes: PRIX_PERSONNE, minimum: null } }, PAR)).ok);
  assert.ok((await libre.s.completerGateau("trianon", { taille: { parts: 6, prixCentimes: PRIX_6P } }, PAR)).ok);
  assert.equal(table.gateaux.get("trianon")!.tailles.length, 0);
});

// ------------------------------------------------------------ Essai réel (30/11/2026) — D4 : doublon décidé sur le NOM affiché (et la clé)

const BRIOCHE = { nom: "Brioche nature", rayon: RAYON_COMPTOIR_SIMPLE, prixCentimes: PRIX_PIECE, enGrille: false };

/** Produit du tarif importé dont la clé n'est pas le slug du nom (cas réel : nom corrigé dans le fichier). */
function avecPainAuChocolatImporte(): Table {
  const table = tableDepart();
  table.fiches.set("viennoiserie/pain-chocolat", {
    cle: "viennoiserie/pain-chocolat",
    nom: "Pain au chocolat",
    categorie: RAYON_COMPTOIR_SIMPLE,
    sousCategorie: null,
    regimePrix: "A",
    unite: "piece",
    actif: true,
    ajoutePar: null,
    prix: [version(9, PRIX_PIECE, "2026-09-01")],
  });
  return table;
}

test("D4 : produit simple renommé → recréer son NOUVEAU nom dans le même rayon est refusé, une seule fiche", async () => {
  const { s, table } = service();
  const cree = await s.ajouterProduitSimple(BRIOCHE, PAR);
  assert.ok(cree.ok);
  assert.ok((await s.renommerProduitAjoute(cree.donnees.cle, "simple", "Brioche nature pur beurre")).ok);
  const r = await s.ajouterProduitSimple({ ...BRIOCHE, nom: "  brioche NATURE pur  beurre " }, PAR);
  assert.ok(!r.ok);
  assert.equal(r.code, "ERR_PRODUIT_DEJA_AU_TARIF");
  assert.equal(r.champ, "nom");
  assert.equal((r.valeurProposee as { action: string }).action, "voir");
  assert.equal([...table.fiches.values()].filter((f) => f.ajoutePar !== null).length, 1);
});

test("D4 : l'ANCIEN nom d'un produit renommé → refus qui nomme le produit tel qu'il s'appelle maintenant, sortie « voir »", async () => {
  const { s, table } = service();
  const cree = await s.ajouterProduitSimple(BRIOCHE, PAR);
  assert.ok(cree.ok);
  assert.ok((await s.renommerProduitAjoute(cree.donnees.cle, "simple", "Brioche nature pur beurre")).ok);
  const r = await s.ajouterProduitSimple(BRIOCHE, PAR);
  assert.ok(!r.ok);
  assert.equal(r.code, "ERR_PRODUIT_DEJA_AU_TARIF");
  assert.match(r.message, /« Brioche nature pur beurre »/);
  assert.doesNotMatch(r.message, /« Brioche nature » existe déjà/);
  assert.deepEqual(r.valeurProposee, { action: "voir", rayon: RAYON_COMPTOIR_SIMPLE, nom: "Brioche nature pur beurre", sousCategorie: null });
  assert.equal([...table.fiches.values()].filter((f) => f.ajoutePar !== null).length, 1);
});

test("D4 : nom d'un produit retiré (après renommage) → « retiré : remettez-le en vente » continue de marcher", async () => {
  const { s } = service();
  const cree = await s.ajouterProduitSimple(BRIOCHE, PAR);
  assert.ok(cree.ok);
  assert.ok((await s.renommerProduitAjoute(cree.donnees.cle, "simple", "Brioche du dimanche")).ok);
  assert.ok((await s.basculerProduitAjoute(cree.donnees.cle, "simple", false)).ok);
  const r = await s.ajouterProduitSimple({ ...BRIOCHE, nom: "Brioche du Dimanche" }, PAR);
  assert.ok(!r.ok);
  assert.equal(r.code, "ERR_PRODUIT_DEJA_AU_TARIF");
  assert.match(r.message, /retiré/);
  assert.equal((r.valeurProposee as { action: string }).action, "remettre");
});

test("D4 : un nom porté par un produit du tarif importé (clé différente du nom) est refusé à l'ajout", async () => {
  const { s, table } = service(avecPainAuChocolatImporte());
  const avant = table.fiches.size;
  const r = await s.ajouterProduitSimple({ ...BRIOCHE, nom: "Pain au CHOCOLAT" }, PAR);
  assert.ok(!r.ok);
  assert.equal(r.code, "ERR_PRODUIT_DEJA_AU_TARIF");
  assert.equal(table.fiches.size, avant);
});

test("D4 : gâteau renommé → recréer son nouveau nom (même taille, autre taille, par personne) est refusé ; son ancien nom nomme le gâteau actuel", async () => {
  const { s, table } = service();
  assert.ok((await s.ajouterGateau({ nom: "Essai A", tailles: [{ parts: 6, prixCentimes: PRIX_6P }], parPersonne: null }, PAR)).ok);
  assert.ok((await s.renommerProduitAjoute("essai-a", "gateau", "Essai B")).ok);
  const avant = table.fiches.size;

  const meme = await s.ajouterGateau({ nom: "Essai B", tailles: [{ parts: 6, prixCentimes: PRIX_6P }], parPersonne: null }, PAR);
  assert.ok(!meme.ok && meme.code === "ERR_PRODUIT_DEJA_AU_TARIF");
  const autreTaille = await s.ajouterGateau({ nom: "essai b", tailles: [{ parts: 10, prixCentimes: PRIX_10P }], parPersonne: null }, PAR);
  assert.ok(!autreTaille.ok && autreTaille.code === "ERR_PRODUIT_DEJA_AU_TARIF");
  assert.match(autreTaille.message, /« Essai B »/);
  const parPersonne = await s.ajouterGateau({ nom: "Essai B", tailles: [], parPersonne: { prixCentimes: PRIX_PERSONNE, minimum: null } }, PAR);
  assert.ok(!parPersonne.ok && parPersonne.code === "ERR_PRODUIT_DEJA_AU_TARIF");

  for (const tailles of [[{ parts: 6, prixCentimes: PRIX_6P }], [{ parts: 10, prixCentimes: PRIX_10P }]]) {
    const ancien = await s.ajouterGateau({ nom: "Essai A", tailles, parPersonne: null }, PAR);
    assert.ok(!ancien.ok && ancien.code === "ERR_PRODUIT_DEJA_AU_TARIF");
    assert.match(ancien.message, /« Essai B »/);
    assert.equal((ancien.valeurProposee as { action: string; nom: string }).nom, "Essai B");
    assert.equal((ancien.valeurProposee as { action: string; nom: string }).action, "voir");
  }
  assert.equal(table.fiches.size, avant);
  assert.equal(table.gateaux.size, 1);
});

test("D4 : renommer vers le nom d'un autre produit du même rayon (ajouté renommé, ou importé) → ERR_PRODUIT_DEJA_AU_TARIF, rien d'écrit", async () => {
  const { s, table } = service(avecPainAuChocolatImporte());
  const a = await s.ajouterProduitSimple(BRIOCHE, PAR);
  const b = await s.ajouterProduitSimple({ ...BRIOCHE, nom: "Brioche sucre" }, PAR);
  assert.ok(a.ok && b.ok);
  assert.ok((await s.renommerProduitAjoute(a.donnees.cle, "simple", "Brioche maison")).ok);
  const versAjoute = await s.renommerProduitAjoute(b.donnees.cle, "simple", "brioche MAISON");
  assert.ok(!versAjoute.ok && versAjoute.code === "ERR_PRODUIT_DEJA_AU_TARIF");
  const versImporte = await s.renommerProduitAjoute(b.donnees.cle, "simple", "Pain au chocolat");
  assert.ok(!versImporte.ok && versImporte.code === "ERR_PRODUIT_DEJA_AU_TARIF");
  assert.equal(table.fiches.get(b.donnees.cle)!.nom, "Brioche sucre");

  // Gâteaux : le nom d'un autre gâteau (renommé), même sans taille en commun.
  assert.ok((await s.ajouterGateau({ nom: "Essai A", tailles: [{ parts: 6, prixCentimes: PRIX_6P }], parPersonne: null }, PAR)).ok);
  assert.ok((await s.renommerProduitAjoute("essai-a", "gateau", "Essai B")).ok);
  assert.ok((await s.ajouterGateau({ nom: "Essai C", tailles: [{ parts: 8, prixCentimes: PRIX_8P }], parPersonne: null }, PAR)).ok);
  const gateau = await s.renommerProduitAjoute("essai-c", "gateau", "Essai B");
  assert.ok(!gateau.ok && gateau.code === "ERR_PRODUIT_DEJA_AU_TARIF");
  assert.equal(table.gateaux.get("essai-c")!.nom, "Essai C");
  // Son propre nom, casse changée : accepté.
  assert.ok((await s.renommerProduitAjoute("essai-a", "gateau", "ESSAI B")).ok);
});

test("D4 : un gâteau renommé se complète toujours (ses propres fiches ne sont pas des doublons)", async () => {
  const { s } = service();
  assert.ok((await s.ajouterGateau({ nom: "Essai A", tailles: [{ parts: 6, prixCentimes: PRIX_6P }], parPersonne: { prixCentimes: PRIX_PERSONNE, minimum: null } }, PAR)).ok);
  assert.ok((await s.renommerProduitAjoute("essai-a", "gateau", "Essai B")).ok);
  assert.ok((await s.completerGateau("essai-a", { parPersonne: { prixCentimes: PRIX_PERSONNE_BIS, minimum: null } }, PAR)).ok);
  assert.ok((await s.completerGateau("essai-a", { taille: { parts: 4, prixCentimes: PRIX_4P } }, PAR)).ok);
});

// ------------------------------------------------------------ R81 (12/12/2026) : prix de tout produit du tarif

const PRIX_KILO = 2800;
const PRIX_KILO_BIS = 2900;
/** Taux de TVA en points de base (pas des prix) : 6 % et 12 %. */
const TVA_EMPORTER_PB = 600;
const TVA_SUR_PLACE_PB = 1200;
const MINIMUM_PAR_SYMBOLE = 15;
const MAXIMUM = 20;
const DANS_DIX_JOURS = "2026-12-10";
const VEILLE_DANS_DIX_JOURS = "2026-12-09";
const CODE_TARIF_FUTUR = "tarif_2026-12";
const CROISSANT = "viennoiserie/croissant";

/** Ajoute à la table une fiche importée (ajoutePar NULL) avec ces versions. */
function avecFicheImportee(table: Table, fiche: Omit<FicheBase, "actif" | "ajoutePar">): Table {
  table.fiches.set(fiche.cle, { ...fiche, actif: true, ajoutePar: null });
  for (const v of fiche.prix) table.meta.set(v.id, { source: v.source ?? "", versionCode: "tarif_2026-09", creePar: "" });
  return table;
}

test("R81 changerPrixDuTarif, produit importé à la pièce : version en cours fermée aujourd'hui, nouvelle demain, signée, ancien prix intact", async () => {
  const { s, table, j } = service();
  const r = await s.changerPrixDuTarif(CROISSANT, PRIX_PIECE_BIS, `  ${PAR} `);
  assert.ok(r.ok, JSON.stringify(r));
  const prix = table.fiches.get(CROISSANT)!.prix;
  assert.equal(prix.length, 2);
  assert.deepEqual([prix[0].prixCentimes, prix[0].valideDu, prix[0].valideAu, prix[0].source], [PRIX_PIECE, "2026-09-01", AUJOURDHUI, SOURCE_IMPORT]);
  assert.deepEqual([prix[1].prixCentimes, prix[1].valideDu, prix[1].valideAu, prix[1].source, prix[1].basePrix], [PRIX_PIECE_BIS, DEMAIN, null, "reglages", "piece"]);
  assert.deepEqual(table.meta.get(prix[1].id), { source: "reglages", versionCode: null, creePar: PAR });
  assert.equal(j.fermetures.length, 1);
  assert.equal(j.insertionsVersion.length, 1);
  assert.equal(r.donnees.cleCatalogue, CROISSANT);
  assert.equal(r.donnees.prixCentimes, PRIX_PIECE, "aujourd'hui : l'ancien prix");
  assert.equal(r.donnees.prochainPrixCentimes, PRIX_PIECE_BIS);
  assert.equal(r.donnees.prochainPrixLe, DEMAIN, "la réponse dit quand commence le prochain prix");
  assert.equal(r.donnees.effetLe, DEMAIN);
  assert.equal(r.donnees.remplacePrixPrevuCentimes, null);
  assert.deepEqual([r.donnees.ajoute, r.donnees.plancher, r.donnees.unite, r.donnees.regimePrix, r.donnees.basePrix], [false, false, "piece", "A", "piece"]);
  // Nom, rayon, unité, régime : inchangés.
  const f = table.fiches.get(CROISSANT)!;
  assert.deepEqual([f.nom, f.categorie, f.unite, f.regimePrix, f.actif, f.ajoutePar], [CROISSANT, RAYON_COMPTOIR_SIMPLE, "piece", "A", true, null]);
});

test("R81 produit au kilo : la nouvelle version est au kilo (basePrix kg), l'unité ne change pas", async () => {
  const cle = "oriental/corne-de-gazelle";
  const table = avecFicheImportee(tableDepart(), {
    cle,
    nom: "Corne de gazelle",
    categorie: "Oriental",
    sousCategorie: null,
    regimePrix: "A",
    unite: "kg",
    prix: [{ ...version(20, PRIX_KILO, "2026-09-01"), basePrix: "kg" }],
  });
  const { s } = service(table);
  const r = await s.changerPrixDuTarif(cle, PRIX_KILO_BIS, PAR);
  assert.ok(r.ok, JSON.stringify(r));
  const nouvelle = table.fiches.get(cle)!.prix[1];
  assert.equal(nouvelle.basePrix, "kg");
  assert.equal(nouvelle.prixCentimes, PRIX_KILO_BIS);
  assert.equal(r.donnees.unite, "kg");
  assert.equal(r.donnees.basePrix, "kg");
});

test("R81 seuils et TVA renseignés : minimum, minimum par symbole, maximum, base et les deux taux recopiés à l'identique", async () => {
  const cle = "gateaux-sur-commande/number-cake";
  const table = avecFicheImportee(tableDepart(), {
    cle,
    nom: "Number Cake",
    categorie: RAYON_GATEAUX_SUR_COMMANDE,
    sousCategorie: null,
    regimePrix: "C",
    unite: "piece",
    prix: [
      {
        ...version(21, PRIX_PERSONNE, "2026-09-01", MINIMUM),
        basePrix: "personne",
        minimumParSymbole: MINIMUM_PAR_SYMBOLE,
        maximum: MAXIMUM,
        tauxTvaEmporterPb: TVA_EMPORTER_PB,
        tauxTvaSurPlacePb: TVA_SUR_PLACE_PB,
      },
    ],
  });
  const { s } = service(table);
  assert.ok((await s.changerPrixDuTarif(cle, PRIX_PERSONNE_BIS, PAR)).ok);
  const [ancienne, nouvelle] = table.fiches.get(cle)!.prix;
  const six = (v: VersionPrixBase) => [v.basePrix, v.minimum, v.minimumParSymbole, v.maximum, v.tauxTvaEmporterPb, v.tauxTvaSurPlacePb];
  assert.deepEqual(six(nouvelle), six(ancienne));
  assert.deepEqual(six(nouvelle), ["personne", MINIMUM, MINIMUM_PAR_SYMBOLE, MAXIMUM, TVA_EMPORTER_PB, TVA_SUR_PLACE_PB]);
});

test("R81 régime C : plancher « à partir de », le prix changé est le prix par personne", async () => {
  const cle = "gateaux-sur-commande/layer-cake";
  const table = avecFicheImportee(tableDepart(), {
    cle,
    nom: "Layer Cake",
    categorie: RAYON_GATEAUX_SUR_COMMANDE,
    sousCategorie: null,
    regimePrix: "C",
    unite: "piece",
    prix: [{ ...version(22, PRIX_PERSONNE, "2026-09-01", MINIMUM), basePrix: "personne" }],
  });
  const { s } = service(table);
  const liste = await s.listerPrixDuTarif();
  assert.ok(liste.ok);
  const ligne = liste.donnees.find((l) => l.cleCatalogue === cle)!;
  assert.deepEqual([ligne.plancher, ligne.basePrix, ligne.prixCentimes, ligne.regimePrix], [true, "personne", PRIX_PERSONNE, "C"]);
  const r = await s.changerPrixDuTarif(cle, PRIX_PERSONNE_BIS, PAR);
  assert.ok(r.ok);
  assert.equal(r.donnees.plancher, true);
  assert.equal(r.donnees.prochainPrixCentimes, PRIX_PERSONNE_BIS);
  const nouvelle = table.fiches.get(cle)!.prix[1];
  assert.deepEqual([nouvelle.basePrix, nouvelle.prixCentimes, nouvelle.minimum], ["personne", PRIX_PERSONNE_BIS, MINIMUM]);
});

test("R81 deux changements le même jour : une seule version future, le second dit quel prix prévu il remplace", async () => {
  const { s, table, j } = service();
  const un = await s.changerPrixDuTarif(CROISSANT, PRIX_PIECE_BIS, PAR);
  assert.ok(un.ok);
  const deux = await s.changerPrixDuTarif(CROISSANT, PRIX_PERSONNE_TER, PAR);
  assert.ok(deux.ok);
  const prix = table.fiches.get(CROISSANT)!.prix;
  assert.equal(prix.length, 2, "une seule version future");
  assert.equal(prix[1].prixCentimes, PRIX_PERSONNE_TER);
  assert.equal(prix[1].valideDu, DEMAIN);
  assert.equal(deux.donnees.remplacePrixPrevuCentimes, PRIX_PIECE_BIS);
  assert.equal(deux.donnees.prochainPrixCentimes, PRIX_PERSONNE_TER);
  assert.equal(j.fermetures.length, 1);
  assert.equal(j.insertionsVersion.length, 1);
  assert.equal(j.reprises.length, 1);
});

test("R81 version future importée (dans 10 jours) : elle commence demain, au prix du manager, plus rien à l'ancien prix prévu", async () => {
  const cle = "viennoiserie/pain-au-raisin";
  const table = avecFicheImportee(tableDepart(), {
    cle,
    nom: "Pain au raisin",
    categorie: RAYON_COMPTOIR_SIMPLE,
    sousCategorie: null,
    regimePrix: "A",
    unite: "piece",
    prix: [{ ...version(30, PRIX_PIECE, "2026-09-01"), valideAu: VEILLE_DANS_DIX_JOURS }, version(31, PRIX_PIECE_BIS, DANS_DIX_JOURS)],
  });
  table.meta.set(31, { source: SOURCE_IMPORT, versionCode: CODE_TARIF_FUTUR, creePar: "" });
  const { s } = service(table);
  const r = await s.changerPrixDuTarif(cle, PRIX_PERSONNE_TER, PAR);
  assert.ok(r.ok, JSON.stringify(r));
  const prix = table.fiches.get(cle)!.prix;
  assert.equal(prix.length, 2, "aucune version créée : la future est reprise");
  assert.deepEqual([prix[0].id, prix[0].valideAu, prix[0].prixCentimes], [30, AUJOURDHUI, PRIX_PIECE]);
  assert.deepEqual([prix[1].id, prix[1].valideDu, prix[1].prixCentimes, prix[1].source], [31, DEMAIN, PRIX_PERSONNE_TER, "reglages"]);
  assert.deepEqual(table.meta.get(31), { source: "reglages", versionCode: null, creePar: PAR });
  assert.ok(!prix.some((v) => v.prixCentimes === PRIX_PIECE_BIS), "plus aucune version à l'ancien prix prévu");
  assert.equal(r.donnees.remplacePrixPrevuCentimes, PRIX_PIECE_BIS);
  assert.equal(r.donnees.effetLe, DEMAIN);
});

test("R81 produit ajouté (R77) : changerPrixDuTarif écrit les mêmes versions que changerPrixAjoute", async () => {
  const parAjoute = service();
  const parTarif = service();
  const a = await parAjoute.s.ajouterProduitSimple(BRIOCHE, PAR);
  const b = await parTarif.s.ajouterProduitSimple(BRIOCHE, PAR);
  assert.ok(a.ok && b.ok);
  for (const prix of [PRIX_PIECE_BIS, PRIX_PERSONNE_TER, PRIX_PIECE]) {
    assert.ok((await parAjoute.s.changerPrixAjoute(a.donnees.cle, prix, PAR)).ok);
    const r = await parTarif.s.changerPrixDuTarif(b.donnees.cle, prix, PAR);
    assert.ok(r.ok);
    assert.equal(r.donnees.ajoute, true);
    const versionsA: VersionPrixBase[] = parAjoute.table.fiches.get(a.donnees.cle)!.prix;
    const versionsB: VersionPrixBase[] = parTarif.table.fiches.get(b.donnees.cle)!.prix;
    assert.deepEqual(versionsB, versionsA, String(prix));
    assert.deepEqual(versionsB.map((v) => parTarif.table.meta.get(v.id)), versionsA.map((v) => parAjoute.table.meta.get(v.id)));
  }
});

test("R81 refus : prénom vide, clé inconnue, produit retiré, prix invalide → rien d'écrit", async () => {
  const table = tableDepart();
  table.fiches.get("gateaux-et-tartes/fraisier/6p")!.actif = false;
  const { s, j } = service(table);
  const avant = JSON.stringify([...table.fiches.values()]);
  const attendre = async (r: Promise<{ ok: boolean; code?: string }>, code: string, cas: string) => {
    const x = await r;
    assert.ok(!x.ok, cas);
    assert.equal(x.code, code, cas);
  };
  await attendre(s.changerPrixDuTarif(CROISSANT, PRIX_PIECE_BIS, "  "), "ERR_CHAMP_OBLIGATOIRE", "prénom vide");
  await attendre(s.changerPrixDuTarif("rien/du-tout", PRIX_PIECE_BIS, PAR), "ERR_PRODUIT_INCONNU", "clé inconnue");
  await attendre(s.changerPrixDuTarif("gateaux-et-tartes/fraisier/6p", PRIX_PIECE_BIS, PAR), "ERR_PRODUIT_INCONNU", "retiré");
  for (const prix of [0, -5, 1.5, Number.NaN, AU_DELA_DE_LA_COLONNE]) {
    await attendre(s.changerPrixDuTarif(CROISSANT, prix, PAR), "ERR_PRIX_INVALIDE", String(prix));
  }
  assert.equal(JSON.stringify([...table.fiches.values()]), avant);
  assert.deepEqual([j.fermetures.length, j.insertionsVersion.length, j.reprises.length, j.modificationsFutures.length], [0, 0, 0, 0]);
});

test("R81 changerPrixAjoute sur un produit importé reste refusé, renommer et retirer aussi (ERR_DROIT_INSUFFISANT)", async () => {
  const { s, table } = service();
  const prix = await s.changerPrixAjoute(CROISSANT, PRIX_PIECE_BIS, PAR);
  assert.ok(!prix.ok && prix.code === "ERR_DROIT_INSUFFISANT");
  const nom = await s.renommerProduitAjoute(CROISSANT, "simple", "Croissant beurre");
  assert.ok(!nom.ok && nom.code === "ERR_DROIT_INSUFFISANT");
  const retrait = await s.basculerProduitAjoute(CROISSANT, "simple", false);
  assert.ok(!retrait.ok && retrait.code === "ERR_DROIT_INSUFFISANT");
  assert.equal(table.fiches.get(CROISSANT)!.prix.length, 1);
});

test("R81 listerPrixDuTarif : chaque produit une fois, sans « Favoris », sans retiré, triés rayon puis nom, prochain prix après un changement ; ne lit que le catalogue", async () => {
  const table = tableDepart();
  table.fiches.get("gateaux-et-tartes/fraisier/6p")!.actif = false;
  // Produit prévu seulement pour plus tard : pas encore au tarif du jour.
  avecFicheImportee(table, { cle: "viennoiserie/nouveau", nom: "Nouveau", categorie: RAYON_COMPTOIR_SIMPLE, sousCategorie: null, regimePrix: "A", unite: "piece", prix: [version(40, PRIX_PIECE, DANS_DIX_JOURS)] });
  avecFicheImportee(table, { cle: "viennoiserie/brioche", nom: "Brioche", categorie: RAYON_COMPTOIR_SIMPLE, sousCategorie: null, regimePrix: "A", unite: "piece", prix: [version(41, PRIX_PIECE, "2026-09-01")] });
  const { depot } = fauxDepot(table);
  const appels = new Set<string>();
  const espion = new Proxy(depot, {
    get(cible, nom: string) {
      const valeur = cible[nom as keyof DepotProduitsAjoutes];
      if (typeof valeur !== "function") return valeur;
      return (...args: unknown[]) => {
        appels.add(nom);
        return (valeur as (...a: unknown[]) => unknown).apply(cible, args);
      };
    },
  });
  const s = creerProduitsAjoutes(espion, { aujourdhui: () => AUJOURDHUI, taillesStandard: async () => TAILLES });
  assert.ok((await s.changerPrixDuTarif(CROISSANT, PRIX_PIECE_BIS, PAR)).ok);
  appels.clear();

  const r = await s.listerPrixDuTarif();
  assert.ok(r.ok);
  const cles = r.donnees.map((l) => l.cleCatalogue);
  assert.equal(new Set(cles).size, cles.length, "un produit, une ligne (LOI 4)");
  assert.ok(!r.donnees.some((l) => l.rayon === "Favoris"));
  assert.ok(!cles.includes("gateaux-et-tartes/fraisier/6p"), "produit retiré absent");
  assert.ok(!cles.includes("viennoiserie/nouveau"), "pas encore au tarif");
  assert.deepEqual(cles, ["gateaux-sur-commande/bavarois", "viennoiserie/brioche", CROISSANT]);
  const croissant = r.donnees.find((l) => l.cleCatalogue === CROISSANT)!;
  assert.deepEqual([croissant.prixCentimes, croissant.prochainPrixCentimes, croissant.ajoute], [PRIX_PIECE, PRIX_PIECE_BIS, false]);
  assert.equal(croissant.prochainPrixLe, DEMAIN);
  const brioche = r.donnees.find((l) => l.cleCatalogue === "viennoiserie/brioche")!;
  assert.equal(brioche.prochainPrixCentimes, null);
  assert.equal(brioche.prochainPrixLe, null, "aucune version prévue : pas de date");
  // LOI 10 : seules les fiches du catalogue de commande sont lues.
  assert.deepEqual([...appels].sort(), ["identitesDesFiches", "lireFiches"]);
});

test("R81 listerPrixDuTarif : un produit ajouté y figure, marqué « ajouté », libellé à la lettre", async () => {
  const { s } = service();
  const cree = await s.ajouterProduitSimple(BRIOCHE, PAR);
  assert.ok(cree.ok);
  const r = await s.listerPrixDuTarif();
  assert.ok(r.ok);
  const l = r.donnees.find((x) => x.cleCatalogue === cree.donnees.cle)!;
  assert.deepEqual([l.nom, l.ajoute, l.prixCentimes, l.rayon], [cree.donnees.nom, true, PRIX_PIECE, RAYON_COMPTOIR_SIMPLE]);
});

// ------------------------------------------------------------ Fin déjà prévue gardée (R81, I3) et date du prochain prix (M1)

const TARIF_FIN_PREVUE = "viennoiserie/pain-de-saison";

/** Produit importé en vente aujourd'hui, dont la fin est déjà prévue le `fin`, rien après. */
function avecFinPrevue(fin: string): Table {
  return avecFicheImportee(tableDepart(), {
    cle: TARIF_FIN_PREVUE,
    nom: "Pain de saison",
    categorie: RAYON_COMPTOIR_SIMPLE,
    sousCategorie: null,
    regimePrix: "A",
    unite: "piece",
    prix: [{ ...version(50, PRIX_PIECE, "2026-09-01"), valideAu: fin }],
  });
}

test("R81 fin déjà prévue dans 10 jours : la nouvelle version commence demain et garde cette fin", async () => {
  const table = avecFinPrevue(DANS_DIX_JOURS);
  const { s } = service(table);
  const r = await s.changerPrixDuTarif(TARIF_FIN_PREVUE, PRIX_PIECE_BIS, PAR);
  assert.ok(r.ok, JSON.stringify(r));
  const prix = table.fiches.get(TARIF_FIN_PREVUE)!.prix;
  assert.deepEqual(prix.map((v) => [v.prixCentimes, v.valideDu, v.valideAu]), [
    [PRIX_PIECE, "2026-09-01", AUJOURDHUI],
    [PRIX_PIECE_BIS, DEMAIN, DANS_DIX_JOURS],
  ]);
  assert.equal(r.donnees.prochainPrixLe, DEMAIN);
});

test("R81 fin déjà prévue demain : version d'un seul jour, demain", async () => {
  const table = avecFinPrevue(DEMAIN);
  const { s } = service(table);
  const r = await s.changerPrixDuTarif(TARIF_FIN_PREVUE, PRIX_PIECE_BIS, PAR);
  assert.ok(r.ok, JSON.stringify(r));
  const nouvelle = table.fiches.get(TARIF_FIN_PREVUE)!.prix[1];
  assert.deepEqual([nouvelle.valideDu, nouvelle.valideAu, nouvelle.prixCentimes], [DEMAIN, DEMAIN, PRIX_PIECE_BIS]);
});

test("R81 fin déjà prévue aujourd'hui : refus ERR_PRODUIT_INCONNU, rien d'écrit", async () => {
  const table = avecFinPrevue(AUJOURDHUI);
  const { s, j } = service(table);
  const avant = JSON.stringify(table.fiches.get(TARIF_FIN_PREVUE));
  const r = await s.changerPrixDuTarif(TARIF_FIN_PREVUE, PRIX_PIECE_BIS, PAR);
  assert.ok(!r.ok && r.code === "ERR_PRODUIT_INCONNU", JSON.stringify(r));
  assert.equal(JSON.stringify(table.fiches.get(TARIF_FIN_PREVUE)), avant);
  assert.deepEqual([j.fermetures.length, j.insertionsVersion.length, j.reprises.length], [0, 0, 0]);
});

test("R81 listerPrixDuTarif : date du prochain prix = début de la version prévue (dans 10 jours)", async () => {
  const cle = "viennoiserie/pain-au-raisin";
  const table = avecFicheImportee(tableDepart(), {
    cle,
    nom: "Pain au raisin",
    categorie: RAYON_COMPTOIR_SIMPLE,
    sousCategorie: null,
    regimePrix: "A",
    unite: "piece",
    prix: [{ ...version(60, PRIX_PIECE, "2026-09-01"), valideAu: VEILLE_DANS_DIX_JOURS }, version(61, PRIX_PIECE_BIS, DANS_DIX_JOURS)],
  });
  const { s } = service(table);
  const r = await s.listerPrixDuTarif();
  assert.ok(r.ok);
  const l = r.donnees.find((x) => x.cleCatalogue === cle)!;
  assert.deepEqual([l.prochainPrixCentimes, l.prochainPrixLe], [PRIX_PIECE_BIS, DANS_DIX_JOURS]);
});
