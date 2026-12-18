// node --test src/catalogue/taillesBase.test.ts
//
// R87 : journal des tailles de gâteaux (table ChangementTaille), sur un faux dépôt
// en mémoire et un faux catalogue. Aucun prix en dur : les montants sont des
// paramètres de test nommés (LOI 1).

import { test } from "node:test";
import assert from "node:assert/strict";
import { CORRESPONDANCES_COMPTOIR } from "./correspondancesComptoir.ts";
import { TAILLES_INTERDITES } from "../domaine/constantes.ts";
import { etatsDOrigine, type EtatTaille } from "../domaine/taillesReglables.ts";
import { signaler } from "../domaine/messages.ts";
import { succes } from "../domaine/resultat.ts";
import { definirDestination } from "../lib/journal.ts";
import { changerTaille, depotTaillesPrisma, lireGateauxReglables, lireTaillesInterdites, type CatalogueTailles, type DepotTailles } from "./taillesBase.ts";

definirDestination(() => {});

const F4 = "gateaux-et-tartes/fraisier/4p";
const F6 = "gateaux-et-tartes/fraisier/6p";
const F8 = "gateaux-et-tartes/fraisier/8p";
const CREME = "gateaux-sur-commande/creme-fraiche";
const PAR = "Salma";
const JOUR = "2026-12-18";
const PRIX_TEST = 2400;

interface LigneJournal { cle: string; partsMin: number | null; fermee: boolean; par: string }

function fauxDepot(initial: LigneJournal[] = []): DepotTailles & { journal: LigneJournal[]; verrous: number } {
  const journal = [...initial];
  const d = {
    journal,
    verrous: 0,
    async dernierParCle(): Promise<EtatTaille[]> {
      const m = new Map<string, EtatTaille>();
      for (const l of journal) m.set(l.cle, { cle: l.cle, partsMin: l.partsMin, fermee: l.fermee });
      return [...m.values()];
    },
    async ajouter(c: LigneJournal) {
      journal.push({ ...c });
    },
    async transaction<T>(travail: (tx: DepotTailles) => Promise<T>): Promise<T> {
      d.verrous += 1;
      return travail(d);
    },
  };
  return d;
}

const origine = (): LigneJournal[] => etatsDOrigine(TAILLES_INTERDITES).map((e) => ({ ...e, par: "Décision d'origine" }));

/** Faux catalogue : libellé « produit + sous-catégorie » ; prix partout sauf pour les clés `sansPrix`. */
function fauxCatalogue(sansPrix: readonly string[] = []): CatalogueTailles {
  return {
    async getProduit(cle) {
      const m = /^(.*)\/(\d+)p$/.exec(cle);
      const nom = (m ? m[1] : cle).split("/").pop()!.replace(/-/g, " ");
      const base = nom.charAt(0).toUpperCase() + nom.slice(1);
      return succes({ produit: base, sousCategorie: m ? `${m[2]}P` : "" } as never);
    },
    async getPrix(cle) {
      return sansPrix.includes(cle) ? signaler("ERR_PRODUIT_INCONNU", {}) : succes({ prixCentimes: PRIX_TEST } as never);
    },
  };
}

test("journal vide : la liste d'origine s'applique (on refuse, jamais « tout ouvert »)", async () => {
  const t = await lireTaillesInterdites(fauxDepot());
  assert.deepEqual(t, TAILLES_INTERDITES);
});

test("dépôt en erreur : la liste d'origine s'applique", async () => {
  const casse: DepotTailles = {
    async dernierParCle() { throw new Error("base absente"); },
    async ajouter() { throw new Error("base absente"); },
  };
  assert.deepEqual(await lireTaillesInterdites(casse), TAILLES_INTERDITES);
  const g = await lireGateauxReglables(JOUR, casse, fauxCatalogue());
  assert.equal(g.ok, true);
  if (g.ok) assert.equal(g.donnees.find((x) => x.gout === "Fraisier")?.tailles.find((t) => t.parts === 4)?.fermee, true);
});

test("rouvrir Fraisier 4P : lireTaillesInterdites ne le contient plus ; le journal garde les deux lignes signées", async () => {
  const depot = fauxDepot(origine());
  const r = await changerTaille({ cle: F4, fermer: false, par: PAR }, JOUR, depot, fauxCatalogue());
  assert.equal(r.ok, true);
  if (r.ok) assert.deepEqual(r.donnees, { cle: F4, partsMin: null, fermee: false });
  const t = await lireTaillesInterdites(depot);
  assert.equal(t.some((e) => e.produit === F4), false);
  assert.equal(t.some((e) => e.produit === CREME), true);
  const lignes = depot.journal.filter((l) => l.cle === F4);
  assert.deepEqual(lignes.map((l) => [l.fermee, l.par]), [[true, "Décision d'origine"], [false, PAR]]);
  assert.equal(depot.verrous, 1);
});

