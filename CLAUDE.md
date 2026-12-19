@AGENTS.md

# Pain Pâtisserie — contexte projet

> Ce fichier est chargé automatiquement par Claude Code dans **chaque session et chaque
> sous-agent**. C'est la source unique des règles. **Une règle se modifie ICI, jamais dans
> un composant.** Si vous voyez une règle métier dupliquée dans le code, c'est un bug.

## Le projet

Application de gestion pour la boulangerie-pâtisserie « Pain Pâtisserie » (Belgique).
Trois usages, par ordre de priorité :

1. **Inventaire** en dépôt/magasin — remplace une feuille Excel imprimée remplie à la main
2. **Prise de commande sur mesure** — traiteur salé et gâteaux
3. **Impression** — feuilles de comptage, bons de commande, étiquettes, fiches de production

Utilisateurs : employés de magasin et de dépôt, pas des informaticiens. Debout, mains
occupées, téléphone ou tablette, réseau faible. **Interface en français.**

## Sources de vérité

| Fichier | Contenu |
|---|---|
| `data/catalogue_prix_2026-09.csv` | Tarif comptoir, 351 lignes, en vigueur 09/2026 |
| `docs/TARIFS-SUR-COMMANDE.md` | Les deux affiches du gérant (traiteur salé + gâteaux) |
| `docs/REGLES-METIER.md` | Référentiel des règles, avec colonne « confirmé par le gérant » |
| `docs/QUESTIONS-GERANT.md` | Ce qui reste à trancher — ne jamais inventer une réponse |

Catégories du catalogue : Individuelle 57 · Boulangerie 49 · Favoris 49 ·
Gâteaux et tartes 47 · Viennoiserie 35 · Salés 28 · Frigo-Boisson 23 · Oriental 21 ·
Special fin d'année 13 · Frigo-S 12 · Sandwichs Froids 10 · Café 8

---

## LOI N°1 — Les prix

- **Aucun prix n'est jamais écrit en dur** dans le code, les composants, les tests ou les
  maquettes. Tout prix vient du catalogue.
- Montants stockés et calculés en **entiers (centimes)**. Jamais de flottant.
  `1,30 €` → `130`. Interdiction absolue de faire de l'arithmétique à virgule sur de l'argent.
- Les prix du CSV sont **TTC**. La ventilation TVA (6 % à emporter / 12 % sur place en
  Belgique) est **à confirmer** auprès du comptable : champ `taux_tva` par produit,
  configurable, jamais codé en dur.
- Catalogue **versionné par date d'effet** (`valide_du` / `valide_au`). Un nouveau tarif
  n'écrase jamais l'ancien. Une commande ou un inventaire passé garde le prix en vigueur
  à sa date.
- Tout écart entre un prix affiché et le catalogue est un **bug bloquant**.

## LOI N°2 — Les unités

Deux unités coexistent et ne doivent jamais être confondues :

- `piece` — quantité entière (par défaut)
- `kg` — quantité décimale, prix au kilo. **Exactement 4 produits**, catégorie Oriental :
  Corne de gazelle 28 €/kg · Halwa arbia 25 €/kg · Sellou 22 €/kg · Sablé orientaux 22 €/kg

En inventaire on saisit un **poids** (balance), pas un nombre de pièces. En vente,
`total = poids_kg × prix_kg`, arrondi half-up au centime. L'écran doit afficher « kg » et
proposer un pavé décimal, jamais un bouton « +1 ».

Un produit `kg` compté à la pièce est une erreur silencieuse — exactement ce que ce
dispositif existe pour empêcher.

**Plateaux** (décision du propriétaire, 17/11/2026, R69) : Croissant et Couque au chocolat
se **demandent au fournil en plateaux entiers** de 36 pièces (prévisions manager + feuille
pâtissier). Ce n'est **pas une troisième unité** : la base garde des **pièces**
(plateaux × contenance + part commandée), la part commandée reste en pièces, et le
**comptage des restes reste en pièces**. Contenance = donnée du produit
(`Produit.piecesParPlateau`), jamais déduite du nom. Règles : `src/domaine/plateaux.ts`.

**Produits dérivés et commandes au fournil** (décision du propriétaire, 19/11/2026, R72) :
« Croissant à la pâte d'amande » et « Couque au chocolat double » n'ont **pas de ligne au
fournil** : leurs commandes **augmentent leur base** (Croissant, Couque au chocolat), 1 pour 1,
comme les commandes de Croissant et de Pain chocolat simples. « Croissant aux amandes » et
« Croissant au chocolat » sont des **produits à part**, à ne pas confondre. Le lien
commande → fournil est une **donnée** (`src/catalogue/basesFournil.ts`), jamais déduite du
nom ; c'est la seule passerelle entre les deux listes (LOI 10). Une même ligne de commande peut
viser deux produits du fournil selon son choix (Beignet « Sucré » / « Nature »). La part des
commandes est **recalculée en entier** depuis les commandes non annulées (jamais additionnée au fil
de l'eau). **Prévisions simplifiées (propriétaire, 21/11/2026)** : pour **tous** les produits reliés
(Couque au beurre comme Croissant), les pièces commandées **préremplissent** les champs du
manager (plus de plateau complété), qui les **modifie ensuite** : 10 commandées → « + 10 », 36 → 1 plateau. **La
tolérance de 9 (25 % d’un plateau de 36) est gardée pour Croissant et Couque au chocolat (plateaux)** : jusqu'à 9 pièces rien n'est rempli (prises sur la vente normale), mais
l'écran dit « 9 en commande » et propose de les ajouter d'un geste (45 → 1 plateau, « 9 en
commande »). Rien n'est plus ajouté tout seul en base
(`commandeAuto` / `plateauCommandes` à 0), sinon la part compterait deux fois ; l'écran du pâtissier signale
« N commandés pas encore dans la prévision » tant que le manager n'a pas ouvert les prévisions. Règles :
`src/domaine/commandesFournil.ts` (`preremplirCommandes`).

**« Fournil à modifier »** (décision du propriétaire, 03/12/2026, R79) : une commande prise,
modifiée ou annulée **après 13h**, à retirer **le jour même ou le lendemain**, qui change un
produit relié au fournil (tous ceux de `basesFournil.ts`), alerte le manager **en urgence**
(« + 30 Croissant », « − 12 » pour une baisse ou une annulation). **Aucune tolérance pour
l'alerte** : même 1 pièce (la tolérance de 9 ne vaut que pour le préremplissage). Bandeau rouge
au premier plan jusqu'à « C'est corrigé », mention sur l'écran et la feuille du fournil,
**une relance à 20h**. Rien n'est bloqué. Table `AlerteFournil` ; règles :
`src/domaine/alerteFournil.ts` ; envoi : `src/lib/serveur/alerteFournil.ts`.
**Commande après le ticket** (propriétaire, 15/12/2026, R86) : dès que le **ticket** du fournil d'une
journée est imprimé, toute commande (prise, modifiée, annulée) qui change un produit de ce ticket
alerte le manager **à toute heure**, même avant 13h et même pour un retrait plus lointain :
« URGENT — Commande après le ticket … corriger, puis réimprimez-le ». Même bandeau, même relance.
Réimprimer enlève la mention « ticket déjà imprimé », **pas** l'alerte (« C'est corrigé » reste à
toucher). **Commande prise aujourd'hui pour aujourd'hui** (propriétaire, 19/12/2026) : le ticket du jour
sort avant l'ouverture, donc l'alerte est **gardée** mais dit « Commande n° … prise aujourd'hui pour
aujourd'hui : + 12 … » et **ne parle plus du ticket** (`commandeDuJourMeme`). Preuve de l'impression = la file `TravailImpression`, sous le nom `numeroFeuille`
(`src/domaine/feuillePrevisions.ts`) ; « Sur papier » n'y laisse pas de trace (question 150).

