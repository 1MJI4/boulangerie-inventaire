# Ajouter un produit de commande depuis les réglages — conception

Date : 30/11/2026 · Demande du propriétaire · Statut : **approuvée par le propriétaire le 30/11/2026 (avec la règle « aucun comportement actuel n'est modifié »)**

## Pourquoi

Aujourd'hui un produit n'entre dans l'écran de commande que par l'import d'un fichier de
tarif, lancé à la main sur le serveur. Le propriétaire veut que le **manager ajoute lui-même**
un produit, depuis les réglages, en moins d'une minute. Deux exemples donnés :

- **Brioche nature** : produit simple, à la pièce.
- **Brésilienne** : gâteau qui n'existe qu'en 6P et 8P, jamais plus grand.

Il a précisé qu'il y aura d'autres gâteaux : certains à **prix fixe jusqu'à 8P puis par
personne**, d'autres **directement par personne**.

## Ce que le manager peut ajouter

| Sorte | Exemple | Ce qu'il remplit | Comportement à la commande |
|---|---|---|---|
| **Produit simple** | Brioche nature | Nom · rayon · prix à la pièce · « montrer dans la grille de départ » | Comme tout produit du comptoir (régime A, pièce) |
| **Gâteau — tailles fixes seulement** | Brésilienne 6P / 8P | Nom · tailles + prix de chacune | Tuile dans « Gâteau », un bouton par taille, rien d'autre (comme « Croûte Fraises ») |
| **Gâteau — tailles fixes puis par personne** | — | Nom · tailles + prix · prix par personne | Tailles fixes au prix exact, non modifiable ; au-dessus de la plus grande : prix par personne (plancher) |
| **Gâteau — par personne** | — | Nom · prix par personne · minimum de parts (facultatif) | Comme un Layer Cake : plancher modifiable vers le haut, minimum bloquant |

Un seul formulaire « Gâteau » couvre les trois cas : la liste des tailles peut être vide, le
prix par personne peut être vide, mais pas les deux.

Croquis de l'onglet « Produits » des réglages :

```
[ Heures ] [ Gâteaux ] [ Prévisions ] [ Goûts ] [ Signalés ] [ Produits ]

  [ + Produit simple ]   [ + Gâteau ]

  Ajoutés par le manager
  Brioche nature      Viennoiserie       X,XX €    [Changer le prix] [Retirer]
  Brésilienne         Gâteau · 6P 8P     …         [Changer les prix] [Retirer]

  ── + Gâteau ─────────────────────────────
  Nom            [ Brésilienne            ]
  Tailles à prix fixe
     [4P] [6P✓] [8P✓]        6P [  ,  €]   8P [  ,  €]
  Au-dessus, prix par personne ?   ( Non )  ( Oui : [ , € ] / pers · minimum [  ] parts )
  → Récapitulatif avant d'enregistrer : « Brésilienne 6P — … € · 8P — … € · rien au-dessus »
                                           [ Enregistrer ]
```

Toute réponse (refus, confirmation) s'affiche par-dessus la page, au premier plan.

## Buts, non-buts, à éviter

**Règle du lot (demande du propriétaire, 30/11/2026)** : **aucun comportement actuel n'est
modifié.** Un produit ajouté se comporte exactement comme son équivalent d'aujourd'hui
(produit du comptoir, Croûte, Crème fraîche, Layer Cake). Les produits, tuiles, règles et
imports existants ne changent pas ; les tests existants passent sans être modifiés.

**Buts**
- Ajout sans import, visible sur l'écran de commande dès l'enregistrement.
- Mêmes garanties que le tarif importé : prix en centimes, versionnés par date, tracés
  (nom du manager), jamais écrits dans le code.
- Changer un prix, retirer un produit ajouté (jamais effacé : archivé), le remettre.

**Non-buts (pas dans ce lot)**
- Produit au kilo (LOI 2 : exactement 4 produits au kilo).
- Traiteur salé à minimum (régime B), pièces montées, Number Cake, suppléments.
- Modifier ou retirer un produit venu du tarif importé, réordonner les tuiles existantes
  (Fraisier, Croûtes… restent dans le code).
- Liste de comptage du soir : séparée (LOI 10). Ajouter « Brioche nature » à la commande ne
  l'ajoute pas au comptage.
- Lien avec le fournil (`basesFournil.ts`) pour un produit ajouté.

**À éviter**
- Un produit ajouté à la main qui disparaît ou bloque au prochain import de tarif.
- Deux fiches pour le même produit (nom déjà au tarif dans le même rayon).
- Un gâteau ajouté qui échappe aux contrôles d'une commande (rejoués au serveur).

## Approches

- **A — le manager écrit dans le vrai tarif (retenue).** Mêmes tables `ProduitCatalogue` /
  `PrixProduit` que l'import ; une petite table décrit les gâteaux ajoutés (tailles, lien
  vers le prix par personne). Les tuiles et correspondances du code restent, celles du
  manager s'y ajoutent. Lot contenu, rien de l'existant n'est déplacé.
