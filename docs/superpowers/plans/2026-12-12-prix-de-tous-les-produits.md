# Prix de tous les produits (R81) — plan de construction

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Depuis Réglages → Produits, le manager cherche n'importe quel produit du catalogue de commande (importé ou ajouté) et change son prix, valable dès le lendemain ; un import de tarif ultérieur garde ce prix.

**Architecture:** Une règle pure (`src/domaine/changementPrix.ts`) décide quelles versions de prix fermer, reprendre ou créer. La couche catalogue (`produitsAjoutesBase.ts` + dépôt Prisma de `serveur.ts`) l'applique dans une transaction en recopiant TVA et seuils. Une route gérant `/api/catalogue/prix` liste et change ; un composant `PrixDuTarif` l'affiche dans l'onglet Produits. L'import (`ecritureBase.ts`) ne touche plus aux prix d'un produit tenu par le manager.

**Tech Stack:** Next.js 16 (lire `AGENTS.md` ; le middleware est `src/proxy.ts`), Prisma, TypeScript. Tests : `npm test` (node --test), `npx tsc --noEmit`, `npx eslint <fichiers touchés>`.

**Spec:** `docs/superpowers/specs/2026-12-11-assistant-manager-design.md` §6 (et §10 pour les contraintes).

## Global Constraints

