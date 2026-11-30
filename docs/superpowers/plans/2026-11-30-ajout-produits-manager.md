# Ajout de produits par le manager — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Le manager ajoute depuis les réglages un produit simple ou un gâteau (tailles fixes, fixe puis par personne, par personne) qui apparaît aussitôt sur l'écran de commande.

**Architecture:** Les produits ajoutés entrent dans les tables existantes `ProduitCatalogue` / `PrixProduit`, marqués `ajoutePar`. Deux tables neuves décrivent les gâteaux ajoutés ; des fonctions pures les transforment en tuiles et en correspondances **ajoutées à la suite** des listes du code. Règles de saisie dans `src/domaine/`, écritures dans `src/catalogue/serveur.ts`, une route gérant, un onglet de réglages.

**Tech Stack:** Next.js (lire `node_modules/next/dist/docs/` avant d'écrire une route ou une page — voir `AGENTS.md`), Prisma + PostgreSQL, tests `node --test` (`npm test`), TypeScript en `.ts` importé avec extension.

**Spec:** `docs/superpowers/specs/2026-11-30-ajout-produits-manager-design.md` — à lire avec `CLAUDE.md`.

## Global Constraints

- **Aucun comportement actuel n'est modifié.** Aucun test existant n'est modifié ni supprimé ; `RACCOURCIS_GATEAUX`, `CORRESPONDANCES_COMPTOIR`, `GOUTS_SUR_COMMANDE`, `prixComptoir.ts`, `minimums.ts` gardent leur contenu.
- LOI 1 : aucun prix en dur (code, tests d'écran, maquettes) ; montants en **centimes entiers**, arithmétique uniquement via `src/domaine/argent.ts`. Dans les tests du domaine, les prix sont des paramètres de test nommés (`const PRIX_TEST = …`) comme le font les tests existants.
- LOI 10 : rien n'écrit dans `Produit` (inventaire).
- LOI 9 : tout refus est un `Resultat` (`src/domaine/resultat.ts`) avec code typé et message français de `src/domaine/messages.ts`, jamais un texte technique.
- Ergonomie : tout refus ou confirmation s'affiche par-dessus la page ; à vérifier en 375 px et en tablette.
- Rayons, à la lettre : comptoir `Gâteaux et tartes` ; sur commande `Tarifs (minimum) pour les Gâteaux SIMPLES sur commande`. Ces deux libellés vivent dans `src/catalogue/produitsAjoutes.ts`, nulle part ailleurs.
- Produit ajouté : régime A + pièce (simple, taille fixe) ou régime C + base `personne` ; jamais kg, jamais régime B.
- Prix d'un ajout : `valideDu` = `aujourdhuiMagasin()`, `source = "reglages"`, `versionCode = null`, `creePar` = nom du gérant, TVA `null`.
- Les invariants passent : `npm run invariants`.
- Périmètres de `CLAUDE.md` : chaque tâche nomme l'agent propriétaire ; en exécution par sous-agents, confier la tâche à cet agent.

## Review Focus

1. Nom qui ne diffère d'un produit existant que par la casse, les accents ou les espaces (« brioche  Nature ») → refus `ERR_PRODUIT_DEJA_AU_TARIF` (tâche 2).
2. Double toucher sur « Enregistrer » (deux POST identiques) → une seule fiche ; le second reçoit `ERR_PRODUIT_DEJA_AU_TARIF`, pas une erreur technique (tâche 5).
3. Prix tapé « 1,60 », « 1.6 », vide, « 0 », « abc » → centimes entiers ou `ERR_PRIX_INVALIDE`, jamais de flottant (tâches 2 et 7).
4. Prix changé deux fois le même jour → une seule version future, mise à jour ; jamais deux versions pour demain (tâche 5).
5. Commande déjà prise contenant un produit retiré → s'ouvre, se modifie, s'imprime ; le produit n'est simplement plus proposé (tâche 6).
6. Nom dont le slug est vide (« ??? », « — ») → `ERR_CHAMP_OBLIGATOIRE`, pas une clé `gateaux-et-tartes//6p` (tâche 2).

## Structure des fichiers

| Fichier | Rôle |
|---|---|
| `prisma/schema.prisma`, `prisma/migrations/20261130100000_produits_ajoutes/migration.sql` | colonne `ajoutePar`, tables `GateauAjoute`, `TailleGateauAjoute` |
| `src/domaine/ajoutProduit.ts` (+ test) | règles de saisie, pures |
| `src/domaine/messages.ts` | codes et textes nouveaux |
| `src/catalogue/produitsAjoutes.ts` (+ test) | clés et fiches à créer ; fusion tuiles / correspondances |
| `src/catalogue/ecritureBase.ts`, `rapport.ts` | l'import laisse les produits ajoutés tranquilles |
| `src/catalogue/serveur.ts`, `lectureBase.ts` | lecture (`ajoutePar`, `retire`) et écritures Prisma |
| `src/app/api/catalogue/produits/route.ts`, `src/lib/auth/matrice.ts` | route gérant |
| `src/app/api/tarifs/route.ts`, `src/app/api/commandes/contexteServeur.ts`, `src/components/commande/modele.ts`, `src/components/FormulaireCommande.tsx` | l'écran de commande reçoit les ajouts |
| `src/components/reglages/ProduitsAjoutes.tsx`, `src/app/commandes/reglages/page.tsx` | onglet « Produits » |

---

### Task 1 : Schéma et migration (agent `base-donnees`)

**Files:**
- Modify: `prisma/schema.prisma` (modèle `ProduitCatalogue`, après `actif`)
- Create: `prisma/migrations/20261130100000_produits_ajoutes/migration.sql`

**Interfaces — Produces:**
```prisma
// ProduitCatalogue
ajoutePar String?            // nom du gérant ; NULL = import
gateauSurCommande GateauAjoute[]      @relation("GateauSurCommande")
tailleGateau      TailleGateauAjoute?

model GateauAjoute {
  id            Int      @id @default(autoincrement())
  cle           String   @unique          // slug du nom
  nom           String
  surCommandeId Int?                       // fiche régime C, NULL = tailles fixes seulement
  surCommande   ProduitCatalogue? @relation("GateauSurCommande", fields: [surCommandeId], references: [id], onDelete: Restrict)
  actif         Boolean  @default(true)
  creePar       String
  creeLe        DateTime @default(now())
  tailles       TailleGateauAjoute[]
}

model TailleGateauAjoute {
  id         Int     @id @default(autoincrement())
  gateauId   Int
  gateau     GateauAjoute @relation(fields: [gateauId], references: [id], onDelete: Restrict)
  parts      Int
  comptoirId Int     @unique
  comptoir   ProduitCatalogue @relation(fields: [comptoirId], references: [id], onDelete: Restrict)
  actif      Boolean @default(true)
  @@unique([gateauId, parts])
}
```

- [ ] **Step 1 :** écrire le schéma ci-dessus et la migration SQL, avec `CHECK ("parts" > 0)` sur `TailleGateauAjoute` (nom `TailleGateauAjoute_parts_positif`). Suivre le style des migrations voisines (`20261129110000_indication_produit`).
- [ ] **Step 2 :** `npx prisma validate` → « The schema is valid » ; `npx prisma generate` sans erreur.
- [ ] **Step 3 :** appliquer sur la base de recette : `npm run recette:migrer` → migration appliquée, aucune erreur.
- [ ] **Step 4 :** `npm test` → même nombre de tests verts qu'avant.
- [ ] **Step 5 :** commit `feat(base): produits ajoutés par le manager — colonne ajoutePar, gâteaux ajoutés`.

### Task 2 : Règles de saisie (agents `regles-metier` + `gestion-erreurs` pour les messages)

**Files:**
- Create: `src/domaine/ajoutProduit.ts`, `src/domaine/ajoutProduit.test.ts`
- Modify: `src/domaine/messages.ts` (codes nouveaux, dans le style des codes voisins)

**Interfaces — Produces:**
```ts
export interface ContexteAjout {
  /** Rayons du catalogue où un produit simple peut entrer (jamais « Favoris »). */
  rayons: readonly string[];
  taillesStandard: readonly number[];
  /** État d'un nom dans un rayon, casse / accents / espaces ignorés. */
  doublon(rayon: string, nom: string, sousCategorie: string | null): 'actif' | 'archive' | null;
  /** true si le nom donne un identifiant non vide. */
  nomUtilisable(nom: string): boolean;
}
export interface SaisieProduitSimple { nom: string; rayon: string; prixCentimes: number | null; enGrille: boolean }
export interface SaisieGateau {
  nom: string;
  tailles: readonly { parts: number; prixCentimes: number | null }[];
  parPersonne: { prixCentimes: number | null; minimum: number | null } | null;
}
export function validerProduitSimple(s: SaisieProduitSimple, c: ContexteAjout): Resultat<SaisieProduitSimple>;
export function validerGateauAjoute(s: SaisieGateau, c: ContexteAjout): Resultat<SaisieGateau>;
/** Plus grande taille fixe permise quand il y a un prix par personne (R60). */
export const TAILLE_FIXE_MAX_AVEC_PAR_PERSONNE = 8;
```
Codes (messages en français, avec `valeurProposee` quand il y a une sortie) : `ERR_CHAMP_OBLIGATOIRE` (existant), `ERR_PRIX_INVALIDE`, `ERR_PRODUIT_DEJA_AU_TARIF` (deux textes : actif → « … existe déjà dans ce rayon. Voir ce produit » ; archivé → « … a été retiré. Le remettre en vente »), `ERR_TAILLE_NON_STANDARD` (vérifier s'il existe déjà un code pour la taille non standard d'une commande et le réutiliser ; sortie : tailles standard voisines), `ERR_TAILLE_EN_DOUBLE`.

- [ ] **Step 1 : tests qui échouent** — un test par ligne, noms et attentes :
```ts
test('produit simple complet → accepté, nom rogné', …)            // ok, nom === 'Brioche nature'
test('nom vide ou slug vide (« ??? ») → ERR_CHAMP_OBLIGATOIRE, champ nom', …)
test('rayon hors liste ou « Favoris » → ERR_CHAMP_OBLIGATOIRE, champ rayon', …)
test('prix null, 0, négatif, 1.5 → ERR_PRIX_INVALIDE', …)
test('doublon actif → ERR_PRODUIT_DEJA_AU_TARIF ; archivé → même code, sortie « remettre »', …)
test('gâteau 6P + 8P sans par personne → accepté', …)
test('gâteau sans taille ni par personne → ERR_CHAMP_OBLIGATOIRE', …)
test('taille 7 → ERR_TAILLE_NON_STANDARD, propose 6 et 8', …)
test('deux fois 6P → ERR_TAILLE_EN_DOUBLE', …)
test('taille 10 seule → acceptée ; taille 10 avec par personne → ERR_TAILLE_NON_STANDARD', …)
test('par personne seul, minimum 20 → accepté ; minimum 0 ou 2.5 → ERR_CHAMP_OBLIGATOIRE', …)
test('une taille fixe déjà au tarif (doublon sur « 6P ») → ERR_PRODUIT_DEJA_AU_TARIF', …)
```
- [ ] **Step 2 :** `node --no-warnings --test src/domaine/ajoutProduit.test.ts` → FAIL (module absent).
- [ ] **Step 3 :** écrire `ajoutProduit.ts` et les messages. Premier refus rencontré renvoyé, dans l'ordre : nom, rayon, tailles, prix, doublon.
- [ ] **Step 4 :** même commande → PASS ; `node --no-warnings --test src/domaine/messages.test.ts` → PASS.
- [ ] **Step 5 :** commit `feat(domaine): règles d'ajout d'un produit par le manager`.

### Task 3 : Clés, fiches et fusion (agent `catalogue-prix`)

**Files:**
- Create: `src/catalogue/produitsAjoutes.ts`, `src/catalogue/produitsAjoutes.test.ts`

**Interfaces — Consumes:** `identifiantProduit`, `slug` (`./normaliser.ts`) ; `RACCOURCIS_GATEAUX`, `RaccourciGateau` ; `CORRESPONDANCES_COMPTOIR`, `CorrespondanceComptoir` ; types de la tâche 2.

**Produces:**
```ts
export const RAYON_GATEAUX_COMPTOIR = 'Gâteaux et tartes';
export const RAYON_GATEAUX_SUR_COMMANDE = 'Tarifs (minimum) pour les Gâteaux SIMPLES sur commande';
export interface FicheACreer {
  cle: string; nom: string; categorie: string; sousCategorie: string | null;
  regimePrix: 'A' | 'C'; basePrix: 'piece' | 'personne'; prixCentimes: number;
  minimum: number | null; estFavori: boolean;
}
export function ficheDuProduitSimple(s: SaisieProduitSimple): FicheACreer;
/** Tailles : sousCategorie « 6P », clé gateaux-et-tartes/<nom>/6p. Par personne : clé gateaux-sur-commande/<nom>. */
export function fichesDuGateau(s: SaisieGateau): { cleGateau: string; tailles: { parts: number; fiche: FicheACreer }[]; surCommande: FicheACreer | null };
/** Ce que l'écran de commande et le serveur reçoivent. */
export interface GateauAjoute { cle: string; nom: string; actif: boolean; surCommande: string | null; tailles: { parts: number; comptoir: string; actif: boolean }[] }
export function raccourcisAvecAjoutes(ajoutes: readonly GateauAjoute[]): RaccourciGateau[];
export function correspondancesAvecAjoutes(ajoutes: readonly GateauAjoute[]): CorrespondanceComptoir[];
```
Règles de fusion :
- `raccourcisAvecAjoutes` = liste du code, puis **une tuile `type: 'comptoir'`** par gâteau actif **sans** `surCommande`, tailles actives triées par parts, `cle: 'ajoute-' + cle`, `libelle: nom`. Un gâteau avec `surCommande` n'a pas de tuile : sa fiche régime C est déjà une carte de la grille.
- `correspondancesAvecAjoutes` = liste du code, puis, pour chaque gâteau avec `surCommande`, une entrée `{ surCommande, parts, comptoir }` par taille ; `retiree: true` si le gâteau ou la taille est inactif (les commandes déjà prises restent reconnues).

- [ ] **Step 1 : tests qui échouent**
```ts
test('clé d’un produit simple = rayon/nom', () => assert.equal(ficheDuProduitSimple({ nom: 'Brioche nature', rayon: 'Viennoiserie', prixCentimes: PRIX_TEST, enGrille: true }).cle, 'viennoiserie/brioche-nature'));
test('Brésilienne 6P/8P → clés gateaux-et-tartes/bresilienne/6p et /8p, sousCategorie « 6P », régime A, pas de fiche par personne', …)
test('gâteau avec par personne → fiche gateaux-sur-commande/<nom>, régime C, base personne, rayon RAYON_GATEAUX_SUR_COMMANDE, minimum repris', …)
test('sans ajout : les deux fusions rendent exactement les listes du code', () => { assert.deepEqual(raccourcisAvecAjoutes([]), [...RACCOURCIS_GATEAUX]); assert.deepEqual(correspondancesAvecAjoutes([]), [...CORRESPONDANCES_COMPTOIR]); });
test('tailles fixes seulement → une tuile comptoir en fin de liste, aucune correspondance', …)
test('fixe puis par personne → aucune tuile, une correspondance par taille', …)
test('gâteau retiré → pas de tuile, correspondances marquées retiree', …)
test('la liste fusionnée passe controlerCorrespondancesComptoir sur un catalogue qui contient les fiches', …)
```
- [ ] **Step 2 :** lancer le fichier de test → FAIL.
- [ ] **Step 3 :** implémenter.
- [ ] **Step 4 :** → PASS.
- [ ] **Step 5 :** commit `feat(catalogue): fiches et fusion des produits ajoutés`.

### Task 4 : L'import laisse les produits ajoutés tranquilles (agent `catalogue-prix`)

**Files:**
- Modify: `src/catalogue/lectureBase.ts` (`LigneProduitBase.ajoutePar: string | null`), `src/catalogue/serveur.ts` (`CHAMPS_PRODUIT.ajoutePar`), `src/catalogue/ecritureBase.ts` (`planifierEcriture`), `src/catalogue/rapport.ts` (code `INFO_GERE_DANS_REGLAGES`)
- Test: `src/catalogue/base.test.ts` (ajouter des tests, n'en modifier aucun)

- [ ] **Step 1 : tests qui échouent**
```ts
test('produit ajouté absent des fichiers → aucune opération, aucun AVERT_PRODUIT_HORS_FICHIERS', …)
test('produit ajouté dont la clé est dans un fichier → aucune opération sur lui, un INFO_GERE_DANS_REGLAGES, plan ok, les autres produits du fichier sont traités', …)
test('produit importé (ajoutePar null) hors fichiers → AVERT_PRODUIT_HORS_FICHIERS comme avant', …)
```
- [ ] **Step 2 :** → FAIL.
- [ ] **Step 3 :** dans `planifierEcriture`, en tête de la boucle `attendus` : si l'existant a `ajoutePar !== null`, signaler `INFO_GERE_DANS_REGLAGES` et `continue` ; dans la boucle finale des `existants`, ignorer ceux dont `ajoutePar !== null`. Les fabriques de données des tests existants reçoivent `ajoutePar: null` par défaut dans leur helper, sans changer leurs attentes.
- [ ] **Step 4 :** `node --no-warnings --test "src/catalogue/*.test.ts"` → PASS.
- [ ] **Step 5 :** commit `feat(catalogue): l'import ne touche pas aux produits ajoutés dans les réglages`.

### Task 5 : Lecture et écritures en base (agents `catalogue-prix` + `base-donnees`)

**Files:**
- Create: `src/catalogue/produitsAjoutesBase.ts` (logique pure sur un dépôt), `src/catalogue/produitsAjoutesBase.test.ts` (dépôt en mémoire, comme `photosModelesBase.test.ts`)
- Modify: `src/catalogue/serveur.ts` (branchement Prisma + fonctions exportées), `src/catalogue/index.ts` (exports), `src/catalogue/lectureBase.ts` (`ProduitServeur.retire: boolean` = `ajoutePar !== null && !actif`, posé dans `produitDepuisBase`)

**Interfaces — Produces (exportées par `serveur.ts`, toutes `Promise<Resultat<…>>`)**
```ts
export interface ProduitAjouteVue {
  type: 'simple' | 'gateau'; cle: string; nom: string; rayon: string; actif: boolean; ajoutePar: string;
  prix: { libelle: string; cleCatalogue: string; base: 'piece' | 'personne'; prixCentimes: number; prochainPrixCentimes: number | null; minimum: number | null; actif: boolean }[];
}
ajouterProduitSimple(s: SaisieProduitSimple, par: string): Resultat<ProduitAjouteVue>
ajouterGateau(s: SaisieGateau, par: string): Resultat<ProduitAjouteVue>
listerProduitsAjoutes(): Resultat<ProduitAjouteVue[]>
lireGateauxAjoutes(): Resultat<GateauAjoute[]>          // actifs et retirés
contexteAjout(): Resultat<ContexteAjout>                // rayons distincts de ProduitCatalogue, tailles du réglage, doublon par clé
changerPrixAjoute(cleCatalogue: string, prixCentimes: number, par: string): Resultat<ProduitAjouteVue>
basculerProduitAjoute(cle: string, type: 'simple' | 'gateau', actif: boolean): Resultat<ProduitAjouteVue>
completerGateau(cle: string, ajout: { taille?: { parts: number; prixCentimes: number }; parPersonne?: { prixCentimes: number; minimum: number | null } }, par: string): Resultat<ProduitAjouteVue>
basculerTaille(cle: string, parts: number, actif: boolean): Resultat<ProduitAjouteVue>
renommerProduitAjoute(cle: string, type: 'simple' | 'gateau', nom: string): Resultat<ProduitAjouteVue>
```
Décisions :
- Chaque écriture : validation du domaine (tâche 2) rejouée, puis **une transaction** (fiches + prix + gâteau + tailles) ; violation d'unicité Prisma `P2002` → `ERR_PRODUIT_DEJA_AU_TARIF`.
- `changerPrixAjoute` : refuse (`ERR_DROIT_INSUFFISANT`) une clé dont `ajoutePar` est NULL. S'il existe déjà une version qui commence demain, elle est **mise à jour** ; sinon la version en cours reçoit `valideAu = aujourd'hui` et une version `valideDu = demain` est créée. Même prix que le prix en cours → rien n'est écrit.
- `renommerProduitAjoute` : refusé dès qu'une `LigneCommande` référence une des fiches (`ERR_SAISIE_INVALIDE`, message « … a déjà été commandé : retirez-le et ajoutez le bon produit »). La clé ne change jamais.
- `completerGateau` avec `parPersonne` sur un gâteau qui a une taille active au-dessus de 8 → `ERR_TAILLE_NON_STANDARD`.

- [ ] **Step 1 : tests qui échouent** (dépôt en mémoire)
```ts
test('ajouterGateau Brésilienne 6P/8P → 2 fiches régime A, 2 prix source « reglages » valides du jour, creePar, 1 gâteau, 2 tailles', …)
test('ajouter deux fois le même produit → le second : ERR_PRODUIT_DEJA_AU_TARIF, une seule fiche', …)
test('P2002 du dépôt → ERR_PRODUIT_DEJA_AU_TARIF', …)
test('changerPrixAjoute : version en cours fermée aujourd’hui, nouvelle demain ; deuxième changement le même jour → toujours une seule version future, au dernier prix', …)
test('changerPrixAjoute sur un produit importé → ERR_DROIT_INSUFFISANT, rien d’écrit', …)
test('basculerProduitAjoute(false) → fiches et gâteau inactifs, rien de supprimé ; (true) → remis', …)
test('completerGateau : ajoute 4P ; ajoute un prix par personne → fiche régime C créée et liée', …)
test('renommer un produit déjà commandé → refusé', …)
test('lireGateauxAjoutes rend aussi les retirés, actif: false', …)
```
- [ ] **Step 2 :** → FAIL.
- [ ] **Step 3 :** implémenter la logique pure puis le branchement Prisma dans `serveur.ts` (le nom des modèles Prisma n'apparaît que là).
- [ ] **Step 4 :** → PASS ; `npm test` → tout vert.
- [ ] **Step 5 :** commit `feat(catalogue): écritures des produits ajoutés`.

### Task 6 : L'écran de commande reçoit les ajouts (agents `commandes-traiteur` + `catalogue-prix`)

**Files:**
- Modify: `src/app/api/tarifs/route.ts` — chaque fiche porte `retire` ; la réponse garde sa forme actuelle. **Vérifier d'abord la forme exacte renvoyée** (tableau ou objet) : si c'est un tableau, exposer les gâteaux par `GET /api/tarifs?gateauxAjoutes=1` plutôt que de changer la forme.
- Modify: `src/components/commande/modele.ts` — `CatalogueCommande` reçoit `gateauxAjoutes: readonly GateauAjoute[]` (défaut `[]`) ; `fichesVisibles` et la recherche ignorent une fiche `retire` ; `tuilesRaccourcis` et `goutDitParLaTuile` gardent leur signature (paramètre `raccourcis`), l'appelant passe la liste fusionnée.
- Modify: `src/components/FormulaireCommande.tsx` — les 16 usages de `CORRESPONDANCES_COMPTOIR` (lignes 324 à 2679) lisent une valeur `correspondances = useMemo(() => correspondancesAvecAjoutes(gateauxAjoutes), [gateauxAjoutes])` ; idem pour les tuiles avec `raccourcisAvecAjoutes`.
- Modify: `src/app/api/commandes/contexteServeur.ts` — `correspondancesServeur` travaille sur `correspondancesAvecAjoutes(await lireGateauxAjoutes())` aux quatre endroits où il lit `CORRESPONDANCES_COMPTOIR`. Vérifier par `grep -rn "CORRESPONDANCES_COMPTOIR\|RACCOURCIS_GATEAUX" src --include=*.ts --include=*.tsx` qu'il ne reste que les définitions, les fusions et les tests.
- Test: `src/components/commande/produitsAjoutes.test.ts` (nouveau)

- [ ] **Step 1 : tests qui échouent** — catalogue de test = le vrai catalogue des tests voisins (`raccourcisGateaux.test.ts`) + fiches ajoutées :
```ts
test('tailles fixes seulement : tuile « Brésilienne » dans la famille Gâteau, boutons 6P et 8P, prix lus sur les fiches', …)
test('recherche « bresil » → la tuile, quel que soit le rayon', …)
test('fixe puis par personne : choisirTaille(6) → fiche du comptoir, prix non modifiable ; 4 parts → prix par personne ; 10 parts → prix par personne', …)
test('par personne avec minimum 20 : 12 parts → ERR_QUANTITE_MIN, propose 20', …)
test('fiche retire: true → absente de fichesVisibles et de la recherche ; une ligne existante qui la porte reste résolue et son total inchangé', …)
test('gâteau retiré : une ligne déjà prise en 6P reste reconnue comme ce gâteau (correspondance retiree)', …)
test('sans aucun ajout : tuilesRaccourcis rend exactement le résultat d’avant', …)
```
- [ ] **Step 2 :** → FAIL.
- [ ] **Step 3 :** implémenter.
- [ ] **Step 4 :** `npm test` → tout vert, **aucun test existant modifié** (`git diff --stat -- "*.test.ts"` ne montre que des fichiers nouveaux ou des ajouts).
- [ ] **Step 5 :** commit `feat(commande): produits et gâteaux ajoutés par le manager à l'écran de commande`.

### Task 7 : Route gérant (agent `securite` pour la matrice, `catalogue-prix` pour la route)

**Files:**
- Create: `src/app/api/catalogue/produits/route.ts`
- Modify: `src/lib/auth/matrice.ts`
- Test: le test existant de la matrice (chercher `matrice` dans `src/lib/auth/*.test.ts`) doit passer avec la nouvelle entrée.

**Interfaces — Produces:**
- `GET` (gérant, « gérer les produits ajoutés ») → `{ produits: ProduitAjouteVue[], rayons: string[], taillesStandard: number[] }`, `Cache-Control: no-store`.
- `POST` (gérant, « ajouter un produit ») corps `{ type: 'simple', nom, rayon, prix, enGrille }` ou `{ type: 'gateau', nom, tailles: [{ parts, prix }], parPersonne: { prix, minimum } | null }`. `prix` est une **chaîne telle que tapée** (« 1,60 ») convertie en centimes par le helper de `src/domaine/argent.ts` ; conversion impossible → `ERR_PRIX_INVALIDE`. Réponse 201 `ProduitAjouteVue`.
- `PATCH` (gérant, « modifier un produit ajouté ») corps `{ action: 'prix' | 'retirer' | 'remettre' | 'ajouterTaille' | 'retirerTaille' | 'remettreTaille' | 'parPersonne' | 'renommer', … }`, vers les fonctions de la tâche 5.
- Nom du gérant tracé : le prendre là où la route d'annulation de commande le prend (chercher `ERR_CODE_INCORRECT` dans `src/app/api/commandes/`), même source, même champ.
- Corps illisible → `ERR_SAISIE_INVALIDE` ; refus au format `reponseEchec`, erreurs par `traiterErreur` — copier la structure de `src/app/api/reglages/route.ts`.

- [ ] **Step 1 :** ajouter l'entrée de matrice ; lancer le test de la matrice → FAIL tant que la route n'existe pas (ou PASS s'il ne contrôle que la table : le noter).
- [ ] **Step 2 :** écrire la route.
- [ ] **Step 3 :** `npm test` → vert ; `npm run lint` → aucune erreur nouvelle.
- [ ] **Step 4 :** essai réel sur la recette (`npm run recette:dev`) : sans rôle gérant → refus `ERR_DROIT_INSUFFISANT` ; avec → 201 puis `GET` qui montre le produit ; deux POST identiques → le second `ERR_PRODUIT_DEJA_AU_TARIF`.
- [ ] **Step 5 :** commit `feat(api): route gérant des produits ajoutés`.

### Task 8 : Onglet « Produits » des réglages (agents `design-ux` + `commandes-traiteur`)

**Files:**
- Create: `src/components/reglages/ProduitsAjoutes.tsx`
- Modify: `src/app/commandes/reglages/page.tsx` (type `Onglet` ligne 47 : ajouter `'produits'` ; liste des onglets ligne 197 ; rendu ligne 242 et suivantes ; corriger le sous-titre qui dit que les prix ne se changent pas ici : « Les prix du tarif importé ne se changent pas ici ; ceux des produits ajoutés, si. »)

Contenu, avec les composants et jetons existants de la page (aucune couleur ni taille nouvelle) :
- Deux boutons : « + Produit simple », « + Gâteau », qui ouvrent une **fenêtre par-dessus la page**.
- Produit simple : Nom · Rayon (boutons, liste de l'API) · Prix (pavé décimal de l'application) · « Montrer dans la grille de départ ».
- Gâteau : Nom · tailles standard en boutons à cocher, un champ prix par taille cochée · « Au-dessus, prix par personne ? Non / Oui » (prix, minimum de parts facultatif).
- **Récapitulatif obligatoire** avant l'envoi : nom, chaque taille et son prix, « rien au-dessus » ou « au-dessus : X / personne », bouton « Enregistrer ». Le bouton est désactivé pendant l'envoi.
- Refus de l'API : affiché dans la fenêtre, à côté du champ `champ`, avec le bouton de sortie (`valeurProposee`) quand il y en a un.
- Liste « Ajoutés par le manager » : nom, rayon ou tailles, prix lus dans la réponse (jamais recalculés), « nouveau prix demain : … » si `prochainPrixCentimes`, boutons « Changer le prix », « Retirer » / « Remettre » (confirmation par-dessus la page), et pour un gâteau « Ajouter une taille ».

- [ ] **Step 1 :** écrire le composant et le brancher.
- [ ] **Step 2 :** vérifier dans le navigateur (dev de recette), en 375 px et en tablette : ajouter « Brioche nature » puis une Brésilienne 6P / 8P ; les voir sur l'écran de commande sans recharger l'application entière ; provoquer un doublon et un prix vide et voir le refus **dans la fenêtre** ; changer un prix ; retirer puis remettre. Captures d'écran des deux largeurs.
- [ ] **Step 3 :** `npm run lint`, `npm run invariants`, `npm test` → verts.
- [ ] **Step 4 :** commit `feat(reglages): onglet Produits — le manager ajoute produits et gâteaux`.

### Task 9 : Documents et contrôle final (agents `documentation-gerant`, `qa-metier`)

**Files:**
- Modify: `CLAUDE.md` (LOI 6 : une puce « Produits ajoutés par le manager (propriétaire, 30/11/2026) » — ce qu'il peut ajouter, « aucun comportement existant modifié », l'import ne les touche pas, fichiers `src/domaine/ajoutProduit.ts` et `src/catalogue/produitsAjoutes.ts`) ; `docs/REGLES-METIER.md` (règle suivante dans la numérotation, confirmée par le propriétaire le 30/11/2026) ; le guide du manager existant dans `docs/` (court pas-à-pas).

- [ ] **Step 1 :** écrire les trois mises à jour.
- [ ] **Step 2 :** contrôle `qa-metier` en lecture seule : les trois sortes de gâteau et le produit simple, de l'ajout à la commande imprimée (bon client, bon magasin, papier du pâtissier) ; un prix affiché ≠ prix saisi est bloquant.
- [ ] **Step 3 :** `npm test && npm run invariants && npm run lint && npm run build` → tout vert.
- [ ] **Step 4 :** commit `docs: produits ajoutés par le manager`.

## Hors de ce plan

Mise en production (migration sur le serveur OVH) : lancée par le propriétaire, après accord explicite — agent `deploiement`.
