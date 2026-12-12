// src/catalogue/ecritureBase.ts
// Écriture d'une version complète du catalogue dans les tables
// ProduitCatalogue / PrixProduit (JAMAIS « Produit », réservée à l'inventaire).
// Propriétaire : `catalogue-prix`. Appelé par
// scripts/importer-catalogue.mjs --ecrire-en-base.
//
// Aucun import de Prisma ici : la base est atteinte par un
// `ClientEcritureCatalogue` reçu en paramètre (implémenté avec Prisma dans
// ./serveur.ts, par un faux en mémoire dans les tests).
//
// Principe : on calcule d'abord un PLAN (fonction pure) en comparant ce que
// les fichiers décrivent à ce que la base contient, puis on l'applique dans
// UNE transaction. Relancer l'import sur une base à jour donne un plan vide :
// l'écriture est idempotente.
//
// Procédure imposée par le déclencheur PrixProduit_controler (migration
// 20261015110000) : un nouveau prix ne remplace jamais l'ancien.
//   1. fermer la version courante : valideAu = veille de la nouvelle date
//   2. insérer la nouvelle version : valideDu = nouvelle date, valideAu NULL
// Une version déjà en vigueur n'est JAMAIS modifiée (prix, base, seuils) ni
// supprimée. Si la base contient une version que les fichiers ne décrivent
// pas, ou qui diffère, l'import est REFUSÉ en entier (rien n'est écrit) :
// c'est au gérant de trancher, pas au script.
//
// Identifiant corrigé (./clesRemplacees.ts, décision du propriétaire) : si la
// base porte encore l'ANCIENNE clé d'un produit et pas la nouvelle, la fiche
// existante est RENOMMÉE (cleCatalogue) — même ligne, mêmes prix, mêmes
// commandes passées. Sans cela l'import créerait un second produit à côté de
// l'ancien, resté actif : deux cartes à l'écran et un historique coupé en deux.
//
// Textes du rapport : catalogue unique des messages, via ./rapport.ts.

import { CLES_REMPLACEES } from "./clesRemplacees.ts";
import { dateEnTexte, veille } from "./normaliser.ts";
import { dateBaseVersIso, dateIsoVersBase, type ProduitAvecPrixBase } from "./lectureBase.ts";
import { formaterEuros } from "../domaine/argent.ts";
import { SOURCE_PRIX_REGLAGES } from "./produitsAjoutesBase.ts";
import { entreeRapport, type CodeRapport } from "./rapport.ts";
import type { BasePrix, Catalogue, DateISO, RegimePrix, Signalement, Unite } from "./types.ts";

// ------------------------------------------------------------ Ce que décrivent les fichiers

export interface PrixAttendu {
  valideDu: DateISO;
  valideAu: DateISO | null;
  prixCentimes: number;
  basePrix: BasePrix;
  minimum: number | null;
  minimumParSymbole: number | null;
  maximum: number | null;
  versionCode: string;
  source: string;
}

export interface ProduitAttendu {
  cle: string;
  /** Libellés À LA LETTRE (LOI 5). */
  nom: string;
  categorie: string;
  /** "" dans le fichier → NULL en base. */
  sousCategorie: string | null;
  unite: Unite;
  regimePrix: RegimePrix;
  estFavori: boolean;
  /**
   * Nombre d'étages indiqué sur l'affiche (gâteau de mariage, pièce montée),
   * null sinon. Lu dans la DERNIÈRE version de la grille qui décrit le produit.
   * Sert au délai « gâteau à étages » (src/domaine/commande.ts) : ce n'est pas
   * un prix, il vit sur la fiche ProduitCatalogue (colonne `etages`).
   */
  etages: number | null;
  /** false : absent du dernier tarif de sa grille → archivé, jamais supprimé. */
  actif: boolean;
  /** Versions dans l'ordre des dates d'effet. */
  prix: PrixAttendu[];
}

/** Entrée du rapport sur un produit : « « nom » — constat (précision). Action. » */
function surProduit(code: CodeRapport, nom: string, produitId: string, precision?: string): Signalement {
  return entreeRapport(code, { ou: `« ${nom} »`, precision }, { produitId });
}

