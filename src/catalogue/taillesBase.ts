// src/catalogue/taillesBase.ts
//
// R87 (propriétaire, 18/12/2026) : journal des tailles de gâteaux ouvertes / fermées
// (table ChangementTaille) — lecture et écriture. Propriétaires : `catalogue-prix`
// (logique) et `base-donnees` (table, branchement Prisma ci-dessous).
//
// Les règles sont dans src/domaine/taillesReglables.ts (pures) ; ici seulement
// l'accès base. Aucun import statique de Prisma : le dépôt est reçu en paramètre
// (Prisma par défaut, chargé à la demande ; faux en mémoire dans les tests).
//
// Sécurité (LOI 3 de l'esprit : refuser plutôt qu'accepter à tort) : journal vide
// ou illisible = la liste d'origine (TAILLES_INTERDITES) s'applique, jamais « tout
// ouvert ». Le repli est journalisé.
//
// Libellés et prix : ceux du catalogue à la date (LOI 1 et 5), jamais fabriqués
// depuis la clé.

import { TAILLES_INTERDITES, type TailleInterdite } from "../domaine/constantes.ts";
import {
  etatsDOrigine,
  gateauxReglables,
  tableTaillesInterdites,
  validerChangementTaille,
  type EtatTaille,
  type GateauReglable,
  type TailleReglable,
} from "../domaine/taillesReglables.ts";
import { succes, type Resultat, type Echec } from "../domaine/resultat.ts";
import { signaler } from "../domaine/messages.ts";
import { diagnostiquer } from "../lib/erreurBase.ts";
import { journaliser } from "../lib/journal.ts";
import { CORRESPONDANCES_COMPTOIR } from "./correspondancesComptoir.ts";
import type { DateISO, PrixEnVigueurServeur, ProduitServeur } from "./types.ts";

const ROUTE_JOURNAL = "catalogue/tailles";

export interface DepotTailles {
  /** Dernière ligne du journal pour chaque clé (la plus récente par `id` : l'heure `le` dépend du fuseau de la base). */
  dernierParCle(): Promise<EtatTaille[]>;
  ajouter(c: { cle: string; partsMin: number | null; fermee: boolean; par: string }): Promise<void>;
  /**
   * Relit, valide et écrit à l'abri d'un autre changement en même temps (verrou
   * consultatif de la base). Absent : le travail s'exécute directement (faux dépôt).
   */
  transaction?<T>(travail: (tx: DepotTailles) => Promise<T>): Promise<T>;
}

/** Ce qu'il faut du catalogue : produit et prix à une date (module catalogue, jamais en dur). */
export interface CatalogueTailles {
  getProduit(cle: string): Promise<Resultat<ProduitServeur>>;
  getPrix(cle: string, date: DateISO): Promise<Resultat<PrixEnVigueurServeur>>;
}

export type TailleReglableVue = TailleReglable & { libelle: string; prixCentimes: number | null };
export type GateauReglableVue = Omit<GateauReglable, "tailles"> & { libelle: string; tailles: TailleReglableVue[] };

// ------------------------------------------------------------ Dépôt Prisma (chargé à la demande)

/** Client minimal : ce que ce fichier appelle (le client généré s'y conforme). */
/* eslint-disable @typescript-eslint/no-explicit-any */
interface ClientTailles {
  $queryRaw(requete: TemplateStringsArray, ...valeurs: unknown[]): Promise<any[]>;
  changementTaille: { create(args: { data: { cle: string; partsMin: number | null; fermee: boolean; par: string } }): Promise<unknown> };
  $transaction<T>(travail: (tx: any) => Promise<T>, options?: { timeout?: number; maxWait?: number }): Promise<T>;
}
/* eslint-enable @typescript-eslint/no-explicit-any */

