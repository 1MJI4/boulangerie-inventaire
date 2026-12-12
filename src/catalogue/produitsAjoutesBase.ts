// src/catalogue/produitsAjoutesBase.ts
//
// Produits ajoutés par le manager dans les réglages : lecture et écritures EN
// BASE (ProduitCatalogue + PrixProduit + GateauAjoute + TailleGateauAjoute).
// Propriétaires : `catalogue-prix` (logique) et `base-donnees` (branchement
// Prisma, dans ./serveur.ts).
//
// Aucun import de Prisma ici : la base est atteinte par un `DepotProduitsAjoutes`
// reçu en paramètre (Prisma dans ./serveur.ts, faux en mémoire dans les tests).
//
// Ordre imposé à toute écriture :
//   1. la saisie est VALIDÉE par le domaine (src/domaine/ajoutProduit.ts), rejouée ici ;
//      les tailles standard (réglage du gérant) sont lues AVANT d'ouvrir la
//      transaction : jamais une deuxième connexion pendant qu'elle est ouverte ;
//   2. tout s'écrit dans UNE transaction (fiches + prix + gâteau + tailles) ;
//   3. un P2002 (clé déjà prise, ex. deux tablettes en même temps) devient
//      ERR_PRODUIT_DEJA_AU_TARIF ; toute autre panne passe par `diagnostiquer`.
//
// R81 (12/12/2026) : le PRIX de tout produit du catalogue de commande (importé ou
// ajouté) se change aussi ici — `changerPrixDuTarif`, règle pure dans
// src/domaine/changementPrix.ts. Seul le prix : nom, rayon, unité, régime d'un
// produit importé restent ceux de l'import (renommer / retirer : refusé).
//
// Rien n'est jamais supprimé : « retirer » = actif false. La clé ne change jamais.
// Périodes de prix incluses aux deux bornes : un changement de prix prend effet
// DEMAIN (la version en cours est fermée aujourd'hui, la nouvelle commence demain).

import { diagnostiquer } from "../lib/erreurBase.ts";
import { signaler } from "../domaine/messages.ts";
import { succes, type Echec, type Resultat } from "../domaine/resultat.ts";
import {
  TAILLE_FIXE_MAX_AVEC_PAR_PERSONNE,
  validerGateauAjoute,
  validerMinimumSansTailles,
  validerNomAjout,
  validerPrixAjout,
  validerProduitSimple,
  validerTailleSansMinimum,
  type ContexteAjout,
  type SaisieGateau,
  type SaisieProduitSimple,
} from "../domaine/ajoutProduit.ts";
import { slug } from "./normaliser.ts";
import {
  RAYON_GATEAUX_COMPTOIR,
  RAYON_GATEAUX_SUR_COMMANDE,
  ficheDuProduitSimple,
  fichesDuGateau,
  type FicheACreer,
  type GateauAjoute,
} from "./produitsAjoutes.ts";
import { CATEGORIE_FAVORIS } from "./controles.ts";
import { estSupplement } from "./familles.ts";
import { grilleDuRegime, prixEstPlancherDepuisBase } from "./lectureBase.ts";
import { planifierChangementPrix, type OperationPrix } from "../domaine/changementPrix.ts";
import type { BasePrix, DateISO, RegimePrix, Unite } from "./types.ts";

// ------------------------------------------------------------ Accès base

export interface VersionPrixBase {
  id: number;
  prixCentimes: number;
  basePrix: BasePrix;
  valideDu: DateISO;
  valideAu: DateISO | null;
  minimum: number | null;
  /** Seuils et TVA de la version (NULL = aucun / à confirmer) : recopiés tels quels par un changement de prix (R81). */
  minimumParSymbole: number | null;
  maximum: number | null;
  /** TVA en points de base (600 = 6 %). */
  tauxTvaEmporterPb: number | null;
  tauxTvaSurPlacePb: number | null;
  /** Origine : nom du fichier importé, ou SOURCE_PRIX_REGLAGES pour une version posée par le manager. */
  source: string | null;
}

/** Ce que le dépôt dit d'une fiche pour choisir un rayon ; `prixEnVigueur` : un prix couvre `jour`. */
export interface LigneRayonBase {
  categorie: string;
  regimePrix: "A" | "B" | "C";
  unite: "piece" | "kg";
  actif: boolean;
  prixEnVigueur: boolean;
}

/** Une fiche du catalogue (ProduitCatalogue) avec TOUTES ses versions de prix. */
export interface FicheBase {
  cle: string;
  nom: string;
  categorie: string;
  sousCategorie: string | null;
  regimePrix: RegimePrix;
  /** LOI 2 : « kg » pour les 4 produits au poids, jamais déduit du nom. */
  unite: Unite;
  actif: boolean;
  /** NULL = produit importé des fichiers (seul son prix peut changer ici, R81). */
  ajoutePar: string | null;
  prix: VersionPrixBase[];
}

export interface TailleBase {
  parts: number;
  /** cleCatalogue de la fiche du comptoir. */
  comptoir: string;
  actif: boolean;
}

export interface GateauBase {
  cle: string;
  nom: string;
  actif: boolean;
  creePar: string;
  /** cleCatalogue de la fiche par personne, ou null. */
  surCommande: string | null;
  tailles: TailleBase[];
}

/** Origine d'une version de prix créée ici : toujours « reglages », sans code de version, signée du manager. */
export interface EnteteVersion {
  source: typeof SOURCE_PRIX_REGLAGES;
  versionCode: null;
  creePar: string;
}

export const SOURCE_PRIX_REGLAGES = "reglages";

/** Contenu d'une version à créer : prix, base, début, fin, seuils et TVA. */
export interface VersionAInserer {
  prixCentimes: number;
  basePrix: BasePrix;
  valideDu: DateISO;
  /**
   * Fin déjà prévue de la version remplacée (R81 : un changement de prix la garde) ;
   * absente ou null = version ouverte, sans fin.
   */
  valideAu?: DateISO | null;
  minimum: number | null;
  minimumParSymbole: number | null;
  maximum: number | null;
  tauxTvaEmporterPb: number | null;
  tauxTvaSurPlacePb: number | null;
}