- CLAUDE.md s'applique en entier. En particulier : montants en **centimes entiers**, aucun prix écrit en dur (tests compris : les prix de test viennent des jeux de données déjà présents dans les fichiers de test ou de constantes nommées du test), aucune arithmétique sur un montant hors des helpers « centimes ».
- LOI 1 : une version de prix en vigueur ne se modifie jamais ; on ferme (`valideAu`) et on crée. Le déclencheur de la base `prix_produit_controler` l'impose : seul `valideAu` d'une version commencée peut changer ; une version **future** (`valideDu` > aujourd'hui) peut être modifiée librement ; pas de chevauchement ; `basePrix = 'kg'` si et seulement si le produit est au kilo.
- Effet **le lendemain** : la version en cours est fermée **aujourd'hui** (`valideAu = aujourd'hui`), la nouvelle commence **demain**. « Aujourd'hui » = jour du magasin (`options.aujourdhui()` / `aujourdhuiMagasin()`), jamais `new Date()` dans une règle.
- Trace : `creePar` = prénom, `source` = `SOURCE_PRIX_REGLAGES` (`"reglages"`), `versionCode` = `null`.
- Unité et régime ne changent jamais par ce chemin. La nouvelle version **recopie** de la version en cours : `basePrix`, `tauxTvaEmporterPb`, `tauxTvaSurPlacePb`, `minimum`, `minimumParSymbole`, `maximum`.
- Refus : prix pas entier > 0 → `ERR_PRIX_INVALIDE` ; prénom vide → `ERR_CHAMP_OBLIGATOIRE` ; produit inconnu, retiré ou sans prix en vigueur aujourd'hui → `ERR_PRODUIT_INCONNU`.
- **Aucun comportement actuel n'est modifié** pour les produits ajoutés (R77) : `changerPrixAjoute`, ses réponses et l'écran existant restent tels quels ; renommer / retirer un produit importé reste refusé (`ERR_DROIT_INSUFFISANT`).
- Routes : `exigerRole(request, 'gerant', …)` en première instruction, aucune lecture de `process.env`, entrée dans `src/lib/auth/matrice.ts` (vérifiée par `matrice.test.ts`).
- LOI 4 : un produit apparaît **une seule fois** dans la liste des prix. LOI 10 : jamais un produit d'inventaire.
- LOI 5 : libellés du catalogue à la lettre. LOI 9 : messages en français, sans terme technique. Ergonomie : toute fenêtre, refus ou confirmation s'affiche **par-dessus la page** (réutiliser `src/components/reglages/Fenetre.tsx`), vérifié en 375 px et en large.
- Tablettes des vendeurs : rien ne change. Le prénom n'est présélectionné que sur l'appareil manager (`usePrenomPreselectionne()` de `src/components/AppareilManager.tsx`).
- Périmètres : chaque tâche nomme l'agent propriétaire. Ne jamais commiter `semaine.csv`. Ne rien pousser.
- Messages de commit terminés par `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`.

## Review Focus

1. **Produit au kilo** (Corne de gazelle…) : le prix changé est le prix au kilo ; la nouvelle version garde `basePrix = 'kg'` (sinon la base refuse). → test Tâche 2.
2. **Deux changements le même jour** : le second remplace le premier ; une seule version future, pas de troisième version, et la réponse dit quel prix prévu est remplacé. → tests Tâches 1 et 2.
3. **Nouveau tarif importé déjà prévu pour plus tard** (version future venue d'un fichier) : le prix du manager vaut dès demain et **ne revient pas** au prix du fichier à la date prévue. → tests Tâches 1 et 3.
4. **Import après un prix manager** : passe, le prix du manager est intact, les autres produits sont mis à jour normalement, la fiche (nom, rayon) du produit tenu par le manager suit toujours le fichier. → test Tâche 3.
5. **Number Cake / pain surprise** : `minimumParSymbole` et `maximum` survivent au changement de prix (sinon les minimums bloquants de la LOI 7 disparaissent en silence). → test Tâche 2.
6. **Lecture** : une version sans `versionCode` sur un produit importé reste lue par `getPrixServeur` et `listerParCategorieServeur` (prix d'aujourd'hui inchangé, prix de demain = le nouveau). → test Tâche 2.

---

### Task 1: Règle pure du changement de prix

Agent propriétaire : `regles-metier`.

**Files:**
- Create: `src/domaine/changementPrix.ts`
- Test: `src/domaine/changementPrix.test.ts`

**Interfaces:**
- Produces:

```ts
export interface VersionPourChangement {
  id: number;
  prixCentimes: number;
  valideDu: string;          // AAAA-MM-JJ
  valideAu: string | null;
  /** true = version posée depuis les réglages (source « reglages »). */
  duManager: boolean;
}
export type OperationPrix =
  | { type: "fermer"; versionId: number; valideAu: string }
  | { type: "reprendre"; versionId: number; prixCentimes: number; valideDu: string | null } // valideDu null = date inchangée
  | { type: "inserer"; prixCentimes: number; valideDu: string; copierDe: number };          // id de la version recopiée
export interface PlanChangementPrix {
  operations: OperationPrix[];
  /** Prix prévu (version future) que ce changement remplace, s'il était différent ; sinon null. */
  remplacePrixPrevuCentimes: number | null;
  /** Date à laquelle le nouveau prix s'applique. */
  effetLe: string;
}
export function planifierChangementPrix(
  versions: readonly VersionPourChangement[],
  aujourdhui: string,
  prixCentimes: number,
): Resultat<PlanChangementPrix>;
```

Règles (dans cet ordre) :
1. Aucune version en vigueur aujourd'hui → `ERR_PRODUIT_INCONNU` (champ `cleCatalogue`).
2. `prixCentimes` validé par `validerPrixAjout(prix, "prixCentimes")` (`src/domaine/ajoutProduit.ts`).
3. Pas de version future :
   - prix égal au prix en cours → `operations: []`, `remplacePrixPrevuCentimes: null`, `effetLe` = demain ;
   - sinon `fermer` la version en cours à aujourd'hui, puis `inserer` à demain avec `copierDe` = version en cours.
4. Une ou plusieurs versions futures (triées par `valideDu`) — `// HYPOTHÈSE À VALIDER : un tarif importé prévu pour plus tard est remplacé par le prix du manager (question à ajouter en Tâche 6)` :
   - la **première** est reprise : `reprendre` avec le nouveau prix, et `valideDu` = demain si elle ne commence pas déjà demain (dans ce cas `fermer` d'abord la version en cours à aujourd'hui) ;
   - chaque version future **suivante** est reprise au même prix, `valideDu: null` ;
   - `remplacePrixPrevuCentimes` = prix de la première version future s'il diffère du nouveau prix, sinon `null` ;
   - une reprise qui ne change ni prix ni date n'est pas émise.
5. Ordre des opérations : `fermer` avant `reprendre` avant `inserer`. `effetLe` = demain.

- [ ] **Step 1: Écrire les tests** — un test par ligne, prix pris dans deux constantes nommées du fichier (`PRIX_EN_COURS`, `NOUVEAU_PRIX`, `PRIX_PREVU`) :
  - sans version en vigueur → `ERR_PRODUIT_INCONNU` ;
  - prix `0`, `-5`, `12.5`, `"abc"` → `ERR_PRIX_INVALIDE` ;
  - cas simple → `[fermer(aujourd'hui), inserer(demain, copierDe en cours)]`, `remplacePrixPrevuCentimes === null` ;
  - même prix qu'en cours, pas de future → `operations` vide ;
  - future du manager commençant demain → une seule `reprendre` (`valideDu: null`), aucune `fermer`, `remplacePrixPrevuCentimes === PRIX_PREVU` ;
  - future importée commençant dans 10 jours → `fermer(en cours, aujourd'hui)` puis `reprendre(valideDu: demain)` ;
  - deux futures → les deux reprises au nouveau prix ;
  - future au même prix commençant demain → `operations` vide, `remplacePrixPrevuCentimes === null` ;
  - passage de mois et d'année : aujourd'hui `2026-12-31` → `effetLe === "2027-01-01"`.
- [ ] **Step 2: Lancer** `node --no-warnings --test src/domaine/changementPrix.test.ts` → échec (module absent).
- [ ] **Step 3: Écrire `planifierChangementPrix`** — fonction pure, aucune dépendance hors `src/domaine/`.
- [ ] **Step 4: Relancer** → tout passe ; `npx tsc --noEmit` propre.
- [ ] **Step 5: Commit** `feat(domaine): règle du changement de prix d'un produit du tarif (R81)`.

---

### Task 2: Catalogue — lister les prix du tarif et changer un prix

Agent propriétaire : `catalogue-prix` (dépôt Prisma : avec `base-donnees` pour la partie `serveur.ts`, aucune migration).

**Files:**
- Modify: `src/catalogue/produitsAjoutesBase.ts` (types `VersionPrixBase`, `FicheBase`, `DepotProduitsAjoutes`, `ProduitsAjoutesBase` ; nouvelles fonctions)
- Modify: `src/catalogue/serveur.ts` (`CHAMPS_FICHE_AJOUTEE`, `ficheDepuisBase`, `depotProduitsAjoutesPrisma`, deux fonctions exportées à côté de `changerPrixAjoute` ligne ~655, mêmes précautions de lecteur partagé que celle-ci)
- Test: `src/catalogue/produitsAjoutesBase.test.ts`, `src/catalogue/base.test.ts`

**Interfaces:**
- Consumes: `planifierChangementPrix`, `OperationPrix` (Tâche 1) ; `listerParCategorieServeur` existant.
- Produces:

```ts
/** Une ligne de l'écran « Prix du tarif ». */
export interface LignePrixTarif {
  cleCatalogue: string;
  nom: string;
  rayon: string;
  sousCategorie: string | null;
  unite: "piece" | "kg";
  regimePrix: "A" | "B" | "C";
  basePrix: "piece" | "kg" | "personne" | "forfait";
  /** true = prix « à partir de » (plancher du régime C), false = prix fixe. */
  plancher: boolean;
  prixCentimes: number;                 // en vigueur aujourd'hui
  prochainPrixCentimes: number | null;  // prévu, s'il diffère
  /** true = ajouté par le manager (R77), false = importé. */
  ajoute: boolean;
}
export interface PrixChange extends LignePrixTarif {
  effetLe: string;
  remplacePrixPrevuCentimes: number | null;
}
// ProduitsAjoutesBase (et exports de serveur.ts, mêmes noms) :
listerPrixDuTarif(): Promise<Resultat<LignePrixTarif[]>>;
changerPrixDuTarif(cleCatalogue: string, prixCentimes: number, par: string): Promise<Resultat<PrixChange>>;
```

- `VersionPrixBase` gagne `tauxTvaEmporterPb`, `tauxTvaSurPlacePb`, `minimumParSymbole`, `maximum` (nombres ou null) et `source: string | null` ; `basePrix` s'élargit à `"piece" | "kg" | "personne" | "forfait"` ; `FicheBase.regimePrix` à `"A" | "B" | "C"` ; `FicheBase` gagne `unite`.
- Dépôt : `insererVersion` reçoit et écrit les six champs recopiés (plus de TVA forcée à NULL **dans ce chemin** ; les appels existants des produits ajoutés continuent de passer NULL) ; nouvelle méthode `reprendreVersionFuture(versionId, { prixCentimes, valideDu: DateISO | null, source, versionCode: null, creePar })`. `modifierVersionFuture` existante ne change pas.
- `changerPrixDuTarif` : dans `depot.transaction`, sous `proteger` ; refus prénom (`refusPar`) ; fiche lue par `lireFiches([cle])` — absente ou `actif === false` → `ERR_PRODUIT_INCONNU` ; `planifierChangementPrix` ; applique les opérations dans l'ordre reçu ; relit la fiche ; renvoie la ligne + `effetLe` + `remplacePrixPrevuCentimes`. Vaut pour un produit importé **et** ajouté.
- `listerPrixDuTarif` : produits actifs ayant un prix en vigueur aujourd'hui, chacun **une fois** (dédoublonnage par `cleCatalogue`, un rayon « Favoris » n'ajoute rien), triés rayon puis nom. `plancher` vient de la règle existante `prixEstPlancherDepuisBase` (`src/catalogue/lectureBase.ts`), jamais du nom.
- `changerPrixAjoute` n'est pas modifiée et son test de refus sur produit importé reste vert.