**Produits obligatoires : pas d'impression sans eux** (décisions du propriétaire, 29/11 et 15/12/2026,
R85) : 14 produits (donnée `src/lib/inventaire/previsionsObligatoires.ts` : viennoiserie de la feuille
pâtissier + les deux coques croquantes) doivent recevoir une quantité. **Vide = oublié, « 0 » = pas
aujourd'hui.** « Imprimer le ticket » et « Sur papier » **relisent le serveur** ; s'il en manque un, rien
ne s'imprime (`ERR_PREVISION_OBLIGATOIRE`) : une fenêtre montre **les champs manquants à remplir**, puis
« Enregistrer et imprimer ». Au-delà de 3 : « Tu as oublié pas mal de produits ». Pas de bandeau. Un
produit où **seule la commande client** est comptée (« + 6 » prérempli, magasin vide) est demandé aussi,
une fois par jour et par appareil. Profils Pâtissier et Boulanger : sortie « Imprimer avec « ? » à la
place » (« ? à demander au manager » à son rang) ; **le manager ne l'a pas**. Vérification impossible
(réseau) : pas d'impression, « Réessayer ». La saisie des prévisions n'est pas bloquée, seule
l'impression l'est. Règles : `src/domaine/previsionsObligatoires.ts` ; lecture :
`src/lib/inventaire/lireObligatoires.ts` ; fenêtre : `src/components/FenetrePrevisionsManquantes.tsx`.

**« Fermez le garage »** (décision du propriétaire, 04/12/2026, R80) : le **manager** touche le bouton
« Garage » (barre du haut, tous ses écrans) ; les tablettes des **vendeurs** sonnent, **disent à voix
haute** « Fermez le garage, s'il vous plaît » et affichent une alerte rouge avec **un seul bouton,
« J'ai appuyé »**. Voix répétée chaque minute, extinction seule après 30 min. **Pas de capteur**
pour l'instant (conception du 03/12/2026 mise de côté). Rien n'est bloqué. Table `AlerteGarage` ;
règles et phrases : `src/domaine/garage.ts` ; voix : `direPhrase` (`src/components/alertes/sirene.ts`).

## LOI N°3 — Le jour de fermeture

```
JOURS_FERMETURE = ["mardi"]   // configurable, jamais en dur dans un composant
```

Toute date tombant un jour de fermeture est **rejetée immédiatement à la saisie**, pas à
la validation finale.

- Code : `ERR_JOUR_FERME`
- Message : « Fermé le mardi — choisissez un autre jour de retrait. »

Validation obligatoire aux **trois niveaux**, les trois :

1. **UI** — le mardi est désactivé dans le sélecteur de date
2. **Domaine** — `validerDateRetrait(date)` rejette
3. **Persistance** — contrainte en base / refus serveur

Une protection seulement côté interface ne compte pas : l'app est offline-first, les
données arrivent aussi par la synchronisation.

**Cascade à ne pas oublier :** la production se fait souvent la veille. Une commande à
retirer le mercredi matin impliquerait une production le mardi (fermé). Les délais se
comptent donc en **jours ouvrés**, jamais en heures calendaires.

Fermetures exceptionnelles : même mécanisme. La liste des jours fermés est une **donnée**,
pas une constante. Décision du propriétaire (18/10/2026) : **seul le mardi est fermé** — les
jours fériés sont ouverts, pas de congés. La liste reste disponible (vide) pour une
fermeture exceptionnelle décidée par le gérant.

## LOI N°4 — « Favoris » n'est pas une catégorie

Les 49 lignes marquées `Favoris` sont des **doublons** de produits déjà présents dans
Boulangerie, Sandwichs Froids, Individuelle, Oriental, Viennoiserie, Salés, Frigo-Boisson.
C'est une liste d'accès rapide, pas un rayon.

→ Un produit a **un** identifiant unique et un booléen `est_favori`.
→ Un favori ne doit jamais être compté deux fois dans un inventaire ni dans un total.
   Cas de test obligatoire.

## LOI N°5 — Les libellés

Les libellés affichés sont ceux du catalogue, **à la lettre**, y compris les variantes
orthographiques du gérant. Les employés reconnaissent les produits à leur nom habituel.
Les incohérences se **signalent** dans un rapport, elles ne se corrigent pas unilatéralement.
(Connu : « Bastella » dans l'Excel / « Bestella » sur l'affiche.)

## LOI N°6 — Trois régimes de prix coexistent

C'est le piège principal de ce métier : un même nom de produit peut avoir trois prix
construits différemment.

| Régime | Contexte | Construction du prix |
|---|---|---|
| **A** | Comptoir / vitrine | Prix fixe à la pièce ou au kilo (catalogue CSV) |
| **B** | Traiteur salé sur commande | Prix fixe à la pièce + minimum **bloquant** |
| **C** | Gâteaux sur commande | Prix **par personne**, « à partir de » = **plancher** |

« Les gâteaux du comptoir restent au prix connu » (affiche du gérant) : un Bavarois 6P en
vitrine = 31,00 €. Le même commandé en régime C = 4,50 €/pers minimum, prix modifiable
**vers le haut** par le pâtissier.

→ `total = nb_parts × prix_par_personne`, le prix/personne pré-rempli au plancher.
→ Un prix/personne saisi **sous** le plancher est refusé (`ERR_SOUS_PLANCHER`), sauf
  déverrouillage explicite par le gérant, tracé avec son identité.
