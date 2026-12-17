# Assistant du manager — étape 4 : produits, prix, tailles

Date : 18/12/2026 · Demande du propriétaire · Suite de
`2026-12-11-assistant-manager-design.md` (§7.1 fiches 2, 3, 4 ; §7.4 ; §9 étape 4).

## 1. Intention

Le manager doit pouvoir **dire** à l'assistant ce qu'il fait aujourd'hui à la main dans
Réglages → « Produits », et une chose qu'il ne peut pas faire du tout aujourd'hui :
**ouvrir ou fermer une taille d'un gâteau du tarif**.

Exemples du propriétaire (18/12/2026) :
- « le Fraisier ne doit pas être possible à commander pour 4 personnes » ;
- « il doit être possible de commander un Fraisier pour 4 personnes ».

Pourquoi : ces décisions changent selon le fournil (moule, matière, charge). Aujourd'hui elles
sont dans le code (`TAILLES_INTERDITES`, `src/domaine/constantes.ts`) : il faut un développeur.

## 2. Buts, hors-buts, à ne surtout pas faire

**Buts**
1. Les tailles fermées deviennent une **donnée en base**, réglable par le manager, effet
   **tout de suite** (décision du propriétaire, 18/12/2026).
2. Un écran « Tailles des gâteaux » dans Réglages → « Produits ».
3. Quatre nouvelles fiches de l'assistant : produit, prix, action sur un produit ajouté, taille.
4. La suggestion « L'ajouter aux produits » après un brouillon (§7.4 de la conception d'origine).

**Hors-buts**
- Le rapport (§8.2, étape 5).
- Créer une taille qui n'a pas de prix au tarif (Fraisier 5 personnes, Fraisier 10P).
- Changer les tailles standard (4, 6, 8, 10, 15…), les minimums des affiches (LOI 7), les
  régimes, les unités.
- Renommer ou retirer un produit **importé** : reste refusé (R81).
- Tablettes des vendeurs : rien ne change, sauf qu'elles voient la taille ouverte ou fermée.

**À ne surtout pas faire**
- L'IA n'écrit rien en base. Chaque fiche ouvre l'écran existant **prérempli** ; c'est l'écran
  et sa route qui valident, avec leurs contrôles d'aujourd'hui.
- Aucun prix inventé ou calculé par l'IA : seulement un prix **dicté** par le manager, montré
  « à confirmer », ou un prix lu au tarif (LOI 1).
- Aucun changement de comportement le jour de la mise en service : les trois tailles fermées
  aujourd'hui (Matadi chocolat 4P, Fraisier 4P, Crème fraîche sous 6 parts) le restent,
  avec les mêmes messages et les mêmes sorties.

## 3. Approches considérées

1. **Tailles fermées en base + écran + fiches qui ouvrent les écrans** — retenue. Même
   principe que les brouillons : l'IA propose, l'écran enregistre. Une seule voie d'écriture,
   déjà protégée et testée.
2. **L'assistant enregistre lui-même** depuis la fiche (« Créer le produit » écrit en base).
   Écartée : seconde voie d'écriture, contraire à « l'IA n'écrit rien » (R84), contrôles à
   dupliquer.
3. **Garder les tailles dans le code**, l'assistant répond « demandez au développeur ».
   Écartée : c'est exactement ce que le propriétaire veut supprimer.

## 4. Partie A — Tailles ouvertes / fermées (R87)

### 4.1 Règle
- Une **taille** = un gâteau + un nombre de parts. Elle est **réglable** si elle a un prix au
  tarif : produit du comptoir relié au gâteau par une donnée existante
  (`CORRESPONDANCES_COMPTOIR`, `RACCOURCIS_GATEAUX`, jamais le nom). Cas particulier gardé :
  la Crème fraîche (régime C), dont la fermeture est un **minimum de parts** (6).
- Fermée → la commande est refusée comme aujourd'hui : `ERR_TAILLE_INTERDITE` (ou
  `ERR_QUANTITE_MIN` pour le cas « minimum de parts »), case grisée, sortie en un geste.
  Aucune dérogation, même gérant (inchangé).