- [ ] **Step 1: Écrire les tests** dans `produitsAjoutesBase.test.ts` (avec le faux dépôt du fichier, étendu aux nouveaux champs) :
  - produit importé à la pièce : version en cours fermée à aujourd'hui, nouvelle version à demain, `source === "reglages"`, `versionCode === null`, `creePar` = prénom, ancien prix intact ;
  - produit **au kilo** : nouvelle version `basePrix === "kg"` ;
  - produit avec `minimumParSymbole`, `maximum`, `minimum` et TVA renseignés : les six champs recopiés à l'identique ;
  - régime C : `plancher === true`, le prix changé est le prix par personne ;
  - deux changements le même jour : une seule version future, `remplacePrixPrevuCentimes` = premier prix tapé ;
  - version future importée (dans 10 jours) : après changement, elle commence demain, `source === "reglages"`, plus aucune version à l'ancien prix prévu ;
  - produit ajouté (R77) : même résultat que `changerPrixAjoute` sur les versions écrites ;
  - prénom vide → `ERR_CHAMP_OBLIGATOIRE`, rien d'écrit ; clé inconnue, produit retiré → `ERR_PRODUIT_INCONNU`, rien d'écrit ; prix invalide → `ERR_PRIX_INVALIDE`, rien d'écrit ;
  - `listerPrixDuTarif` : un produit favori n'apparaît qu'une fois ; produit retiré absent ; `prochainPrixCentimes` renseigné après un changement ; aucun produit d'inventaire (la liste ne lit que le catalogue).
  Dans `base.test.ts` : un produit importé dont la version de demain a `versionCode` NULL → `getPrix` d'aujourd'hui = ancien prix, de demain = nouveau prix, et le produit figure dans la liste au tarif de demain.