→ Exception (décision du propriétaire, 18/10/2026, R60) : un gâteau simple commandé dans une
  taille qui existe au comptoir, **jusqu'à 8 parts** (Bavarois et ses goûts du comptoir —
  Fraisier, Matadi chocolat, Forêt noire… — 4/6/8, Crème fraîche 6/8), devient le gâteau du
  comptoir, au prix exact du tarif, **non modifiable**. **Au-dessus de 8 parts : prix par
  personne** (décision du propriétaire, 19/11/2026 — le Bavarois 10P ne remplace plus un
  gâteau commandé). Correspondance = donnée explicite
  (`src/catalogue/correspondancesComptoir.ts`), jamais déduite du nom.
→ Accès direct (R71, propriétaire 19/11/2026) : les gâteaux du comptoir ont leur **tuile** en
  tête de la famille « Gâteau » (Fraisier, Matadi chocolat, Mousse chocolat, Forêt noire,
  Bavarois framboise / fruits de la passion / mangue, croûtes). Ce sont des **raccourcis**
  (`src/catalogue/raccourcisGateaux.ts`), pas des produits : même prix, mêmes règles.
  **Individuel sous la tuile** (propriétaire, 12/12/2026) : quand le même gâteau existe **vraiment**
  en individuel au tarif (rayon « Individuelle » : Matadi chocolat — ajouté au tarif du 12/12/2026 —,
  Mousse chocolat, Forêt noire, Bavarois framboise, Bavarois fruits de la passion, Fleur caramel
  chocolat), la tuile porte un bouton « Indiv. » à son prix du tarif, à côté de « Tailles ». Pas
  d'individuel au tarif (Fraisier…) : pas de bouton. Lien = donnée (`individuelle` du raccourci), jamais déduit du nom.