/** Fiche neuve + sa première version de prix (source « reglages », sans versionCode ni TVA). */
export interface NouvelleFiche extends FicheACreer, EnteteVersion {
  ajoutePar: string;
  actif: boolean;
  valideDu: DateISO;
}

/** Ce qu'il faut d'une fiche pour décider d'un doublon : clé, nom AFFICHÉ, rayon, sous-catégorie, état. */
export interface IdentiteFiche {
  cle: string;
  nom: string;
  categorie: string;
  sousCategorie: string | null;
  actif: boolean;
}

export interface DepotProduitsAjoutes {
  /** Une ligne par fiche du catalogue (ordre d'identifiant) : de quoi décider quels rayons s'offrent. */
  rayons(jour: DateISO): Promise<LigneRayonBase[]>;
  /** TOUTES les fiches (importées et ajoutées, retirées comprises) : clé, nom, rayon, sous-catégorie, actif. */
  identitesDesFiches(): Promise<IdentiteFiche[]>;
  lireFiches(cles: readonly string[]): Promise<FicheBase[]>;
  /** Fiches dont ajoutePar n'est pas NULL. */
  lireFichesAjoutees(): Promise<FicheBase[]>;
  lireGateaux(): Promise<GateauBase[]>;
  lireGateau(cle: string): Promise<GateauBase | null>;
  /** true si une LigneCommande référence une de ces fiches. */
  ficheCommandee(cles: readonly string[]): Promise<boolean>;
  creerFiche(fiche: NouvelleFiche): Promise<void>;
  creerGateau(g: { cle: string; nom: string; creePar: string; surCommande: string | null; tailles: { parts: number; comptoir: string }[] }): Promise<void>;
  ajouterTaille(gateau: string, parts: number, comptoir: string): Promise<void>;
  lierSurCommande(gateau: string, fiche: string): Promise<void>;
  changerEtatFiche(cle: string, actif: boolean): Promise<void>;
  changerEtatGateau(cle: string, actif: boolean): Promise<void>;
  changerEtatTaille(gateau: string, parts: number, actif: boolean): Promise<void>;
  renommerFiche(cle: string, nom: string): Promise<void>;
  renommerGateau(cle: string, nom: string): Promise<void>;
  /** Seul `valideAu` d'une version déjà en vigueur peut changer (déclencheur de la base). */
  fermerVersion(versionId: number, valideAu: DateISO): Promise<void>;
  /** Version PAS ENCORE en vigueur seulement. */
  modifierVersionFuture(versionId: number, champs: { prixCentimes: number; minimum: number | null }): Promise<void>;
  /**
   * Version PAS ENCORE en vigueur seulement (R81) : nouveau prix, date de début
   * avancée (`valideDu`, null = inchangée), et elle devient celle du manager
   * (source « reglages », sans code de version, signée). Seuils, base et TVA inchangés.
   */
  reprendreVersionFuture(versionId: number, champs: { prixCentimes: number; valideDu: DateISO | null } & EnteteVersion): Promise<void>;
  /** Nouvelle version : valideAu tel que reçu (absent = NULL, ouverte). Seuils et TVA écrits tels que reçus (NULL pour un produit ajouté). */
  insererVersion(cle: string, v: VersionAInserer & EnteteVersion): Promise<void>;
  /** Exécute `travail` dans une transaction : tout est écrit, ou rien. */
  transaction<T>(travail: (tx: DepotProduitsAjoutes) => Promise<T>): Promise<T>;
}

export interface OptionsProduitsAjoutes {
  /** Date du jour du MAGASIN (Europe/Brussels). */
  aujourdhui: () => DateISO;
  /**
   * Tailles standard des gâteaux : réglage du gérant, lu par l'appelant. Appelé
   * HORS de toute transaction. Une lecture en échec doit LEVER (jamais de tailles
   * par défaut en silence) : l'écriture est alors refusée par un échec typé.
   */
  taillesStandard: () => Promise<readonly number[]>;
}

// ------------------------------------------------------------ Vues

export interface PrixAjouteVue {
  libelle: string;
  cleCatalogue: string;
  base: "piece" | "personne";
  /** Taille fixe en parts (ligne « 6P ») ; null pour une pièce ou le prix par personne. */
  parts: number | null;
  prixCentimes: number;
  prochainPrixCentimes: number | null;
  minimum: number | null;
  actif: boolean;
}

export interface ProduitAjouteVue {
  type: "simple" | "gateau";
  cle: string;
  nom: string;
  rayon: string;
  actif: boolean;
  ajoutePar: string;
  prix: PrixAjouteVue[];
}

/** Une ligne de l'écran « Prix du tarif » (R81) : un produit du catalogue de commande, importé ou ajouté. */
export interface LignePrixTarif {
  cleCatalogue: string;
  /** Libellé à la lettre (LOI 5). */
  nom: string;
  rayon: string;
  sousCategorie: string | null;
  unite: "piece" | "kg";
  regimePrix: "A" | "B" | "C";
  basePrix: "piece" | "kg" | "personne" | "forfait";
  /** true = prix « à partir de » (plancher du régime C), false = prix fixe. */
  plancher: boolean;
  /** En vigueur aujourd'hui. */
  prixCentimes: number;
  /** Prix de la prochaine version prévue, s'il diffère ; sinon null. */
  prochainPrixCentimes: number | null;
  /** Début (AAAA-MM-JJ) de la prochaine version prévue ; null s'il n'y en a pas. */
  prochainPrixLe: DateISO | null;
  /** true = ajouté par le manager (R77), false = importé. */
  ajoute: boolean;
}

/** Réponse d'un changement de prix : la ligne relue, la date d'effet et le prix prévu remplacé. */
export interface PrixChange extends LignePrixTarif {
  effetLe: string;
  remplacePrixPrevuCentimes: number | null;
}