- [ ] **Step 2: Lancer** les deux fichiers de test → échecs attendus.
- [ ] **Step 3: Écrire** types, dépôt Prisma, `listerPrixDuTarif`, `changerPrixDuTarif`, exports de `serveur.ts`.
- [ ] **Step 4: Relancer** `npm test` → tout passe (les 1 315 tests d'avant compris) ; `npx tsc --noEmit` ; `npx eslint` sur les fichiers touchés.
- [ ] **Step 5: Commit** `feat(catalogue): changer le prix de tout produit du tarif, seuils et TVA recopiés (R81)`.

---

### Task 3: Import d'un tarif — le manager gagne

Agent propriétaire : `catalogue-prix` (message : `gestion-erreurs`).

**Files:**
- Modify: `src/catalogue/lectureBase.ts` (`LignePrixBase` gagne `source: string | null`), `src/catalogue/serveur.ts` (`CHAMPS_PRIX` gagne `source: true`)
- Modify: `src/catalogue/ecritureBase.ts` (`planifierEcriture`)
- Modify: `src/domaine/messages.ts` (`INFO_PRIX_MANAGER_GARDE`, à côté de `INFO_GERE_DANS_REGLAGES`, même forme `rapport('information', …)`)
- Test: le fichier de test qui couvre déjà `planifierEcriture` (chercher `INFO_GERE_DANS_REGLAGES` dans `src/catalogue/*.test.ts`)

**Interfaces:**
- Consumes: `SOURCE_PRIX_REGLAGES` (`produitsAjoutesBase.ts` ; si l'import crée un cycle, déplacer la constante dans `src/catalogue/types.ts` et la ré-exporter).
- Produces: signalement `INFO_PRIX_MANAGER_GARDE` (niveau information), un par produit concerné.

Règle dans `planifierEcriture`, pour un produit existant importé (`ajoutePar` non renseigné) : s'il a **au moins une version** dont `source === SOURCE_PRIX_REGLAGES`, son prix est « tenu par le manager » :
- la partie **fiche** (nom, rayon, sous-catégorie, favori, archivage, étages, identifiant corrigé) s'applique comme aujourd'hui ;
- la partie **versions de prix** est sautée en entier : aucune fermeture, aucune insertion, aucun `ERR_VERSION_INCONNUE_EN_BASE`, `ERR_PERIODE_DIFFERENTE`, `ERR_VERSION_DEJA_IMPORTEE_DIFFERENTE` ni `ERR_DATE_EFFET_PASSEE` pour ce produit ;
- si le dernier prix du fichier (version du fichier au `valideDu` le plus récent) diffère du dernier prix en base (version au `valideDu` le plus récent), on signale `INFO_PRIX_MANAGER_GARDE` avec, dans le détail, les deux prix en euros (« prix du manager 2,50 € gardé, prix du fichier 2,30 € ignoré ») — mise en forme par le helper d'affichage des centimes déjà utilisé dans le module, pas de calcul. Prix identiques : aucun signalement.
- `// HYPOTHÈSE À VALIDER : une fois changé par le manager, le prix d'un produit ne suit plus jamais les fichiers (question à ajouter en Tâche 6).`
Texte du message : « prix changé par le manager dans l'application : il est gardé, le prix du fichier est ignoré. Pour revenir au prix du fichier, changez-le dans Réglages → Produits. »

- [ ] **Step 1: Écrire les tests** :
  - base avec un produit importé dont la version en cours est fermée à hier et une version manager en cours, fichiers inchangés → `ok === true`, aucune opération sur ce produit, un `INFO_PRIX_MANAGER_GARDE` ;
  - même base, nouveau tarif dans les fichiers pour ce produit **et** pour un autre → l'autre reçoit sa fermeture et son insertion, le produit du manager n'a aucune opération de prix ;
  - le fichier renomme le produit tenu par le manager → `modifierProduit` émis, prix non touchés ;
  - prix du fichier égal au prix du manager → aucun signalement ;
  - produit importé sans version manager avec une version inconnue en base → `ERR_VERSION_INCONNUE_EN_BASE` comme avant (non-régression) ;
  - produit ajouté (R77) → toujours `INFO_GERE_DANS_REGLAGES`.
- [ ] **Step 2: Lancer** → échecs attendus.
- [ ] **Step 3: Écrire** le champ `source`, la règle, le message.
- [ ] **Step 4: Relancer** `npm test`, `npx tsc --noEmit`, `npx eslint` sur les fichiers touchés. Vérifier que `scripts/importer-catalogue.mjs` affiche bien le signalement (il passe par `afficherSignalements`, rien à changer ; le dire dans le rapport).
- [ ] **Step 5: Commit** `feat(catalogue): l'import garde les prix changés par le manager (R81)`.

---

### Task 4: Route `/api/catalogue/prix`

Agent propriétaire : `securite` (droits) avec `gestion-erreurs` (forme des refus).

**Files:**
- Create: `src/app/api/catalogue/prix/route.ts`, `src/app/api/catalogue/prix/corps.ts`
- Modify: `src/lib/auth/matrice.ts` (+ `matrice.test.ts` si la liste des routes y est figée)
- Test: `src/app/api/catalogue/prix/corps.test.ts`

**Interfaces:**
- Consumes: `listerPrixDuTarif`, `changerPrixDuTarif` (`@/catalogue/serveur`) ; patron de `src/app/api/catalogue/produits/route.ts` (`refus`, `lireCorps`, `SANS_CACHE`, `traiterErreur`).
- Produces:
  - `GET /api/catalogue/prix` → `200 { produits: LignePrixTarif[] }`, `Cache-Control: no-store` ;
  - `PATCH /api/catalogue/prix` corps `{ cleCatalogue: string, prix: string | number, par: string }` → `200 PrixChange` ;
  - `lirePatchPrix(corps: unknown): Resultat<{ cleCatalogue: string; prixCentimes: number; par: string }>` — le prix tapé en euros est converti par le lecteur déjà utilisé dans `produits/corps.ts` (`prixTape`, à exporter ou partager, pas à réécrire) ; prix illisible → `ERR_PRIX_INVALIDE` (champ `prix`) ; prénom vide → `ERR_CHAMP_OBLIGATOIRE` (champ `par`) ; clé vide → même refus `invalide('cleCatalogue', 'produit')` que la route voisine.
- Les deux méthodes : `exigerRole(request, 'gerant', 'changer le prix d'un produit')` en première instruction ; `export const dynamic = 'force-dynamic'`.

- [ ] **Step 1: Écrire `corps.test.ts`** : corps absent, clé vide, prix `""`, `"abc"`, `"0"`, `"2,50"` (accepté), prénom vide, corps complet.
- [ ] **Step 2: Lancer** → échec.
- [ ] **Step 3: Écrire** `corps.ts`, `route.ts`, l'entrée de la matrice.
- [ ] **Step 4: Relancer** `npm test` (dont `matrice.test.ts`), `npx tsc --noEmit`, `npx eslint` sur les fichiers touchés.
- [ ] **Step 5: Commit** `feat(api): route gérant pour lister et changer les prix du tarif (R81)`.

---

### Task 5: Écran — « Prix du tarif » dans l'onglet Produits

Agent propriétaire : `design-ux` (écran de réglages).

**Files:**
- Create: `src/components/reglages/PrixDuTarif.tsx`
- Modify: `src/components/reglages/apiProduits.ts` (`lirePrixTarif()`, `changerPrixTarif(corps)`), `src/components/reglages/formulaireAjout.ts` (fonctions pures ci-dessous), `src/components/reglages/ProduitsAjoutes.tsx` (monte `<PrixDuTarif onAccesPerdu={…} />` sous la liste existante ; mettre à jour le commentaire d'en-tête qui dit que les fiches importées n'apparaissent pas)
- Test: `src/components/reglages/formulaireAjout.test.ts`

**Interfaces:**
- Consumes: `GET` / `PATCH /api/catalogue/prix` (Tâche 4) ; `Fenetre` et ses champs (`src/components/reglages/Fenetre.tsx`, `FenetreModification.tsx` : `texteDuPrix`) ; `usePrenomPreselectionne()`.
- Produces (pures, testées) :

```ts
/** Produits dont le nom OU le rayon contient la recherche, casse et accents ignorés ; [] sous 2 caractères. */
export function filtrerPrixTarif(produits: readonly LignePrixTarif[], recherche: string): LignePrixTarif[];
/** « la pièce » · « le kilo » · « par personne, à partir de » · « par personne » · « forfait ». */
export function libelleDuPrix(ligne: Pick<LignePrixTarif, "basePrix" | "plancher">): string;
```

Comportement :
- Titre de section « Prix du tarif », phrase « Cherchez un produit pour changer son prix. Le nouveau prix vaut dès demain. », champ de recherche (clavier texte, effaçable). Rien n'est listé avant 2 lettres ; au plus 30 résultats, puis « Précisez la recherche ».
- Chaque résultat : nom (à la lettre), rayon · sous-catégorie, prix en cours + `libelleDuPrix`, et « Demain : X € » si `prochainPrixCentimes` n'est pas null. Toucher la ligne ouvre la fenêtre.
- Fenêtre (par-dessus la page) : nom du produit, prix en cours, champ « Nouveau prix » (pavé décimal, suffixe selon `libelleDuPrix`), champ prénom (présélectionné sur l'appareil manager seulement, modifiable), boutons « Changer le prix » / « Annuler ». Un refus s'affiche **dans la fenêtre** avec le composant `Signalement`.
- Succès : fenêtre fermée, note au premier plan « Prix changé — valable dès demain » (suivie de « Il remplace le prix prévu de X €. » si `remplacePrixPrevuCentimes` n'est pas null), ligne mise à jour sans recharger la page.
- Accès perdu (`accesPerdu(code)`) → `onAccesPerdu()`, comme la liste existante. Deux touchers rapides sur « Changer le prix » = un seul envoi.
- Aucun bouton pour renommer ou retirer ici.

- [ ] **Step 1: Écrire les tests** de `filtrerPrixTarif` (1 lettre → vide ; « eclair » trouve « Éclair » ; recherche par rayon ; espaces en trop) et `libelleDuPrix` (les cinq cas).
- [ ] **Step 2: Lancer** → échec.
- [ ] **Step 3: Écrire** les fonctions pures, l'accès API, le composant, le montage.
- [ ] **Step 4: Relancer** `npm test`, `npx tsc --noEmit`, `npx eslint` sur les fichiers touchés.
- [ ] **Step 5: Commit** `feat(reglages): changer le prix de tous les produits depuis l'onglet Produits (R81)`.

---

### Task 6: Documents et vérification à l'écran

Agent propriétaire : `documentation-gerant` (documents) ; la vérification dans le navigateur est faite par le pilote, pas par un sous-agent.

**Files:**
- Modify: `CLAUDE.md` (LOI 6, à la suite du paragraphe R77 : une entrée « Prix de tous les produits (décision du propriétaire, 11/12/2026, R81) » — recherche dans Réglages → Produits, effet le lendemain, seuils et TVA recopiés, le manager gagne sur l'import avec `INFO_PRIX_MANAGER_GARDE`, renommer / retirer un produit importé reste refusé, fichiers : `src/domaine/changementPrix.ts`, `src/catalogue/produitsAjoutesBase.ts`, `src/app/api/catalogue/prix/route.ts`)
- Modify: `docs/REGLES-METIER.md` (ligne R81, confirmée par le propriétaire le 11/12/2026)
- Modify: `docs/QUESTIONS-GERANT.md` (deux questions numérotées à la suite : « Un nouveau tarif déjà prévu pour plus tard est-il bien remplacé par le prix que le manager tape ? » et « Un produit dont le manager a changé le prix ne suit plus les fichiers de tarif : est-ce voulu pour toujours, ou seulement jusqu'au tarif suivant ? »)

- [ ] **Step 1:** Écrire les trois documents, en français non technique, sans prix écrit.
- [ ] **Step 2:** Commit `docs: prix de tous les produits (R81)`.
- [ ] **Step 3 (pilote):** `npm run recette:base`, serveur `recette`, puis en 375 px et en large : chercher un produit à la pièce, un produit au kilo, un gâteau par personne ; changer un prix ; rechanger le même jour (message « remplace le prix prévu ») ; refus sur prix vide ; vérifier que l'écran de commande d'aujourd'hui montre toujours l'ancien prix ; profil Vendeur : aucun accès.