export function depotTaillesPrisma(client: ClientTailles, transactionnel = true): DepotTailles {
  const depot: DepotTailles = {
    async dernierParCle() {
      const lignes = await client.$queryRaw`
        SELECT DISTINCT ON ("cle") "cle", "partsMin", "fermee"
        FROM "ChangementTaille"
        ORDER BY "cle", "id" DESC`;
      return lignes.map((l) => ({ cle: String(l.cle), partsMin: l.partsMin === null ? null : Number(l.partsMin), fermee: Boolean(l.fermee) }));
    },
    async ajouter(c) {
      await client.changementTaille.create({ data: { cle: c.cle, partsMin: c.partsMin, fermee: c.fermee, par: c.par } });
    },
  };
  if (transactionnel) {
    depot.transaction = (travail) =>
      client.$transaction(
        async (tx) => {
          // Un seul verrou pour tout le journal (changement rare) : deux managers, ou deux
          // tailles du même gâteau en même temps, passent l'un après l'autre et le second relit.
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('ChangementTaille'))`;
          return travail(depotTaillesPrisma(tx, false));
        },
        { timeout: 20_000, maxWait: 10_000 },
      );
  }
  return depot;
}

let depotPartage: DepotTailles | null = null;

async function depotParDefaut(): Promise<DepotTailles> {
  if (!depotPartage) {
    const { prisma } = await import("../lib/prisma.ts");
    depotPartage = depotTaillesPrisma(prisma as unknown as ClientTailles);
  }
  return depotPartage;
}

async function cataloguePartage(): Promise<CatalogueTailles> {
  const { getProduitServeur, getPrixServeur } = await import("./serveur.ts");
  return { getProduit: getProduitServeur, getPrix: getPrixServeur };
}

// ------------------------------------------------------------ Lecture

/** États du journal ; vide ou en panne : états d'origine (on refuse), la panne est journalisée. */
async function lireEtats(depot: DepotTailles): Promise<EtatTaille[]> {
  try {
    const etats = await depot.dernierParCle();
    if (etats.length > 0) return etats;
    journaliser({ niveau: "avertissement", code: "TAILLES_JOURNAL_VIDE", route: ROUTE_JOURNAL, piste: "Journal des tailles vide : la liste d'origine s'applique." });
  } catch (e) {
    journaliser({ niveau: "erreur", code: "TAILLES_JOURNAL_ILLISIBLE", route: ROUTE_JOURNAL, piste: "Journal des tailles illisible : la liste d'origine s'applique.", detail: { erreur: e } });
  }
  return etatsDOrigine(TAILLES_INTERDITES);
}

/** Table en vigueur (ce que lisent validerTailleAutorisee et tailleGrisee). Ne lève jamais. */
export async function lireTaillesInterdites(depot?: DepotTailles): Promise<TailleInterdite[]> {
  let d: DepotTailles;
  try {
    d = depot ?? (await depotParDefaut());
  } catch (e) {
    journaliser({ niveau: "erreur", code: "TAILLES_JOURNAL_ILLISIBLE", route: ROUTE_JOURNAL, piste: "Base injoignable : la liste d'origine s'applique.", detail: { erreur: e } });
    return [...TAILLES_INTERDITES];
  }
  return tableTaillesInterdites(await lireEtats(d), TAILLES_INTERDITES, CORRESPONDANCES_COMPTOIR);
}

/**
 * Libellé du tarif à la lettre : produit + sous-catégorie (« Fraisier 4P »), ou null si la clé
 * est absente du catalogue (ERR_PRODUIT_INCONNU). Toute autre raison de ne pas lire le produit
 * (catalogue jamais importé, base en panne…) est une vraie panne : elle remonte en échec technique.
 */
async function libelleDuTarif(catalogue: CatalogueTailles, cle: string): Promise<string | null> {
  const r = await catalogue.getProduit(cle);
  if (!r.ok) {
    if (r.code === "ERR_PRODUIT_INCONNU") return null;
    throw new Error(`Lecture du produit impossible (${r.code}) : ${cle}.`);
  }
  const sc = r.donnees.sousCategorie?.trim();
  return sc ? `${r.donnees.produit} ${sc}` : r.donnees.produit;
}

function echecTechnique(e: unknown): Echec {
  const d: Partial<Pick<ReturnType<typeof diagnostiquer>, "error" | "erreur">> & Echec = diagnostiquer(e, ROUTE_JOURNAL);
  delete d.error;
  delete d.erreur;
  return d;
}

/** Gâteaux réglables avec leur état, leurs libellés et leurs prix à `date`. Une taille sans prix n'est pas listée. */
export async function lireGateauxReglables(
  date: string,
  depot?: DepotTailles,
  catalogue?: CatalogueTailles,
): Promise<Resultat<GateauReglableVue[]>> {
  try {
    const d = depot ?? (await depotParDefaut());
    const cat = catalogue ?? (await cataloguePartage());
    const groupes = gateauxReglables(CORRESPONDANCES_COMPTOIR, TAILLES_INTERDITES, await lireEtats(d));
    const vues: GateauReglableVue[] = [];
    for (const g of groupes) {
      // Jamais de libellé fabriqué depuis la clé (LOI 5) : un gâteau ou une taille sans libellé lu au catalogue n'est pas listé.
      const libelleGateau = g.gout ?? (await libelleDuTarif(cat, g.surCommande));
      if (libelleGateau === null) continue;
      const tailles: TailleReglableVue[] = [];
      for (const t of g.tailles) {
        // La case à seuil (Crème fraîche « 4 ») n'est pas un produit du comptoir : ni prix, ni fiche propre.
        const prix = t.partsMin !== null ? null : await cat.getPrix(t.cle, date);
        if (prix !== null && !prix.ok) continue;
        const libelle = t.partsMin !== null ? `${libelleGateau} ${t.parts}P` : await libelleDuTarif(cat, t.cle);
        if (libelle === null) continue;
        tailles.push({ ...t, libelle, prixCentimes: prix === null ? null : prix.ok ? prix.donnees.prixCentimes : null });
      }
      if (tailles.length === 0) continue;
      vues.push({ ...g, libelle: libelleGateau, tailles });
    }
    return succes(vues);
  } catch (e) {
    return echecTechnique(e);
  }
}

// ------------------------------------------------------------ Écriture

/**
 * Le manager ouvre ou ferme une taille. Relit l'état, valide (règle R87 du domaine),
 * écrit une ligne signée du journal — le tout dans une transaction sous verrou, pour que
 * deux changements simultanés ne s'écrasent pas (le second relit et est refusé lisiblement).
 * Effet immédiat ; rien n'est jamais effacé.
 */
export async function changerTaille(
  demande: { cle: string; fermer: boolean; par: string },
  date: string,
  depot?: DepotTailles,
  catalogue?: CatalogueTailles,
): Promise<Resultat<EtatTaille>> {
  try {
    const d = depot ?? (await depotParDefaut());
    const cat = catalogue ?? (await cataloguePartage());
    // Libellés lus AVANT la transaction (jamais une 2e connexion pendant qu'elle est ouverte).
    const cles = new Set<string>([demande.cle]);
    for (const c of CORRESPONDANCES_COMPTOIR) {
      cles.add(c.comptoir);
      cles.add(c.surCommande);
    }
    const libelles = new Map<string, string>();
    for (const c of cles) {
      const l = await libelleDuTarif(cat, c);
      if (l !== null) libelles.set(c, l);
    }
    // Clé absente du catalogue : refus lisible vers « Choisir un autre produit » (pas une panne).
    if (!libelles.has(demande.cle)) return signaler("ERR_PRODUIT_INCONNU", {}, { champ: "cle" });
    // Un libellé absent du catalogue n'est jamais fabriqué depuis la clé (LOI 5 et 9) : la lecture
    // est alors une panne (échec technique typé, attrapé plus bas), pas un refus avec du texte technique.
    const libelleDe = (cle: string): string => {
      const l = libelles.get(cle);
      if (l === undefined) throw new Error(`Libellé du tarif introuvable : ${cle}.`);
      return l;
    };

    const travail = async (tx: DepotTailles): Promise<Resultat<EtatTaille>> => {
      const etats = await lireEtats(tx);
      const gateaux = gateauxReglables(CORRESPONDANCES_COMPTOIR, TAILLES_INTERDITES, etats);
      const v = validerChangementTaille(demande, gateaux, libelleDe);
      if (!v.ok) return v;
      await tx.ajouter({ cle: v.donnees.cle, partsMin: v.donnees.partsMin, fermee: v.donnees.fermer, par: v.donnees.par });
      return succes({ cle: v.donnees.cle, partsMin: v.donnees.partsMin, fermee: v.donnees.fermer });
    };
    return d.transaction ? await d.transaction(travail) : await travail(d);
  } catch (e) {
    return echecTechnique(e);
  }
}
