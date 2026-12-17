# Assistant étape 4 (produits, prix, tailles) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Le manager ouvre ou ferme une taille de gâteau (R87) depuis Réglages, et l'assistant prépare les fiches produit, prix, action sur un produit ajouté, taille, plus la suggestion d'ajout.

**Architecture:** Les tailles fermées passent de la constante `TAILLES_INTERDITES` à un journal en base ; une fonction pure du domaine reconstruit la table `TailleInterdite[]` que tout le code lit déjà en paramètre. L'assistant gagne quatre outils de proposition relus strictement ; chaque fiche ouvre l'écran Réglages existant prérempli (mémoire de session), et c'est cet écran et sa route qui écrivent.

**Tech Stack:** Next.js (version du dépôt : lire `node_modules/next/dist/docs/` avant toute route), TypeScript, Prisma / PostgreSQL, tests `node --test` (`npm test`), `npm run invariants`.

**Spec:** `docs/superpowers/specs/2026-12-18-assistant-etape-4-design.md` (suite de `2026-12-11-assistant-manager-design.md`).

## Global Constraints

- `CLAUDE.md` s'applique en entier. Périmètres : chaque tâche nomme son agent propriétaire.
- Aucun prix en dur ; montants en centimes entiers ; prix lus par le module catalogue (LOI 1).
- Libellés du catalogue à la lettre (LOI 5). Messages en français, avec sortie (LOI 8, 9) ; tout nouveau texte passe par `src/domaine/messages.ts` (`gestion-erreurs`).
- L'IA n'écrit rien en base ; aucun texte de l'IA n'est montré hors des champs bornés déjà prévus.
- Jour de mise en service : Matadi chocolat 4P, Fraisier 4P, Crème fraîche sous 6 parts restent fermés, mêmes messages, mêmes sorties.
- Effet d'un changement de taille : immédiat au serveur ; tablette à la prochaine ouverture du formulaire.
- Ligne déjà enregistrée dans une taille fermée depuis : gardée à la modification (propriétaire, 18/12/2026).
- Gâteaux réglables : ceux de `CORRESPONDANCES_COMPTOIR` non `retiree` (4 / 6 / 8) + seuil de la Crème fraîche. Rien d'autre.
- Fenêtres par-dessus la page ; vérifier écran étroit et large.
- Chaque tâche finit par `npm test` et `npm run invariants` verts, puis un commit.

## Review Focus

