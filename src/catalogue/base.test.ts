// Tests de l'écriture et de la lecture du catalogue EN BASE.
//
// ⚠ Pas de PostgreSQL ici (aucune base réelle dans les tests) : les tests
// passent par un FAUX client en mémoire, aux colonnes du modèle Prisma
// ProduitCatalogue / PrixProduit, qui reproduit les garanties du déclencheur
// PrixProduit_controler (migration 20261015110000) : pas de chevauchement,
// version en vigueur figée sauf sa date de fin (jamais dans le passé), aucune
// suppression, et transaction « tout ou rien ».
// Aucun prix écrit en dur (LOI 1) : tout est relu dans le catalogue des fichiers.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { chargerCatalogueDepuisDossier, DOSSIER_DATA_PAR_DEFAUT } from "./chargerFichiers.ts";
import { CLES_REMPLACEES } from "./clesRemplacees.ts";
import { analyserCsv } from "./csv.ts";
import { identifiantProduit } from "./normaliser.ts";
import { ajouterVersion, getPrix, listerParCategorie } from "./catalogue.ts";
import {
  attenduDepuisCatalogue,
  ecrireCatalogueEnBase,
  planifierEcriture,
  type ClientEcritureCatalogue,
  type ProduitAttendu,
  type DepotEcritureCatalogue,
} from "./ecritureBase.ts";
import { verifierCibleEcriture, verifierCibleMiseAJourProduction, verifierCiblePremierImportProduction } from "./gardeEcriture.ts";
import {
  creerLecteurBase,
  dateBaseVersIso,
  grilleDuRegime,
  prixEstPlancherDepuisBase,
  produitDepuisBase,
  type LignePrixBase,
  type LigneProduitBase,
  type ProduitAvecPrixBase,
  type SourceCatalogueBase,
} from "./lectureBase.ts";
import { clientEcriturePrisma, connaitProduitCatalogue, sourcePrisma, SOURCE_SANS_CATALOGUE, type ClientPrismaAvecTransaction } from "./serveur.ts";
import { veille } from "./normaliser.ts";
import { formaterEuros } from "../domaine/argent.ts";
import { SOURCE_PRIX_REGLAGES } from "./produitsAjoutesBase.ts";
import { lendemain } from "../domaine/changementPrix.ts";
import type { Catalogue, DateISO, VersionTarif } from "./types.ts";

const charge = chargerCatalogueDepuisDossier();
assert.ok(charge.ok);
const CAT = charge.catalogue;
const AUJOURDHUI = "2026-10-15";

// ------------------------------------------------------------ Faux client

class ErreurBase extends Error {}

/** Base en mémoire : tables ProduitCatalogue et PrixProduit + déclencheur simulé. */
class FausseBase {
  produits: LigneProduitBase[] = [];
  prix: LignePrixBase[] = [];
  private seq = { p: 0, x: 0 };
  ecritures = 0;
  /** Échoue à la N-ième écriture (test de la transaction). */
  echouerA: number | null = null;
  aujourdhui: DateISO;
  constructor(aujourdhui: DateISO) {
    this.aujourdhui = aujourdhui;
  }

  private ecrire() {
    this.ecritures++;
    if (this.echouerA !== null && this.ecritures >= this.echouerA) throw new ErreurBase("panne simulée");
  }

  private controlerPrix(l: LignePrixBase) {
    for (const autre of this.prix) {
      if (autre.id === l.id || autre.produitId !== l.produitId) continue;
      const finA = autre.valideAu?.getTime() ?? Infinity;
      const finB = l.valideAu?.getTime() ?? Infinity;
      if (autre.valideDu.getTime() <= finB && l.valideDu.getTime() <= finA) throw new ErreurBase("ERR_TARIF_CHEVAUCHEMENT");
    }
  }

  avecPrix(p: LigneProduitBase, filtre: (l: LignePrixBase) => boolean = () => true): ProduitAvecPrixBase {
    return {
      ...p,
      prix: this.prix.filter((l) => l.produitId === p.id && filtre(l)).sort((a, b) => a.valideDu.getTime() - b.valideDu.getTime()).map((l) => ({ ...l })),
    };
  }

  depot(): DepotEcritureCatalogue {
    return {
      lireProduitsCatalogue: async () => this.produits.map((p) => this.avecPrix(p)),
      creerProduits: async (liste) => {
        const ids = new Map<string, number>();
        for (const a of liste) {
          this.ecrire();
          if (this.produits.some((p) => p.cleCatalogue === a.cle)) throw new ErreurBase("unique cleCatalogue");
          const id = ++this.seq.p;
          this.produits.push({ id, cleCatalogue: a.cle, nom: a.nom, categorie: a.categorie, sousCategorie: a.sousCategorie, unite: a.unite, regimePrix: a.regimePrix, estFavori: a.estFavori, etages: a.etages, actif: a.actif, ajoutePar: null });
          ids.set(a.cle, id);
        }
        return ids;
      },
      modifierProduit: async (id, champs) => {
        this.ecrire();
        const p = this.produits.find((x) => x.id === id)!;
        if (champs.cleCatalogue !== undefined && this.produits.some((x) => x.id !== id && x.cleCatalogue === champs.cleCatalogue)) {
          throw new ErreurBase("unique cleCatalogue");
        }
        Object.assign(p, champs);
      },
      fermerVersion: async (id, valideAu) => {
        this.ecrire();
        const l = this.prix.find((x) => x.id === id)!;
        const du = dateBaseVersIso(l.valideDu);
        if (du <= this.aujourdhui && dateBaseVersIso(valideAu) < veille(this.aujourdhui)) throw new ErreurBase("ERR_TARIF_PASSE");
        const copie = { ...l, valideAu };
        this.controlerPrix(copie);
        l.valideAu = valideAu;
      },
      insererVersions: async (lignes) => {
        for (const { produitId, prix } of lignes) {
          this.ecrire();
          const p = this.produits.find((x) => x.id === produitId)!;
          if ((prix.basePrix === "kg") !== (p.unite === "kg")) throw new ErreurBase("ERR_UNITE_INCOHERENTE");
          if (!(Number.isInteger(prix.prixCentimes) && prix.prixCentimes > 0)) throw new ErreurBase("prix positif");
          const l: LignePrixBase = {
            id: ++this.seq.x,
            produitId,
            prixCentimes: prix.prixCentimes,
            basePrix: prix.basePrix,
            valideDu: new Date(`${prix.valideDu}T00:00:00.000Z`),
            valideAu: prix.valideAu === null ? null : new Date(`${prix.valideAu}T00:00:00.000Z`),
            tauxTvaEmporterPb: null,
            tauxTvaSurPlacePb: null,
            minimum: prix.minimum,
            minimumParSymbole: prix.minimumParSymbole,
            maximum: prix.maximum,
            versionCode: prix.versionCode,
          };
          this.controlerPrix(l);
          this.prix.push(l);
        }
        return lignes.length;
      },
    };
  }

  /** Transaction : instantané avant, restauration en cas d'erreur. */
  client(): ClientEcritureCatalogue {
    return {
      transaction: async (travail) => {
        const avant = JSON.stringify({ produits: this.produits, prix: this.prix, seq: this.seq });
        try {
          return await travail(this.depot());
        } catch (e) {
          const s = JSON.parse(avant, (k, v) => (k === "valideDu" || k === "valideAu") && typeof v === "string" ? new Date(v) : v);
          this.produits = s.produits;
          this.prix = s.prix;
          this.seq = s.seq;
          throw e;
        }
      },
    };
  }

  source(): SourceCatalogueBase {
    const couvre = (l: LignePrixBase, d: Date) => l.valideDu <= d && (l.valideAu === null || d <= l.valideAu);
    return {
      lireProduit: async (cle) => {
        const p = this.produits.find((x) => x.cleCatalogue === cle);
        return p ? this.avecPrix(p) : null;
      },
      lireProduitsAuTarif: async (d) =>
        this.produits.filter((p) => this.prix.some((l) => l.produitId === p.id && couvre(l, d))).map((p) => this.avecPrix(p, (l) => couvre(l, d))),
      compterPrixCatalogue: async () => this.prix.length,
    };
  }
}