- **Sortie d'une taille fermée par le manager** : « Passer en <même gâteau> <taille ouverte la
  plus proche> », d'abord au-dessus, puis en dessous. Les remplacements écrits à la main
  restent pour les entrées d'origine (Matadi 4P → « Prendre Mousse chocolat 4P »).
- **Dernière taille** : fermer la dernière taille ouverte d'un gâteau est refusé
  (`ERR_DERNIERE_TAILLE`, code existant), sortie « Fermer ».
- **Effet immédiat.** Les commandes déjà prises ne changent pas et restent lisibles et
  modifiables ; à la modification, une ligne **déjà enregistrée** dans une taille fermée
  depuis est **gardée** (décision du propriétaire, 18/12/2026) : même produit, la quantité
  peut changer. Une ligne **ajoutée** ou **changée de produit / de taille** pendant la
  modification est, elle, contrôlée comme une ligne neuve.
- Chaque changement est **signé du prénom** et daté ; rien n'est effacé (historique).
- Le tarif comptoir n'est pas touché : le Fraisier 4P garde sa ligne et son prix (LOI 5).
  Fermer une taille ne concerne que la **commande**.

### 4.1 bis Précisions après relecture (18/12/2026)
- **Quels gâteaux sont réglables (1re version)** : ceux dont les tailles passent par
  `CORRESPONDANCES_COMPTOIR` — la famille du Bavarois en 4 / 6 / 8 (Fraisier, Matadi
  chocolat, Mousse chocolat, Forêt noire, Bavarois framboise / fruits de la passion /
  mangue…) et la Crème fraîche. **Pas réglables** dans cette version, et l'assistant le dit
  (« je ne sais pas faire ») : les tuiles qui ajoutent directement un produit du comptoir
  (croûtes, tartes, entremets, trompe-l'œil, bûches), les tuiles sans correspondance (Fraise,
  Chocolat au lait praliné, Fleur caramel chocolat), le 10P (retiré le 19/11/2026).
- **Gâteaux ajoutés (R77)** : ils gardent leur propre mécanisme (taille active / retirée,
  `TailleGateauAjoute.actif`). La nouvelle table ne les concerne pas ; l'assistant passe par
  `proposer_action_produit`.
- **Crème fraîche** : son « 4 » n'a pas de prix au comptoir ; il est fermé par un seuil
  (`partsMin: 6`). À l'écran c'est une case « 4 » : la rouvrir retire le seuil (4 parts au
  prix par personne, comme avant le 07/12/2026), la refermer le remet. Ses 6 et 8 sont des
  produits du comptoir, fermables comme les autres. « Dernière taille » se compte sur 6 et 8.