/** Traduit le catalogue chargé depuis data/ en lignes Produit / PrixProduit. */
export function attenduDepuisCatalogue(catalogue: Catalogue): { produits: ProduitAttendu[]; signalements: Signalement[] } {
  const signalements: Signalement[] = [];
  const produits: ProduitAttendu[] = [];
  for (const p of catalogue.produits.values()) {
    const versions = catalogue.versions.filter((v) => v.grille === p.grille);
    const derniere = versions[versions.length - 1];
    const prix: PrixAttendu[] = [];
    let etages: number | null = null;
    for (const v of versions) {
      const l = v.lignes.get(p.id);
      if (!l) continue;
      etages = l.etages ?? null; // la version la plus récente l'emporte
      // Schéma : pour un produit au kilo, les seuils sont en GRAMMES. Aucun
      // produit au kilo n'a de seuil aujourd'hui ; si cela arrive, l'unité du
      // seuil (kg ou g ?) est à confirmer — on refuse plutôt que de deviner.
      if (p.unite === "kg" && (l.minQuantite !== null || l.minParSymbole !== null || l.maxParUnite !== null)) {
        signalements.push(surProduit("ERR_SEUIL_AU_KILO", p.produit, p.id, v.code));
        continue;
      }
      prix.push({
        valideDu: v.valideDu,
        valideAu: v.valideAu,
        prixCentimes: l.prixCentimes,
        basePrix: l.basePrix,
        minimum: l.minQuantite,
        minimumParSymbole: l.minParSymbole,
        maximum: l.maxParUnite?.valeur ?? null,
        versionCode: v.code,
        source: v.source,
      });
    }
    produits.push({
      cle: p.id,
      nom: p.produit,
      categorie: p.categorie,
      sousCategorie: p.sousCategorie === "" ? null : p.sousCategorie,
      unite: p.unite,
      regimePrix: p.regimePrix,
      estFavori: p.estFavori,
      etages,
      actif: derniere !== undefined && derniere.lignes.has(p.id),
      prix,
    });
  }
  return { produits, signalements };
}

// ------------------------------------------------------------ Plan

export type ChampsProduitModifiables = Partial<{
  /** Seulement pour un identifiant corrigé (./clesRemplacees.ts). */
  cleCatalogue: string;
  nom: string;
  categorie: string;
  sousCategorie: string | null;
  estFavori: boolean;
  actif: boolean;
  regimePrix: RegimePrix;
  etages: number | null;
}>;

export type Operation =
  | { type: "creerProduit"; produit: ProduitAttendu }
  | { type: "modifierProduit"; idBase: number; cle: string; champs: ChampsProduitModifiables }
  | { type: "fermerVersion"; prixProduitId: number; cle: string; valideAu: DateISO }
  | { type: "insererVersion"; cle: string; prix: PrixAttendu };

export interface PlanEcriture {
  ok: boolean;
  /** Dans l'ordre d'exécution : créations, modifications, fermetures, insertions. */
  operations: Operation[];
  signalements: Signalement[];
  resume: {
    produitsCrees: number;
    produitsModifies: number;
    produitsInchanges: number;
    versionsFermees: number;
    versionsInserees: number;
  };
}

function memeContenu(e: ProduitAvecPrixBase["prix"][number], d: PrixAttendu): boolean {
  return (
    e.prixCentimes === d.prixCentimes &&
    e.basePrix === d.basePrix &&
    e.minimum === d.minimum &&
    e.minimumParSymbole === d.minimumParSymbole &&
    e.maximum === d.maximum &&
    e.versionCode === d.versionCode
  );
}

/**
 * Compare les fichiers à la base et liste les opérations à faire. Pure.
 * `aujourdhui` : date du jour du MAGASIN (Europe/Brussels), comme le déclencheur.
 */