→ Bûches de fin d'année (R83, propriétaire 12/12/2026) : dans le rayon « Special fin d'année »,
  **11 tuiles** passent avant les autres produits (passion exotique, framboise, beurre moka,
  beurre choco, mousse chocolat, crème fruitée, spéculos, pistache, citron, Matadi chocolat,
  3 chocolats), chacune avec l'**individuelle** (Bûchette) et les tailles 4P · 6P · 8P · 10P, au
  **prix du tarif**. Toucher une taille ajoute la bûche avec son goût déjà choisi. « Passion
  exotique », « Crème fruitée » et « 3 chocolats » ne sont pas écrits sur le tarif : ajoutés par le
  propriétaire (`goutsAjoutes`, jamais comparés au tarif par l'import). Les anciens goûts
  (Noisette, crème fraîche…) restent possibles par « Bûches 6P » puis le goût. Données :
  `GOUTS_BUCHES_EN_TETE` (`src/catalogue/goutsSurCommande.ts`), tuiles `gout` de
  `src/catalogue/raccourcisGateaux.ts`.
→ Chaque produit porte un `regime_prix` explicite. **Le régime ne se déduit jamais du nom.**
→ Goût obligatoire (R62, propriétaire 22/10/2026) : tout gâteau sur commande porte **un goût**
  (Entremet : **une recette**, Saint-Michel, Javanais… ; pièce montée : **un goût par étage**),
  sinon `ERR_GOUT_MANQUANT` avec la sortie « Au choix du pâtissier ». Qui demande quoi = donnée
  (`src/catalogue/goutsSurCommande.ts`). Oreo, Speculoos, Kinder, Raffaello, Ferrero, Nutella
  sont des **décorations** (facultatives), pas des goûts.
→ Crème fraîche (R70, propriétaire 17/11/2026) : goût **Vanille** pré-rempli ; tout autre goût
  est refusé (`ERR_GOUT_RESERVE`) sauf **code du manager**, tracé sur la ligne (nom + heure).
→ Produits ajoutés par le manager (décision du propriétaire, 30/11/2026, R77) : depuis Réglages →
  « Produits » (code gérant), le manager ajoute **sans import de tarif** un produit simple (pièce,
  régime A, **dans un rayon du comptoir** en vente — jamais traiteur ni sur commande) ou un gâteau :
  **tailles fixes seulement** (une tuile « Gâteau », rien au-dessus), **tailles fixes puis prix par
  personne** (prix exact jusqu'à 8 parts, R60) ou **prix par personne** (minimum bloquant facultatif).
  **Aucun comportement actuel n'est modifié** : il se comporte comme son équivalent. Pas de kilo, de
  régime B, de pièce montée, de fournil ; jamais en inventaire (LOI 10). Nom de 60 caractères au plus.
  Un gâteau ajouté ne demande ni goût (choix approuvé) ni forme (question 127). Lien gâteau → tailles =
  **donnée** (`GateauAjoute`, `TailleGateauAjoute`, `ProduitCatalogue.ajoutePar`), jamais le nom. Prix
  en centimes, versionnés, signés du prénom (redemandé) ; un changement vaut **dès le lendemain**.
  Retirer = archiver ; les commandes prises restent lisibles. L'import n'y touche jamais
  (`INFO_GERE_DANS_REGLAGES`). Refus : `ERR_CHAMP_OBLIGATOIRE`, `ERR_NOM_TROP_LONG`, `ERR_PRIX_INVALIDE`,
  `ERR_PRODUIT_DEJA_AU_TARIF`, `ERR_TAILLE_AJOUT_NON_STANDARD`, `ERR_TAILLE_FIXE_TROP_GRANDE`,
  `ERR_TAILLE_EN_DOUBLE`, `ERR_DERNIERE_TAILLE`, `ERR_PRODUIT_DEJA_COMMANDE`,
  `ERR_MINIMUM_AVEC_TAILLES_FIXES`, `ERR_TAILLE_AVEC_MINIMUM`. **Jamais tailles fixes et minimum
  ensemble** (essai du 30/11/2026 : le minimum rendait les tailles invendables ; question 132) : le
  minimum n'existe que pour un gâteau vendu seulement par personne. Doublon = même **nom affiché**
  dans le rayon (casse et accents ignorés, retirés compris), pas seulement la même clé. Règles :
  `src/domaine/ajoutProduit.ts` ; tuiles et correspondances : `src/catalogue/produitsAjoutes.ts`.
→ Prix de tous les produits (décision du propriétaire, 11/12/2026, R81) : depuis Réglages →
  « Produits » → **« Prix du tarif »** (code gérant), le manager **cherche** un produit du catalogue
  de commande — importé ou ajouté (R77) — et en change le prix : prix en centimes **> 0**
  (`ERR_PRIX_INVALIDE`), **signé du prénom** (`ERR_CHAMP_OBLIGATOIRE`), effet **dès le lendemain**.
  L'ancienne version est **fermée, jamais écrasée** (LOI 1). La nouvelle version **recopie** base de
  prix, TVA, minimum, minimum par symbole et maximum. **L'unité et le régime ne changent jamais** :
  produit au kilo → prix au kilo ; régime C → plancher par personne. Un changement **déjà prévu** pour
  plus tard est **remplacé** par le prix du manager, et ce sont alors **ses** minimums et sa TVA qui
  valent dès demain (**à trancher**, question 138). Le plancher du régime C vaut **par personne et
  à la pièce** (minis sur commande). Une **date de fin déjà prévue** est gardée par le changement ;
  un produit qui s'arrête ce soir ne change plus de prix (`ERR_PRODUIT_INCONNU`). **À l'import d'un
  tarif, le manager gagne** : son prix est gardé (`INFO_PRIX_MANAGER_GARDE`), le reste de l'import
  s'applique ; le produit ne suit plus **ni les prix ni les minimums** des fichiers (minimum, maximum,
  unité de prix du fichier ignorés, avertissement `AVERT_SEUIL_TARIF_IGNORE`) (**à trancher**,
  question 139 ; pour revenir au prix du fichier, on le change dans l'application). Mais un fichier
  qui **retire** le produit du tarif le retire bien : le prix du manager s'arrête à la date du
  fichier (`AVERT_PRODUIT_MANAGER_RETIRE`). **Renommer ou retirer un produit
  importé reste refusé.** Règles : `src/domaine/changementPrix.ts` ; écriture :
  `src/catalogue/produitsAjoutesBase.ts` (`changerPrixDuTarif`, `listerPrixDuTarif`),
  `src/catalogue/ecritureBase.ts` ; route : `src/app/api/catalogue/prix/route.ts`.

## LOI N°7 — Tous les minimums sont BLOQUANTS

**Décision du gérant (15/10/2026) : un minimum non atteint n'est jamais autorisé.**
Pas de supplément, pas de dérogation, pas de calcul de majoration. On oblige à atteindre
le minimum.

En dessous du minimum → **refus** de la ligne, code `ERR_QUANTITE_MIN`, avec une
**proposition corrective en un geste** :

> « Minimum 20 parts pour un Layer Cake. **Passer à 20 parts** » (bouton).

Le refus se déclenche **à la saisie de la ligne**, jamais à la validation du panier.
Une règle qui bloque doit toujours proposer la sortie : refuser sans proposer, c'est perdre
la vente ; refuser en proposant, c'est la sauver en un clic.

Les seuils restent distincts selon le produit — **ne pas les unifier « pour simplifier »** :

| Minimum | Produits |
|---|---|
| 10 pièces | mini pizza/quiche · mini wrap · mini burger · mini batbout · mini-sandwichs |
| 15 pièces | mini tartelette · mini bavarois · mini éclair/mille-feuille |
| 15 parts **par symbole** | Number Cake (« 25 » = 2 symboles = 30 parts) |
| 20 parts | Layer Cake |
| 40 parts | Pièce montée 2 étages (ex-« Gâteau de mariage », renommée le 22/10/2026) |
| 60 parts | Pièce montée 3 étages |
| max 20 sandwichs | Grand pain surprise → au-delà, **proposer un 2e pain** |

Viande des burgers (R73, décision du propriétaire 19/11/2026) : Burger, Mini-Burger et mini
burger sur commande portent **une viande** (Poulet tenders · Kefta · Viande hachée de poulet),
sinon `ERR_VIANDE_MANQUANTE` avec les viandes en boutons — pas de sortie « au choix ». **Une
viande par ligne** : 15 kefta et 15 tenders font deux lignes, jamais signalées comme doublon.
Le minimum de 10 se compte alors sur le **total des lignes** du même burger (15 + 5 = accepté).
Liste et produits = donnée (`src/catalogue/goutsSurCommande.ts`).

« Autre demande » : 8 quoi ? (propriétaire, 26/11/2026) : une ligne libre qui n'est pas un gâteau
porte **l'unité choisie par le vendeur** — Pièces · Personnes · « Autre… » (un mot à écrire) — jamais
présélectionnée, sinon `ERR_CHAMP_OBLIGATOIRE`. Un gâteau libre choisit aussi : Parts · Personnes · « Autre… ». Le bon écrit
« Plateau fruits — 8 personnes » au lieu d'un « 8 × » muet. Règle : `validerUniteLibre`
(`src/domaine/commande.ts`) ; colonne `LigneCommande.uniteLibre` (anciennes lignes : NULL, « N × »).

« Autre demande » : qui fait ce produit ? (propriétaire, 30/11/2026, R78) : juste après « C'est un
gâteau ? » (inchangée, indépendante), le vendeur coche **Boulanger · Cuisine (atelier) · Pâtissier**
(un, deux ou trois) ou **Ne sais pas** (seul) — rien de coché d'office, jamais déduit du nom ni du
gâteau ; sans réponse `ERR_CHAMP_OBLIGATOIRE` (champ `postesLibres`). Chaque poste coché reçoit la
ligne sur son bon ; « Ne sais pas » → les trois bons, « poste à confirmer ». Mention « à confirmer
par le boulanger et l'atelier » / « à confirmer : qui le fait ? ». Ligne ancienne (liste vide) :
règle d'avant (gâteau → pâtissier, sinon atelier), question reposée à la modification. Donnée :
`CHOIX_POSTE_LIBRE` / `parPosteLibre` (`src/catalogue/postesProduction.ts`) ; règles :
`validerPostesLibres` (`src/domaine/commande.ts`), `tachesLigneLibre` (`src/domaine/postes.ts`) ;
colonne `LigneCommande.postesLibres` (tableau, `tous` toujours seul).

Postes de production (R74, décision du propriétaire 19/11/2026) : en plus des bons CLIENT
et MAGASIN (**plus de bon BUREAU**), il sort **un papier par poste concerné** — PÂTISSIER, ATELIER, BOULANGER —
avec ses seules lignes, **sans prix**. Pain des burgers et du batbout farci, pâte du msemen et
du meloui (cuits), batbout : boulanger ; crêpes farcies : boulanger prévenu **au-delà de 5 sur
la commande** ; viennoiseries et minis sucrés : pâtissier. Le papier du boulanger porte son
échéance, **2 heures avant le retrait** (réglage `AVANCE_POSTE_MINUTES`). Chaque papier se
réimprime seul, en 1 ou 2 exemplaires. Qui fait quoi = donnée
(`src/catalogue/postesProduction.ts`), jamais déduite du nom ; règle : `src/domaine/postes.ts`.

Saisie (R61, décision du propriétaire 22/10/2026) : un gâteau par personne à minimum
(Layer Cake, Number Cake, pièces montées) se choisit aux **boutons de taille**, comme le
Bavarois, en partant de **son minimum, de 5 en 5** (Layer 20, 25, 30…). Raccourcis, pas une
limite : « Autre » au pavé reste libre au-dessus du minimum. Partout, un nombre déjà affiché
dans un pavé est **remplacé** par le premier chiffre tapé (jamais « 1 » + « 12 » = 112).

Tailles des gâteaux réglables (R87, décisions du propriétaire 18/12/2026) : le manager **ouvre ou ferme
une taille** d'un gâteau du tarif depuis Réglages → « Produits » → « Tailles des gâteaux » (code gérant,
R82 sur son appareil), ou en le disant à l'assistant (R84). Effet **tout de suite** au serveur ; une
tablette le prend à la prochaine ouverture du formulaire de commande. Une commande **déjà prise** dans une
taille fermée ensuite **garde sa ligne** quand on la modifie plus tard ; une ligne **ajoutée**, ou
**changée de produit ou de taille**, est jugée comme une ligne neuve ; pour une entrée à **seuil** (Crème
fraîche sous 6 parts), la ligne n'est gardée que si la **quantité est inchangée**. **Au jour de la mise en
service rien ne change** : Matadi chocolat 4P, Fraisier 4P et Crème fraîche sous 6 parts restent fermés
(R65), mêmes messages, mêmes sorties. **Réglables** : les gâteaux du comptoir qui ont leurs tailles 4 / 6 / 8
(donnée des correspondances du comptoir) et la case à seuil de la Crème fraîche. **Pas réglables** : croûtes,
tartes, entremets, bûches, tuiles sans correspondance, 10 personnes et plus, gâteaux ajoutés par le manager
(leur propre mécanisme, R77) ; ni la liste des tailles standard, ni les minimums, ni le tarif ne bougent.
Chaque changement est **signé du prénom** et **jamais écrasé** (journal `ChangementTaille`). Refus :
`ERR_TAILLE_NON_REGLABLE`, `ERR_TAILLE_DEJA_DANS_CET_ETAT`, `ERR_DERNIERE_TAILLE_OUVERTE` (on ne ferme pas la
dernière taille ouverte d'un gâteau), `ERR_CHAMP_OBLIGATOIRE` (prénom), `ERR_PRODUIT_INCONNU`. Sortie d'une
taille fermée par le manager : la taille ouverte la plus proche du même gâteau, au-dessus d'abord (**à trancher**,
`docs/QUESTIONS-GERANT.md`). Règles : `src/domaine/taillesReglables.ts` (`validerChangementTaille`) et
`src/domaine/taillesInterdites.ts` ; base : `src/catalogue/taillesBase.ts` ; route :
`src/app/api/catalogue/tailles/route.ts` ; écran : `src/components/reglages/TaillesGateaux.tsx`.

> 📌 À signaler au gérant : l'affiche « Gâteaux SIMPLES » annonce encore « Supplément pour
> les gâteaux dont le minimum n'est pas respecté ». L'application, elle, refuse. L'affiche
> gagnerait à être corrigée pour ne pas promettre au client une possibilité qui n'existe plus.

## LOI N°8 — Trois niveaux de signalement

Une application qui ne sait que bloquer fait perdre des ventes ; une qui ne sait rien dire
fait perdre de l'argent. Trois niveaux, visuellement distincts, définis une fois :

| Niveau | Code | Comportement | Exemple |
|---|---|---|---|
| **Bloquant** | `ERR_*` | La saisie est refusée | Retrait un mardi · 9 mini-burgers · 12 parts de Layer Cake · prix sous plancher |
| **Avertissement** | `AVERT_*` | Accepté, signalé, tracé | Produit scanné deux fois · date limite de consommation proche · 21 sandwichs sur un pain surprise |
| **Information** | `INFO_*` | Affiché sans friction | Produit saisonnier bientôt indisponible · tarif en vigueur affiché |

**Tout refus doit proposer la sortie.** Un blocage sans proposition corrective fait perdre la
vente ; avec un bouton « passer à 20 parts » ou « ajouter un 2e pain », elle est sauvée en un
geste. C'est la différence entre une application qu'on utilise et une qu'on contourne.

## LOI N°9 — Messages destinés à des humains

Aucun message technique visible par un employé : pas de « validation failed », pas de code
HTTP, pas de trace. Tout message est en français, dit **quoi faire** et pas seulement ce qui
ne va pas, et porte un code d'erreur typé côté code.

Format de retour de toute validation :

```js
{ ok: false, niveau: "bloquant", code: "ERR_JOUR_FERME",
  message: "Fermé le mardi — choisissez un autre jour de retrait.",
  champ: "dateRetrait", valeurProposee: "2026-10-21" }
```

## LOI N°10 — L'inventaire a ses propres produits

**Décision du propriétaire (15/10/2026).** Les produits d'inventaire (dépôt/magasin, liste
propre au comptage) et les produits du catalogue de commande (CSV comptoir + affiches sur
commande) sont **deux listes séparées**.