- **Voisins d'une taille** : fonction de domaine `taillesDuGateau(gateau, gout,
  correspondances)` → les (parts, produit du comptoir) du même gâteau et du même goût ; elle
  sert à l'écran, à `ERR_DERNIERE_TAILLE` et à la sortie « taille ouverte la plus proche ».
- **À quelle date** : l'état d'une taille est celui de **l'instant de l'enregistrement**
  (prise ou modification), jamais celui de la date de retrait ni de la date de prise d'une
  commande ancienne. Pas de version datée : seulement l'état courant et son historique.
- **Produit retiré du tarif** par un import : sa fermeture devient sans objet, la ligne
  reste en base, l'écran ne la montre plus.
- **« Tout de suite », précisément** : le serveur applique le changement à l'instant. Une
  tablette le voit à la prochaine ouverture du formulaire de commande ; un formulaire déjà
  ouvert, ou une tablette hors ligne, garde l'ancien état jusque-là, et c'est alors le
  serveur qui refuse à l'envoi, avec le message et la sortie habituels (chemin existant des
  refus à la synchronisation).

### 4.2 Données (agent `base-donnees`)
Nouvelle table `TailleFermee` (nom au choix du constructeur) : produit visé (clé du produit du
comptoir, ou gâteau régime C + `partsMin`), remplacements éventuels, `grisee`, ouvert/fermé,
`par`, `le`. Une ligne par changement ou état + journal : au choix du constructeur, tant que
l'historique signé existe. **Migration avec les trois entrées actuelles**, à l'identique.
`TAILLES_INTERDITES` disparaît du code comme source ; il ne reste que comme valeur de repli
si la base est illisible (comportement le plus sûr : celui qui refuse).

### 4.3 Lecture
- Serveur : `POST /api/commandes`, les brouillons et le contrôle de l'assistant lisent la
  table (plus la constante).
- Écran de commande : la liste arrive dans la réponse de `/api/tarifs`, à côté de
  `gateauxAjoutes` (nouveau champ de `CatalogueCommande`, `src/components/commande/modele.ts`),
  et suit la même copie gardée 3 h pour le hors-ligne. `FormulaireCommande.tsx` ne lit plus
  la constante (deux endroits : contexte de validation et `tailleGrisee`). Repli du
  navigateur si le champ manque : la liste d'origine (`TAILLES_INTERDITES`).
- Les tests qui importent `TAILLES_INTERDITES` continuent de le faire : la constante reste
  la donnée d'origine (migration, repli, jeux d'essai).
- `src/domaine/taillesInterdites.ts` garde ses fonctions pures : elles reçoivent déjà la
  table en paramètre. S'y ajoutent : `taillesReglables(...)`, `validerChangementTaille(...)`,
  `remplacementsPourFermeture(...)`.

### 4.4 Écran « Tailles des gâteaux »
Réglages → « Produits » → nouvel onglet à côté de « Prix du tarif » (code gérant ; appareil
manager reconnu : pas de code, R82).

```
┌ Tailles des gâteaux ─────────────────────────────┐
│ [ Chercher un gâteau…                          ] │
│ Fraisier        [ 4P fermée ] [ 6P ✓ ] [ 8P ✓ ]  │
│ Matadi chocolat [ 4P fermée ] [ 6P ✓ ] [ 8P ✓ ]  │
│ Crème fraîche   [ 4 fermée  ] [ 6 ✓ ]  [ 8 ✓ ]   │
└──────────────────────────────────────────────────┘
Toucher « 4P fermée » →
┌ Fraisier 4P ─────────────────────────────────────┐
│ Rouvrir cette taille ? Prix du tarif : <lu>      │
│ Votre prénom : [ … ]                             │
│ [ Rouvrir ]                       [ Annuler ]    │
└──────────────────────────────────────────────────┘
```
Fenêtre par-dessus la page (règle d'ergonomie). Route : `POST /api/catalogue/tailles`
(garde gérant, mêmes refus que les autres écrans Produits : `ERR_CHAMP_OBLIGATOIRE` sans
prénom, `ERR_PRODUIT_INCONNU`, `ERR_DERNIERE_TAILLE`).

## 5. Partie B — Les fiches de l'assistant

### 5.1 Nouveaux outils offerts à l'IA (`src/assistant/outils.ts`)
Tous relus strictement, clés de produit obligatoirement issues de `chercher_catalogue`.

| Outil | Entrée | Fiche | Bouton → écran prérempli |
|---|---|---|---|
| `proposer_produit` | nom dicté ; type (simple, tailles fixes, tailles puis par personne, par personne) ; rayon ; prix dictés en centimes ou null ; tailles | « Nouveau produit » | « Ouvrir la fiche produit » → fenêtre d'ajout (R77) |
| `proposer_prix` | clé du produit ; prix dicté en centimes | « Croissant : <ancien> → <nouveau> dès demain » | « Changer le prix » → « Prix du tarif » (R81) |
| `proposer_action_produit` | clé d'un produit **ajouté** ; action renommer (nouveau nom) / retirer / remettre / ouvrir-fermer une de ses tailles | « Renommer… », « Retirer… » | fenêtre de modification existante |
| `proposer_taille` | clé du gâteau ; parts ; ouvrir ou fermer | « Fraisier 4 personnes : fermée → ouverte, tout de suite » | « Ouvrir » / « Fermer » → fenêtre du §4.4 |

- `chercher_catalogue` rend en plus, pour un gâteau : ses tailles réglables et leur état
  (ouverte / fermée), et si le produit est importé ou ajouté.
- **Champs jamais déduits** (rayon, type de produit) : `ChampPropose` existant —
  « proposé — à confirmer », repris dans l'écran seulement après « Confirmer ».
  Rien de dit → fiche Question avec les rayons en boutons (nouveau sujet `rayon`).
- **Contrôle au stade de la fiche** (domaine, sans base) : les règles pures existantes
  rejouées sur ce qui est rempli — `src/domaine/ajoutProduit.ts`,
  `src/domaine/changementPrix.ts`, `validerChangementTaille`. Un refus est montré sur la
  fiche avec sa sortie (ex. « Cette taille est déjà fermée », « Fraisier 5P n'existe pas au
  tarif — tailles possibles : 4P · 6P · 8P »). Le refus définitif reste celui de l'écran.
- **Hors portée** : produit au kilo, régime B, renommer / retirer un produit importé, taille
  sans prix au tarif à créer → `INFO_ASSISTANT_HORS_PORTEE` avec un motif précis (nouveaux
  motifs ; `produit_ou_prix` ne sert plus pour ce que l'assistant sait faire).
- Une demande ambiguë (« enlève le fraisier 4p ») : c'est une **taille**, pas un retrait de
  produit importé ; les consignes de l'IA le disent, et `proposer_action_produit` refuse une
  clé de produit importé en renvoyant vers `proposer_taille`.

### 5.2 Passage fiche → écran
Comme le brouillon : la proposition validée reste dans le navigateur (mémoire de session),
puis `/commandes/reglages?assistant=<genre>` ouvre la bonne fenêtre préremplie. Prénom
présélectionné sur un appareil manager (R82, déjà le cas de l'écran Produits). À
l'enregistrement, l'écran envoie l'identifiant de la demande pour l'issue (confirmée /
corrigée / abandonnée), comme les brouillons.

### 5.3 Suggestion d'ajout (§7.4 d'origine)
Calculée par **l'application**, pas par l'IA : après une fiche Brouillon, pour chaque ligne
libre dont le nom n'existe pas au tarif (comparaison de `ERR_PRODUIT_DEJA_AU_TARIF`) : carte
« Ce produit n'est pas dans la liste — [ L'ajouter aux produits ] [ Non merci ] ». Nom
proche existant : montré. Le brouillon n'est pas réécrit. « Non merci » ferme la carte.

### 5.4 Enregistrement des demandes
`DemandeAssistant.genre` : `produit`, `prix` (déjà prévus) + `taille`. Résumé sans donnée
client : libellé du produit, action, parts. Pas de migration (colonne texte).

## 6. Contraintes
- LOIs du projet, en particulier 1 (prix), 5 (libellés), 7 (minimums), 9 (messages), 10.
- Périmètres : `regles-metier` (règles), `base-donnees` (table, migration),
  `gestion-erreurs` (messages, motifs), `catalogue-prix` (lecture / écriture des tailles),
  `commandes-traiteur` (formulaire), `design-ux` (écran, fiches), `architecture`
  (`src/assistant/`), `securite` (route), `tests`, `qa-metier`, `documentation-gerant`.
- Next.js de ce dépôt : lire `node_modules/next/dist/docs/` avant d'écrire une route.
- Jeu d'essai de l'assistant (`src/assistant/essais/`) : ajouter des discussions pour chaque
  nouveau genre, dont les deux phrases du propriétaire ; rejouer le jeu existant (aucune
  régression sur les brouillons).
- `CLAUDE.md` (LOI 6 / 11, ligne R84) et `docs/REGLES-METIER.md` mis à jour à la fin.

## 7. Laissé au constructeur
Forme exacte de la table et des types, noms des fonctions, découpage des composants, nombre
de discussions d'essai, textes exacts des messages (dans le ton des existants).

## 8. Choix faits par Claude, à vérifier
- Sortie d'une taille fermée : taille ouverte la plus proche, d'abord au-dessus.
- Seules les tailles qui ont un prix au tarif sont réglables ; la Crème fraîche garde son
  minimum de 6 comme une taille « 4 » ouvrable.
- Écran « Tailles des gâteaux » accessible aussi sans l'assistant.