export function planifierEcriture(
  attendus: readonly ProduitAttendu[],
  existants: readonly ProduitAvecPrixBase[],
  aujourdhui: DateISO,
): PlanEcriture {
  const signalements: Signalement[] = [];
  const creations: Operation[] = [];
  const modifications: Operation[] = [];
  const fermetures: Operation[] = [];
  const insertions: Operation[] = [];
  let produitsInchanges = 0;
  const hier = veille(aujourdhui);
  const parCle = new Map(existants.map((e) => [e.cleCatalogue, e]));
  /** Anciennes clés reprises par un renommage : elles ne sont pas « hors fichiers ». */
  const clesRenommees = new Set<string>();

  for (const a of attendus) {
    // Identifiant corrigé : la fiche est encore en base sous son ancienne clé.
    const ancienneCle = CLES_REMPLACEES[a.cle];
    const renomme = !parCle.has(a.cle) && ancienneCle !== undefined && parCle.has(ancienneCle);
    const e = parCle.get(renomme ? ancienneCle : a.cle);
    // Produit ajouté par le manager dans les réglages : l'import n'y touche pas
    // (ni fiche, ni prix, ni archivage). Un fichier qui décrit la même clé est ignoré.
    // Seul un vrai nom de manager compte : NULL ou champ absent = produit importé.
    if (e && typeof e.ajoutePar === "string") {
      signalements.push(surProduit("INFO_GERE_DANS_REGLAGES", a.nom, a.cle));
      continue;
    }
    if (!e) {
      creations.push({ type: "creerProduit", produit: a });
      for (const prix of a.prix) insertions.push({ type: "insererVersion", cle: a.cle, prix });
      continue;
    }
    const nbAvant = signalements.length + modifications.length + fermetures.length + insertions.length;

    // --- Fiche produit
    if (e.unite !== a.unite) {
      signalements.push(surProduit("ERR_CHANGEMENT_UNITE", a.nom, a.cle, `serveur « ${e.unite} », fichier « ${a.unite} »`));
      continue;
    }
    if (e.regimePrix !== null && e.regimePrix !== a.regimePrix) {
      signalements.push(surProduit("ERR_CHANGEMENT_REGIME", a.nom, a.cle, `serveur ${e.regimePrix}, fichier ${a.regimePrix}`));
      continue;
    }
    const champs: ChampsProduitModifiables = {};
    if (renomme) {
      champs.cleCatalogue = a.cle;
      clesRenommees.add(e.cleCatalogue);
    }
    if (e.regimePrix === null) champs.regimePrix = a.regimePrix;
    if (e.nom !== a.nom) champs.nom = a.nom;
    if (e.categorie !== a.categorie) champs.categorie = a.categorie;
    if (e.sousCategorie !== a.sousCategorie) champs.sousCategorie = a.sousCategorie;
    if (e.estFavori !== a.estFavori) champs.estFavori = a.estFavori;
    if (e.actif && !a.actif) champs.actif = false;
    // Étages : une fiche importée avant la colonne `etages` (NULL) est
    // COMPLÉTÉE au réimport, sans toucher aux prix (versions figées). Un
    // nombre d'étages changé sur l'affiche est repris. En revanche, un fichier
    // SANS étages n'efface jamais ceux de la base : effacer supprimerait le
    // délai « gâteau à étages » (sens qui accepte à tort).
    // HYPOTHÈSE À VALIDER : retirer les étages d'un produit = décision du gérant, pas de l'import.
    if (a.etages !== null && e.etages !== a.etages) champs.etages = a.etages;
    if (a.etages === null && e.etages !== null) {
      signalements.push(surProduit("INFO_HYPOTHESE", a.nom, a.cle, `${e.etages} étages sur le serveur, aucun dans les fichiers : conservés, à confirmer par le gérant`));
    }
    if (!e.actif && a.actif) {
      // Un produit désactivé à la main (écran de gestion) n'est jamais réactivé en silence.
      signalements.push(surProduit("INFO_RESTE_ARCHIVE", a.nom, a.cle));
    }
    if (renomme) {
      signalements.push(surProduit("AVERT_LIBELLE_MODIFIE", a.nom, a.cle, `identifiant corrigé « ${e.cleCatalogue} » → « ${a.cle} »`));
    } else if (champs.nom !== undefined || champs.categorie !== undefined || champs.sousCategorie !== undefined) {
      signalements.push(surProduit("AVERT_LIBELLE_MODIFIE", a.nom, a.cle, `« ${e.nom} » → « ${a.nom} »`));
    }
    if (Object.keys(champs).length > 0) modifications.push({ type: "modifierProduit", idBase: e.id, cle: a.cle, champs });

    // --- Versions de prix
    // Prix tenu par le manager (R81, décision du propriétaire 11/12/2026) : le manager gagne.
    // Au moins une version posée dans les réglages → prix, minimums, maximum et unité de
    // prix des fichiers ne sont plus repris (signalés seulement). SEULE exception : un
    // fichier qui RETIRE le produit du tarif (décision du pilote, 12/12/2026) — le retrait
    // s'applique, comme pour un produit ordinaire.
    // HYPOTHÈSE À VALIDER : une fois changé par le manager, le prix d'un produit ne suit plus jamais les fichiers (question 139, docs/QUESTIONS-GERANT.md).
    if (e.prix.some((ve) => ve.source === SOURCE_PRIX_REGLAGES)) {
      const dernierBase = plusRecent(e.prix.map((ve) => ({ ...ve, du: dateBaseVersIso(ve.valideDu) })));
      const dernierFichier = plusRecent(a.prix.map((va) => ({ ...va, du: va.valideDu })));
      if (dernierBase && dernierFichier && dernierBase.prixCentimes !== dernierFichier.prixCentimes) {
        signalements.push(
          surProduit(
            "INFO_PRIX_MANAGER_GARDE",
            a.nom,
            a.cle,
            `prix du manager ${formaterEuros(dernierBase.prixCentimes)} gardé, prix du fichier ${formaterEuros(dernierFichier.prixCentimes)} ignoré`,
          ),
        );
      }
      // Minimums, maximum, unité de prix : rien n'est écrit, mais la personne qui importe le sait.
      const ignores = dernierBase && dernierFichier ? seuilsDifferents(dernierBase, dernierFichier) : [];
      if (ignores.length > 0) signalements.push(surProduit("AVERT_SEUIL_TARIF_IGNORE", a.nom, a.cle, enumerer(ignores)));
      // Retrait par le fichier : même chemin qu'un produit ordinaire (fermeture à la date du
      // fichier, même garde de date passée), appliqué aux versions qui vont au-delà.
      const fin = dernierFichier?.valideAu ?? null;
      if (fin !== null) {
        let ferme = false;
        for (const ve of e.prix) {
          const du = dateBaseVersIso(ve.valideDu);
          const au = ve.valideAu === null ? null : dateBaseVersIso(ve.valideAu);
          if (au !== null && au <= fin) continue; // s'arrête déjà au plus tard ce jour-là
          if (du > fin) {
            // Prix du manager prévu APRÈS la fin du fichier : il ne se ferme pas (fin avant le
            // début), et l'import ne supprime jamais. Refus, comme toute période qui diffère.
            // HYPOTHÈSE À VALIDER : le manager a changé le prix d'un produit que le fichier retire avant ce changement.
            signalements.push(
              surProduit("ERR_PERIODE_DIFFERENTE", a.nom, a.cle, `prix changé par le manager à partir du ${dateEnTexte(du)}, retiré du tarif le ${dateEnTexte(fin)}`),
            );
            continue;
          }
          if (du <= aujourdhui && fin < hier) {
            signalements.push(surProduit("ERR_DATE_EFFET_PASSEE", a.nom, a.cle, `nouveau tarif au ${dateEnTexte(nouvelleDate(fin))}`));
            continue;
          }
          fermetures.push({ type: "fermerVersion", prixProduitId: ve.id, cle: a.cle, valideAu: fin });
          ferme = true;
        }
        if (ferme) signalements.push(surProduit("AVERT_PRODUIT_MANAGER_RETIRE", a.nom, a.cle, dateEnTexte(fin)));
      }
      if (signalements.length + modifications.length + fermetures.length + insertions.length === nbAvant) produitsInchanges++;
      continue;
    }
    for (const ve of e.prix) {
      const du = dateBaseVersIso(ve.valideDu);
      const au = ve.valideAu === null ? null : dateBaseVersIso(ve.valideAu);
      const va = a.prix.find((p) => p.valideDu === du);
      if (!va) {
        signalements.push(surProduit("ERR_VERSION_INCONNUE_EN_BASE", a.nom, a.cle, `prix valable à partir du ${dateEnTexte(du)}`));
        continue;
      }
      if (!memeContenu(ve, va)) {
        signalements.push(
          surProduit("ERR_VERSION_DEJA_IMPORTEE_DIFFERENTE", a.nom, a.cle, `prix du ${dateEnTexte(du)}, ${ve.versionCode ?? "saisie manuelle"}`),
        );
        continue;
      }
      if (au === va.valideAu) continue;
      if (au !== null) {
        signalements.push(
          surProduit(
            "ERR_PERIODE_DIFFERENTE",
            a.nom,
            a.cle,
            `prix du ${dateEnTexte(du)} : serveur jusqu’au ${dateEnTexte(au)}, fichiers ${va.valideAu ? "jusqu’au " + dateEnTexte(va.valideAu) : "toujours en vigueur"}`,
          ),
        );
        continue;
      }
      // au === null, va.valideAu !== null : fermeture de la version courante.
      if (du <= aujourdhui && va.valideAu! < hier) {
        signalements.push(surProduit("ERR_DATE_EFFET_PASSEE", a.nom, a.cle, `nouveau tarif au ${dateEnTexte(nouvelleDate(va.valideAu!))}`));
        continue;
      }
      fermetures.push({ type: "fermerVersion", prixProduitId: ve.id, cle: a.cle, valideAu: va.valideAu! });
    }
    const dejaEnBase = new Set(e.prix.map((ve) => dateBaseVersIso(ve.valideDu)));
    for (const va of a.prix) {
      if (!dejaEnBase.has(va.valideDu)) insertions.push({ type: "insererVersion", cle: a.cle, prix: va });
    }
    if (signalements.length + modifications.length + fermetures.length + insertions.length === nbAvant) produitsInchanges++;
  }

  for (const e of existants) {
    if (typeof e.ajoutePar === "string") continue; // ajouté dans les réglages : jamais « hors fichiers »
    if (!clesRenommees.has(e.cleCatalogue) && !attendus.some((a) => a.cle === e.cleCatalogue)) {
      signalements.push(surProduit("AVERT_PRODUIT_HORS_FICHIERS", e.nom, e.cleCatalogue, e.cleCatalogue));
    }
  }

  const ok = !signalements.some((s) => s.niveau === "bloquant");
  const operations = ok ? [...creations, ...modifications, ...fermetures, ...insertions] : [];
  return {
    ok,
    operations,
    signalements,
    resume: {
      produitsCrees: ok ? creations.length : 0,
      produitsModifies: ok ? modifications.length : 0,
      produitsInchanges,
      versionsFermees: ok ? fermetures.length : 0,
      versionsInserees: ok ? insertions.length : 0,
    },
  };
}