test("second changement identique : ERR_TAILLE_DEJA_DANS_CET_ETAT, rien n'est écrit", async () => {
  const depot = fauxDepot(origine());
  await changerTaille({ cle: F4, fermer: false, par: PAR }, JOUR, depot, fauxCatalogue());
  const avant = depot.journal.length;
  const r = await changerTaille({ cle: F4, fermer: false, par: PAR }, JOUR, depot, fauxCatalogue());
  assert.equal(r.ok, false);
  if (!r.ok) assert.equal(r.code, "ERR_TAILLE_DEJA_DANS_CET_ETAT");
  assert.equal(depot.journal.length, avant);
});

test("journal vide : fermer Fraisier 4P (déjà fermé d’origine) est refusé ; fermer Fraisier 6P passe", async () => {
  const depot = fauxDepot();
  const deja = await changerTaille({ cle: F4, fermer: true, par: PAR }, JOUR, depot, fauxCatalogue());
  assert.equal(deja.ok, false);
  const ok = await changerTaille({ cle: F6, fermer: true, par: PAR }, JOUR, depot, fauxCatalogue());
  assert.equal(ok.ok, true);
  assert.equal(depot.journal.length, 1);
});

test("signature et dernière taille : refus, rien n'est écrit", async () => {
  const depot = fauxDepot(origine());
  const sans = await changerTaille({ cle: F6, fermer: true, par: "  " }, JOUR, depot, fauxCatalogue());
  assert.equal(sans.ok === false && sans.code, "ERR_CHAMP_OBLIGATOIRE");
  await changerTaille({ cle: F6, fermer: true, par: PAR }, JOUR, depot, fauxCatalogue());
  const derniere = await changerTaille({ cle: F8, fermer: true, par: PAR }, JOUR, depot, fauxCatalogue());
  assert.equal(derniere.ok === false && derniere.code, "ERR_DERNIERE_TAILLE_OUVERTE");
  assert.equal(depot.journal.filter((l) => l.cle === F8).length, 0);
});

test("taille non réglable : refus avec le libellé du catalogue", async () => {
  const r = await changerTaille({ cle: "gateaux-et-tartes/bavarois/10p", fermer: true, par: PAR }, JOUR, fauxDepot(origine()), fauxCatalogue());
  assert.equal(r.ok === false && r.code, "ERR_TAILLE_NON_REGLABLE");
});

test("dépôt qui jette pendant l'écriture : échec typé, pas d'exception", async () => {
  const casse: DepotTailles = {
    async dernierParCle() { return []; },
    async ajouter() { throw new Error("coupure"); },
  };
  const r = await changerTaille({ cle: F6, fermer: true, par: PAR }, JOUR, casse, fauxCatalogue());
  assert.equal(r.ok, false);
});

test("gateaux réglables : libellés et prix du catalogue ; une taille sans prix n'est pas listée ; la case à seuil garde un prix nul", async () => {
  const depot = fauxDepot(origine());
  const r = await lireGateauxReglables(JOUR, depot, fauxCatalogue([F8]));
  assert.equal(r.ok, true);
  if (!r.ok) return;
  const fraisier = r.donnees.find((g) => g.gout === "Fraisier")!;
  assert.deepEqual(fraisier.tailles.map((t) => t.parts), [4, 6]);
  assert.equal(fraisier.tailles[0]!.libelle, "Fraisier 4P");
  assert.equal(fraisier.tailles[0]!.prixCentimes, PRIX_TEST);
  assert.equal(fraisier.tailles[0]!.fermee, true);
  const creme = r.donnees.find((g) => g.surCommande === CREME)!;
  const seuil = creme.tailles.find((t) => t.partsMin !== null)!;
  assert.equal(seuil.prixCentimes, null);
  assert.equal(seuil.fermee, true);
  assert.equal(CORRESPONDANCES_COMPTOIR.some((c) => c.comptoir === F8), true);
});