/**
 * Catalogue + une version comptoir D'ESSAI où un produit prend 10 centimes. Elle part du
 * DERNIER tarif comptoir réel et porte un code qui ne peut pas être celui d'un vrai tarif.
 */
function catalogueAvecHausse(valideDu: DateISO): { cat: Catalogue; id: string; ancien: number; nouveau: number } {
  const v1 = CAT.versions.filter((v) => v.grille === "comptoir").at(-1)!;
  const [id, ligne] = [...v1.lignes].find(([, l]) => l.basePrix === "piece")!;
  const lignes = new Map(v1.lignes);
  lignes.set(id, { ...ligne, prixCentimes: ligne.prixCentimes + 10 });
  const version: VersionTarif = { code: "tarif_essai_hausse", grille: "comptoir", valideDu, valideAu: null, source: "test", lignes };
  const produits = [...CAT.produits.values()].filter((p) => p.grille === "comptoir");
  const r = ajouterVersion(CAT, version, produits);
  assert.ok(r.ok, JSON.stringify(r.signalements));
  return { cat: r.catalogue, id, ancien: ligne.prixCentimes, nouveau: ligne.prixCentimes + 10 };
}

async function baseRemplie() {
  const base = new FausseBase(AUJOURDHUI);
  const r = await ecrireCatalogueEnBase(base.client(), CAT, { aujourdhui: AUJOURDHUI });
  assert.ok(r.ok && r.ecrit, JSON.stringify(r.signalements.filter((s) => s.niveau === "bloquant")));
  return base;
}

// ------------------------------------------------------------ Garde-fou

test("garde-fou : refuse toute base sans la marque « recette »", () => {
  const prod = "postgresql://postgres.abc:motdepasse@aws-0-eu-central-1.pooler.supabase.com:6543/postgres";
  const r = verifierCibleEcriture(prod, "aws-0-eu-central-1.pooler.supabase.com");
  assert.equal(r.ok, false);
  assert.ok(!r.ok && !r.message.includes("motdepasse"), "le mot de passe n'apparaît jamais");
  assert.equal(verifierCibleEcriture(undefined, "x").ok, false);
  assert.equal(verifierCibleEcriture("pas une url", "x").ok, false);
  assert.equal(verifierCibleEcriture("mysql://u:p@h/recette", "h").ok, false);
});

test("garde-fou : marque « recette » ET hôte confirmé, les deux exigés", () => {
  const url = "postgresql://u:secret@db.exemple.be:5432/boulangerie_recette";
  assert.equal(verifierCibleEcriture(url, undefined).ok, false);
  assert.equal(verifierCibleEcriture(url, "autre.exemple.be").ok, false);
  const ok = verifierCibleEcriture(url, "DB.exemple.be");
  assert.ok(ok.ok);
  assert.equal(ok.ok && ok.hote, "db.exemple.be");
  assert.ok(verifierCibleEcriture("postgresql://u:p@recette.exemple.be/app", "recette.exemple.be").ok);
});

test("garde-fou production : premier import seulement, hôte confirmé, catalogue vide", () => {
  const prod = "postgresql://postgres.abc:motdepasse@aws-0-eu-central-1.pooler.supabase.com:5432/postgres";
  const hote = "aws-0-eu-central-1.pooler.supabase.com";
  const ok = verifierCiblePremierImportProduction(prod, hote.toUpperCase(), 0);
  assert.ok(ok.ok);
  assert.equal(ok.ok && ok.hote, hote);
  // Confirmation absente ou différente.
  assert.equal(verifierCiblePremierImportProduction(prod, undefined, 0).ok, false);
  assert.equal(verifierCiblePremierImportProduction(prod, "autre.exemple.be", 0).ok, false);
  // Catalogue déjà rempli : jamais d'écrasement par cette voie.
  const rempli = verifierCiblePremierImportProduction(prod, hote, 1);
  assert.equal(rempli.ok, false);
  assert.ok(!rempli.ok && !rempli.message.includes("motdepasse"), "le mot de passe n'apparaît jamais");
  assert.equal(verifierCiblePremierImportProduction(prod, hote, Number.NaN).ok, false);
  // Une base de recette ne passe pas par --production.
  const recette = "postgresql://u:p@db.exemple.be:5432/boulangerie_recette";
  assert.equal(verifierCiblePremierImportProduction(recette, "db.exemple.be", 0).ok, false);
  // URL absente, illisible ou non PostgreSQL.
  assert.equal(verifierCiblePremierImportProduction(undefined, hote, 0).ok, false);
  assert.equal(verifierCiblePremierImportProduction("pas une url", hote, 0).ok, false);
  assert.equal(verifierCiblePremierImportProduction("mysql://u:p@h/app", "h", 0).ok, false);
});

test("garde-fou production : nouvelle version de tarif seulement sur catalogue rempli, après sauvegarde", () => {
  const prod = "postgresql://pain:motdepasse@127.0.0.1:5432/pain";
  const ok = verifierCibleMiseAJourProduction(prod, "127.0.0.1", 329, true);
  assert.ok(ok.ok);
  assert.equal(ok.ok && ok.base, "pain");
  // Sauvegarde non déclarée, catalogue vide, confirmation fausse, base de recette : refus.
  const sansSauvegarde = verifierCibleMiseAJourProduction(prod, "127.0.0.1", 329, false);
  assert.equal(sansSauvegarde.ok, false);
  assert.ok(!sansSauvegarde.ok && !sansSauvegarde.message.includes("motdepasse"), "le mot de passe n'apparaît jamais");
  assert.equal(verifierCibleMiseAJourProduction(prod, "127.0.0.1", 0, true).ok, false);
  assert.equal(verifierCibleMiseAJourProduction(prod, "127.0.0.1", Number.NaN, true).ok, false);
  assert.equal(verifierCibleMiseAJourProduction(prod, "autre.exemple.be", 329, true).ok, false);
  assert.equal(verifierCibleMiseAJourProduction("postgresql://u:p@localhost:55432/pain_recette", "localhost", 329, true).ok, false);
});

// ------------------------------------------------------------ Écriture

test("écriture complète : un produit par clé, libellés à la lettre, TVA NULL", async () => {
  const base = await baseRemplie();
  assert.equal(base.produits.length, CAT.produits.size);
  assert.equal(new Set(base.produits.map((p) => p.cleCatalogue)).size, CAT.produits.size, "favoris non dupliqués (LOI 4)");
  for (const p of CAT.produits.values()) {
    const b = base.produits.find((x) => x.cleCatalogue === p.id)!;
    assert.equal(b.nom, p.produit);
    assert.equal(b.categorie, p.categorie);
    assert.equal(b.sousCategorie ?? "", p.sousCategorie);
    assert.equal(b.unite, p.unite);
    assert.equal(b.regimePrix, p.regimePrix);
    assert.equal(b.estFavori, p.estFavori);
  }
  assert.equal(base.produits.filter((p) => p.unite === "kg").length, 4);
  assert.ok(!base.produits.some((p) => p.categorie === "Favoris"));
  assert.ok(base.prix.every((l) => l.tauxTvaEmporterPb === null && l.tauxTvaSurPlacePb === null));
});