/** Version au `du` le plus récent (dates ISO : l'ordre du texte est l'ordre des jours). */
function plusRecent<T extends { du: DateISO }>(liste: readonly T[]): T | undefined {
  let r: T | undefined;
  for (const x of liste) if (!r || x.du > r.du) r = x;
  return r;
}

type Seuils = Pick<PrixAttendu, "basePrix" | "minimum" | "minimumParSymbole" | "maximum">;

/** Ce qui diffère entre deux versions, dit en clair pour le rapport (« le minimum », « l’unité de prix »…). */
function seuilsDifferents(base: Seuils, fichier: Seuils): string[] {
  const d: string[] = [];
  if (base.minimum !== fichier.minimum) d.push("le minimum");
  if (base.minimumParSymbole !== fichier.minimumParSymbole) d.push("le minimum par symbole");
  if (base.maximum !== fichier.maximum) d.push("le maximum");
  if (base.basePrix !== fichier.basePrix) d.push("l’unité de prix");
  return d;
}

/** « a », « a et b », « a, b et c ». */
function enumerer(mots: readonly string[]): string {
  return mots.length <= 1 ? mots.join("") : `${mots.slice(0, -1).join(", ")} et ${mots[mots.length - 1]}`;
}

/** Lendemain calendaire (date d'effet d'une version dont la précédente ferme à `veilleEffet`). */
function nouvelleDate(veilleEffet: DateISO): DateISO {
  const [a, m, j] = veilleEffet.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, j + 1)).toISOString().slice(0, 10);
}