→ Un produit du catalogue de commande n'apparaît **jamais** dans un écran d'inventaire, et
  un produit d'inventaire n'apparaît jamais dans une commande.
→ Les deux listes vivent dans des tables distinctes ; aucun import du catalogue n'écrit dans
  la liste d'inventaire. Ne pas les « rapprocher » ni les fusionner pour simplifier.
→ Une saisie d'inventaire sur un identifiant inconnu de la liste d'inventaire est refusée.
  Cas de test obligatoire.
→ La LOI 4 (favoris) concerne le catalogue de commande. En inventaire, la règle équivalente
  est : un même produit d'inventaire n'est jamais compté deux fois.

## LOI N°11 — Règlement intérieur : règles de commande et d'inventaire

Source : `docs/REGLEMENT-INTERIEUR.md` (règlement de la direction, transmis le 15/10/2026).
Ces points ont un effet direct sur l'application :

| Point du règlement | Règle appliquée |
|---|---|
| Acompte de **minimum 50 %** pour valider toute commande | **Un acompte est obligatoire** (décision du propriétaire, 19/11/2026) : sans aucun acompte, la commande est refusée (`ERR_ACOMPTE_OBLIGATOIRE`), sortie « Mettre l'acompte à X € » ; **n'importe quel montant suffit**. Sans acompte : seulement avec le **code du gérant**, tracé sur la commande (nom + heure), vérifié au serveur. Sous 50 % du total : simple **avertissement** (`AVERT_ACOMPTE_INSUFFISANT`, décision du 18/10/2026). Acompte supérieur au total : bloquant |
| Commande pour **le jour même** ou **le lendemain** | **Acceptée** (décisions du propriétaire, 15/10 et 18/10/2026) — simple information « prévenez l'atelier », sans blocage ni code. Aucun délai minimum par défaut, y compris gâteau de mariage / pièce montée ; le délai des gâteaux à étages est un **réglage** du gérant (défaut 0 jour) |
| Retrait pendant les **heures d'ouverture du magasin** (remplace la règle « pâtisserie 9h / 12h », décision du 18/10/2026) | Pour **tous** les produits : heure de retrait hors ouverture refusée (`ERR_HEURE_HORS_OUVERTURE`), sortie vers l'heure d'ouverture ou de fermeture la plus proche. Défaut **6h00 – 20h00**, horaires = **donnée**, réglables par le gérant **jour par jour** et **par date exceptionnelle**. Heure de retrait **obligatoire** (`ERR_CHAMP_OBLIGATOIRE`, décision du propriétaire 22/10/2026) |
| Tailles de gâteau « bizarres » (Bavarois 3P, 7P…) : généralement pas possibles | Nombre de parts d'un gâteau simple sur commande limité aux **tailles standard** (liste = donnée réglable, par défaut 4, 6, 8, 10, 15, 20, 25, 30 — confirmé par le propriétaire). Une autre taille est **refusée** avec la sortie en un geste vers la taille standard la plus proche en dessous et au-dessus (« Passer à 6 » / « Passer à 8 ») ; exception possible par le code gérant, tracée (décision du 15/10/2026) |
| Commande inhabituelle (ingrédients, moules spéciaux…) : demander d'abord au responsable | Avertissement avec sortie « Appeler le responsable / passer par WhatsApp » |
| Toujours indiquer nom, numéro, date et heure de prise de commande | Nom et téléphone obligatoires ; date/heure de prise enregistrées automatiquement. **Commande WhatsApp** (décision du propriétaire, 19/11/2026) : le nom se met d'office à « WhatsApp » (modifiable) et le **numéro n'est pas exigé** — il est déjà dans WhatsApp |
| Inventaire à **20h00, jamais avant** | Avertissement si un inventaire est commencé avant l'heure de fermeture du jour (heures d'ouverture, donnée) |
| Comptage : « Pas sorti » (décision du propriétaire, 29/11/2026) | Au comptage du soir, un produit sans rien en rayon a **deux cas** : « Plus rien · 0 » (il y en avait, tout est parti) ou « **Pas sorti** » (pas fait / pas mis en rayon ce jour-là). « Pas sorti » compte comme compté, le reste vaut 0, **ce n'est pas une rupture** ; un comptage avec du reste l'annule. Donnée `Inventaire.pasSorti` (contrainte en base : reste = 0). « Pas sortis comme la dernière fois » ne marque **que** les produits pas encore comptés. Explication courte (elle annonce aussi « Produit absent de la liste ») montrée une fois par appareil, puis par le « ? ». Règle : `pasSortiRetenu` (`src/domaine/inventaire.ts`) |
| Comptage : produit absent de la liste (décision du propriétaire, 29/11/2026) | Le vendeur écrit le nom (et pièce / kg, jamais déduit du nom) : le produit entre dans la liste d'**inventaire** (LOI 10), compté le soir même, marqué « **à ranger** » en fin de liste. Nom déjà dans la liste (casse et accents ignorés) → refus `ERR_PRODUIT_DEJA_DANS_LISTE`, sortie « Chercher ce produit ». Le manager reçoit la notification « Nouveau produit à ranger », qui ouvre `/inventaire/a-ranger` : il choisit le rayon (parmi ceux qui existent), corrige le nom, ou retire le produit. Règle : `validerNomProduitHorsListe` |
| Comptage : produits à compter en dernier (décision du propriétaire, 29/11/2026) | Les tartelettes (fruits, fraise, framboise) se comptent **à la fin, quand les restes sont mis dans les plateaux** : seules celles qui restent vraiment (l'application ne demande pas le code couleur). Donnée `Produit.aLaFin`, jamais déduite du nom. L'écran le rappelle par une fenêtre au début du comptage (une fois par jour et par appareil) et par un bandeau sur la page où se trouvent ces produits ; simple information, rien n'est bloqué |
| Photo du client reçue dans la commande (décision du propriétaire, 29/11/2026) — **EN PAUSE** (même jour, après essai) | **Désactivée pour l'instant** : `PHOTOS_CLIENT_ACTIVES = false` (`src/domaine/photosClient.ts`) — plus de bouton, plus de dépôt, tout lien répond « plus valable ». Ne pas la réactiver sans le propriétaire. Fonctionnement prévu : La tablette ouvre un **dépôt** : **QR code** au comptoir (30 min) ou **lien à envoyer** (48 h). Le client y dépose sa photo depuis son téléphone, sans compte ; elle arrive dans la commande (formulaire et fiche), à ouvrir en grand pour l'impression. Au plus 6 photos par dépôt (`ERR_TROP_DE_PHOTOS`) ; lien refermé : `ERR_LIEN_PHOTO_EXPIRE`. Page et route publiques, protégées par le **jeton** de l'adresse (seule son empreinte est en base) ; elles ne montrent rien de la commande. **Effacées une semaine après le retrait** (lignes et fichiers), au ménage de l'écran des commandes. Règles : `src/domaine/photosClient.ts` |
| Vérifier devant le client que tous les produits sont remis | Liste à cocher au moment de la remise de la commande |
| Commandes déjà parties : le manager les coche (décision du propriétaire, 29/11/2026) | Sur le profil **Manager**, chaque commande dont le bon est imprimé porte une **case à cocher** dans la liste ; un bouton en bas (« Marquer N retirées ») les passe « retirées » d'un geste, **sans décompte** — l'historique écrit « Cochée par le manager depuis la liste, sans décompte ». Le vendeur, lui, passe toujours par la fiche et son décompte. Bon jamais imprimé : pas de case (**à trancher**, `docs/QUESTIONS-GERANT.md`). Règle : `validerRemiseParManager` (`src/domaine/coherence.ts`) |
| Qui prend la commande (décision du propriétaire, 14/11/2026) | Le prénom du vendeur se **choisit ou s'écrit à chaque commande**, juste au-dessus de « Valider » (création et modification). **Jamais présélectionné, jamais retenu** d'une commande à l'autre : la tablette est partagée. Sans prénom, la validation est refusée (`ERR_CHAMP_OBLIGATOIRE`, « Touchez votre prénom… »). Les prénoms de ceux qui ont pris une commande **le jour même** restent proposés toute la journée (un toucher), puis la liste repart vide le lendemain |
| Commande reçue par WhatsApp à payer d'avance (propriétaire, 21/11/2026, R75) | **Brouillon** sur l'écran Manager : mêmes contrôles qu'une commande, total calculé par le serveur, message FR/EN avec le total à virer. Délai de paiement **5 min** (retrait le jour même) ou **1 h** ; passé le délai il reste dans « Expirés » (jamais effacé) et le manager est prévenu 5 min après. Un brouillon ne compte pour rien (fournil, prévisions, bon). « Paiement reçu » → vraie commande, acompte = total, revérification du total (refus s'il a changé). Compte : `PAIEMENT_BENEFICIAIRE` / `PAIEMENT_IBAN` dans l'environnement du serveur, jamais dans le dépôt. Code : `src/domaine/brouillons.ts` |
| Annuler une commande (décision du propriétaire, 11/11/2026) | Réservé au **gérant** : code gérant **ressaisi à chaque annulation** (un accès gérant déjà ouvert sur la tablette ne suffit pas), vérifié à l'écran **et** au serveur (`ERR_DROIT_INSUFFISANT` sans code, `ERR_CODE_INCORRECT` si faux), **motif obligatoire**. Rien n'est effacé : la commande passe au statut « annulée », tracée dans l'historique avec le nom du gérant. Acompte déjà reçu et bon déjà imprimé : simples avertissements (sort de l'acompte **à trancher**, voir `docs/QUESTIONS-GERANT.md`) |
| Appareil manager : l'iPhone ou le Mac du manager n'a plus à retaper le code (décision du propriétaire, 11/12/2026, R82) | Le code gérant est saisi **une fois**, en choisissant le profil Manager, puis la question « Cet appareil est-il **votre** iPhone ou **votre** Mac ? » : **« Non, une tablette du magasin » par défaut** (comportement d'avant : accès gérant de 30 min), « Oui, c'est le mien » demande un **prénom**, retenu sur l'appareil. Le serveur reconnaît alors l'appareil (cookie `pp_manager`) : **30 jours sans usage, aucun maximum tant qu'il sert**. **Quitter le profil Manager le referme** ; **changer le code gérant déconnecte tous les appareils manager** ; retirer l'installation de la tablette l'efface aussi. Sur un appareil reconnu, la fenêtre de code ne s'ouvre plus ; les accords gérant sont signés « <prénom> - appareil manager » ; le prénom est **présélectionné (modifiable)** pour l'auteur d'un brouillon, « Paiement reçu » et l'écran Produits. Appareil plus reconnu : fenêtre « Cet appareil n'est plus reconnu comme manager. Saisissez le code pour continuer. ». **Annulation d'une commande : code ressaisi à chaque fois, même sur cet appareil** (**à trancher**, `docs/QUESTIONS-GERANT.md`). **Tablettes des vendeurs : rien ne change** (« jamais présélectionné » du 14/11/2026 y reste entière). Règles : `src/lib/auth/garde.ts` (`sourceAccesGerant`), `src/lib/appareilManager.ts` ; composant `src/components/AppareilManager.tsx` ; route `src/app/api/gestion/route.ts` |
| Assistant du manager : brouillons de commande (décision du propriétaire, 11/12/2026, R84 ; construit le 12/12/2026) | Écran « Assistant » (sous « Plus », après « Brouillons »), **réservé au profil Manager sur un appareil manager reconnu** (cookie `pp_manager`, R82 ; l'accès gérant de 30 min ne suffit pas, `ERR_ASSISTANT_RESERVE_MANAGER`). Le manager colle une discussion (**20 000 caractères**, **4 captures**) ; fiche **Brouillon / Question / « Je ne sais pas faire »** (`INFO_ASSISTANT_HORS_PORTEE`) ; « Ouvrir le brouillon » ouvre `/brouillons/nouveau` prérempli. **L'IA n'écrit rien** : rien n'est enregistré sans le toucher du manager, la fiche est dessinée à partir de données validées ; seuls le libellé des boutons et le texte d'une carte Question peuvent citer de courtes phrases bornées de l'IA, montrées comme des données ; le formulaire et le serveur revérifient tout. **Prix lus au tarif, jamais par l'IA** ; un texte collé est une donnée, jamais une instruction. Au stade de la fiche, seuls les refus qui portent sur ce qui est **déjà rempli** sont montrés (produit inconnu, jour fermé, heures d'ouverture, délai, minimums, tailles, goût / viande, un gâteau par ligne, prix du comptoir) ; le reste est « à compléter », sans refus. **Jamais de correspondance approximative silencieuse** : une variante d'un produit du tarif → toujours deux boutons. Champs **jamais déduits** (qui le fait, gâteau oui/non, unité d'une ligne libre, prix dicté) : « proposé — à confirmer », repris dans le formulaire **seulement après « Confirmer »**. Date floue écrite en toutes lettres. L'assistant trouve les tuiles de gâteaux (Matadi chocolat, Fraisier, bûches…) comme une donnée (`RACCOURCIS_GATEAUX`) ; « 4p », « 6 p », « 10 pers. » veulent dire ce nombre de personnes ; « individuel » désigne le produit du rayon « Individuelle » ; un gâteau vendu par personne s'écrit « 10 personnes » sur la fiche comme sur le bon ; forme **carré par défaut dès 4 parts** (propriétaire, 12/12/2026), modifiable dans le formulaire. Durée d'une demande : **plus aucun nouvel échange avec l'IA après 90 s** (`DELAI_TOTAL_ASSISTANT_MS`) — un échange déjà commencé peut finir ; l'écran abandonne après 100 s —, puis `ERR_ASSISTANT_INDISPONIBLE`. Limites (réglages nommés, `src/domaine/assistant.ts`) : **6 tours** d'outils, **60 demandes par appareil et par jour** (jour de Bruxelles ; une demande ratée compte ; ligne réservée avant l'appel à l'IA, `ERR_ASSISTANT_PLAFOND`), conservation **6 mois** ; texte ou captures en trop : `ERR_ASSISTANT_DEMANDE_TROP_LONGUE`. Table `DemandeAssistant` : date, identifiant de l'appareil, fournisseur, modèle, unités consommées, nombre de tours, genre, résumé **sans donnée client**, libellés des lignes libres, résultat, champs corrigés ; **jamais** nom, téléphone, texte, images, écriture ni remarques (ni dans le journal). IA en panne ou qui répond mal : `ERR_ASSISTANT_INDISPONIBLE`, sortie « Ouvrir le formulaire ». **Sans clé : entrée masquée.** Fournisseur interchangeable (`ASSISTANT_FOURNISSEUR`, `ASSISTANT_MODELE`) ; clé `ANTHROPIC_API_KEY` dans l'environnement du serveur, jamais dans le dépôt. **Champs touchables sur la fiche** (12/12/2026) : nom, téléphone, jour, heure et quantité de chaque ligne se remplissent ou se changent **directement sur la fiche**, avec les **mêmes contrôles que le formulaire** (jours fermés grisés, heures d'ouverture, pavé) ; la fiche est alors **revérifiée par l'application sans appeler l'IA** et **sans compter une demande** (POST `{ controle: true, proposition, demandePrecedente }`, `controlerDemande`, rien d'enregistré) ; les prix ne se saisissent jamais sur la fiche. **Tablettes des vendeurs : rien ne change.** **Étape 4 (18/12/2026)** : l'assistant propose aussi une **fiche de réglage** — nouveau produit, changement de prix, action sur un produit **ajouté** par le manager (renommer, retirer, remettre), ouvrir / fermer une taille (R87, voir LOI 7). « Ouvrir » amène dans Réglages → « Produits », sur la bonne fenêtre **préremplie** ; rien n'est enregistré sans le toucher du manager et son prénom. **Un prix dicté est « proposé — à confirmer »** : dans « Changer le prix », le bouton d'enregistrement reste inactif tant que le manager n'a pas touché « Confirmer ce prix » ou retapé le prix ; l'IA ne calcule ni n'invente jamais un prix. Un produit **importé** du tarif ne se renomme ni ne se retire par l'assistant, une taille non réglable non plus (« Je ne sais pas faire ») ; « enlève / plus de / on ne fait plus le X en N personnes » = **fermer une taille**, jamais retirer un produit. **Un seul réglage par demande** ; un texte venant de l'IA sur une fiche (nom dicté) fait 60 caractères au plus et est montré comme une donnée. Lecture des produits ajoutés ou des tailles en panne : réglages refusés, brouillons de commande inchangés. **Suggestion d'ajout** : après un brouillon, pour chaque ligne libre dont le nom n'existe pas au tarif, carte « Ce produit n'est pas dans la liste » — « L'ajouter aux produits » / « Non merci » (3 cartes au plus), **calculée par l'application, pas par l'IA** ; le brouillon n'est pas modifié ; un prix n'est repris que si la ligne est à la pièce ; un gâteau s'ouvre en « par personne » (**à trancher**, `docs/QUESTIONS-GERANT.md`). Réglages : `src/domaine/assistantReglages.ts`, `src/assistant/outils.ts`, `src/components/assistant/FicheReglageVue.tsx`, `CarteSuggestionAjout.tsx`, `preremplissageReglage.ts`. **Pas encore construit** : rapport (§8.2). Règles : `src/domaine/assistant.ts` ; harnais : `src/assistant/` ; serveur : `src/lib/serveur/assistant.ts` ; route : `src/app/api/assistant/route.ts` ; écrans : `src/components/assistant/` |