- **B — tout passer en données**, y compris les tuiles et correspondances existantes. Plus
  souple, mais deux à trois fois plus gros et risqué sur un écran qui fonctionne. Possible
  plus tard, A ne l'empêche pas.
- **C — un écran qui prépare un fichier de tarif à importer.** Écartée : il faut encore lancer
  l'import sur le serveur.

Choix : **A** (le propriétaire a laissé le choix de la méthode).

## Constat sur l'existant

- `ProduitCatalogue` : une fiche **par taille** pour un gâteau du comptoir
  (`gateaux-et-tartes/bavarois/6p`, sous-catégorie « 6P »). `PrixProduit` : versions datées,
  une version en vigueur n'est plus modifiable (déclencheur en base), `creePar` existe déjà.
- Écritures du catalogue : uniquement `src/catalogue/serveur.ts`, aujourd'hui appelé par le
  seul script d'import.
- `src/catalogue/raccourcisGateaux.ts` (tuiles) et `correspondancesComptoir.ts` (taille d'un
  gâteau commandé → produit du comptoir, jusqu'à 8 parts) sont des listes **dans le code**,
  lues par `src/components/commande/modele.ts` (`tuilesRaccourcis`) et rejouées au serveur
  (`src/app/api/commandes/contexteServeur.ts`).
- Un produit simple apparaît déjà tout seul dans son rayon (familles calculées depuis les
  rayons présents) ; en grille de départ seulement si `estFavori`.
- Le poste de production vient du rayon (`postesProduction.ts`, `parRayon`).
- Import (`ecritureBase.ts`) : un produit en base absent des fichiers est seulement signalé
  (`AVERT_PRODUIT_HORS_FICHIERS`), il reste actif. En revanche, si un fichier reprend plus
  tard la même clé, l'import est refusé (`ERR_VERSION_INCONNUE_EN_BASE`).
- Réglages : `src/app/commandes/reglages/page.tsx`, onglets, accès par code gérant
  (`AccesGerant`), routes protégées par `exigerRole(request, 'gerant')`.
- Pas de cache du catalogue dans le navigateur : rien à rafraîchir hors ligne.

## Conception

### Données (agent `base-donnees`)

- `ProduitCatalogue.ajoutePar String?` : nom du manager ; NULL = venu d'un import.
- Nouvelle table `GateauAjoute` : `nom`, `cle` (unique), `surCommandeId` (fiche régime C,
  NULL si pas de prix par personne), `actif`, `creePar`, `creeLe`.
- Nouvelle table `TailleGateauAjoute` : `gateauId`, `parts`, `comptoirId` (fiche régime A),
  unique sur (`gateauId`, `parts`) et sur `comptoirId`.
- Contraintes en base : `parts > 0` ; un `GateauAjoute` sans taille doit avoir un
  `surCommandeId` ; clés étrangères vers `ProduitCatalogue` uniquement (LOI 10).
- Fiches créées :
  - produit simple → régime A, pièce, rayon choisi, clé `rayon/nom` ;
  - taille fixe → régime A, pièce, rayon « Gâteaux et tartes », sous-catégorie « 6P », clé
    `gateaux-et-tartes/<nom>/6p` (même forme que le Bavarois) ;
  - prix par personne → régime C, base `personne`, clé `gateaux-sur-commande/<nom>`,
    `minimum` éventuel sur la version de prix, rayon **à la lettre**
    « Tarifs (minimum) pour les Gâteaux SIMPLES sur commande » (c'est lui qui donne le
    poste, la famille et l'endroit où les tuiles s'affichent).
- `TailleGateauAjoute.actif` : une taille se retire sans toucher aux autres.
- Prix : `valideDu` = jour du magasin, `source = "reglages"`, `versionCode` NULL,
  `creePar` = le manager, TVA NULL (à confirmer par le comptable, comme le reste).

### Règles (agent `regles-metier`, `src/domaine/ajoutProduit.ts`, fonctions pures + tests)

| Cas | Code | Sortie proposée |
|---|---|---|
| Nom, rayon ou prix manquant | `ERR_CHAMP_OBLIGATOIRE` | le champ est montré |
| Prix nul, négatif ou non entier en centimes | `ERR_PRIX_INVALIDE` | — |
| Même nom déjà au tarif dans ce rayon (casse et accents ignorés), actif | `ERR_PRODUIT_DEJA_AU_TARIF` | « Voir ce produit » |
| Même nom, mais archivé | `ERR_PRODUIT_DEJA_AU_TARIF` | « Le remettre en vente » |
| Taille hors des tailles standard (réglage) | `ERR_TAILLE_NON_STANDARD` | « Passer à 6 » / « Passer à 8 » |
| Taille fixe au-dessus de 8 parts **quand il y a un prix par personne** (R60) | `ERR_TAILLE_NON_STANDARD` | « Retirer cette taille » |
| Gâteau sans taille ni prix par personne | `ERR_CHAMP_OBLIGATOIRE` | — |
| Rayon inconnu, ou « Favoris » (LOI 4) | `ERR_CHAMP_OBLIGATOIRE` | liste des rayons |

Validation aux trois niveaux : écran, domaine, serveur (+ contraintes en base).

### À la commande (agents `catalogue-prix`, `commandes-traiteur`)

- `GET /api/tarifs` renvoie aussi les gâteaux ajoutés actifs. `modele.ts` les ajoute
  **après** les tuiles du code ; le serveur fusionne de même pour rejouer les contrôles, et
  `controlerCorrespondancesComptoir` passe sur la liste fusionnée.
- Tailles fixes seulement → tuile de type `comptoir` (comportement de « Croûte Fraises »).
- Tailles fixes + par personne → **pas de tuile en plus** : la fiche régime C est déjà une
  carte de la grille (comme la Crème fraîche) ; chaque taille fixe est une correspondance
  vers sa fiche du comptoir (prix exact, non modifiable).
- Par personne seulement → **pas de tuile en plus** : la fiche régime C apparaît déjà comme
  carte dans la grille (`modele.ts`, `fichesVisibles`). Boutons de taille standard, ou à
  partir du minimum de 5 en 5 s'il y en a un : règles existantes (`src/domaine/minimums.ts`).
- Les correspondances du code sont importées en dur à une douzaine d'endroits
  (`FormulaireCommande.tsx`, `contexteServeur.ts`) : tous doivent recevoir la liste fusionnée.
- Goût : un produit absent de `GOUTS_SUR_COMMANDE` ne demande aucun goût
  (`src/domaine/gouts.ts`). Un gâteau ajouté n'y figure pas : rien n'est demandé ni écrit.
- Poste de production : celui du rayon, sans réglage de plus.

### Gérer ensuite

- **Changer un prix** : nouvelle version qui prend effet **le lendemain** ; l'ancienne est
  fermée la veille. Les commandes déjà prises gardent leur prix (LOI 1).
- **Retirer** : `actif = false` sur les fiches et le gâteau ; rien n'est effacé.
  Aujourd'hui `actif` n'est lu nulle part sur le chemin de vente : il faut ajouter le filtre.
  Il ne concerne **que les produits ajoutés par le manager** (`ajoutePar` non NULL) : un
  produit retiré n'est plus proposé pour une **nouvelle** ligne ; une commande déjà prise
  garde sa ligne, reste lisible, modifiable et imprimable. Les produits archivés par un
  import ne changent pas de comportement dans ce lot. **Remettre** : l'inverse.
- **Compléter un gâteau** : ajouter une taille fixe, en retirer une, ajouter un prix par
  personne après coup. Retirer le prix par personne tant qu'il reste une taille : permis.
- **Corriger le nom** : seulement tant qu'aucune commande ne porte le produit.

### Import de tarif (agent `catalogue-prix`)

Un produit ajouté par le manager **reste au manager** (`ajoutePar` non NULL) : l'import ne
modifie jamais sa fiche, ses prix ni son « favori ». S'il est absent des fichiers, rien n'est
signalé comme anomalie. Si un fichier porte la même clé, la ligne du fichier est **ignorée**
et signalée dans le rapport (« géré dans les réglages »), sans bloquer le reste de l'import.

### Accès (agent `securite`)

Routes `POST/PATCH /api/catalogue/produits` : rôle `gerant`, comme les autres réglages,
ajoutées à la matrice. Le nom saisi est tracé dans `ajoutePar` / `creePar`.

## Choix présentés au propriétaire et approuvés le 30/11/2026

1. **Goût** : un gâteau ajouté ne demande pas de goût, son nom est sa recette (comme une
   Croûte). Le vendeur n'a rien à choisir.
2. **Tailles entre deux** : comme la Crème fraîche aujourd'hui. Pour un gâteau « fixe puis
   par personne » qui a 6P et 8P, une commande de 4 parts est acceptée **au prix par
   personne** (règle existante de `src/domaine/prixComptoir.ts`, inchangée). Aucune règle
   nouvelle — demande du propriétaire du 30/11/2026 : ne pas modifier les comportements
   actuels.
3. **Changement de prix le lendemain**, jamais le jour même : c'est la garantie actuelle de
   la base. Un prix mal tapé le jour de l'ajout se corrige donc pour le lendemain ; d'où le
   récapitulatif obligatoire avant d'enregistrer.
4. **Rayon d'un produit simple** : choisi parmi les rayons existants ; pas de nouveau rayon.
5. **Le tarif importé ne reprend jamais la main** sur un produit ajouté dans les réglages :
   son prix se change dans les réglages, pas dans le fichier.
6. **Retirer** n'enlève le produit que des nouvelles commandes ; celles déjà prises restent
   modifiables.
7. **Tailles fixes seulement** : toute taille standard est permise (y compris 10P) ; la
   limite de 8 ne s'applique que s'il y a un prix par personne au-dessus.

## Laissé au réalisateur

- Forme exacte des routes et du composant de l'onglet ; découpage en fichiers.
- Écriture de la migration et des déclencheurs ; fabrication de la clé (réutiliser la
  fonction de slug du module catalogue).
- Tests : domaine (chaque ligne du tableau des règles), tuiles et correspondances fusionnées,
  import avec un produit ajouté (absent des fichiers, puis repris par un fichier), commande
  d'un gâteau ajouté dans les trois cas, rejouée au serveur.
- Documentation : `CLAUDE.md` (nouvelle règle), `docs/REGLES-METIER.md`,
  `docs/QUESTIONS-GERANT.md` (point 2), guide du manager.

## Écarts à la réalisation (30/11/2026)

- Codes de refus des tailles : `ERR_TAILLE_AJOUT_NON_STANDARD` et `ERR_TAILLE_FIXE_TROP_GRANDE`
  (et non `ERR_TAILLE_NON_STANDARD`, dont le message s'adresse au vendeur). Codes ajoutés :
  `ERR_DERNIERE_TAILLE`, `ERR_PRODUIT_DEJA_COMMANDE`, `INFO_GERE_DANS_REGLAGES`.
- « Retirer le prix par personne tant qu'il reste une taille » : **non réalisé** (ni action
  serveur ni bouton) — question 125 de `docs/QUESTIONS-GERANT.md`.
- Une commande prise avant le jour d'ajout d'un gâteau ne le voit pas : les correspondances
  d'un gâteau ajouté sans prix à la date de prise sont écartées, à l'écran comme au serveur
  (`ajoutesAuTarif`, `src/catalogue/correspondancesCommande.ts`).
- Retirer un produit le **masque** (grille, recherche, tuiles) ; le serveur ne refuse pas une
  ligne qui le porte.
- La règle porte le numéro **R77**.
- « Un gâteau sans taille doit avoir un prix par personne » est tenu par les règles du chemin
  d'écriture (domaine rejoué au serveur, refus `ERR_CHAMP_OBLIGATOIRE`, dernière taille
  protégée par `ERR_DERNIERE_TAILLE`), **pas par la base** : aucune contrainte SQL ne l'impose.
- `/api/tarifs` rend aussi les gâteaux ajoutés **retirés** : il faut les reconnaître sur les
  commandes déjà prises (lecture, modification, impression).
- Un produit simple ne se range que dans un rayon **du comptoir** (régime A, à la pièce, en
  vente au tarif du jour) : jamais un rayon traiteur ni sur commande, jamais « Favoris ».
- Le nom d'un produit ajouté est limité à **60 caractères** (`LONGUEUR_MAX_NOM`, refus
  `ERR_NOM_TROP_LONG`), à l'ajout comme au renommage.
