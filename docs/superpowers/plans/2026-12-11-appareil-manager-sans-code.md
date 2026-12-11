# Appareil manager sans code — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sur l'iPhone ou le Mac personnel du manager, le code gérant est saisi une seule fois ; le serveur reconnaît ensuite l'appareil et ne redemande plus le code (sauf pour annuler une commande).

**Architecture:** Un troisième jeton signé, `manager` (cookie `pp_manager`), longue durée, lié à l'appareil et signé avec une clé dérivée de `CODE_GESTION`. Partout où le serveur vérifie l'accès gérant, un jeton `manager` valide compte comme un accès gérant. Côté écran, un fournisseur React lit l'état auprès du serveur ; `AccesGerant` et le sélecteur de profil s'en servent pour ne plus demander le code.

**Tech Stack:** Next.js 16 (lire `node_modules/next/dist/docs/` avant d'écrire — `AGENTS.md`), TypeScript, tests `node --test` (`npm test`), cookies httpOnly signés HMAC (`src/lib/auth/`).

**Spec:** `docs/superpowers/specs/2026-12-11-assistant-manager-design.md` — §5 (Partie 1) et §11. C'est l'étape 1 de 5 ; les étapes 2 à 5 auront chacune leur plan.

## Global Constraints

- Interface et messages en français, jamais de message technique (LOI 9). Tout refus propose la sortie (LOI 8).
- Toute réponse à un geste apparaît au premier plan ; vérifier sur écran étroit (iPhone) **et** large (Mac).
- Inactivité de l'appareil manager : **30 jours** ; pas de durée maximale ; cookie prolongé au plus une fois par jour.
- Question d'activation, texte exact : « Cet appareil est-il **votre** iPhone ou **votre** Mac ? » ; réponse par défaut **Non**.
- **Tablettes des vendeurs : aucun changement de comportement.** `AccesGerant` y demande toujours nom + code.
- **Annulation d'une commande : code ressaisi à chaque fois**, y compris sur l'appareil manager (décision du 11/11/2026). Ne pas toucher à `src/app/api/commandes/route.ts` lignes ~909-940 ni au champ de code de `FicheCommande.tsx`.
- Pas de contrôle « par type d'appareil » (user-agent) : non fiable.
- Aucun code, secret ou jeton journalisé ni renvoyé. Les routes ne lisent jamais `process.env` (test `matrice.test.ts`).
- Périmètre : `src/lib/auth/`, `src/proxy.ts`, `src/app/api/gestion/` appartiennent à l'agent `securite`.
- Ne pas committer `semaine.csv` (fichier non suivi sans rapport).

## Review Focus

1. **Cookie `pp_manager` copié sur un autre appareil** (jeton de l'appareil A présenté avec la tablette B) → refusé. Test : Task 2.
2. **`CODE_GESTION` changé** → tout jeton `manager` émis avant est refusé, sans autre mécanisme. Test : Task 1.
3. **Confusion de type** : un jeton `gerant` valide déposé dans le cookie `pp_manager` (ou l'inverse) → refusé. Test : Task 2.
4. **Safari efface la mémoire locale après 7 jours sans visite** : le profil est oublié à l'écran alors que le cookie serveur est encore valide → choisir « Manager » ne doit pas redemander le code. Test : Task 4 (`codeRequisPourProfil`).
5. **`appareilManager` mal formé dans le corps** (`"true"`, `1`, objet) → traité comme **Non** : seul le booléen `true` retient l'appareil. Test : Task 3.

---

### Task 1: Jeton `manager` (session et configuration)

**Files:**
- Modify: `src/lib/auth/session.ts` (`TypeJeton`, `DUREES`, `cleDeSignature`)
- Modify: `src/lib/auth/config.ts` (`NOM_COOKIE_MANAGER`, `REFERENCES_CONFIGURATION`, `VARIABLE_CODE`, minimum dans `lireConfiguration`)
- Test: `src/lib/auth/session.test.ts`

**Interfaces:**
- Produces: `TypeJeton = 'tablette' | 'gerant' | 'manager'` ; `DUREES.manager = { inactiviteMs: 30 * JOUR_MS, maxMs: Number.POSITIVE_INFINITY, rafraichissementMs: JOUR_MS }` ; `NOM_COOKIE_MANAGER = 'pp_manager'` ; `lireConfiguration('manager')` lit `CODE_GESTION`, référence `'CONF-GESTION'`.

- [ ] **Step 1: Écrire les tests qui échouent** dans `session.test.ts` (reprendre les constantes de test du fichier) :

```ts
test('jeton manager : valide 29 jours sans servir, refusé à 30 jours', () => {
  const cle = cleDeSignature('manager', SECRET, 'gerant-test-5678')!;
  const t0 = 1_800_000_000_000;
  const brut = signerJeton(creerJeton('manager', 'appareil-test-01', t0), cle);
  assert.ok(verifierJeton(brut, cle, 'manager', t0 + 29 * JOUR));
  assert.equal(verifierJeton(brut, cle, 'manager', t0 + 30 * JOUR), null);
});

test('jeton manager : pas de durée maximale tant qu’il sert', () => {
  const cle = cleDeSignature('manager', SECRET, 'gerant-test-5678')!;
  const t0 = 1_800_000_000_000;
  const prolonge = prolonger(creerJeton('manager', 'appareil-test-01', t0), t0 + 400 * JOUR);
  assert.ok(verifierJeton(signerJeton(prolonge, cle), cle, 'manager', t0 + 401 * JOUR));
});

test('jeton manager : changer le code gérant l’invalide', () => {
  const avant = cleDeSignature('manager', SECRET, 'gerant-test-5678')!;
  const apres = cleDeSignature('manager', SECRET, 'nouveau-code-99')!;
  const t0 = 1_800_000_000_000;
  const brut = signerJeton(creerJeton('manager', 'appareil-test-01', t0), avant);
  assert.equal(verifierJeton(brut, apres, 'manager', t0), null);
});

test('clés manager et gérant distinctes ; code de 6 caractères accepté pour manager', () => {
  assert.notDeepEqual(cleDeSignature('manager', SECRET, '123456'), cleDeSignature('gerant', SECRET, '123456'));
  assert.ok(cleDeSignature('manager', SECRET, '123456'));
  assert.equal(cleDeSignature('manager', SECRET, '12345'), null);
});
```

- [ ] **Step 2: Lancer** `node --no-warnings --test src/lib/auth/session.test.ts` — attendu : échec de compilation/type (`'manager'` inconnu).
- [ ] **Step 3: Implémenter** les trois changements de `session.ts` (le minimum de longueur devient : `tablette` → `LONGUEUR_MIN_CODE`, sinon `LONGUEUR_MIN_CODE_GESTION`) et ceux de `config.ts` (même règle de minimum). Mettre à jour le commentaire d'en-tête de `config.ts`.
- [ ] **Step 4: Relancer** la commande du Step 2 — attendu : tous verts. Puis `npm test` — attendu : aucun test existant cassé.
- [ ] **Step 5: Commit** `feat(auth): jeton « manager » de longue durée (appareil manager)`.

### Task 2: Le garde accepte l'appareil manager

**Files:**
- Modify: `src/lib/auth/garde.ts`
- Test: `src/lib/auth/matrice.test.ts` (ou un nouveau `src/lib/auth/garde.test.ts` avec les mêmes constantes d'environnement)

**Interfaces:**
- Consumes: Task 1.
- Produces:
  - `export type SourceAccesGerant = 'code' | 'appareil-manager'`
  - `export function sourceAccesGerant(requete: Request, tablette: Jeton, maintenant?: number): SourceAccesGerant | null` — cookie `pp_manager` vérifié d'abord, puis `pp_gerant` ; chacun exige `jeton.appareil === tablette.appareil`.
  - `export function appareilManagerActif(requete: Request, tablette: Jeton, maintenant?: number): boolean`
  - `gerantActif(...)` inchangé de signature, devient `sourceAccesGerant(...) !== null` (ses appelants directs — `commandes/route.ts:667,978`, `calendrier/route.ts:30` — en profitent sans modification).

- [ ] **Step 1: Tests qui échouent.** Requêtes fabriquées comme `requeteAvec` de `matrice.test.ts` :

```ts
test('appareil manager : vaut un accès gérant', () => {
  const g = exigerRole(requeteManager(APPAREIL), 'gerant', 'modifier un tarif');
  assert.equal(g.ok, true);
});
test('appareil manager : cookie copié sur une autre tablette → refusé', () => {
  const g = exigerRole(requeteManager('autre-appareil-02'), 'gerant', 'modifier un tarif');
  assert.equal(g.ok, false);
  if (!g.ok) assert.equal(g.echec.code, 'ERR_DROIT_INSUFFISANT');
});
test('confusion de type : jeton gérant dans pp_manager → refusé ; jeton manager dans pp_gerant → refusé', () => { /* deux requêtes, deux refus 403 */ });
test('sourceAccesGerant : appareil-manager, code, ou null', () => { /* trois cas */ });
test('appareil manager expiré (30 jours) : retombe sur le refus habituel', () => { /* 403 ERR_DROIT_INSUFFISANT */ });
```

`requeteManager(appareilDuJeton)` : cookie tablette pour `APPAREIL` + cookie `pp_manager` signé avec `cleDeSignature('manager', SECRET, CODE_G)`.

- [ ] **Step 2: Lancer** le fichier de test — attendu : échec (`sourceAccesGerant` absent / verdicts faux).
- [ ] **Step 3: Implémenter** dans `garde.ts`. Mettre à jour le commentaire de `exigerRole` (« code gérant pas saisi, ni appareil manager »).
- [ ] **Step 4: Relancer** — verts ; puis `npm test`.
- [ ] **Step 5: Commit** `feat(auth): l'appareil manager vaut un accès gérant dans le garde`.

### Task 3: Route `/api/gestion`, proxy et déconnexion

**Files:**
- Create: `src/lib/auth/demandeGestion.ts`, `src/lib/auth/demandeGestion.test.ts`
- Modify: `src/app/api/gestion/route.ts`, `src/lib/auth/matrice.ts` (entrée `src/app/api/gestion/route.ts`, ligne ~113 : ajouter `GET`), `src/proxy.ts` (lignes 112-124), `src/app/connexion/actions.ts` (lignes 40 et 49)

**Interfaces:**
- Consumes: Tasks 1-2.
- Produces:
  - `export function lireDemandeGestion(corps: unknown): { code: unknown; appareilManager: boolean }` — `appareilManager` vrai **uniquement** si le champ vaut le booléen `true`.
  - `POST /api/gestion` corps `{ code, appareilManager? }` → `200 { valide: true, appareilManager: boolean }` ; pose toujours `pp_gerant` (comme aujourd'hui) et, si `appareilManager`, aussi `pp_manager`. Échecs inchangés.
  - `GET /api/gestion` (rôle `tablette`, action « voir l'accès manager ») → `200 { gerant: boolean, appareilManager: boolean }`, `Cache-Control: no-store`.
  - `DELETE /api/gestion` efface `pp_gerant` **et** `pp_manager`.

- [ ] **Step 1: Tests qui échouent** (`demandeGestion.test.ts`) :

```ts
assert.deepEqual(lireDemandeGestion({ code: '123456', appareilManager: true }), { code: '123456', appareilManager: true });
for (const v of ['true', 1, {}, null, undefined, false]) {
  assert.equal(lireDemandeGestion({ code: 'x', appareilManager: v }).appareilManager, false);
}
assert.deepEqual(lireDemandeGestion('illisible'), { code: null, appareilManager: false });
```

- [ ] **Step 2: Lancer** `node --no-warnings --test src/lib/auth/demandeGestion.test.ts` — échec (module absent).
- [ ] **Step 3: Implémenter** `lireDemandeGestion`, puis la route (le `GET` commence par `const garde = exigerRole(request, 'tablette', …)` — exigé par `matrice.test.ts`), la matrice, le proxy (factoriser la prolongation en une fonction locale appelée pour `gerant` puis `manager`, chacun avec sa configuration et la condition `appareil === tablette.appareil`) et les deux `pot.delete(NOM_COOKIE_MANAGER)` de `actions.ts`. Mettre à jour le commentaire d'en-tête du proxy (« manager : 30 jours »).
- [ ] **Step 4: Lancer** `npm test` — attendu : verts, dont « chaque route API figure dans la matrice » et « le code applique la matrice » pour `gestion/route.ts`.
- [ ] **Step 5: Commit** `feat(auth): /api/gestion retient l'appareil manager, le proxy le prolonge`.

### Task 4: Écran — activation, état et sortie du profil Manager

**Files:**
- Create: `src/lib/appareilManager.ts`, `src/lib/appareilManager.test.ts` (règles pures), `src/components/AppareilManager.tsx` (fournisseur + hook)
- Modify: `src/components/ProfilAppareil.tsx` (`SelecteurProfil`, `definir`), le fichier qui monte `FournisseurProfil` (le chercher : `grep -r "FournisseurProfil" src/app`)

**Interfaces:**
- Consumes: `GET`/`POST`/`DELETE /api/gestion` (Task 3).
- Produces (`src/lib/appareilManager.ts`, sans React) :
  - `export type EtatAppareilManager = 'inconnu' | 'oui' | 'non'`
  - `export function codeRequisPourProfil(cible: Profil, actuel: Profil | null, etat: EtatAppareilManager): boolean` — faux si la cible n'est pas protégée, si `cible === actuel`, ou si `etat === 'oui'` ; vrai sinon.
  - `export function signatureAccord(prenom: string): string` — `"<prénom> - appareil manager"`, prénom coupé à 20 caractères ; `''` si prénom vide. Doit survivre intact à `nomDeclare` (≤ 40 caractères, tiret simple).
  - `export function doitRedemanderCode(profil: Profil | null, retenuIci: boolean, etat: EtatAppareilManager): boolean` — vrai si `profil === 'manager' && retenuIci && etat === 'non'`.
- Produces (`src/components/AppareilManager.tsx`) :
  - `FournisseurAppareilManager` — interroge `GET /api/gestion` au montage et à chaque retour au premier plan (`visibilitychange`) ; hors réseau, l'état reste `'inconnu'`.
  - `useAppareilManager(): { etat: EtatAppareilManager; prenom: string; definirPrenom(p: string): void; retenuIci: boolean; marquerRetenu(v: boolean): void; rafraichir(): Promise<void> }`
  - Mémoire locale (`useMemoireLocale`) : `boulangerie:prenom-manager` (chaîne), `boulangerie:appareil-manager` (booléen).

- [ ] **Step 1: Tests qui échouent** (`appareilManager.test.ts`) :

```ts
assert.equal(codeRequisPourProfil('manager', 'vendeur', 'non'), true);
assert.equal(codeRequisPourProfil('manager', 'vendeur', 'inconnu'), true);
assert.equal(codeRequisPourProfil('manager', null, 'oui'), false);      // mémoire locale effacée par Safari
assert.equal(codeRequisPourProfil('manager', 'manager', 'non'), false);
assert.equal(codeRequisPourProfil('patissier', 'manager', 'non'), false);
assert.equal(signatureAccord('Karim'), 'Karim - appareil manager');
assert.equal(nomDeclare(signatureAccord('Jean-François-Emmanuel-Alexandre')), signatureAccord('Jean-François-Emmanuel-Alexandre'));
assert.equal(signatureAccord('  '), '');
assert.equal(doitRedemanderCode('manager', true, 'non'), true);
assert.equal(doitRedemanderCode('manager', true, 'inconnu'), false);    // hors réseau : ne pas harceler
assert.equal(doitRedemanderCode('vendeur', true, 'non'), false);
```

- [ ] **Step 2: Lancer** `node --no-warnings --test src/lib/appareilManager.test.ts` — échec (module absent).
- [ ] **Step 3: Implémenter** les trois fonctions pures ; relancer — verts.
- [ ] **Step 4: Implémenter** `AppareilManager.tsx` et le monter autour (ou à l'intérieur) de `FournisseurProfil`.
- [ ] **Step 5: Modifier `SelecteurProfil`** :
  - `choisir` utilise `codeRequisPourProfil(profil, profilActuel, etat)` au lieu de `DEFINITIONS[profil].protege && profilActuel !== profil`.
  - L'écran du code ajoute, sous le champ, la question « Cet appareil est-il **votre** iPhone ou **votre** Mac ? » avec deux boutons : **« Non, une tablette du magasin »** (sélectionné par défaut) et **« Oui, c'est le mien »**. Sur « Oui » : champ « Votre prénom » obligatoire ; sans prénom, « Valider » est grisé et la consigne « Écrivez votre prénom. » est visible.
  - `verifier` envoie `{ code, appareilManager: <choix> }` ; au succès avec « Oui » : `definirPrenom`, `marquerRetenu(true)`, `rafraichir()`.
  - Quitter le profil Manager pour un autre : `DELETE /api/gestion`, `marquerRetenu(false)`, puis `onChoisir`. Hors réseau : changer quand même de profil (le cookie expirera) — ne jamais bloquer le geste.
- [ ] **Step 6: Fenêtre « plus reconnu ».** Quand `doitRedemanderCode(profil, retenuIci, etat)` est vrai, `FournisseurProfil` ouvre l'écran du code au premier plan avec le texte « Cet appareil n'est plus reconnu comme manager. Saisissez le code pour continuer. », « Oui, c'est le mien » présélectionné et le prénom repris ; « Retour » ramène au choix de profil.
- [ ] **Step 7: Lancer** `npm test` et `npm run lint` — verts.
- [ ] **Step 8: Commit** `feat(manager): activation de l'appareil manager au choix du profil`.

### Task 5: Plus de fenêtre de code sur l'appareil manager

**Files:**
- Modify: `src/components/commande/AccesGerant.tsx`

**Interfaces:**
- Consumes: `useAppareilManager`, `signatureAccord` (Task 4).
- Produces: comportement de `AccesGerant` selon `etat` — props inchangées, donc ses cinq écrans appelants (`commandes/reglages/page.tsx`, `reglages/photos/page.tsx`, `NotificationsManager.tsx`, `FormulaireCommande.tsx`) ne sont pas modifiés.

- [ ] **Step 1: Implémenter** :
  - `etat === 'oui'` et prénom non vide → appeler `onAccorde(signatureAccord(prenom))` **une seule fois** (effet, garde par ref) et ne rien afficher.
  - `etat === 'inconnu'` → une ligne « Vérification… » (pas le formulaire, pour éviter son apparition furtive) pendant 3 secondes au plus, puis le formulaire habituel (cas hors réseau).
  - `etat === 'non'`, ou prénom vide → formulaire actuel, inchangé.
- [ ] **Step 1b: Prénom retenu là où l'appareil manager signe** (spec §5.3). Sur un appareil manager (`etat === 'oui'`, prénom non vide), **présélectionner** le prénom retenu — toujours modifiable d'un toucher — dans : l'auteur d'un brouillon (`src/app/brouillons/nouveau/page.tsx`), « Paiement reçu » (`src/app/brouillons/page.tsx`, champ `par`), et le nom du gérant de l'écran Produits des réglages (chercher : `grep -rn "api/catalogue/produits" src/app src/components`). Sur tout autre appareil : rien ne change, le prénom n'est jamais présélectionné (décision du 14/11/2026). Le prénom du vendeur sur une **commande** ordinaire (`FormulaireCommande`) n'est pas concerné.
- [ ] **Step 2: Vérifier que l'annulation n'est pas touchée** : `grep -n "codeGerant" src/app/api/commandes/route.ts src/components/FicheCommande.tsx` — la route lit toujours `corps.codeGerant` et la fiche a toujours son champ « Code du manager ». Aucune modification dans ces deux fichiers (`git diff --stat` ne les liste pas).
- [ ] **Step 3: Lancer** `npm test` et `npm run lint` — verts.
- [ ] **Step 4: Commit** `feat(manager): AccesGerant passe sans code sur l'appareil manager`.

### Task 6: Vérification dans le navigateur et documents

**Files:**
- Modify: `CLAUDE.md` (LOI 11, nouvelle ligne du tableau), `docs/REGLES-METIER.md` (R82), `docs/QUESTIONS-GERANT.md` (annulation sans code sur l'appareil manager ?), `src/lib/auth/roles.ts` (commentaire d'en-tête : troisième niveau « appareil manager »)

- [ ] **Step 1: Démarrer l'application** (serveur de développement du projet) avec des codes de test, et dérouler, en largeur iPhone (375) **puis** Mac :
  1. Profil Manager → code → « Oui, c'est le mien » + prénom → Réglages des commandes s'ouvrent **sans** fenêtre de code. Recharger la page : toujours sans code.
  2. Nouvelle commande → « Autre demande » (accord du manager) : pas de fenêtre ; l'accord est signé « <prénom> - appareil manager » sur la fiche.
  3. Annuler une commande : le code est **toujours** demandé ; sans code → refus habituel.
  4. Passer au profil Vendeur → Réglages : la fenêtre de code revient. Repasser Manager : le code est redemandé.
  5. Profil Manager → code → « Non, une tablette du magasin » : comportement d'aujourd'hui (fenêtres de code de retour après expiration ; `GET /api/gestion` répond `appareilManager: false`).
  6. Effacer le cookie `pp_manager` à la main, revenir sur l'onglet : la fenêtre « Cet appareil n'est plus reconnu comme manager » apparaît au premier plan.
  7. Effacer la mémoire locale en gardant les cookies : « Manager » se choisit sans code.
  Attendu : les sept constats, sans erreur dans la console. Capture d'écran des cas 1 et 6.
- [ ] **Step 2: Documents.** Ligne ajoutée à la LOI 11 de `CLAUDE.md`, sur le modèle des autres : « Appareil manager (décision du propriétaire, 11/12/2026, R82) : … » — code saisi une fois, question d'activation (« Non » par défaut), 30 jours, quitter le profil referme, changer le code déconnecte tout, prénom retenu sur l'appareil, **annulation : code à chaque fois**, tablettes des vendeurs inchangées ; fichiers : `src/lib/auth/garde.ts` (`sourceAccesGerant`), `src/lib/appareilManager.ts`. Même contenu, en clair, en R82 de `docs/REGLES-METIER.md`. Question ajoutée à `docs/QUESTIONS-GERANT.md`.
- [ ] **Step 3: Lancer** `npm test` et `npm run lint` — verts.
- [ ] **Step 4: Commit** `docs: appareil manager sans code (R82)`.