Les autres points (tenue, hygiène, pauses, respect…) ne sont pas des règles de saisie : ils
sont **rappelés aux vendeurs** de façon légère (voir « Rappels équipe »), jamais en bloquant.

**Rappels équipe.** Pendant un chargement qui existe déjà, après une commande validée ou un
inventaire terminé, l'application peut afficher un rappel court et sympathique tiré du
règlement. Contraintes : **aucun temps d'attente ajouté** (pas de chargement créé pour
afficher un rappel, textes embarqués dans l'app, fermeture d'un geste), ton bienveillant,
jamais de reproche ni d'allusion à des manquements, jamais visible du client.

## Architecture imposée

- Toutes les règles vivent dans `src/domaine/` : **fonctions pures**, zéro dépendance UI,
  zéro accès base. Une règle = une fonction nommée + un test qui la prouve.
- Les prix se lisent **uniquement** via l'API du module catalogue :
  `getPrix(produitId, date)` · `getProduit(produitId)` · `listerParCategorie(date)`
- Offline-first : écriture locale d'abord, synchronisation ensuite. Les validations du
  domaine sont **rejouées côté serveur** à la synchro.

Trois invariants vérifiables mécaniquement (à mettre en pré-commit) :

1. Aucun littéral de prix hors du module catalogue
2. Aucun `mardi`, `getDay()`, `day === 2` hors de `src/domaine/`
3. Aucune arithmétique sur un montant en dehors des helpers « centimes »