export interface ProduitsAjoutesBase {
  /** Produits actifs au tarif du jour, chacun UNE fois (LOI 4), triés rayon puis nom. Jamais l'inventaire (LOI 10). */
  listerPrixDuTarif(): Promise<Resultat<LignePrixTarif[]>>;
  /** R81 : nouveau prix dès demain, pour un produit importé ou ajouté ; seuils, base et TVA recopiés. */
  changerPrixDuTarif(cleCatalogue: string, prixCentimes: number, par: string): Promise<Resultat<PrixChange>>;
  ajouterProduitSimple(s: SaisieProduitSimple, par: string): Promise<Resultat<ProduitAjouteVue>>;
  ajouterGateau(s: SaisieGateau, par: string): Promise<Resultat<ProduitAjouteVue>>;
  listerProduitsAjoutes(): Promise<Resultat<ProduitAjouteVue[]>>;
  lireGateauxAjoutes(): Promise<Resultat<GateauAjoute[]>>;
  contexteAjout(): Promise<Resultat<ContexteAjout>>;
  changerPrixAjoute(cleCatalogue: string, prixCentimes: number, par: string): Promise<Resultat<ProduitAjouteVue>>;
  basculerProduitAjoute(cle: string, type: "simple" | "gateau", actif: boolean): Promise<Resultat<ProduitAjouteVue>>;
  completerGateau(
    cle: string,
    ajout: { taille?: { parts: number; prixCentimes: number }; parPersonne?: { prixCentimes: number; minimum: number | null } },
    par: string,
  ): Promise<Resultat<ProduitAjouteVue>>;
  basculerTaille(cle: string, parts: number, actif: boolean): Promise<Resultat<ProduitAjouteVue>>;
  renommerProduitAjoute(cle: string, type: "simple" | "gateau", nom: string): Promise<Resultat<ProduitAjouteVue>>;
}

const ROUTE_JOURNAL = "catalogue/produits-ajoutes";
/** Prix factice : sert seulement à construire une clé candidate (jamais écrit). */
const PRIX_DE_CLE = 0;

// ------------------------------------------------------------ Aides pures

function enteteVersion(par: string): EnteteVersion {
  return { source: SOURCE_PRIX_REGLAGES, versionCode: null, creePar: par };
}

function lendemain(date: DateISO): DateISO {
  const [a, m, j] = date.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, j + 1)).toISOString().slice(0, 10);
}

function enVigueur(f: FicheBase, jour: DateISO): VersionPrixBase | undefined {
  return f.prix.find((v) => v.valideDu <= jour && (v.valideAu === null || jour <= v.valideAu));
}

function prochaine(f: FicheBase, jour: DateISO): VersionPrixBase | undefined {
  return f.prix.filter((v) => v.valideDu > jour).sort((a, b) => (a.valideDu < b.valideDu ? -1 : 1))[0];
}

/** Minimum de parts de la version en cours OU d'une version déjà prévue (demain) ; null si aucune n'en a. */
function minimumEnCoursOuPrevu(f: FicheBase, jour: DateISO): number | null {
  for (const v of f.prix) if ((v.valideAu === null || jour <= v.valideAu) && v.minimum !== null) return v.minimum;
  return null;
}

/** Clé d'une fiche candidate, construite par les fonctions de ./produitsAjoutes.ts (jamais re-dérivée). */
function cleCandidate(rayon: string, nom: string, sousCategorie: string | null): string | null {
  if (rayon === RAYON_GATEAUX_SUR_COMMANDE) {
    return fichesDuGateau({ nom, tailles: [], parPersonne: { prixCentimes: PRIX_DE_CLE, minimum: null } }).surCommande?.cle ?? null;
  }
  const taille = sousCategorie === null ? null : /^(\d+)P$/.exec(sousCategorie);
  if (rayon === RAYON_GATEAUX_COMPTOIR && taille) {
    return fichesDuGateau({ nom, tailles: [{ parts: Number(taille[1]), prixCentimes: PRIX_DE_CLE }], parPersonne: null }).tailles[0].fiche.cle;
  }
  return ficheDuProduitSimple({ nom, rayon, prixCentimes: PRIX_DE_CLE, enGrille: false }).cle;
}

/** Même nom affiché : casse, accents, espaces (et ponctuation) ignorés — la normalisation des clés (`slug`). */
function memeNom(a: string, b: string): boolean {
  return slug(a) === slug(b);
}

function memeSousCategorie(a: string | null, b: string | null): boolean {
  return slug(a ?? "") === slug(b ?? "");
}

/**
 * Fiche qui tient déjà ce nom dans ce rayon / cette sous-catégorie : d'abord par
 * le NOM affiché (un produit renommé garde son ancienne clé), puis par la clé
 * (l'ancien nom d'un produit renommé reste pris). Retirées comprises ; `exclues` :
 * clés du produit lui-même (complément, renommage). Une fiche en vente passe avant une retirée.
 */
function doublonParmi(
  fiches: readonly IdentiteFiche[],
  exclues: ReadonlySet<string>,
  rayon: string,
  nom: string,
  sousCategorie: string | null,
): { etat: "actif" | "archive"; nom: string } | null {
  const parNom = fiches.filter((f) => !exclues.has(f.cle) && f.categorie === rayon && memeSousCategorie(f.sousCategorie, sousCategorie) && memeNom(f.nom, nom));
  let trouvee: IdentiteFiche | undefined = parNom.find((f) => f.actif) ?? parNom[0];
  if (!trouvee) {
    const cle = cleCandidate(rayon, nom, sousCategorie);
    trouvee = cle === null || exclues.has(cle) ? undefined : fiches.find((f) => f.cle === cle);
  }
  return trouvee ? { etat: trouvee.actif ? "actif" : "archive", nom: trouvee.nom } : null;
}

/** Rayon affiché d'un gâteau ajouté (comme sa vue) : celui de ses tailles, sinon celui du par personne. */
function rayonDuGateau(g: GateauBase): string {
  return g.tailles.length > 0 ? RAYON_GATEAUX_COMPTOIR : RAYON_GATEAUX_SUR_COMMANDE;
}

function clesDuGateau(g: GateauBase): string[] {
  return [...g.tailles.map((t) => t.comptoir), ...(g.surCommande === null ? [] : [g.surCommande])];
}