// ------------------------------------------------------------ Exécution

/** Opérations sur la base, toutes exécutées DANS la transaction. */
export interface DepotEcritureCatalogue {
  /** Produits du catalogue de commande avec toutes leurs versions de prix. */
  lireProduitsCatalogue(): Promise<ProduitAvecPrixBase[]>;
  /** Crée les produits dans l'ordre donné ; renvoie clé → ProduitCatalogue.id. */
  creerProduits(produits: readonly ProduitAttendu[]): Promise<Map<string, number>>;
  modifierProduit(idBase: number, champs: ChampsProduitModifiables): Promise<void>;
  /** Ne change QUE valideAu (seul champ modifiable d'une version en vigueur). */
  fermerVersion(prixProduitId: number, valideAu: Date): Promise<void>;
  /** tauxTva NULL (à confirmer par le comptable), creePar NULL (import). */
  insererVersions(lignes: readonly { produitId: number; prix: PrixAttendu }[]): Promise<number>;
}

export interface ClientEcritureCatalogue {
  /** Exécute `travail` dans une transaction : tout est écrit, ou rien. */
  transaction<T>(travail: (depot: DepotEcritureCatalogue) => Promise<T>): Promise<T>;
}

export interface ResultatEcriture extends PlanEcriture {
  /** true si au moins une ligne a été écrite. */
  ecrit: boolean;
}