test("relecture : getPrix serveur = getPrix des fichiers, pour chaque produit", async () => {
  const base = await baseRemplie();
  const lecteur = creerLecteurBase(base.source());
  for (const date of ["2026-09-15", "2026-10-20"]) {
    for (const id of CAT.produits.keys()) {
      const attendu = getPrix(CAT, id, date);
      const lu = await lecteur.getPrix(id, date);
      assert.equal(lu.ok, attendu.ok, `${id} au ${date}`);
      if (!attendu.ok || !lu.ok) {
        assert.equal(!lu.ok && lu.code, !attendu.ok && attendu.code);
        continue;
      }
      const a = attendu.donnees;
      const b = lu.donnees;
      for (const champ of ["prixCentimes", "basePrix", "prixEstPlancher", "estFavori", "minQuantite", "minParSymbole", "typeMin", "etages", "versionCode", "valideDu", "valideAu"] as const) {
        assert.deepEqual(b[champ], a[champ], `${id} ${champ}`);
      }
      assert.equal(b.maxParUnite?.valeur ?? null, a.maxParUnite?.valeur ?? null);
      assert.ok(Number.isInteger(b.prixProduitId) && b.prixProduitId > 0);
      assert.equal(b.produitIdBase, base.produits.find((p) => p.cleCatalogue === id)!.id);
    }
  }
});

test("relecture : fiche produit, grille et régime reconstruits", async () => {
  const base = await baseRemplie();
  const lecteur = creerLecteurBase(base.source());
  for (const p of CAT.produits.values()) {
    assert.equal(grilleDuRegime(p.regimePrix), p.grille, "la grille se déduit du régime");
    const r = await lecteur.getProduit(p.id);
    assert.ok(r.ok);
    assert.equal(r.donnees.grille, p.grille);
    assert.equal(r.donnees.produit, p.produit);
    assert.equal(r.donnees.famille, p.famille, `${p.id} : famille reconstruite depuis la catégorie`);
    assert.equal(r.donnees.tauxTva, null);
  }
});

test("le plancher se déduit du régime et de la base, comme sur les affiches", () => {
  for (const v of CAT.versions) {
    for (const [id, l] of v.lignes) {
      const p = CAT.produits.get(id)!;
      assert.equal(prixEstPlancherDepuisBase(p.regimePrix, l.basePrix, p.famille === "supplement"), l.prixEstPlancher, id);
    }
  }
});

test("listerParCategorie serveur : mêmes rayons, favoris une seule fois", async () => {
  const base = await baseRemplie();
  const lu = await creerLecteurBase(base.source()).listerParCategorie("2026-10-20");
  assert.ok(lu.ok);
  const attendu = listerParCategorie(CAT, "2026-10-20");
  assert.deepEqual(lu.donnees.map((r) => r.categorie), attendu.map((r) => r.categorie));
  const ids = lu.donnees.flatMap((r) => r.produits.map((p) => p.produit.id));
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(ids, attendu.flatMap((r) => r.produits.map((p) => p.produit.id)));
  assert.ok(!lu.donnees.some((r) => r.categorie === "Favoris"));
  const filtre = await creerLecteurBase(base.source()).listerParCategorie("2026-10-20", { regime: "C" });
  assert.ok(filtre.ok && filtre.donnees.every((r) => r.produits.every((p) => p.produit.regimePrix === "C")));
});

test("idempotence : relancer l'import n'écrit rien", async () => {
  const base = await baseRemplie();
  const avant = base.ecritures;
  const r = await ecrireCatalogueEnBase(base.client(), CAT, { aujourdhui: AUJOURDHUI });
  assert.ok(r.ok);
  assert.equal(r.ecrit, false);
  assert.equal(r.operations.length, 0);
  assert.equal(r.resume.produitsInchanges, CAT.produits.size);
  assert.equal(base.ecritures, avant);
});

test("changement de prix à date future : fermer l'ancienne version puis insérer", async () => {
  const base = await baseRemplie();
  const { cat, id, ancien, nouveau } = catalogueAvecHausse("2027-01-01");
  const nbComptoir = [...cat.produits.values()].filter((p) => p.grille === "comptoir").length;
  const r = await ecrireCatalogueEnBase(base.client(), cat, { aujourdhui: AUJOURDHUI });
  assert.ok(r.ok && r.ecrit, JSON.stringify(r.signalements.filter((s) => s.niveau === "bloquant")));
  assert.equal(r.resume.produitsCrees, 0);
  assert.equal(r.resume.versionsFermees, nbComptoir);
  assert.equal(r.resume.versionsInserees, nbComptoir);
  const lecteur = creerLecteurBase(base.source());
  const avant = await lecteur.getPrix(id, "2026-12-31");
  const apres = await lecteur.getPrix(id, "2027-01-01");
  assert.ok(avant.ok && apres.ok);
  assert.equal(avant.donnees.prixCentimes, ancien);
  assert.equal(avant.donnees.valideAu, "2026-12-31");
  assert.equal(apres.donnees.prixCentimes, nouveau);
  assert.notEqual(avant.donnees.prixProduitId, apres.donnees.prixProduitId, "l'ancienne version n'est pas écrasée");
  // Et c'est à nouveau idempotent.
  const encore = await ecrireCatalogueEnBase(base.client(), cat, { aujourdhui: AUJOURDHUI });
  assert.equal(encore.ecrit, false);
});

test("nouveau tarif à date passée : refusé, rien n'est écrit", async () => {
  const base = await baseRemplie();
  // Tarif daté du 01/01/2027, importé seulement le 01/03/2027 : rétroactif, donc refusé.
  const { cat } = catalogueAvecHausse("2027-01-01");
  const avant = base.ecritures;
  const r = await ecrireCatalogueEnBase(base.client(), cat, { aujourdhui: "2027-03-01" });
  assert.equal(r.ok, false);
  assert.ok(r.signalements.some((s) => s.code === "ERR_DATE_EFFET_PASSEE"));
  assert.equal(base.ecritures, avant);
});

test("version en base différente des fichiers : refus total, jamais d'écrasement", async () => {
  const base = await baseRemplie();
  base.prix[0].prixCentimes += 1; // simulé : la base a dérivé
  const r = await ecrireCatalogueEnBase(base.client(), CAT, { aujourdhui: AUJOURDHUI });
  assert.equal(r.ok, false);
  assert.ok(r.signalements.some((s) => s.code === "ERR_VERSION_DEJA_IMPORTEE_DIFFERENTE"));
  assert.equal(r.operations.length, 0);
});

test("version en base inconnue des fichiers : refus", () => {
  const { produits } = attenduDepuisCatalogue(CAT);
  const a = produits[0];
  const existant: ProduitAvecPrixBase = {
    id: 1, cleCatalogue: a.cle, nom: a.nom, categorie: a.categorie, sousCategorie: a.sousCategorie,
    unite: a.unite, regimePrix: a.regimePrix, estFavori: a.estFavori, etages: null, actif: true, ajoutePar: null,
    prix: [{ id: 9, produitId: 1, prixCentimes: a.prix[0].prixCentimes, basePrix: a.prix[0].basePrix, valideDu: new Date("2026-08-01T00:00:00.000Z"), valideAu: new Date("2026-08-31T00:00:00.000Z"), tauxTvaEmporterPb: null, tauxTvaSurPlacePb: null, minimum: null, minimumParSymbole: null, maximum: null, versionCode: null }],
  };
  const plan = planifierEcriture(produits, [existant], AUJOURDHUI);
  assert.equal(plan.ok, false);
  assert.ok(plan.signalements.some((s) => s.code === "ERR_VERSION_INCONNUE_EN_BASE"));
});

test("changement d'unité ou de régime en base : refus", () => {
  const { produits } = attenduDepuisCatalogue(CAT);
  const kg = produits.find((p) => p.unite === "kg")!;
  const base = (x: Partial<ProduitAvecPrixBase>): ProduitAvecPrixBase => ({
    id: 1, cleCatalogue: kg.cle, nom: kg.nom, categorie: kg.categorie, sousCategorie: kg.sousCategorie,
    unite: kg.unite, regimePrix: kg.regimePrix, estFavori: kg.estFavori, etages: null, actif: true, ajoutePar: null, prix: [], ...x,
  });
  assert.ok(planifierEcriture([kg], [base({ unite: "piece" })], AUJOURDHUI).signalements.some((s) => s.code === "ERR_CHANGEMENT_UNITE"));
  assert.ok(planifierEcriture([kg], [base({ regimePrix: "C" })], AUJOURDHUI).signalements.some((s) => s.code === "ERR_CHANGEMENT_REGIME"));
});