1. Table `ChangementTaille` vide ou illisible → la liste d'origine s'applique (refuser), jamais « tout ouvert ». Test : tâche 2.
2. Tablette avec une copie du tarif sans le champ `taillesInterdites` (copie de 3 h d'avant la mise à jour) → repli sur la liste d'origine, pas de plantage. Test : tâche 3.
3. Deux managers changent la même taille en même temps, ou « fermer » une taille déjà fermée → refus lisible (`ERR_TAILLE_DEJA_DANS_CET_ETAT`), pas de doublon muet. Test : tâches 1 et 2.
4. L'IA propose une taille pour un gâteau non réglable (croûte, bûche, gâteau ajouté, 10P, Fraisier 5P) → raison rendue à l'IA puis « je ne sais pas faire », jamais une fiche. Test : tâche 5.
5. Commande modifiée : ligne Fraisier 4P gardée, mais une **nouvelle** ligne Fraisier 4P ajoutée à la même commande est refusée. Test : tâche 1.

---

### Task 1: Règles des tailles réglables (agent `regles-metier`, messages `gestion-erreurs`)

**Files:**
- Create: `src/domaine/taillesReglables.ts`, `src/domaine/taillesReglables.test.ts`
- Modify: `src/domaine/commande.ts` (ligne gardée), `src/domaine/messages.ts` (nouveaux codes), `src/domaine/tailles4p.test.ts` si un cas change de forme

**Interfaces — Produces:**
```ts
export type EtatTaille = { cle: string; partsMin: number | null; fermee: boolean };
export type TailleReglable = { cle: string; parts: number; partsMin: number | null; fermee: boolean };
export type GateauReglable = { surCommande: string; gout: string | null; tailles: TailleReglable[] };

/** Groupes (surCommande, gout) des correspondances non retirées ; + la case « 4 » à seuil pour chaque entrée d'origine qui porte `partsMin`. */
export function gateauxReglables(correspondances: readonly CorrespondanceComptoir[], origine: readonly TailleInterdite[], etats: readonly EtatTaille[]): GateauReglable[];
/** Table lue par validerTailleAutorisee / tailleGrisee. Entrée d'origine : ses remplacements et `grisee` sont gardés. Autre clé fermée : `grisee: true`, remplacements = tailles ouvertes du même gâteau, la plus proche au-dessus puis la plus proche en dessous, action 'passer'. */
export function tableTaillesInterdites(etats: readonly EtatTaille[], origine: readonly TailleInterdite[], correspondances: readonly CorrespondanceComptoir[]): TailleInterdite[];
/** États d'origine (toutes les entrées de `origine`, fermées) : repli et contenu de la migration. */
export function etatsDOrigine(origine: readonly TailleInterdite[]): EtatTaille[];
export function validerChangementTaille(demande: { cle: string; fermer: boolean; par: string }, gateaux: readonly GateauReglable[]): Resultat<{ cle: string; partsMin: number | null; fermer: boolean; par: string }>;
```
Refus de `validerChangementTaille` : `ERR_CHAMP_OBLIGATOIRE` (champ `par`), `ERR_TAILLE_NON_REGLABLE` (clé hors `gateaux`, `valeurProposee` = tailles réglables du gâteau s'il est reconnu), `ERR_TAILLE_DEJA_DANS_CET_ETAT`, `ERR_DERNIERE_TAILLE` (existant ; la case à seuil ne compte pas comme une taille).

- [ ] **Step 1: tests qui échouent** dans `taillesReglables.test.ts`, avec `CORRESPONDANCES_COMPTOIR` et `TAILLES_INTERDITES` réels :
  - `tableTaillesInterdites(etatsDOrigine(T), T, C)` est `deepEqual` à `TAILLES_INTERDITES` (ordre compris).
  - Fraisier 4P rouvert → l'entrée `gateaux-et-tartes/fraisier/4p` disparaît de la table.
  - Fraisier 6P fermé (4P fermé d'origine) → entrée avec remplacements `[fraisier/8p]` ; Fraisier 6P fermé et 4P rouvert → `[fraisier/8p, fraisier/4p]`.
  - Crème fraîche : état `{cle:'gateaux-sur-commande/creme-fraiche', partsMin:6, fermee:false}` → plus d'entrée à seuil.
  - `gateauxReglables` ne contient ni `bavarois/10p`, ni aucune croûte, ni bûche ; contient Fraisier avec 4 (fermée), 6, 8.
  - `validerChangementTaille` : sans prénom ; clé `gateaux-et-tartes/bavarois/10p` ; fermer Fraisier 4P déjà fermé ; fermer 8P quand 4P et 6P sont fermées (`ERR_DERNIERE_TAILLE`).
- [ ] **Step 2:** `npm test` → échec (module absent).
- [ ] **Step 3:** écrire `taillesReglables.ts` et les messages (`ERR_TAILLE_NON_REGLABLE` : « <gâteau> ne se règle pas dans cette taille. Tailles possibles : 4P · 6P · 8P » ; `ERR_TAILLE_DEJA_DANS_CET_ETAT` : « <libellé> est déjà fermée / ouverte. », sortie « Fermer »).
- [ ] **Step 4: ligne gardée.** Test dans `src/domaine/decisions2610.test.ts` (ou nouveau fichier voisin) : `controlerCommande` avec `existante` contenant une ligne `fraisier/4p`, même `produitId` renvoyé avec une autre quantité → accepté ; une seconde ligne `fraisier/4p` absente d'`existante` → `ERR_TAILLE_INTERDITE` ; cas à seuil (Crème fraîche 4 parts existante) → accepté. Puis, dans `commande.ts` autour de `validerTailleAutorisee` (l. ~459), sauter le contrôle pour une ligne dont le `produitId` figure dans `existante` (une ligne existante en couvre une seule).
- [ ] **Step 5:** `npm test`, `npm run invariants` → verts. Commit `feat(regles): tailles de gâteaux réglables (R87), ligne déjà commandée gardée`.

### Task 2: Journal des tailles en base (agent `base-donnees`, lecture/écriture `catalogue-prix`)

**Files:**
- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/<horodatage>_changement_taille/migration.sql`, `src/catalogue/taillesBase.ts`, `src/catalogue/taillesBase.test.ts`

**Interfaces:**
- Consumes: tâche 1.
- Produces:
```prisma
model ChangementTaille {
  id       Int      @id @default(autoincrement())
  cle      String
  partsMin Int?
  fermee   Boolean
  par      String
  le       DateTime @default(now())
  @@index([cle, le])
}
```
```ts
export interface DepotTailles { dernierParCle(): Promise<EtatTaille[]>; ajouter(c: { cle: string; partsMin: number | null; fermee: boolean; par: string }): Promise<void> }
/** Table en vigueur. Journal vide ou dépôt en erreur → `tableTaillesInterdites(etatsDOrigine(...))` (journalisé). */
export async function lireTaillesInterdites(depot?: DepotTailles): Promise<TailleInterdite[]>;
export async function lireGateauxReglables(date: string, depot?: DepotTailles): Promise<Resultat<(GateauReglable & { libelle: string; tailles: (TailleReglable & { libelle: string; prixCentimes: number | null })[] })[]>>;
/** Relit l'état, valide (tâche 1), écrit dans une transaction (verrou consultatif sur la clé). */
export async function changerTaille(demande: { cle: string; fermer: boolean; par: string }, date: string, depot?: DepotTailles): Promise<Resultat<EtatTaille>>;
```
Libellés et prix : ceux du catalogue à `date` (API du module catalogue, comme `produitsAjoutesBase.ts`). Une taille sans prix à la date n'est pas listée.

- [ ] **Step 1:** tests avec un faux dépôt en mémoire : journal vide → table d'origine ; dépôt qui jette → table d'origine ; `changerTaille` rouvre Fraisier 4P puis `lireTaillesInterdites` ne le contient plus ; second `changerTaille` identique → `ERR_TAILLE_DEJA_DANS_CET_ETAT` ; le journal garde les deux lignes signées.
- [ ] **Step 2:** `npm test` → échec.
- [ ] **Step 3:** modèle Prisma + migration SQL : `CREATE TABLE`, index, puis trois `INSERT` (`gateaux-et-tartes/matadi-chocolat/4p`, `gateaux-et-tartes/fraisier/4p`, `gateaux-sur-commande/creme-fraiche` avec `partsMin` 6), `fermee` true, `par` « Décision d'origine ». `npx prisma generate`.
- [ ] **Step 4:** écrire `taillesBase.ts` (dépôt Prisma par défaut, `DISTINCT ON (cle) … ORDER BY cle, le DESC, id DESC`).
- [ ] **Step 5:** `npm test`, `npm run invariants`. Appliquer sur la base de recette (`npm run recette:migrer`) et vérifier les trois lignes. Commit `feat(base): journal ChangementTaille, lecture avec repli sur la liste d'origine`.

### Task 3: Tous les lecteurs passent par la base (`commandes-traiteur`, `architecture`)

**Files:**
- Modify: `src/app/api/commandes/route.ts` (l. ~514), `src/lib/serveur/assistant.ts` (l. ~559), `src/app/api/tarifs/route.ts`, `src/components/commande/modele.ts` (`CatalogueCommande.taillesInterdites?: readonly TailleInterdite[]`), `src/components/FormulaireCommande.tsx` (l. ~665 et ~1835)
- Test: `src/components/commande/modele.test.ts` ou voisin

**Interfaces — Consumes:** `lireTaillesInterdites()`. **Produces:** `export function taillesInterditesDuCatalogue(c: CatalogueCommande | null): readonly TailleInterdite[]` dans `modele.ts` (champ absent → `TAILLES_INTERDITES`).

- [ ] **Step 1:** test : `taillesInterditesDuCatalogue({date, fiches: []})` rend `TAILLES_INTERDITES` ; avec `taillesInterdites: []` rend `[]`.
- [ ] **Step 2:** échec, puis implémenter ; `/api/tarifs` ajoute `taillesInterdites` à sa réponse ; les deux serveurs remplacent la constante par `await lireTaillesInterdites()` ; le formulaire lit `taillesInterditesDuCatalogue(catalogue)` aux deux endroits. `src/assistant/essais/contexte.ts` garde la constante.
- [ ] **Step 3:** `npm test`, `npm run invariants`, `npx tsc --noEmit`. Commit `refactor(tailles): serveur et formulaire lisent les tailles fermées en base`.

### Task 4: Route et écran « Tailles des gâteaux » (`securite` route, `design-ux` écran)

**Files:**
- Create: `src/app/api/catalogue/tailles/route.ts`, `src/app/api/catalogue/tailles/corps.ts`, `corps.test.ts`, `src/components/reglages/TaillesGateaux.tsx`, `src/components/reglages/FenetreTaille.tsx`
- Modify: `src/components/reglages/apiProduits.ts`, `src/components/reglages/ProduitsAjoutes.tsx` (montée sous « Prix du tarif »)

**Interfaces:**
- Route : `GET` → `{ gateaux }` (`lireGateauxReglables`) ; `POST { cle, fermer, par }` → `changerTaille`. Même garde gérant, mêmes en-têtes et même traitement d'erreur que `src/app/api/catalogue/prix/route.ts` (à copier comme modèle).
- `corps.ts` : `export function lireCorpsTaille(brut: unknown): Resultat<{ cle: string; fermer: boolean; par: string }>` (objet strict, comme `prix/corps.ts`).
- `apiProduits.ts` : `lireTailles()`, `changerTailleGateau(corps)`.
- `TaillesGateaux` props : `{ onAccesPerdu: () => void; ouvrir?: { cle: string; fermer: boolean } | null; demandeId?: number | null }` — `ouvrir` ouvre la fenêtre de cette taille dès le chargement (tâche 7).

- [ ] **Step 1:** tests de `lireCorpsTaille` (champ inconnu, `fermer` non booléen, `par` vide → `ERR_CHAMP_OBLIGATOIRE`).
- [ ] **Step 2:** route + corps ; `npm test`.
- [ ] **Step 3:** écran selon la maquette du spec §4.4 : recherche, une ligne par gâteau, une case par taille (« 4P fermée » / « 6P ✓ »), fenêtre de confirmation par-dessus la page avec prix du tarif lu, prénom (présélectionné sur appareil manager comme dans `PrixDuTarif.tsx`), bouton « Rouvrir » / « Fermer », refus affichés dans la fenêtre avec leur sortie. Composants et jetons existants (`Fenetre.tsx`).
- [ ] **Step 4:** vérifier dans le navigateur (recette) en étroit et en large : rouvrir Fraisier 4P, ouvrir une commande → la case 4P n'est plus grisée ; refermer → grisée, « Passer en Fraisier 6P ». Capture d'écran.
- [ ] **Step 5:** commit `feat(reglages): écran Tailles des gâteaux`.

### Task 5: Propositions de réglage — domaine et outils de l'IA (`architecture`, `regles-metier`)

**Files:**
- Create: `src/domaine/assistantReglages.ts`, `src/domaine/assistantReglages.test.ts`
- Modify: `src/assistant/outils.ts`, `outils.test.ts`, `src/assistant/catalogue.ts`, `catalogue.test.ts`, `src/assistant/consignes.ts`, `consignes.test.ts`, `src/domaine/assistant.ts` (motifs, sujet `rayon`, `GenreDemande` + `'taille'`)

**Interfaces — Produces:**
```ts
export const TYPES_PRODUIT_PROPOSE = ['simple', 'tailles_fixes', 'tailles_puis_par_personne', 'par_personne'] as const;
export type PropositionReglage =
  | { genre: 'produit'; nom: string; type: ChampPropose<(typeof TYPES_PRODUIT_PROPOSE)[number]>; rayon: ChampPropose<string>;
      prixDicteCentimes: number | null; tailles: { parts: number; prixDicteCentimes: number | null }[];
      prixParPersonneDicteCentimes: number | null; minimum: number | null }
  | { genre: 'prix'; produitId: string; prixDicteCentimes: number }
  | { genre: 'action_produit'; produitId: string; action: 'renommer' | 'retirer' | 'remettre' | 'fermer_taille' | 'ouvrir_taille'; nouveauNom: string | null; parts: number | null }
  | { genre: 'taille'; cle: string; fermer: boolean };
export type FicheReglage = { proposition: PropositionReglage; titre: string; lignes: { libelle: string; valeur: string; aConfirmer: boolean }[]; refus: Echec[]; aCompleter: string[] };
export type ContexteReglage = { rayons: readonly string[]; taillesStandard: readonly number[]; gateaux: readonly (GateauReglable & { libelle: string })[]; ficheDe: (id: string) => FicheTarifee | null; ajoutes: ReadonlySet<string>; nomUtilisable: (nom: string) => boolean };
export function lirePropositionReglage(brut: unknown): { ok: true; proposition: PropositionReglage } | { ok: false; raisons: string[] };
export function controlerPropositionReglage(p: PropositionReglage, ctx: ContexteReglage): FicheReglage;
```
`controlerPropositionReglage` rejoue `validerProduitSimple` / `validerGateauAjoute` (champs remplis seulement), `validerPrixAjout`, `validerChangementTaille` (sans le prénom : `par` n'est pas jugé à ce stade) ; `titre` et `lignes` sont écrits par nous (« Fraisier 4P : fermée → ouverte, tout de suite » ; « Croissant : <prix du tarif> → <prix dicté> dès demain », montants formatés par le helper centimes existant).

Outils ajoutés (`outils.ts`) : `proposer_produit`, `proposer_prix`, `proposer_action_produit`, `proposer_taille` ; `SortieOutil` gagne `{ outil: 'reglage'; proposition: PropositionReglage }`. `ProduitCherchable` gagne `ajoute: boolean` et `taillesReglables: { cle: string; parts: number; fermee: boolean }[]` ; `lectureDepuisRayons` reçoit les gateaux réglables. Nouveaux motifs hors portée : `produit_importe` (renommer / retirer un produit du tarif), `taille_non_reglable`, `produit_non_gere` (kilo, traiteur) ; nouveau sujet de question `rayon` (« Dans quel rayon ? »).

Refus de relecture (raisons rendues à l'IA) : clé absente de la lecture ; `proposer_prix` ou `proposer_taille` sans prix / clé issus de la lecture ; `proposer_action_produit` sur un produit non `ajoute` → « utilisez proposer_taille, ou signaler_hors_portee motif produit_importe » ; `proposer_taille` avec une clé absente de `taillesReglables` → « signaler_hors_portee motif taille_non_reglable » ; prix non entier ou ≤ 0.

- [ ] **Step 1:** tests domaine : fiche taille Fraisier 4P ouvrir (aucun refus, titre exact) ; fermer une taille déjà fermée (refus `ERR_TAILLE_DEJA_DANS_CET_ETAT`) ; fiche prix avec ancien prix lu par `ficheDe` ; produit sans rayon → `aCompleter` contient « rayon » ; nom déjà au tarif → `ERR_PRODUIT_DEJA_AU_TARIF` ; champ inconnu dans l'entrée → raison.
- [ ] **Step 2:** tests outils : les quatre refus de relecture ci-dessus, dont Review Focus 4 (croûte, bûche, `bavarois/10p`, gâteau ajouté passé à `proposer_taille`).
- [ ] **Step 3:** `npm test` → échecs ; implémenter domaine, outils, lecture.
- [ ] **Step 4:** consignes (`consignes.ts`) : un paragraphe par outil, dont « “enlève / plus de / on ne fait plus le X en N personnes” = fermer une taille, jamais retirer un produit » et « un prix n'est rempli que si le manager l'a écrit ». Adapter `consignes.test.ts` (aucun prix en dur dans les consignes : test existant à garder vert).
- [ ] **Step 5:** `npm test`, `npm run invariants`. Commit `feat(assistant): propositions de réglage (produit, prix, action, taille) relues par le domaine`.

### Task 6: Harnais et serveur (`architecture`)

**Files:**
- Modify: `src/assistant/harnais.ts`, `harnais.test.ts`, `src/assistant/fauxFournisseur.ts` si besoin, `src/lib/serveur/assistant.ts`, `src/app/api/assistant/route.ts`

**Interfaces:**
- `FicheAssistant` gagne `{ type: 'reglage'; fiche: FicheReglage }` ; `ReponseAssistant` gagne `reglage: PropositionReglage | null` ; `DependancesHarnais` gagne `reglages: ContexteReglage` ; `EntreeDemande` gagne `precedenteReglage: PropositionReglage | null` (« Corriger par une phrase »).
- `genre` enregistré : `produit` (produit et action), `prix`, `taille`. `export function resumerReglage(f: FicheReglage): ResumeDemande` dans `assistantReglages.ts` (libellé du produit, action, parts ; jamais de texte libre de l'IA autre que le nom dicté du produit, borné à 60 caractères).
- `dependancesServeur` construit `ContexteReglage` avec `lireGateauxReglables`, les rayons et tailles standard déjà lus pour l'écran Produits (`produitsAjoutesBase.ts`).
- Contrôle sans IA (`controlerDemande`, POST `{ controle: true }`) : accepte aussi une `PropositionReglage` (le manager a touché « Confirmer » sur un champ proposé).

- [ ] **Step 1:** tests harnais avec le faux fournisseur : appel `proposer_taille` valide → une fiche `reglage`, genre `taille` ; appel invalide puis `signaler_hors_portee` → fiche hors portée ; brouillon + rien d'autre → inchangé (non-régression) ; 6 tours max toujours tenu.
- [ ] **Step 2:** implémenter ; `npm test` vert, dont tout `src/assistant/essais/essais.test.ts`.
- [ ] **Step 3:** commit `feat(assistant): fiches de réglage dans le harnais et au serveur`.

### Task 7: Fiches à l'écran et passage vers Réglages (`design-ux`, `commandes-traiteur`)

**Files:**
- Create: `src/components/assistant/FicheReglageVue.tsx`, `src/components/assistant/preremplissageReglage.ts`, `preremplissageReglage.test.ts`
- Modify: `src/components/assistant/EcranAssistant.tsx`, `etat.ts`, `etat.test.ts`, `src/app/commandes/reglages/page.tsx`, `src/components/reglages/ProduitsAjoutes.tsx`, `PrixDuTarif.tsx`, `FenetreProduitSimple.tsx`, `FenetreGateau.tsx`, `FenetreModification.tsx`

**Interfaces:**
```ts
export const CLE_PREREMPLISSAGE_REGLAGE = 'boulangerie:assistant:reglage';
export type PreremplissageReglage = { demandeId: number; proposition: PropositionReglage; confirmes: string[] };
/** Champs proposés non confirmés retirés ; prix dictés gardés mais marqués « à confirmer ». */
export function preremplirReglage(f: FicheReglage, demandeId: number, confirmes: readonly string[]): PreremplissageReglage;
export function lirePreremplissageReglage(brut: string | null): PreremplissageReglage | null; // strict, null si invalide
```
- Bouton de la fiche : « Ouvrir la fiche produit », « Changer le prix », « Renommer / Retirer / Remettre », « Ouvrir » / « Fermer » (taille) → écrit la clé de session puis va à `/commandes/reglages?assistant=1`.
- La page Réglages, si `assistant=1` et un préremplissage valide : ouvre l'accès Produits (fenêtre de code si l'appareil n'est pas reconnu), puis la fenêtre correspondante préremplie ; efface la clé de session après lecture.
- À l'enregistrement réussi, l'écran appelle la route d'issue existante (`noterIssue`) avec `demandeId` : `confirmee`, ou `confirmee_corrigee` si un champ prérempli a été changé ; fenêtre fermée sans enregistrer : `abandonnee`.

- [ ] **Step 1:** tests `preremplissageReglage` (champ proposé non confirmé absent ; JSON abîmé → null) et `etat` (une réponse `reglage` remplace la fiche précédente).
- [ ] **Step 2:** implémenter la vue (mêmes composants que `FicheBrouillonVue.tsx` : titre, lignes, « proposé — à confirmer » avec « Confirmer », refus avec sortie, « Corriger par une phrase ») et le passage.
- [ ] **Step 3:** vérifier dans le navigateur, étroit et large, avec une vraie demande : « on peut de nouveau commander un fraisier pour 4 personnes » → fiche → « Ouvrir » → fenêtre préremplie → « Rouvrir » → le formulaire de commande accepte Fraisier 4P. Puis « le fraisier ne doit plus être possible pour 4 personnes ». Puis un prix et un nouveau produit. Captures.
- [ ] **Step 4:** `npm test`, `npm run invariants`, `npm run lint`. Commit `feat(assistant): fiches produit, prix et taille, ouverture des réglages préremplis`.

### Task 8: Suggestion « L'ajouter aux produits » (`commandes-traiteur`)

**Files:**
- Modify: `src/domaine/assistantReglages.ts` (+ test), `src/lib/serveur/assistant.ts`, `src/assistant/harnais.ts`, `src/components/assistant/EcranAssistant.tsx`
- Create: `src/components/assistant/CarteSuggestionAjout.tsx`

**Interfaces:**
```ts
export type SuggestionAjout = { libelle: string; prixDicteCentimes: number | null; gateau: boolean | null; nomProche: string | null };
/** Une suggestion par ligne libre dont le nom est utilisable (même comparaison que ERR_PRODUIT_DEJA_AU_TARIF) ; au plus 3. */
export function suggestionsAjout(f: FicheBrouillon, nomUtilisable: (nom: string) => boolean, nomProche: (nom: string) => string | null): SuggestionAjout[];
```
`FicheAssistant` de type `brouillon` gagne `suggestions: SuggestionAjout[]`. Carte : « Ce produit n'est pas dans la liste. [ L'ajouter aux produits ] [ Non merci ] » ; « L'ajouter » = préremplissage `produit` (tâche 7) avec type `simple` ou gâteau **proposé, à confirmer** ; « Non merci » ferme la carte (état de session). Le brouillon n'est pas touché.

- [ ] **Step 1:** tests : ligne libre « Cougnou chocolat » inconnue → une suggestion ; nom déjà au tarif (casse / accents) → aucune ; nom proche montré.
- [ ] **Step 2:** implémenter, vérifier à l'écran. `npm test`. Commit `feat(assistant): suggestion d'ajout au catalogue après un brouillon`.

### Task 9: Jeu d'essai, documents, contrôle final (`tests`, `documentation-gerant`, `qa-metier`)

**Files:**
- Create: discussions dans `src/assistant/essais/discussions/` (suivre `LISEZMOI.md`) : les deux phrases du propriétaire, un prix, un nouveau produit simple, un gâteau par personne, « retire le fraisier » (→ hors portée `produit_importe`), « ferme la bûche pistache 4P » (→ `taille_non_reglable`), « enlève le fraisier 4p » (→ taille, pas retrait).
- Modify: `src/assistant/essais/types.ts` / `comparer.ts` (attendu de genre `reglage`), `CLAUDE.md` (R87 sous LOI 7 ; ligne R84 : étape 4 construite), `docs/REGLES-METIER.md`, `docs/QUESTIONS-GERANT.md` (croûtes / tartes / bûches réglables ? ; sortie « au-dessus d'abord »).

- [ ] **Step 1:** discussions + comparaison ; `npm test` (jeu hors ligne) vert.
- [ ] **Step 2:** rejouer le jeu contre la vraie IA (`src/assistant/essais/lancer.ts`, voir `LISEZMOI.md`) **avec l'accord du propriétaire** (coût) ; noter le résultat.
- [ ] **Step 3:** documents. `npm test`, `npm run invariants`, `npm run lint`, `npm run build`.
- [ ] **Step 4:** contrôle `qa-metier` en lecture seule sur l'ensemble de la branche (les cinq points de Review Focus), puis commit `docs: R87 et étape 4 de l'assistant`.