/**
 * Écrit le catalogue en base, dans une transaction. Si le plan contient un
 * blocage, rien n'est écrit. Si la base est déjà à jour, rien n'est écrit.
 */
export async function ecrireCatalogueEnBase(
  client: ClientEcritureCatalogue,
  catalogue: Catalogue,
  options: { aujourdhui: DateISO },
): Promise<ResultatEcriture> {
  const attendu = attenduDepuisCatalogue(catalogue);
  return client.transaction(async (depot) => {
    const existants = await depot.lireProduitsCatalogue();
    const plan = planifierEcriture(attendu.produits, existants, options.aujourdhui);
    plan.signalements.unshift(...attendu.signalements);
    if (attendu.signalements.some((s) => s.niveau === "bloquant")) {
      return { ...plan, ok: false, operations: [], ecrit: false };
    }
    if (!plan.ok || plan.operations.length === 0) return { ...plan, ecrit: false };

    const ids = new Map(existants.map((e) => [e.cleCatalogue, e.id]));
    const aCreer = plan.operations.flatMap((o) => (o.type === "creerProduit" ? [o.produit] : []));
    if (aCreer.length > 0) {
      for (const [cle, id] of await depot.creerProduits(aCreer)) ids.set(cle, id);
    }
    for (const o of plan.operations) {
      if (o.type !== "modifierProduit") continue;
      await depot.modifierProduit(o.idBase, o.champs);
      if (o.champs.cleCatalogue !== undefined) ids.set(o.champs.cleCatalogue, o.idBase);
    }
    // Étape 1 : fermer les versions courantes AVANT d'insérer les nouvelles.
    for (const o of plan.operations) {
      if (o.type === "fermerVersion") await depot.fermerVersion(o.prixProduitId, dateIsoVersBase(o.valideAu));
    }
    // Étape 2 : insérer.
    const lignes = plan.operations.flatMap((o) => {
      if (o.type !== "insererVersion") return [];
      const produitId = ids.get(o.cle);
      if (produitId === undefined) throw new Error(`Produit ${o.cle} sans identifiant après création.`);
      return [{ produitId, prix: o.prix }];
    });
    if (lignes.length > 0) await depot.insererVersions(lignes);
    return { ...plan, ecrit: true };
  });
}

/** Résumé en français pour le gérant. */
export function formaterResumeEcriture(r: PlanEcriture): string {
  const s = r.resume;
  if (!r.ok) return "Écriture REFUSÉE : rien n'a été écrit (voir les lignes « BLOQUANT »).";
  if (r.operations.length === 0) return `Base déjà à jour : rien à écrire (${s.produitsInchanges} produits inchangés).`;
  return [
    `${s.produitsCrees} produits créés · ${s.produitsModifies} fiches modifiées · ${s.produitsInchanges} inchangés`,
    `${s.versionsFermees} anciens prix fermés · ${s.versionsInserees} nouveaux prix enregistrés`,
  ].join("\n");
}