test("panne en cours d'écriture : la transaction n'écrit rien", async () => {
  const base = new FausseBase(AUJOURDHUI);
  base.echouerA = 200;
  await assert.rejects(ecrireCatalogueEnBase(base.client(), CAT, { aujourdhui: AUJOURDHUI }));
  assert.equal(base.produits.length, 0);
  assert.equal(base.prix.length, 0);
});

// ------------------------------------------------------------ Étages (délai « gâteau à étages »)

/** Produits dont l'affiche porte des étages, lus dans les fichiers (aucun identifiant en dur). */
function produitsAEtages() {
  return attenduDepuisCatalogue(CAT).produits.filter((p) => p.etages !== null);
}

test("étages : l'affiche porte ceux des pièces montées 2 et 3 étages", () => {
  const aEtages = produitsAEtages();
  // Renommées par le propriétaire le 22/10/2026 (ex-« Gâteau de mariage » = 2 étages).
  assert.ok(aEtages.some((p) => p.cle === "gateaux-sur-commande/gateau-de-mariage" && p.etages === 2), "pièce montée 2 étages sans étages");
  assert.ok(aEtages.some((p) => p.cle === "gateaux-sur-commande/piece-montee" && p.etages === 3), "pièce montée 3 étages sans étages");
  for (const p of aEtages) {
    assert.ok(Number.isInteger(p.etages) && p.etages! >= 2, `${p.nom} : ${p.etages}`);
    assert.equal(p.regimePrix, "C");
  }
});

test("étages : relus en base (getPrix, listerParCategorie) — pièce montée et mariage ≥ 2", async () => {
  const base = await baseRemplie();
  const lecteur = creerLecteurBase(base.source());
  for (const p of produitsAEtages()) {
    const r = await lecteur.getPrix(p.cle, "2026-10-20");
    assert.ok(r.ok, p.cle);
    assert.equal(r.donnees.etages, p.etages);
    assert.ok(r.donnees.etages! >= 2);
  }
  const rayons = await lecteur.listerParCategorie("2026-10-20");
  assert.ok(rayons.ok);
  const tous = rayons.donnees.flatMap((x) => x.produits);
  const aEtages = tous.filter((x) => x.prix.etages !== null);
  assert.equal(aEtages.length, produitsAEtages().length);
  // Aucun produit du comptoir n'hérite d'étages.
  assert.ok(tous.filter((x) => x.produit.regimePrix === "A").every((x) => x.prix.etages === null));
});

test("étages : une base importée SANS étages est complétée au réimport, prix intacts, puis idempotente", async () => {
  const base = await baseRemplie();
  const cles = new Set(produitsAEtages().map((p) => p.cle));
  for (const p of base.produits) if (cles.has(p.cleCatalogue)) p.etages = null; // import d'avant la colonne
  const prixAvant = JSON.stringify(base.prix);

  const r = await ecrireCatalogueEnBase(base.client(), CAT, { aujourdhui: AUJOURDHUI });
  assert.ok(r.ok && r.ecrit, JSON.stringify(r.signalements.filter((s) => s.niveau === "bloquant")));
  assert.equal(r.resume.produitsModifies, cles.size);
  assert.equal(r.resume.versionsInserees, 0);
  assert.equal(r.resume.versionsFermees, 0);
  assert.ok(r.operations.every((o) => o.type === "modifierProduit" && Object.keys(o.champs).join() === "etages"));
  assert.equal(JSON.stringify(base.prix), prixAvant, "aucune version de prix touchée");
  for (const p of base.produits) if (cles.has(p.cleCatalogue)) assert.ok(p.etages! >= 2);

  const encore = await ecrireCatalogueEnBase(base.client(), CAT, { aujourdhui: AUJOURDHUI });
  assert.equal(encore.ecrit, false);
  assert.equal(encore.operations.length, 0);
});

test("étages : un fichier sans étages n'efface jamais ceux de la base", () => {
  const a = produitsAEtages()[0];
  const sansEtages = { ...a, etages: null };
  const existant: ProduitAvecPrixBase = {
    id: 1, cleCatalogue: a.cle, nom: a.nom, categorie: a.categorie, sousCategorie: a.sousCategorie,
    unite: a.unite, regimePrix: a.regimePrix, estFavori: a.estFavori, etages: a.etages, actif: true, ajoutePar: null, prix: [],
  };
  const plan = planifierEcriture([sansEtages], [existant], AUJOURDHUI);
  assert.ok(plan.ok);
  assert.ok(!plan.operations.some((o) => o.type === "modifierProduit" && "etages" in o.champs));
  assert.ok(plan.signalements.some((s) => s.code === "INFO_HYPOTHESE"));
});

// ------------------------------------------------------------ Produits ajoutés dans les réglages

/** Produit ajouté par le manager (ajoutePar renseigné), absent ou non des fichiers. */
function produitAjoute(cle: string, x: Partial<ProduitAvecPrixBase> = {}): ProduitAvecPrixBase {
  return {
    id: 900, cleCatalogue: cle, nom: "Ajout test", categorie: "Gâteaux et tartes", sousCategorie: null,
    unite: "piece", regimePrix: "A", estFavori: false, etages: null, actif: true, ajoutePar: "Gérant test", prix: [], ...x,
  };
}

test("produit ajouté absent des fichiers : aucune opération, aucun AVERT_PRODUIT_HORS_FICHIERS", () => {
  const { produits } = attenduDepuisCatalogue(CAT);
  const plan = planifierEcriture(produits, [produitAjoute("ajout/absent-des-fichiers")], AUJOURDHUI);
  assert.ok(plan.ok);
  assert.ok(!plan.signalements.some((s) => s.code === "AVERT_PRODUIT_HORS_FICHIERS"));
  assert.ok(!plan.operations.some((o) => ("cle" in o && o.cle === "ajout/absent-des-fichiers") || (o.type === "modifierProduit" && o.idBase === 900)));
});

test("produit ajouté dont la clé est dans un fichier : intact, un INFO_GERE_DANS_REGLAGES, les autres traités", () => {
  const { produits } = attenduDepuisCatalogue(CAT);
  const [premier, ...autres] = produits;
  const existant = produitAjoute(premier.cle, { nom: "Autre nom", categorie: "Autre rayon", unite: premier.unite === "kg" ? "piece" : "kg", actif: false });
  const plan = planifierEcriture(produits, [existant], AUJOURDHUI);
  assert.ok(plan.ok, JSON.stringify(plan.signalements.filter((s) => s.niveau === "bloquant")));
  const infos = plan.signalements.filter((s) => s.code === "INFO_GERE_DANS_REGLAGES");
  assert.equal(infos.length, 1);
  assert.equal(infos[0].niveau, "information");
  assert.equal(infos[0].produitId, premier.cle);
  assert.ok(!plan.operations.some((o) => (o.type === "creerProduit" ? o.produit.cle : o.cle) === premier.cle));
  assert.ok(!plan.operations.some((o) => o.type === "modifierProduit" && o.idBase === 900));
  assert.equal(plan.resume.produitsCrees, autres.length);
});

test("produit importé (ajoutePar null) hors fichiers : AVERT_PRODUIT_HORS_FICHIERS comme avant", () => {
  const { produits } = attenduDepuisCatalogue(CAT);
  const plan = planifierEcriture(produits, [produitAjoute("import/hors-fichiers", { ajoutePar: null })], AUJOURDHUI);
  assert.ok(plan.signalements.some((s) => s.code === "AVERT_PRODUIT_HORS_FICHIERS" && s.produitId === "import/hors-fichiers"));
});