function vueDuGateauBase(g: GateauBase): GateauAjoute {
  return {
    cle: g.cle,
    nom: g.nom,
    actif: g.actif,
    surCommande: g.surCommande,
    tailles: [...g.tailles].sort((a, b) => a.parts - b.parts).map((t) => ({ parts: t.parts, comptoir: t.comptoir, actif: t.actif })),
  };
}

/** Un produit ajouté est à la pièce ou par personne (creerFiche) : jamais au kilo ni au forfait. */
function baseDuProduitAjoute(f: FicheBase, v: VersionPrixBase): "piece" | "personne" {
  if (v.basePrix === "piece" || v.basePrix === "personne") return v.basePrix;
  throw new Error(`Produit ajouté avec une base de prix inattendue (${v.basePrix}) : ${f.cle}.`);
}

function prixDeFiche(f: FicheBase, libelle: string, actif: boolean, jour: DateISO, parts: number | null = null): PrixAjouteVue {
  const v = enVigueur(f, jour) ?? prochaine(f, jour) ?? f.prix[f.prix.length - 1];
  if (!v) throw new Error(`Produit ajouté sans aucun prix : ${f.cle}.`);
  const suivante = prochaine(f, jour);
  return {
    libelle,
    cleCatalogue: f.cle,
    base: baseDuProduitAjoute(f, v),
    parts,
    prixCentimes: v.prixCentimes,
    prochainPrixCentimes: suivante && suivante.id !== v.id ? suivante.prixCentimes : null,
    minimum: v.minimum,
    actif,
  };
}

function vueSimple(f: FicheBase, jour: DateISO): ProduitAjouteVue {
  return { type: "simple", cle: f.cle, nom: f.nom, rayon: f.categorie, actif: f.actif, ajoutePar: f.ajoutePar ?? "", prix: [prixDeFiche(f, "Pièce", f.actif, jour)] };
}

function vueGateau(g: GateauBase, fiches: ReadonlyMap<string, FicheBase>, jour: DateISO): ProduitAjouteVue {
  const prix: PrixAjouteVue[] = [];
  for (const t of [...g.tailles].sort((a, b) => a.parts - b.parts)) {
    const f = fiches.get(t.comptoir);
    if (f) prix.push(prixDeFiche(f, `${t.parts}P`, t.actif, jour, t.parts));
  }
  const par = g.surCommande === null ? undefined : fiches.get(g.surCommande);
  if (par) prix.push(prixDeFiche(par, "Par personne", par.actif, jour));
  return {
    type: "gateau",
    cle: g.cle,
    nom: g.nom,
    rayon: g.tailles.length > 0 ? RAYON_GATEAUX_COMPTOIR : RAYON_GATEAUX_SUR_COMMANDE,
    actif: g.actif,
    ajoutePar: g.creePar,
    prix,
  };
}

/**
 * Ligne « Prix du tarif » d'une fiche ; null si aucun prix ne couvre `jour`.
 * `plancher` : même règle que la lecture du catalogue (régime + base + supplément), jamais le nom seul.
 */
function lignePrixTarif(f: FicheBase, jour: DateISO): LignePrixTarif | null {
  const v = enVigueur(f, jour);
  if (!v) return null;
  const suivante = prochaine(f, jour);
  return {
    cleCatalogue: f.cle,
    nom: f.nom,
    rayon: f.categorie,
    sousCategorie: f.sousCategorie,
    unite: f.unite,
    regimePrix: f.regimePrix,
    basePrix: v.basePrix,
    plancher: prixEstPlancherDepuisBase(f.regimePrix, v.basePrix, estSupplement(grilleDuRegime(f.regimePrix), f.categorie, f.nom)),
    prixCentimes: v.prixCentimes,
    prochainPrixCentimes: suivante && suivante.prixCentimes !== v.prixCentimes ? suivante.prixCentimes : null,
    prochainPrixLe: suivante ? suivante.valideDu : null,
    // Seul un vrai nom de manager dit « ajouté » : NULL ou champ absent = importé.
    ajoute: typeof f.ajoutePar === "string",
  };
}

// ------------------------------------------------------------ Refus

function echecTechnique(e: unknown): Echec {
  const d: Partial<Pick<ReturnType<typeof diagnostiquer>, "error" | "erreur">> & Echec = diagnostiquer(e, ROUTE_JOURNAL);
  delete d.error;
  delete d.erreur;
  return d;
}

function estUniciteBase(e: unknown): boolean {
  return typeof e === "object" && e !== null && (e as { code?: unknown }).code === "P2002";
}

function refusInconnu(): Echec {
  return signaler("ERR_PRODUIT_INCONNU", {}, { champ: "cleCatalogue" });
}

function refusDoublon(nom: string, archive: boolean): Echec {
  return signaler("ERR_PRODUIT_DEJA_AU_TARIF", { nom, archive }, { champ: "nom" });
}

/**
 * Nom déjà pris par `nomPorte` (le produit tel qu'il s'appelle MAINTENANT). Si le
 * nom saisi est autre (produit renommé), le refus nomme le produit et propose de le voir.
 */
function refusNomPris(nomPorte: string, archive: boolean, rayon: string, sousCategorie: string | null, nomSaisi: string): Echec {
  if (!memeNom(nomPorte, nomSaisi)) {
    return signaler(
      "ERR_PRODUIT_DEJA_AU_TARIF",
      { nom: nomPorte, archive: false, nomSaisi },
      { champ: "nom", valeurProposee: { action: "voir", rayon, nom: nomPorte, sousCategorie } },
    );
  }
  return signaler(
    "ERR_PRODUIT_DEJA_AU_TARIF",
    { nom: nomPorte, archive },
    { champ: "nom", valeurProposee: { action: archive ? "remettre" : "voir", rayon, nom: nomPorte, sousCategorie } },
  );
}

function refusPar(par: unknown): Echec | null {
  return typeof par === "string" && par.trim() !== "" ? null : signaler("ERR_CHAMP_OBLIGATOIRE", { champLibelle: "prénom du manager" }, { champ: "par" });
}

// ------------------------------------------------------------ Logique