## Règle d'ergonomie — toute réponse à un geste apparaît là où l'on regarde

Un toucher qui ne produit rien **de visible** est un bug bloquant : l'employé, debout et pressé,
le répète, s'énerve, ou contourne l'application. Fenêtre de code gérant, refus, confirmation,
avertissement : s'affichent **par-dessus la page, au premier plan** (ou à côté du bouton touché),
jamais dans un bloc posé en haut de page alors que le bouton est en bas. À vérifier sur écran
étroit (téléphone) **et** large (tablette) pour tout nouveau message ou fenêtre.

## Règle de doute

Si une règle est ambiguë, incomplète ou contradictoire : **ne pas deviner**. Implémenter le
comportement le plus sûr (celui qui refuse plutôt que celui qui accepte à tort), le marquer
`// HYPOTHÈSE À VALIDER : …` et l'ajouter à `docs/QUESTIONS-GERANT.md`.

Une mauvaise quantité en inventaire ou un mauvais prix sur une commande coûte de l'argent
réel au commerce. Dans le doute : bloquer et demander.

## Périmètres — qui a le droit d'écrire quoi

**Métier**

| Domaine | Agent propriétaire | Les autres |
|---|---|---|
| Catalogue, prix, versions de tarif | `catalogue-prix` | lecture via API |
| Règles, validations, calculs, seuils | `regles-metier` | appel de fonctions |
| Écrans de comptage | `inventaire-scan` | — |
| Écrans de commande | `commandes-traiteur` | — |