/** Même ligne SANS la propriété `ajoutePar` (base lue sans la colonne, vieux client) : jamais lue comme « ajoutée ». */
function sansAjoutePar<T extends { ajoutePar?: string | null }>(x: T): T {
  const copie = { ...x };
  delete copie.ajoutePar;
  return copie;
}

test("ligne sans la propriété ajoutePar : traitée comme un produit importé, plan identique à ajoutePar null", () => {
  const { produits } = attenduDepuisCatalogue(CAT);
  const [premier] = produits;
  // Une ligne dont la clé est dans les fichiers, une ligne hors fichiers.
  const dansFichiers = produitAjoute(premier.cle, { id: 901, ajoutePar: null, nom: "Autre nom" });
  const horsFichiers = produitAjoute("import/hors-fichiers", { id: 902, ajoutePar: null });
  const avecNull = planifierEcriture(produits, [dansFichiers, horsFichiers], AUJOURDHUI);
  const sansChamp = planifierEcriture(produits, [sansAjoutePar(dansFichiers), sansAjoutePar(horsFichiers)], AUJOURDHUI);
  assert.deepEqual(sansChamp.operations, avecNull.operations);
  assert.deepEqual(sansChamp.signalements, avecNull.signalements);
  assert.ok(!sansChamp.signalements.some((s) => s.code === "INFO_GERE_DANS_REGLAGES"));
  assert.ok(sansChamp.signalements.some((s) => s.code === "AVERT_PRODUIT_HORS_FICHIERS" && s.produitId === "import/hors-fichiers"));
});

test("lecture : ligne retirée sans la propriété ajoutePar → retire false (seul un vrai nom de manager compte)", () => {
  const ligne: LigneProduitBase & { regimePrix: "A" } = {
    id: 1, cleCatalogue: "import/inactif", nom: "Importé inactif", categorie: "Boulangerie", sousCategorie: null,
    unite: "piece", regimePrix: "A", estFavori: false, etages: null, actif: false, ajoutePar: null,
  };
  assert.equal(produitDepuisBase(ligne, null).retire, false);
  assert.equal(produitDepuisBase(sansAjoutePar(ligne), null).retire, false);
  assert.equal(produitDepuisBase({ ...ligne, ajoutePar: "Gérant test" }, null).retire, true);
});

// ------------------------------------------------------------ Prix tenu par le manager (R81)

/** Deux produits importés du comptoir, réduits à leur première version (en vigueur, sans fin), prix différents. */
function deuxProduitsUneVersion(): [ProduitAttendu, ProduitAttendu] {
  const { produits } = attenduDepuisCatalogue(CAT);
  const candidats = produits
    .filter((p) => p.actif && p.unite === "piece" && p.regimePrix === "A" && p.prix.length > 0 && p.prix[0].valideDu < AUJOURDHUI)
    .map((p): ProduitAttendu => ({ ...p, prix: [{ ...p.prix[0], valideAu: null }] }));
  const premier = candidats[0];
  const second = candidats.find((p) => p.prix[0].prixCentimes !== premier.prix[0].prixCentimes)!;
  return [premier, second];
}

let sequence = 5000;
function ligneBase(produitId: number, x: Omit<Partial<LignePrixBase>, "valideDu" | "valideAu"> & { valideDu: DateISO; valideAu?: DateISO | null }): LignePrixBase {
  const { valideDu, valideAu, ...reste } = x;
  return {
    id: ++sequence, produitId, prixCentimes: 0, basePrix: "piece", valideDu: new Date(`${valideDu}T00:00:00.000Z`),
    valideAu: valideAu ? new Date(`${valideAu}T00:00:00.000Z`) : null,
    tauxTvaEmporterPb: null, tauxTvaSurPlacePb: null, minimum: null, minimumParSymbole: null, maximum: null, versionCode: null, ...reste,
  };
}

/** Produit importé tel que la base le porte : la version du fichier, puis (si `prixManager`) celle du manager. */
function existantDuFichier(a: ProduitAttendu, id: number, prixManager: number | null): ProduitAvecPrixBase {
  const v = a.prix[0];
  const duFichier = ligneBase(id, {
    valideDu: v.valideDu, valideAu: prixManager === null ? null : veille(AUJOURDHUI), prixCentimes: v.prixCentimes, basePrix: v.basePrix,
    minimum: v.minimum, minimumParSymbole: v.minimumParSymbole, maximum: v.maximum, versionCode: v.versionCode, source: v.source,
  });
  const prix = [duFichier];
  if (prixManager !== null) prix.push(ligneBase(id, { valideDu: AUJOURDHUI, prixCentimes: prixManager, basePrix: v.basePrix, versionCode: null, source: SOURCE_PRIX_REGLAGES }));
  return {
    id, cleCatalogue: a.cle, nom: a.nom, categorie: a.categorie, sousCategorie: a.sousCategorie, unite: a.unite, regimePrix: a.regimePrix,
    estFavori: a.estFavori, etages: a.etages, actif: true, ajoutePar: null, prix,
  };
}

/** Le fichier décrit en plus un nouveau tarif au 1er du mois suivant. */
function avecNouveauTarif(a: ProduitAttendu, nouveauPrix: number): ProduitAttendu {
  const v = a.prix[0];
  return {
    ...a,
    prix: [{ ...v, valideAu: "2026-10-31" }, { ...v, valideDu: "2026-11-01", valideAu: null, prixCentimes: nouveauPrix, versionCode: "tarif_essai_manager" }],
  };
}

test("prix du manager gardé : fichiers inchangés → plan sans opération, un INFO_PRIX_MANAGER_GARDE avec les deux prix", () => {
  const [a, autre] = deuxProduitsUneVersion();
  const plan = planifierEcriture([a], [existantDuFichier(a, 700, autre.prix[0].prixCentimes)], AUJOURDHUI);
  assert.ok(plan.ok, JSON.stringify(plan.signalements));
  assert.equal(plan.operations.length, 0);
  const infos = plan.signalements.filter((s) => s.code === "INFO_PRIX_MANAGER_GARDE");
  assert.equal(infos.length, 1);
  assert.equal(infos[0].niveau, "information");
  assert.equal(infos[0].produitId, a.cle);
  assert.ok(infos[0].message.includes(`${formaterEuros(autre.prix[0].prixCentimes)} gardé`), infos[0].message);
  assert.ok(infos[0].message.includes(`${formaterEuros(a.prix[0].prixCentimes)} ignoré`), infos[0].message);
  assert.ok(infos[0].message.includes("Réglages → Produits"));
  assert.equal(plan.resume.produitsInchanges, 0);
});

test("prix du manager gardé : nouveau tarif dans les fichiers → l'autre produit est fermé et inséré, celui du manager n'a aucune opération de prix", () => {
  const [m, n] = deuxProduitsUneVersion();
  const nouveau = m.prix[0].prixCentimes;
  const plan = planifierEcriture(
    [avecNouveauTarif(m, nouveau), avecNouveauTarif(n, nouveau)],
    [existantDuFichier(m, 701, n.prix[0].prixCentimes), existantDuFichier(n, 702, null)],
    AUJOURDHUI,
  );
  assert.ok(plan.ok, JSON.stringify(plan.signalements.filter((s) => s.niveau === "bloquant")));
  const duN = plan.operations.filter((o) => "cle" in o && o.cle === n.cle).map((o) => o.type);
  assert.deepEqual(duN, ["fermerVersion", "insererVersion"]);
  assert.ok(!plan.operations.some((o) => "cle" in o && o.cle === m.cle));
  assert.equal(plan.resume.versionsFermees, 1);
  assert.equal(plan.resume.versionsInserees, 1);
});