test("clé absente du catalogue : ERR_PRODUIT_INCONNU (pas une panne), rien d'écrit, jamais la clé brute", async () => {
  const depot = fauxDepot(origine());
  const cat = fauxCatalogue();
  const getProduit = cat.getProduit.bind(cat);
  cat.getProduit = async (cle) => (cle === F4 ? signaler("ERR_PRODUIT_INCONNU", {}) : getProduit(cle));
  const r = await changerTaille({ cle: F4, fermer: false, par: PAR }, JOUR, depot, cat);
  assert.equal(r.ok === false && r.code, "ERR_PRODUIT_INCONNU");
  assert.equal(JSON.stringify(r).includes(F4), false);
  assert.equal(depot.journal.length, origine().length);
});

test("vraie panne de lecture du catalogue : échec technique, pas ERR_PRODUIT_INCONNU, rien d'écrit", async () => {
  const depot = fauxDepot(origine());
  const cat = fauxCatalogue();
  const getProduit = cat.getProduit.bind(cat);
  cat.getProduit = async (cle) => (cle === F4 ? signaler("ERR_CATALOGUE_ABSENT", {}) : getProduit(cle));
  const r = await changerTaille({ cle: F4, fermer: false, par: PAR }, JOUR, depot, cat);
  assert.equal(r.ok, false);
  if (!r.ok) assert.notEqual(r.code, "ERR_PRODUIT_INCONNU");
  assert.equal(depot.journal.length, origine().length);
});

test("lecture : une taille ou un gâteau sans libellé au catalogue n'est pas listé, jamais affiché sous sa clé", async () => {
  const depot = fauxDepot(origine());
  const cat = fauxCatalogue();
  const getProduit = cat.getProduit.bind(cat);
  cat.getProduit = async (cle) => (cle === F4 || cle === CREME ? signaler("ERR_PRODUIT_INCONNU", {}) : getProduit(cle));
  const r = await lireGateauxReglables(JOUR, depot, cat);
  assert.equal(r.ok, true);
  if (!r.ok) return;
  const fraisier = r.donnees.find((g) => g.gout === "Fraisier")!;
  assert.equal(fraisier.tailles.some((t) => t.parts === 4), false);
  assert.equal(fraisier.tailles.some((t) => t.parts === 6), true);
  assert.equal(fraisier.tailles.some((t) => t.cle === F4), false);
  assert.equal(r.donnees.some((g) => g.surCommande === CREME), false);
  assert.equal(JSON.stringify(r.donnees).includes(F4), false);
  assert.equal(JSON.stringify(r.donnees).includes(CREME), false);
});

test("dépôt Prisma : la dernière ligne par clé est la plus récente par `id`, jamais par l'heure `le` (fuseau de la base)", async () => {
  // Faux client : applique le ORDER BY de la requête réelle (DISTINCT ON "cle") à des lignes du journal.
  // La ligne de la migration a l'heure de la base (en avance si le fuseau n'est pas UTC) : `id` plus petit, `le` plus récent.
  const lignes = [
    { id: 1, cle: F4, partsMin: null, fermee: true, le: new Date("2026-12-18T10:00:00Z") },
    { id: 2, cle: F4, partsMin: null, fermee: false, le: new Date("2026-12-18T09:00:00Z") },
  ];
  const client = {
    async $queryRaw(parties: TemplateStringsArray) {
      const sql = parties.join("");
      const ordre = /ORDER BY ([\s\S]*)$/.exec(sql)![1]!.split(",").map((x) => {
        const m = /"(\w+)"(?:\s+(DESC|ASC))?/i.exec(x)!;
        return { col: m[1]! as "cle" | "id" | "le", desc: (m[2] ?? "").toUpperCase() === "DESC" };
      });
      const tri = [...lignes].sort((a, b) => {
        for (const { col, desc } of ordre) {
          const x = a[col] instanceof Date ? (a[col] as Date).getTime() : a[col];
          const y = b[col] instanceof Date ? (b[col] as Date).getTime() : b[col];
          if (x === y) continue;
          return (x < y ? -1 : 1) * (desc ? -1 : 1);
        }
        return 0;
      });
      const vu = new Set<string>();
      return tri.filter((l) => (vu.has(l.cle) ? false : (vu.add(l.cle), true)));
    },
    changementTaille: { async create() { return undefined; } },
    async $transaction<T>(t: (tx: never) => Promise<T>) { return t(undefined as never); },
  };
  const etats = await depotTaillesPrisma(client as never, false).dernierParCle();
  assert.deepEqual(etats, [{ cle: F4, partsMin: null, fermee: false }]);
});