export function creerProduitsAjoutes(depot: DepotProduitsAjoutes, options: OptionsProduitsAjoutes): ProduitsAjoutesBase {
  /** Exécute, en traduisant P2002 (clé déjà prise) et les pannes en échecs typés. */
  async function proteger<T>(nom: string, travail: () => Promise<Resultat<T>>): Promise<Resultat<T>> {
    try {
      return await travail();
    } catch (e) {
      return estUniciteBase(e) ? refusDoublon(nom || "Ce produit", false) : echecTechnique(e);
    }
  }

  /**
   * `taillesStandard` : lues par l'appelant AVANT la transaction (voir l'en-tête).
   * `exclues` : clés du produit lui-même, jamais doublon de lui-même (complément d'un gâteau).
   */
  async function construireContexte(lecteur: DepotProduitsAjoutes, taillesStandard: readonly number[], exclues: ReadonlySet<string> = new Set()): Promise<ContexteAjout> {
    const [rayonsBruts, fiches] = await Promise.all([lecteur.rayons(options.aujourdhui()), lecteur.identitesDesFiches()]);
    // Un produit simple se range au COMPTOIR : rayons de régime A, à la pièce, actifs, au tarif du jour.
    const rayons = [
      ...new Set(
        rayonsBruts
          .filter((r) => r.regimePrix === "A" && r.unite === "piece" && r.actif && r.prixEnVigueur)
          .map((r) => r.categorie)
          .filter((c) => c !== RAYON_GATEAUX_SUR_COMMANDE && c.trim().toLowerCase() !== "favoris"),
      ),
    ];
    return {
      rayons,
      taillesStandard,
      rayonGateauxComptoir: RAYON_GATEAUX_COMPTOIR,
      rayonGateauxSurCommande: RAYON_GATEAUX_SUR_COMMANDE,
      doublon: (rayon, nom, sousCategorie) => doublonParmi(fiches, exclues, rayon, nom, sousCategorie)?.etat ?? null,
      nomActuel(rayon, nom, sousCategorie) {
        const d = doublonParmi(fiches, exclues, rayon, nom, sousCategorie);
        return d && !memeNom(d.nom, nom) ? d.nom : null;
      },
      nomUtilisable: (nom) => slug(nom) !== "",
    };
  }

  async function fichesParCle(lecteur: DepotProduitsAjoutes, cles: readonly string[]): Promise<Map<string, FicheBase>> {
    return new Map((await lecteur.lireFiches(cles)).map((f) => [f.cle, f]));
  }

  async function vueDuGateauParCle(lecteur: DepotProduitsAjoutes, g: GateauBase): Promise<ProduitAjouteVue> {
    return vueGateau(g, await fichesParCle(lecteur, clesDuGateau(g)), options.aujourdhui());
  }

  /** Vue du produit (simple ou gâteau) qui porte cette fiche. */
  async function vueDeLaFiche(lecteur: DepotProduitsAjoutes, cle: string): Promise<ProduitAjouteVue> {
    const g = (await lecteur.lireGateaux()).find((x) => clesDuGateau(x).includes(cle));
    if (g) return vueDuGateauParCle(lecteur, g);
    const f = (await lecteur.lireFiches([cle]))[0];
    return vueSimple(f, options.aujourdhui());
  }

  /** Fiche AJOUTÉE par le manager (jamais une fiche importée). */
  async function ficheAjoutee(lecteur: DepotProduitsAjoutes, cle: string): Promise<Resultat<FicheBase>> {
    const f = (await lecteur.lireFiches([cle]))[0];
    if (!f) return refusInconnu();
    // Seul un vrai nom de manager dit « ajouté » : NULL ou champ absent = produit importé.
    if (typeof f.ajoutePar !== "string") {
      return signaler("ERR_DROIT_INSUFFISANT", { role: "manager", action: "changer ce produit, qui vient du tarif importé (il se change par un nouvel import de tarif)" }, { champ: "cleCatalogue" });
    }
    return succes(f);
  }

  /**
   * Changement de prix : la version déjà prévue pour demain est mise à jour ;
   * sinon la version en cours est fermée aujourd'hui et une neuve commence demain.
   * `minimum` : undefined = on garde celui de la version en cours.
   */
  async function appliquerPrix(tx: DepotProduitsAjoutes, f: FicheBase, prixCentimes: number, minimum: number | null | undefined, par: string): Promise<void> {
    const jour = options.aujourdhui();
    const courante = enVigueur(f, jour);
    const future = prochaine(f, jour);
    if (future) {
      const min = minimum === undefined ? future.minimum : minimum;
      if (future.prixCentimes !== prixCentimes || future.minimum !== min) await tx.modifierVersionFuture(future.id, { prixCentimes, minimum: min });
      return;
    }
    const base = courante ?? f.prix[f.prix.length - 1];
    const min = minimum === undefined ? (base?.minimum ?? null) : minimum;
    if (courante && courante.prixCentimes === prixCentimes && courante.minimum === min) return;
    if (courante) await tx.fermerVersion(courante.id, jour);
    // Produit ajouté : seuils par symbole / maximum et TVA à NULL, comme toujours.
    await tx.insererVersion(f.cle, {
      prixCentimes,
      basePrix: base?.basePrix ?? "piece",
      valideDu: lendemain(jour),
      minimum: min,
      minimumParSymbole: null,
      maximum: null,
      tauxTvaEmporterPb: null,
      tauxTvaSurPlacePb: null,
      ...enteteVersion(par),
    });
  }

  /**
   * R81 : applique, DANS L'ORDRE REÇU, les opérations de `planifierChangementPrix`.
   * Une version insérée recopie base, seuils et TVA de la version `copierDe`, et garde
   * la fin déjà prévue de la version en cours (`valideAu` de l'opération) ;
   * l'unité et le régime (sur la fiche) ne changent jamais.
   */
  async function appliquerPlan(tx: DepotProduitsAjoutes, f: FicheBase, operations: readonly OperationPrix[], par: string): Promise<void> {
    for (const op of operations) {
      if (op.type === "fermer") {
        await tx.fermerVersion(op.versionId, op.valideAu);
      } else if (op.type === "reprendre") {
        await tx.reprendreVersionFuture(op.versionId, { prixCentimes: op.prixCentimes, valideDu: op.valideDu, ...enteteVersion(par) });
      } else {
        const modele = f.prix.find((v) => v.id === op.copierDe);
        if (!modele) throw new Error(`Version à recopier introuvable (${op.copierDe}) : ${f.cle}.`);
        await tx.insererVersion(f.cle, {
          prixCentimes: op.prixCentimes,
          valideDu: op.valideDu,
          valideAu: op.valideAu,
          basePrix: modele.basePrix,
          minimum: modele.minimum,
          minimumParSymbole: modele.minimumParSymbole,
          maximum: modele.maximum,
          tauxTvaEmporterPb: modele.tauxTvaEmporterPb,
          tauxTvaSurPlacePb: modele.tauxTvaSurPlacePb,
          ...enteteVersion(par),
        });
      }
    }
  }

  async function creerFichesDuGateau(tx: DepotProduitsAjoutes, fiches: FicheACreer[], par: string, actif: boolean): Promise<void> {
    for (const fiche of fiches) await tx.creerFiche({ ...fiche, ajoutePar: par, actif, valideDu: options.aujourdhui(), ...enteteVersion(par) });
  }

  async function gateauExistant(tx: DepotProduitsAjoutes, cle: unknown): Promise<Resultat<GateauBase>> {
    const g = typeof cle === "string" ? await tx.lireGateau(cle) : null;
    return g ? succes(g) : refusInconnu();
  }

  return {
    listerPrixDuTarif: () =>
      proteger("", async () => {
        const jour = options.aujourdhui();
        // Le catalogue de COMMANDE seulement (ProduitCatalogue) : jamais la liste d'inventaire (LOI 10).
        const actives = (await depot.identitesDesFiches()).filter((i) => i.actif && i.categorie !== CATEGORIE_FAVORIS).map((i) => i.cle);
        const lignes = new Map<string, LignePrixTarif>();
        for (const f of await depot.lireFiches([...new Set(actives)])) {
          // LOI 4 : une clé = une ligne. Un rayon « Favoris » (jamais créé par l'import) n'ajoute rien.
          if (!f.actif || f.categorie === CATEGORIE_FAVORIS || lignes.has(f.cle)) continue;
          const l = lignePrixTarif(f, jour);
          if (l) lignes.set(f.cle, l);
        }
        return succes([...lignes.values()].sort((a, b) => a.rayon.localeCompare(b.rayon, "fr") || a.nom.localeCompare(b.nom, "fr") || (a.cleCatalogue < b.cleCatalogue ? -1 : 1)));
      }),

    changerPrixDuTarif: (cleCatalogue, prixCentimes, par) =>
      proteger("", () =>
        depot.transaction(async (tx) => {
          const sansPar = refusPar(par);
          if (sansPar) return sansPar;
          if (typeof cleCatalogue !== "string") return refusInconnu();
          const f = (await tx.lireFiches([cleCatalogue]))[0];
          // Produit retiré : son prix ne se change plus (il reste lisible dans les commandes passées).
          if (!f || f.actif === false) return refusInconnu();
          const jour = options.aujourdhui();
          const plan = planifierChangementPrix(
            f.prix.map((v) => ({ id: v.id, prixCentimes: v.prixCentimes, valideDu: v.valideDu, valideAu: v.valideAu, duManager: v.source === SOURCE_PRIX_REGLAGES })),
            jour,
            prixCentimes,
          );
          if (!plan.ok) return plan;
          await appliquerPlan(tx, f, plan.donnees.operations, par.trim());
          const apres = (await tx.lireFiches([cleCatalogue]))[0];
          const ligne = apres ? lignePrixTarif(apres, jour) : null;
          if (!ligne) throw new Error(`Prix du jour introuvable après changement : ${cleCatalogue}.`);
          return succes({ ...ligne, effetLe: plan.donnees.effetLe, remplacePrixPrevuCentimes: plan.donnees.remplacePrixPrevuCentimes });
        }),
      ),

    contexteAjout: () => proteger("", async () => succes(await construireContexte(depot, await options.taillesStandard()))),

    ajouterProduitSimple: (s, par) =>
      proteger(s.nom, async () => {
        const taillesStandard = await options.taillesStandard();
        return depot.transaction(async (tx) => {
          const sansPar = refusPar(par);
          if (sansPar) return sansPar;
          const v = validerProduitSimple(s, await construireContexte(tx, taillesStandard));
          if (!v.ok) return v;
          const fiche = ficheDuProduitSimple(v.donnees);
          await tx.creerFiche({ ...fiche, ajoutePar: par.trim(), actif: true, valideDu: options.aujourdhui(), ...enteteVersion(par.trim()) });
          return succes(await vueDeLaFiche(tx, fiche.cle));
        });
      }),

    ajouterGateau: (s, par) =>
      proteger(s.nom, async () => {
        const taillesStandard = await options.taillesStandard();
        return depot.transaction(async (tx) => {
          const sansPar = refusPar(par);
          if (sansPar) return sansPar;
          const v = validerGateauAjoute(s, await construireContexte(tx, taillesStandard));
          if (!v.ok) return v;
          const { cleGateau, tailles, surCommande } = fichesDuGateau(v.donnees);
          // Jamais un gâteau sans taille ET sans prix par personne.
          if (tailles.length === 0 && surCommande === null) {
            return signaler("ERR_CHAMP_OBLIGATOIRE", { champLibelle: "tailles ou prix par personne" }, { champ: "tailles" });
          }
          // Un gâteau porte déjà ce nom (même renommé, même sans taille en commun), ou tient déjà
          // cet identifiant (son ancien nom) : même refus que le doublon, qui le nomme tel qu'il s'appelle.
          const gateaux = await tx.lireGateaux();
          const pris = gateaux.find((x) => memeNom(x.nom, v.donnees.nom)) ?? gateaux.find((x) => x.cle === cleGateau);
          if (pris) return refusNomPris(pris.nom, !pris.actif, rayonDuGateau(pris), null, v.donnees.nom);
          await creerFichesDuGateau(tx, [...tailles.map((t) => t.fiche), ...(surCommande ? [surCommande] : [])], par.trim(), true);
          await tx.creerGateau({
            cle: cleGateau,
            nom: v.donnees.nom,
            creePar: par.trim(),
            surCommande: surCommande?.cle ?? null,
            tailles: tailles.map((t) => ({ parts: t.parts, comptoir: t.fiche.cle })),
          });
          const g = await tx.lireGateau(cleGateau);
          if (!g) throw new Error(`Gâteau ajouté introuvable après création : ${cleGateau}.`);
          return succes(await vueDuGateauParCle(tx, g));
        });
      }),

    listerProduitsAjoutes: () =>
      proteger("", async () => {
        const [fiches, gateaux] = await Promise.all([depot.lireFichesAjoutees(), depot.lireGateaux()]);
        const parCle = new Map(fiches.map((f) => [f.cle, f]));
        const dansUnGateau = new Set(gateaux.flatMap(clesDuGateau));
        const jour = options.aujourdhui();
        const simples = fiches.filter((f) => !dansUnGateau.has(f.cle)).map((f) => vueSimple(f, jour));
        const cakes = gateaux.map((g) => vueGateau(g, parCle, jour));
        const parNom = (a: ProduitAjouteVue, b: ProduitAjouteVue) => a.nom.localeCompare(b.nom, "fr");
        return succes([...simples.sort(parNom), ...cakes.sort(parNom)]);
      }),

    lireGateauxAjoutes: () => proteger("", async () => succes((await depot.lireGateaux()).map(vueDuGateauBase).sort((a, b) => (a.cle < b.cle ? -1 : 1)))),

    changerPrixAjoute: (cleCatalogue, prixCentimes, par) =>
      proteger("", () =>
        depot.transaction(async (tx) => {
          const sansPar = refusPar(par);
          if (sansPar) return sansPar;
          const prix = validerPrixAjout(prixCentimes, "prixCentimes");
          if (!prix.ok) return prix;
          const f = await ficheAjoutee(tx, cleCatalogue);
          if (!f.ok) return f;
          await appliquerPrix(tx, f.donnees, prix.donnees, undefined, par.trim());
          return succes(await vueDeLaFiche(tx, cleCatalogue));
        }),
      ),

    basculerProduitAjoute: (cle, type, actif) =>
      proteger("", () =>
        depot.transaction(async (tx) => {
          if (typeof actif !== "boolean" || (type !== "simple" && type !== "gateau")) {
            return signaler("ERR_SAISIE_INVALIDE", { champLibelle: "retirer ou remettre" }, { champ: "actif" });
          }
          if (type === "simple") {
            const f = await ficheAjoutee(tx, cle);
            if (!f.ok) return f;
            if ((await tx.lireGateaux()).some((g) => clesDuGateau(g).includes(cle))) return refusInconnu();
            if (f.donnees.actif !== actif) await tx.changerEtatFiche(cle, actif);
            return succes(await vueDeLaFiche(tx, cle));
          }
          const g = await gateauExistant(tx, cle);
          if (!g.ok) return g;
          if (g.donnees.actif !== actif) await tx.changerEtatGateau(cle, actif);
          // Retirer : toutes les fiches. Remettre : seulement celles dont la taille n'a pas été retirée à part.
          for (const t of g.donnees.tailles) await tx.changerEtatFiche(t.comptoir, actif && t.actif);
          if (g.donnees.surCommande !== null) await tx.changerEtatFiche(g.donnees.surCommande, actif);
          const apres = await tx.lireGateau(cle);
          return succes(await vueDuGateauParCle(tx, apres ?? g.donnees));
        }),
      ),

    completerGateau: (cle, ajout, par) =>
      proteger("", async () => {
        const taillesStandard = await options.taillesStandard();
        return depot.transaction(async (tx) => {
          const sansPar = refusPar(par);
          if (sansPar) return sansPar;
          const g = await gateauExistant(tx, cle);
          if (!g.ok) return g;
          const { taille, parPersonne } = ajout ?? {};
          if (!taille && !parPersonne) {
            return signaler("ERR_CHAMP_OBLIGATOIRE", { champLibelle: "taille ou prix par personne" }, { champ: "tailles" });
          }
          const fiches = await fichesParCle(tx, clesDuGateau(g.donnees));
          const existantePar = g.donnees.surCommande === null ? undefined : fiches.get(g.donnees.surCommande);
          // Un prix par personne ne s'ajoute pas à un gâteau qui a une taille fixe active au-dessus de 8 parts.
          if (parPersonne && g.donnees.surCommande === null) {
            const trop = g.donnees.tailles.find((t) => t.actif && t.parts > TAILLE_FIXE_MAX_AVEC_PAR_PERSONNE);
            if (trop) {
              return signaler("ERR_TAILLE_FIXE_TROP_GRANDE", { parts: trop.parts, maximum: TAILLE_FIXE_MAX_AVEC_PAR_PERSONNE }, { champ: "tailles", valeurProposee: trop.parts });
            }
          }
          // R-ajout 3 : jamais tailles fixes (en vente ou retirées) ET minimum de parts.
          if (taille) {
            const v = validerTailleSansMinimum(g.donnees.nom, existantePar ? minimumEnCoursOuPrevu(existantePar, options.aujourdhui()) : null);
            if (!v.ok) return v;
          }
          if (parPersonne) {
            const v = validerMinimumSansTailles(g.donnees.tailles.length, parPersonne.minimum);
            if (!v.ok) return v;
          }
          // Validation du domaine sur ce qui est ajouté ; ce que le gâteau a déjà ne compte pas comme doublon.
          const contexte = await construireContexte(tx, taillesStandard, new Set(clesDuGateau(g.donnees)));
          const dePar = existantePar ? enVigueur(existantePar, options.aujourdhui()) ?? existantePar.prix[existantePar.prix.length - 1] : undefined;
          const v = validerGateauAjoute(
            {
              nom: g.donnees.nom,
              tailles: taille ? [taille] : [],
              parPersonne: parPersonne ?? (dePar ? { prixCentimes: dePar.prixCentimes, minimum: dePar.minimum } : null),
            },
            contexte,
          );
          if (!v.ok) return v;
          if (taille) {
            if (g.donnees.tailles.some((t) => t.parts === taille.parts)) {
              return signaler("ERR_TAILLE_EN_DOUBLE", { parts: taille.parts }, { champ: "tailles", valeurProposee: taille.parts });
            }
            const fiche = fichesDuGateau({ nom: g.donnees.nom, tailles: [taille], parPersonne: null }).tailles[0].fiche;
            await creerFichesDuGateau(tx, [fiche], par.trim(), g.donnees.actif);
            await tx.ajouterTaille(g.donnees.cle, taille.parts, fiche.cle);
          }
          if (parPersonne) {
            if (existantePar) {
              await appliquerPrix(tx, existantePar, parPersonne.prixCentimes, parPersonne.minimum, par.trim());
            } else {
              const fiche = fichesDuGateau({ nom: g.donnees.nom, tailles: [], parPersonne }).surCommande;
              if (!fiche) throw new Error("Fiche par personne absente après validation.");
              await creerFichesDuGateau(tx, [fiche], par.trim(), g.donnees.actif);
              await tx.lierSurCommande(g.donnees.cle, fiche.cle);
            }
          }
          const apres = await tx.lireGateau(g.donnees.cle);
          return succes(await vueDuGateauParCle(tx, apres ?? g.donnees));
        });
      }),

    basculerTaille: (cle, parts, actif) =>
      proteger("", () =>
        depot.transaction(async (tx) => {
          if (typeof actif !== "boolean") return signaler("ERR_SAISIE_INVALIDE", { champLibelle: "retirer ou remettre" }, { champ: "actif" });
          const g = await gateauExistant(tx, cle);
          if (!g.ok) return g;
          const t = g.donnees.tailles.find((x) => x.parts === parts);
          if (!t) return signaler("ERR_SAISIE_INVALIDE", { champLibelle: "taille" }, { champ: "parts" });
          if (!actif && t.actif && g.donnees.surCommande === null && !g.donnees.tailles.some((x) => x !== t && x.actif)) {
            return signaler("ERR_DERNIERE_TAILLE", { nom: g.donnees.nom }, { champ: "parts" });
          }
          // R60 : une taille fixe au-dessus de 8 parts ne revient pas à côté d'un prix par personne.
          if (actif && t.parts > TAILLE_FIXE_MAX_AVEC_PAR_PERSONNE && g.donnees.surCommande !== null) {
            return signaler("ERR_TAILLE_FIXE_TROP_GRANDE", { parts: t.parts, maximum: TAILLE_FIXE_MAX_AVEC_PAR_PERSONNE }, { champ: "parts", valeurProposee: t.parts });
          }
          if (t.actif !== actif) await tx.changerEtatTaille(g.donnees.cle, parts, actif);
          // La fiche suit la taille, sauf si tout le gâteau est retiré.
          await tx.changerEtatFiche(t.comptoir, actif && g.donnees.actif);
          const apres = await tx.lireGateau(g.donnees.cle);
          return succes(await vueDuGateauParCle(tx, apres ?? g.donnees));
        }),
      ),

    renommerProduitAjoute: (cle, type, nom) =>
      proteger(typeof nom === "string" ? nom : "", () =>
        depot.transaction(async (tx) => {
          if (type !== "simple" && type !== "gateau") return signaler("ERR_SAISIE_INVALIDE", { champLibelle: "type de produit" }, { champ: "type" });
          // Mêmes contrôles qu'à la création (vide, sans identifiant, trop long).
          const nomValide = validerNomAjout(nom, (n) => slug(n) !== "");
          if (!nomValide.ok) return nomValide;
          const propre = nomValide.donnees;
          // Doublon décidé sur le NOM affiché des autres produits du même rayon (ajoutés OU importés), et sur la clé.
          const fiches = await tx.identitesDesFiches();

          if (type === "simple") {
            const f = await ficheAjoutee(tx, cle);
            if (!f.ok) return f;
            if ((await tx.lireGateaux()).some((g) => clesDuGateau(g).includes(cle))) return refusInconnu();
            if (await tx.ficheCommandee([cle])) return signaler("ERR_PRODUIT_DEJA_COMMANDE", { nom: f.donnees.nom }, { champ: "nom" });
            const d = doublonParmi(fiches, new Set([cle]), f.donnees.categorie, propre, f.donnees.sousCategorie);
            if (d) return refusNomPris(d.nom, d.etat === "archive", f.donnees.categorie, f.donnees.sousCategorie, propre);
            if (f.donnees.nom !== propre) await tx.renommerFiche(cle, propre);
            return succes(await vueDeLaFiche(tx, cle));
          }

          const g = await gateauExistant(tx, cle);
          if (!g.ok) return g;
          const cles = clesDuGateau(g.donnees);
          if (await tx.ficheCommandee(cles)) return signaler("ERR_PRODUIT_DEJA_COMMANDE", { nom: g.donnees.nom }, { champ: "nom" });
          // Un AUTRE gâteau porte ce nom (même sans taille en commun), ou tient cet identifiant.
          const autres = (await tx.lireGateaux()).filter((x) => x.cle !== g.donnees.cle);
          const autre = autres.find((x) => memeNom(x.nom, propre)) ?? autres.find((x) => x.cle === slug(propre));
          if (autre) return refusNomPris(autre.nom, !autre.actif, rayonDuGateau(autre), null, propre);
          const places: [string, string | null][] = [
            ...g.donnees.tailles.map((t): [string, string | null] => [RAYON_GATEAUX_COMPTOIR, `${t.parts}P`]),
            ...(g.donnees.surCommande === null ? [] : [[RAYON_GATEAUX_SUR_COMMANDE, null] as [string, string | null]]),
          ];
          for (const [rayon, sousCategorie] of places) {
            const d = doublonParmi(fiches, new Set(cles), rayon, propre, sousCategorie);
            if (d) return refusNomPris(d.nom, d.etat === "archive", rayon, sousCategorie, propre);
          }
          if (g.donnees.nom !== propre) {
            await tx.renommerGateau(g.donnees.cle, propre);
            for (const c of cles) await tx.renommerFiche(c, propre);
          }
          const apres = await tx.lireGateau(g.donnees.cle);
          return succes(await vueDuGateauParCle(tx, apres ?? g.donnees));
        }),
      ),
  };
}