test("prix du manager gardé : le fichier renomme le produit → fiche modifiée, prix non touchés", () => {
  const [a, autre] = deuxProduitsUneVersion();
  const plan = planifierEcriture([{ ...a, nom: `${a.nom} (nouveau nom)` }], [existantDuFichier(a, 703, autre.prix[0].prixCentimes)], AUJOURDHUI);
  assert.ok(plan.ok);
  const modifs = plan.operations.filter((o) => o.type === "modifierProduit");
  assert.equal(modifs.length, 1);
  assert.equal(plan.operations.length, 1);
  assert.ok(plan.signalements.some((s) => s.code === "INFO_PRIX_MANAGER_GARDE"));
});

test("prix du manager gardé : prix du fichier identique → aucun signalement, compté inchangé", () => {
  const [a] = deuxProduitsUneVersion();
  const plan = planifierEcriture([a], [existantDuFichier(a, 704, a.prix[0].prixCentimes)], AUJOURDHUI);
  assert.ok(plan.ok);
  assert.equal(plan.operations.length, 0);
  assert.equal(plan.signalements.length, 0);
  assert.equal(plan.resume.produitsInchanges, 1);
});

test("version inconnue en base SANS version du manager : ERR_VERSION_INCONNUE_EN_BASE comme avant", () => {
  const [a, autre] = deuxProduitsUneVersion();
  const existant = existantDuFichier(a, 705, null);
  existant.prix.push(ligneBase(705, { valideDu: "2026-01-01", valideAu: "2026-01-31", prixCentimes: autre.prix[0].prixCentimes, source: "tarif_ancien" }));
  const plan = planifierEcriture([a], [existant], AUJOURDHUI);
  assert.equal(plan.ok, false);
  assert.ok(plan.signalements.some((s) => s.code === "ERR_VERSION_INCONNUE_EN_BASE"));
  assert.ok(!plan.signalements.some((s) => s.code === "INFO_PRIX_MANAGER_GARDE"));
});

test("produit ajouté (R77) avec une version du manager : toujours INFO_GERE_DANS_REGLAGES, jamais INFO_PRIX_MANAGER_GARDE", () => {
  const [a, autre] = deuxProduitsUneVersion();
  const existant = { ...existantDuFichier(a, 706, autre.prix[0].prixCentimes), ajoutePar: "Gérant test" };
  const plan = planifierEcriture([a], [existant], AUJOURDHUI);
  assert.ok(plan.signalements.some((s) => s.code === "INFO_GERE_DANS_REGLAGES"));
  assert.ok(!plan.signalements.some((s) => s.code === "INFO_PRIX_MANAGER_GARDE"));
  assert.equal(plan.operations.length, 0);
});

/** Le fichier retire le produit : sa dernière version se ferme le `fin`, il n'est plus au dernier tarif. */
function retireLe(a: ProduitAttendu, fin: DateISO): ProduitAttendu {
  return { ...a, actif: false, prix: [{ ...a.prix[0], valideAu: fin }] };
}
const FIN_DU_MOIS = "2026-10-31";
const MINIMUM_FICHIER = 10;
const MAXIMUM_FICHIER = 20;

test("prix du manager + produit retiré par le fichier : la version du manager se ferme à la date du fichier, avec AVERT_PRODUIT_MANAGER_RETIRE", () => {
  const [a, autre] = deuxProduitsUneVersion();
  const existant = existantDuFichier(a, 720, autre.prix[0].prixCentimes);
  const versionManager = existant.prix[1];
  const plan = planifierEcriture([retireLe(a, FIN_DU_MOIS)], [existant], AUJOURDHUI);
  assert.ok(plan.ok, JSON.stringify(plan.signalements));
  const fermetures = plan.operations.filter((o) => o.type === "fermerVersion");
  assert.deepEqual(fermetures, [{ type: "fermerVersion", prixProduitId: versionManager.id, cle: a.cle, valideAu: FIN_DU_MOIS }]);
  assert.ok(!plan.operations.some((o) => o.type === "insererVersion"), "aucun prix du fichier n'est inséré");
  assert.ok(plan.operations.some((o) => o.type === "modifierProduit" && o.champs.actif === false), "la fiche passe inactive, comme avant");
  const avert = plan.signalements.filter((s) => s.code === "AVERT_PRODUIT_MANAGER_RETIRE");
  assert.equal(avert.length, 1);
  assert.equal(avert[0].niveau, "avertissement");
  assert.equal(avert[0].produitId, a.cle);
  assert.ok(avert[0].message.includes("retiré du tarif le 31/10/2026"), avert[0].message);
  assert.ok(avert[0].message.includes("s’arrête ce jour-là"), avert[0].message);
  assert.equal(plan.resume.versionsFermees, 1);
});

test("prix du manager + produit retiré : relancer l'import une fois la fermeture faite ne change plus rien", () => {
  const [a, autre] = deuxProduitsUneVersion();
  const existant = existantDuFichier(a, 721, autre.prix[0].prixCentimes);
  existant.prix[1].valideAu = new Date(`${FIN_DU_MOIS}T00:00:00.000Z`);
  existant.actif = false;
  const plan = planifierEcriture([retireLe(a, FIN_DU_MOIS)], [existant], AUJOURDHUI);
  assert.ok(plan.ok);
  assert.equal(plan.operations.length, 0);
  assert.ok(!plan.signalements.some((s) => s.code === "AVERT_PRODUIT_MANAGER_RETIRE"));
});

test("prix du manager + produit toujours au tarif : aucune fermeture, aucun AVERT_PRODUIT_MANAGER_RETIRE", () => {
  const [a, autre] = deuxProduitsUneVersion();
  const plan = planifierEcriture([a], [existantDuFichier(a, 722, autre.prix[0].prixCentimes)], AUJOURDHUI);
  assert.ok(plan.ok);
  assert.ok(!plan.operations.some((o) => o.type === "fermerVersion"));
  assert.ok(!plan.signalements.some((s) => s.code === "AVERT_PRODUIT_MANAGER_RETIRE"));
});

test("prix du manager + retrait à une date déjà passée : ERR_DATE_EFFET_PASSEE, comme un produit ordinaire, rien d'écrit", () => {
  const [a, autre] = deuxProduitsUneVersion();
  const existant = existantDuFichier(a, 723, autre.prix[0].prixCentimes);
  // Prix du manager en vigueur depuis début octobre ; le fichier retire le produit au 5.
  existant.prix[0].valideAu = new Date("2026-09-30T00:00:00.000Z");
  existant.prix[1].valideDu = new Date("2026-10-01T00:00:00.000Z");
  const plan = planifierEcriture([retireLe(a, "2026-10-05")], [existant], AUJOURDHUI);
  assert.equal(plan.ok, false);
  assert.ok(plan.signalements.some((s) => s.code === "ERR_DATE_EFFET_PASSEE" && s.produitId === a.cle));
  assert.equal(plan.operations.length, 0);
});

test("prix du manager prévu APRÈS la date de retrait du fichier : refus ERR_PERIODE_DIFFERENTE (jamais de suppression)", () => {
  const [a, autre] = deuxProduitsUneVersion();
  const existant = existantDuFichier(a, 724, autre.prix[0].prixCentimes); // prix du manager dès aujourd'hui
  const plan = planifierEcriture([retireLe(a, veille(AUJOURDHUI))], [existant], AUJOURDHUI);
  assert.equal(plan.ok, false);
  assert.ok(plan.signalements.some((s) => s.code === "ERR_PERIODE_DIFFERENTE" && s.produitId === a.cle));
  assert.ok(!plan.signalements.some((s) => s.code === "AVERT_PRODUIT_MANAGER_RETIRE"));
});