**Transverse**

| Domaine | Agent propriétaire | Les autres |
|---|---|---|
| Contrat d'erreur, messages, journalisation | `gestion-erreurs` | utilisent le type `Resultat` |
| Authentification, rôles, routes protégées, RGPD | `securite` | — |
| Jetons de design, composants, états visuels | `design-ux` | consommation |
| Gabarits imprimés | `impression` | — |

**Technique**

| Domaine | Agent propriétaire | Les autres |
|---|---|---|
| Schéma Prisma, migrations, contraintes, index | `base-donnees` | — |
| Stockage local, file de synchronisation | `data-offline` | — |
| Vitesse perçue, requêtes, poids | `performance` | — |
| Structure du code, invariants, duplication | `architecture` | — |
| Mise en service, sauvegardes, retour arrière | `deploiement` | — |

**Contrôle** — lecture seule, ne corrigent rien

| Domaine | Agent propriétaire |
|---|---|
| Vérification métier à la main | `qa-metier` |
| Suite de tests, non-régression | `tests` |
| Documents pour le gérant et les employés | `documentation-gerant` |

Deux frontières à ne jamais franchir, parce qu'elles produisent toujours des conflits :
`base-donnees` tient le **serveur**, `data-offline` tient le **navigateur** ·
`regles-metier` décide **quand** ça échoue, `gestion-erreurs` décide **comment**.

Si votre tâche vous amène à modifier quelque chose appartenant à un autre agent :
**ne le faites pas**. Signalez-le en fin de rapport, section « Dépendances », en nommant
l'agent concerné et le besoin précis.