test("prix du manager + minimum changé dans le fichier, même prix : AVERT_SEUIL_TARIF_IGNORE, aucune opération", () => {
  const [a] = deuxProduitsUneVersion();
  const existant = existantDuFichier(a, 725, a.prix[0].prixCentimes);
  const fichier: ProduitAttendu = { ...a, prix: [{ ...a.prix[0], minimum: MINIMUM_FICHIER }] };
  const plan = planifierEcriture([fichier], [existant], AUJOURDHUI);
  assert.ok(plan.ok, JSON.stringify(plan.signalements));
  assert.equal(plan.operations.length, 0);
  assert.ok(!plan.signalements.some((s) => s.code === "INFO_PRIX_MANAGER_GARDE"), "prix égaux : pas d'info de prix");
  const avert = plan.signalements.filter((s) => s.code === "AVERT_SEUIL_TARIF_IGNORE");
  assert.equal(avert.length, 1);
  assert.equal(avert[0].niveau, "avertissement");
  assert.ok(avert[0].message.includes("le fichier change le minimum, mais"), avert[0].message);
  assert.ok(avert[0].message.includes("rien n’est modifié"), avert[0].message);
});

test("prix du manager + minimum, maximum et unité de prix changés : un seul avertissement qui les nomme tous", () => {
  const [a] = deuxProduitsUneVersion();
  const existant = existantDuFichier(a, 726, a.prix[0].prixCentimes);
  const fichier: ProduitAttendu = { ...a, prix: [{ ...a.prix[0], minimum: MINIMUM_FICHIER, maximum: MAXIMUM_FICHIER, basePrix: "personne" }] };
  const plan = planifierEcriture([fichier], [existant], AUJOURDHUI);
  assert.equal(plan.operations.length, 0);
  const avert = plan.signalements.filter((s) => s.code === "AVERT_SEUIL_TARIF_IGNORE");
  assert.equal(avert.length, 1);
  assert.ok(avert[0].message.includes("le minimum, le maximum et l’unité de prix"), avert[0].message);
});

test("prix du manager + seuils et prix égaux (minimum renseigné des deux côtés) : aucun signalement", () => {
  const [a] = deuxProduitsUneVersion();
  const fichier: ProduitAttendu = { ...a, prix: [{ ...a.prix[0], minimum: MINIMUM_FICHIER }] };
  const existant = existantDuFichier(fichier, 727, a.prix[0].prixCentimes);
  existant.prix[1].minimum = MINIMUM_FICHIER;
  const plan = planifierEcriture([fichier], [existant], AUJOURDHUI);
  assert.ok(plan.ok);
  assert.equal(plan.operations.length, 0);
  assert.equal(plan.signalements.length, 0, JSON.stringify(plan.signalements));
  assert.equal(plan.resume.produitsInchanges, 1);
});

// ------------------------------------------------------------ Lecture : échecs typés

test("base sans catalogue : ERR_CATALOGUE_ABSENT, jamais de repli", async () => {
  const lecteur = creerLecteurBase(SOURCE_SANS_CATALOGUE);
  const id = [...CAT.produits.keys()][0];
  const p = await lecteur.getPrix(id, "2026-10-20");
  assert.equal(!p.ok && p.code, "ERR_CATALOGUE_ABSENT");
  const f = await lecteur.getProduit(id);
  assert.equal(!f.ok && f.code, "ERR_CATALOGUE_ABSENT");
  const l = await lecteur.listerParCategorie("2026-10-20");
  assert.equal(!l.ok && l.code, "ERR_CATALOGUE_ABSENT");
  assert.ok(!l.ok && !/ERR_|undefined/.test(l.message), "message humain (LOI 9)");
});

test("produit sans régime en base : ERR_PRODUIT_SANS_REGIME (getProduit, getPrix), absent des listes", async () => {
  const base = await baseRemplie();
  const cible = base.produits[0];
  cible.regimePrix = null;
  const lecteur = creerLecteurBase(base.source());
  const f = await lecteur.getProduit(cible.cleCatalogue);
  assert.equal(!f.ok && f.code, "ERR_PRODUIT_SANS_REGIME");
  assert.equal(!f.ok && f.champ, "produitId");
  assert.ok(!f.ok && f.message.includes(cible.nom), "le message nomme le produit");
  const p = await lecteur.getPrix(cible.cleCatalogue, "2026-10-20");
  assert.equal(!p.ok && p.code, "ERR_PRODUIT_SANS_REGIME");
  const l = await lecteur.listerParCategorie("2026-10-20");
  assert.ok(l.ok && !l.donnees.some((r) => r.produits.some((x) => x.produit.id === cible.cleCatalogue)));
});

test("catalogue présent : clé inconnue, date illisible, date sans tarif", async () => {
  const base = await baseRemplie();
  const lecteur = creerLecteurBase(base.source());
  const inconnu = await lecteur.getPrix("n-existe/pas", "2026-10-20");
  assert.equal(!inconnu.ok && inconnu.code, "ERR_PRODUIT_INCONNU");
  const id = [...CAT.produits.keys()][0];
  const illisible = await lecteur.getPrix(id, "2026-02-30");
  assert.equal(!illisible.ok && illisible.code, "ERR_SAISIE_INVALIDE");
  const avant = await lecteur.getPrix(id, "2026-08-31");
  assert.equal(!avant.ok && avant.code, "ERR_TARIF_ABSENT");
  assert.ok(!avant.ok && !/ERR_|undefined/.test(avant.message), "message humain (LOI 9)");
});

// ------------------------------------------------------------ Adaptateur Prisma

test("adaptateur Prisma : vise ProduitCatalogue, ne touche jamais « Produit » (inventaire)", async () => {
  const appels: string[] = [];
  const espion = (modele: string) =>
    new Proxy({}, { get: (_t, methode: string) => async (args: { data?: { cleCatalogue: string }[] }) => {
      appels.push(`${modele}.${methode}`);
      if (methode === "count") return 0;
      if (methode === "findMany") return [];
      if (methode === "createManyAndReturn") return (args.data ?? []).map((d, i) => ({ id: i + 1, cleCatalogue: d.cleCatalogue }));
      if (methode === "createMany") return { count: 0 };
      return null;
    } });
  const inventaire = new Proxy({}, { get: () => { throw new Error("la table Produit (inventaire) a été touchée"); } });
  const client = { produit: inventaire, produitCatalogue: espion("produitCatalogue"), prixProduit: espion("prixProduit") } as unknown as ClientPrismaAvecTransaction;
  (client as unknown as { $transaction: unknown }).$transaction = async (f: (tx: unknown) => Promise<unknown>) => f(client);
  assert.ok(connaitProduitCatalogue(client));
  assert.equal(connaitProduitCatalogue({ produit: {} }), false);
  const src = sourcePrisma(client);
  await src.lireProduit("x");
  await src.lireProduitsAuTarif(new Date());
  await src.compterPrixCatalogue();
  await ecrireCatalogueEnBase(clientEcriturePrisma(client), CAT, { aujourdhui: AUJOURDHUI });
  assert.ok(appels.length > 0 && appels.every((a) => a.startsWith("produitCatalogue.") || a.startsWith("prixProduit.")), appels.join(","));
});

// ------------------------------------------------------------ Identifiants corrigés (bûches et Cœurs, 11/11/2026)

/** Lignes du tarif comptoir dont l'identifiant a été corrigé (nouvelle clé, ancienne clé, colonne sous_categorie). */
function lignesCorrigees(): { cle: string; ancienne: string; colonne: string; nom: string }[] {
  const csv = readFileSync(join(DOSSIER_DATA_PAR_DEFAUT, "catalogue_prix_2026-09.csv"), "utf8");
  const lignes = analyserCsv(csv).slice(1).map((l) => l.champs);
  return Object.entries(CLES_REMPLACEES).map(([cle, ancienne]) => {
    const l = lignes.find((c) => identifiantProduit(c[0], c[1], "") === cle);
    assert.ok(l, `${cle} absent du tarif`);
    return { cle, ancienne, colonne: l[2], nom: l[1] };
  });
}

/** Base telle que les imports PRÉCÉDENTS l'ont laissée : clé longue, goûts en sous-catégorie. */
async function baseAvantCorrection() {
  const base = await baseRemplie();
  for (const { cle, ancienne, colonne } of lignesCorrigees()) {
    const p = base.produits.find((x) => x.cleCatalogue === cle)!;
    p.cleCatalogue = ancienne;
    p.sousCategorie = colonne;
  }
  return base;
}

test("identifiants corrigés : l'ancienne clé est exactement celle des imports précédents (rayon/produit/goûts)", () => {
  const corrigees = lignesCorrigees();
  assert.equal(corrigees.length, 9);
  for (const { cle, ancienne, colonne } of corrigees) {
    assert.equal(ancienne, `${cle}/${identifiantProduit("", "", colonne)}`);
    assert.ok(CAT.produits.has(cle), `${cle} absent du catalogue`);
    assert.ok(!CAT.produits.has(ancienne), `${ancienne} encore au catalogue`);
  }
});

test("identifiants corrigés : la fiche existante est RENOMMÉE — même ligne, mêmes prix, rien de créé", async () => {
  const base = await baseAvantCorrection();
  const corrigees = lignesCorrigees();
  const avant = new Map(corrigees.map(({ cle, ancienne }) => [cle, { ...base.produits.find((p) => p.cleCatalogue === ancienne)! }]));
  const prixAvant = JSON.stringify(base.prix);
  const nbProduits = base.produits.length;

  const r = await ecrireCatalogueEnBase(base.client(), CAT, { aujourdhui: AUJOURDHUI });
  assert.ok(r.ok && r.ecrit, JSON.stringify(r.signalements.filter((s) => s.niveau === "bloquant")));
  assert.equal(r.resume.produitsCrees, 0);
  assert.equal(r.resume.produitsModifies, 9);
  assert.equal(r.resume.versionsFermees, 0);
  assert.equal(r.resume.versionsInserees, 0);
  assert.equal(base.produits.length, nbProduits, "aucun produit en double");
  assert.equal(JSON.stringify(base.prix), prixAvant, "aucun prix touché (LOI 1)");
  assert.ok(!r.signalements.some((s) => s.code === "AVERT_PRODUIT_HORS_FICHIERS"));
  assert.equal(r.signalements.filter((s) => s.code === "AVERT_LIBELLE_MODIFIE").length, 9, "chaque renommage est dit au gérant");

  const lecteur = creerLecteurBase(base.source());
  for (const { cle, ancienne, nom } of corrigees) {
    const a = avant.get(cle)!;
    const b = base.produits.find((p) => p.cleCatalogue === cle)!;
    assert.ok(b, `${cle} absent de la base`);
    // Même ligne : les commandes passées (LigneCommande.produitCatalogueId) pointent toujours dessus.
    assert.equal(b.id, a.id);
    assert.equal(b.nom, nom);
    assert.equal(b.sousCategorie, null);
    assert.deepEqual({ ...b, cleCatalogue: "", sousCategorie: null }, { ...a, cleCatalogue: "", sousCategorie: null });
    assert.ok(!base.produits.some((p) => p.cleCatalogue === ancienne));
    for (const date of ["2026-09-15", "2026-10-20"]) {
      const attendu = getPrix(CAT, cle, date);
      const lu = await lecteur.getPrix(cle, date);
      assert.ok(attendu.ok && lu.ok, cle);
      assert.equal(lu.donnees.prixCentimes, attendu.donnees.prixCentimes);
      assert.equal(lu.donnees.produitIdBase, a.id);
    }
    const ancien = await lecteur.getProduit(ancienne);
    assert.equal(!ancien.ok && ancien.code, "ERR_PRODUIT_INCONNU");
  }

  // Et c'est à nouveau idempotent.
  const encore = await ecrireCatalogueEnBase(base.client(), CAT, { aujourdhui: AUJOURDHUI });
  assert.ok(encore.ok);
  assert.equal(encore.ecrit, false);
  assert.equal(encore.operations.length, 0);
});

test("identifiants corrigés : ancienne ET nouvelle clé déjà en base → rien n'est renommé, l'ancienne est signalée", async () => {
  const base = await baseRemplie();
  const { cle, ancienne, colonne } = lignesCorrigees()[0];
  const nouveau = base.produits.find((p) => p.cleCatalogue === cle)!;
  base.produits.push({ ...nouveau, id: 100000, cleCatalogue: ancienne, sousCategorie: colonne });
  const r = await ecrireCatalogueEnBase(base.client(), CAT, { aujourdhui: AUJOURDHUI });
  assert.ok(r.ok);
  assert.equal(r.ecrit, false);
  assert.ok(r.signalements.some((s) => s.code === "AVERT_PRODUIT_HORS_FICHIERS" && s.produitId === ancienne));
});

test("identifiants corrigés : panne pendant le renommage → rien n'est écrit", async () => {
  const base = await baseAvantCorrection();
  const avant = JSON.stringify(base.produits);
  base.echouerA = base.ecritures + 5;
  await assert.rejects(ecrireCatalogueEnBase(base.client(), CAT, { aujourdhui: AUJOURDHUI }));
  assert.equal(JSON.stringify(base.produits), avant);
});

// ------------------------------------------------------------ R81 (12/12/2026) : version posée par le manager, sans code de version

/** Écart d'essai entre l'ancien et le nouveau prix (le prix lui-même est relu dans le catalogue). */
const HAUSSE_ESSAI_CENTIMES = 10;
/** Jour du changement : après le dernier tarif comptoir des fichiers (version ouverte, valideAu NULL). */
const JOUR_CHANGEMENT = "2026-12-12";

test("R81 : produit importé dont la version de demain n'a pas de versionCode → aujourd'hui l'ancien prix, demain le nouveau, présent dans la liste de demain", async () => {
  const base = await baseRemplie();
  const demain = lendemain(JOUR_CHANGEMENT);
  // Une version à la pièce en vigueur aujourd'hui, ouverte, d'un produit importé.
  const enCours = base.prix.find(
    (l) => l.basePrix === "piece" && l.valideAu === null && dateBaseVersIso(l.valideDu) <= JOUR_CHANGEMENT && base.produits.some((x) => x.id === l.produitId && x.ajoutePar === null),
  );
  assert.ok(enCours, "version en cours d'un produit importé");
  const p = base.produits.find((x) => x.id === enCours.produitId)!;
  const ancien = enCours.prixCentimes;
  const nouveau = ancien + HAUSSE_ESSAI_CENTIMES;
  // Ce qu'écrit changerPrixDuTarif : version en cours fermée aujourd'hui, nouvelle version demain sans code.
  enCours.valideAu = new Date(`${JOUR_CHANGEMENT}T00:00:00.000Z`);
  base.prix.push({ ...enCours, id: 999_999, prixCentimes: nouveau, valideDu: new Date(`${demain}T00:00:00.000Z`), valideAu: null, versionCode: null });

  const lecteur = creerLecteurBase(base.source());
  const auj = await lecteur.getPrix(p.cleCatalogue, JOUR_CHANGEMENT);
  const dem = await lecteur.getPrix(p.cleCatalogue, demain);
  assert.ok(auj.ok && dem.ok);
  assert.equal(auj.donnees.prixCentimes, ancien);
  assert.equal(dem.donnees.prixCentimes, nouveau);
  assert.equal(dem.donnees.versionCode, "", "sans code de version : lu comme une chaîne vide, jamais un refus");
  assert.equal(dem.donnees.prixProduitId, 999_999);
  const liste = await lecteur.listerParCategorie(demain);
  assert.ok(liste.ok);
  const lignes = liste.donnees.flatMap((r) => r.produits).filter((x) => x.produit.id === p.cleCatalogue);
  assert.equal(lignes.length, 1, "une seule fois dans la liste de demain");
  assert.equal(lignes[0].prix.prixCentimes, nouveau);
});
