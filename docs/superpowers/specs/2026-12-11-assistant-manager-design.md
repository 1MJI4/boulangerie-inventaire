# Assistant du manager (IA) et appareil manager sans code — conception

Date : 11/12/2026 · Demandé par le propriétaire · Statut : **à approuver**

## 1. Intention

Le manager reçoit des commandes par WhatsApp et fait vivre le catalogue (nouveaux produits,
prix). Aujourd'hui il retape tout à la main, et son appareil lui redemande le code gérant
toutes les 30 minutes alors que c'est son appareil personnel.

Il veut **parler à l'application comme à un vendeur qui la connaît** : coller une discussion,
écrire « sur le ticket pas "parts" mais "personnes" », « crée des grand cougnou chocolat à
4,5 € », et obtenir la bonne commande ou le bon produit, prêt à confirmer. Puis recevoir un
**rapport** de ce qui lui a été demandé et de ce qui pourrait être amélioré.

## 2. Ce qui est décidé par le propriétaire (11/12/2026)

1. Sur un appareil connecté en **Manager**, le code gérant n'est **plus redemandé**.
2. Le manager utilise **un iPhone ou un Mac**, jamais une tablette du magasin.
3. L'IA n'existe **que côté Manager**. Les vendeurs ne la voient pas.
4. L'IA prépare des **brouillons** de commande (R75) à partir d'une discussion collée et/ou de
   consignes écrites. Elle comprend les champs de l'application (titre d'une ligne libre,
   « personnes » / « individuel » au lieu de « parts », goût, écriture, notes…).
5. Elle **propose d'ajouter au catalogue** un produit demandé qui n'y est pas.
6. Elle sait **créer un produit** et **modifier un prix** sur consigne
   (« créer des grand cougnou chocolat au prix de 4,5 € »).
7. Le changement de prix vaut pour **tous les produits**, y compris les 351 du tarif importé.
8. Après plusieurs demandes, elle produit un **rapport** : demandes reçues, améliorations possibles.

## 3. Buts, non-buts, anti-buts

**Buts**
- Zéro saisie de code sur l'appareil du manager (sauf annulation, voir §5.4).
- Une discussion WhatsApp collée devient un brouillon relu et validé en moins d'une minute.
- Créer un produit ou changer un prix en une phrase + un toucher de confirmation.
- Un rapport lisible par un non-informaticien.

**Non-buts** (pas dans ce chantier)
- WhatsApp branché directement (API Meta).
- L'IA côté vendeur, pâtissier, atelier.
- Réglages par l'IA (horaires, jours fermés, tailles standard) : second temps, même principe.
- Analyse de l'usage des vendeurs (« l'application apprend seule ») : chantier séparé, plus tard.
  Le rapport de ce chantier ne porte que sur les demandes faites à l'assistant.
- Dictée vocale.

**Anti-buts** (ce serait un échec même si ça « marche »)
- Un prix, un produit ou une commande enregistré **sans toucher de confirmation**.
- Un prix **inventé** par l'IA. Elle applique un prix dicté ou lu au catalogue, rien d'autre.
- Un blocage contourné (mardi, minimums, horaires, tailles, goût, acompte).
- Une donnée client (nom, téléphone, texte de la discussion) dans un journal ou dans le rapport.
- Un accès manager ouvert sur une tablette du comptoir sans que personne l'ait voulu.

## 4. Approches envisagées

| Approche | Idée | Verdict |
|---|---|---|
| A. Coller → formulaire prérempli | Un seul passage : l'IA lit, remplit le brouillon, le manager corrige au formulaire | Simple, mais ne couvre ni les consignes (« pas parts mais personnes ») ni produits/prix |
| **B. Assistant à consignes, avec fiches de confirmation** | Une case : discussion et/ou consignes ; l'IA répond par des **fiches** (brouillon, nouveau produit, nouveau prix) à confirmer ; corrections par phrase ou au formulaire | **Retenue** : c'est ce que le propriétaire a décrit |
| C. WhatsApp branché | Les messages arrivent seuls | Écartée : compte Business validé par Meta, coût par message, hors besoin |

Principe de construction de B, qui tient tous les anti-buts : **l'IA n'a aucun droit d'écriture.**
Elle ne dispose que d'outils de **lecture** (chercher au catalogue) et d'outils de
**proposition** (données structurées). Le serveur valide chaque proposition avec les fonctions
du domaine existantes ; l'écran affiche une fiche construite **à partir des données validées**
(jamais du texte libre de l'IA) ; le toucher « Confirmer » appelle les **mêmes routes que les
écrans** (`POST /api/brouillons`, `POST`/`PATCH /api/catalogue/produits`). Corollaire :
**l'assistant ne fait rien que l'écran ne sache faire à la main** — le seul chemin qui n'existe
pas encore (prix d'un produit importé, §6) est d'abord construit pour l'écran.

## 5. Partie 1 — Appareil manager (sans code)

### 5.1 Aujourd'hui
- Le profil « Manager » est retenu **dans le navigateur** pour toujours
  (`src/components/ProfilAppareil.tsx`, clé `boulangerie:profil-appareil`).
- Le serveur, lui, n'ouvre l'accès gérant que **30 min d'inactivité / 8 h au plus**
  (`DUREES.gerant`, `src/lib/auth/session.ts`). D'où les demandes de code à répétition.

### 5.2 Ce qui change
- Nouveau type de jeton **`manager`** (cookie signé, comme `tablette` et `gerant`), émis par
  `POST /api/gestion` quand le code est saisi **en choisissant le profil Manager** et que le
  manager répond **Oui** à la question posée juste après le code :
  « Cet appareil est-il **votre** iPhone ou **votre** Mac ? »
  **Oui** → appareil manager retenu. **Non** (réponse par défaut) → accès gérant de 30 min comme
  aujourd'hui, rien n'est retenu : une tablette du comptoir ne devient jamais appareil manager
  par simple habitude. `POST /api/gestion` reçoit pour cela un paramètre nouveau ; les autres
  appelants (`AccesGerant`) ne changent pas.
- Un jeton `manager` valide vaut un accès gérant **partout où il est vérifié** : `exigerRole`,
  mais aussi `gerantActif` appelé directement par la route des commandes, et le prolongement du
  cookie dans `src/proxy.ts` (qui ne prolonge aujourd'hui que le cookie gérant).
- Validité : lié à l'appareil (`jeton.appareil === tablette.appareil`). La clé de signature
  dérive déjà du code (`cleDeSignature`, `session.ts`) : changer `CODE_GESTION` déconnecte donc
  tous les appareils manager sans mécanisme de plus. Inactivité : **30 jours** (réglage), pas de
  durée maximale.
- **Quitter le profil Manager** (choisir un autre profil) efface le cookie côté serveur.
  Y revenir redemande le code.
- Si le serveur ne reconnaît plus l'appareil (expiré, code changé) alors que l'écran se croit
  Manager : fenêtre au premier plan « Cet appareil n'est plus reconnu comme manager — saisissez
  le code », jamais un refus muet.
- Les fenêtres de code (`AccesGerant`, réglages, photos, notifications, formulaire de commande)
  ne s'affichent plus sur un appareil manager : l'action passe directement.
- **Tablettes des vendeurs : rien ne change.**

### 5.3 Signature
Les actions tracées (« nom + heure ») gardent un nom. Sur l'appareil manager, le **prénom du
manager est saisi une fois** à l'activation du profil, retenu sur l'appareil, affiché sur chaque
fiche (« Signé : Karim ») et modifiable d'un toucher. L'historique ajoute « depuis l'appareil
manager ». Ce prénom sert **partout où l'appareil manager signe** : prix et produits, accords
gérant (ligne libre, prix sous plancher, sans acompte, goût réservé, taille hors standard),
auteur d'un brouillon et « Paiement reçu ». La règle « jamais présélectionné » du 14/11/2026
vise la tablette partagée des vendeurs et **y reste entière**. *(Choix de conception — §11.)*

### 5.4 Ce qui ne change pas
- **Annulation d'une commande** : code ressaisi à chaque fois (décision du 11/11/2026), y compris
  sur l'appareil manager. Question posée au gérant (§11).
- Pas de blocage « par type d'appareil » : un iPad se présente comme un Mac, le contrôle serait
  illusoire. La protection est le code + le jeton.

## 6. Partie 2 — Changer le prix de tous les produits (nouvelle règle, R81)

Préalable à l'assistant (corollaire du §4 : l'écran doit savoir le faire).

- Réglages → Produits : recherche d'un produit du catalogue de commande (importé ou ajouté) →
  « Changer le prix ».
- Règle (domaine, `src/domaine/`, fonction pure + test) : nouveau prix en **centimes entiers > 0**
  (`ERR_PRIX_INVALIDE`), signé (`ERR_CHAMP_OBLIGATOIRE`), **effet le lendemain**
  (comme R77), l'ancienne version est fermée la veille, jamais écrasée (LOI 1).
- **Existant à renverser** : aujourd'hui `PATCH /api/catalogue/produits` action `prix` refuse un
  produit importé (`ERR_DROIT_INSUFFISANT`, `src/catalogue/produitsAjoutesBase.ts`, verrouillé
  par des tests). R81 ouvre ce chemin ; renommer / retirer un produit importé reste refusé.
- La nouvelle version **recopie** de la version en cours : `basePrix`, TVA, `minimum`,
  `minimumParSymbole`, `maximum`. Seul le prix change. **À construire** : l'écriture actuelle
  (`insererVersion`, `src/catalogue/serveur.ts`) ne recopie que `basePrix` et `minimum` et met la
  TVA à NULL — sans effet sur les produits ajoutés, faux pour les importés (Number Cake, pain
  surprise). Test obligatoire. Unité et régime ne changent jamais par ce chemin (produit au
  kilo : c'est le prix **au kilo** qui change).
- Régime C : le prix changé est le **plancher par personne**. Régime B : le prix à la pièce.
- Un changement déjà programmé pour demain est **remplacé** par le nouveau (une seule version
  future par produit), avec information « remplace le prix prévu de X € ».
- Trace : `PrixProduit.creePar` = prénom, `source` = la constante existante
  `SOURCE_PRIX_REGLAGES`, `versionCode` NULL (comme les produits ajoutés).
- **Import d'un tarif** (`scripts/importer-catalogue.mjs`, `src/catalogue/ecritureBase.ts`) :
  aujourd'hui, une version de prix en base absente des fichiers fait **refuser l'import en
  entier** (`ERR_VERSION_INCONNUE_EN_BASE`, `ERR_PERIODE_DIFFERENTE`). Sans changement, le premier
  prix modifié par le manager bloquerait tous les imports suivants. L'import doit donc apprendre
  à reconnaître une version posée depuis les réglages.
  **Décision du propriétaire (11/12/2026) : le manager gagne.** L'import garde le prix posé par
  le manager, n'est plus refusé pour cela, et affiche la liste « prix du manager gardés »
  (`INFO_PRIX_MANAGER_GARDE`, produit par produit, avec le prix du fichier ignoré). Pour revenir
  au prix du fichier, on le change dans l'application. Le reste de l'import (autres produits)
  s'applique normalement. Test obligatoire : un import après un prix manager passe, et le prix
  du manager est intact.
- Gâteaux du comptoir (R60) et raccourcis (R71) suivent tout seuls : ils lisent le catalogue.

## 7. Partie 3 — L'assistant

### 7.1 Écran (profil Manager seulement)
Entrée « Assistant » dans la barre du manager. iPhone (étroit) et Mac (large).

```
┌ Assistant ────────────────────────────────────────────┐
│ [ Collez la discussion, écrivez une consigne…       ] │
│ [ + Capture d'écran ]                    [ Envoyer ]  │
├───────────────────────────────────────────────────────┤
│ Brouillon — à confirmer                               │
│  Mme Dupont · retrait sam. 12/12 à 10h00              │
│  Autre demande (gâteau) :                             │
│   Matadi chocolat avec crème fraîche intérieur        │
│   12 personnes                                        │
│  À compléter : prix · qui le fait                     │
│  [ Ouvrir le brouillon ]  [ Corriger par une phrase ] │
│                                                       │
│ Ce produit n'est pas dans la liste.                   │
│  [ L'ajouter aux produits ]  [ Non merci ]            │
└───────────────────────────────────────────────────────┘
```

- **Entrée** : texte (20 000 caractères au plus) et jusqu'à 4 images (captures WhatsApp).
- **Sorties possibles**, chacune une fiche :
  1. **Brouillon de commande** → « Ouvrir le brouillon » ouvre `/brouillons/nouveau` prérempli ;
     le manager complète, choisit son prénom, valide. Les contrôles sont ceux de
     `POST /api/commandes` en simulation (déjà le cas des brouillons).
  2. **Nouveau produit** (types de R77 : simple, gâteau à tailles fixes, tailles puis par
     personne, par personne) → fiche avec nom, prix, rayon ; « Créer le produit ».
  3. **Nouveau prix** (§6) → fiche « Croissant : 1,30 € → 1,40 € dès demain » ; « Changer le prix ».
  4. **Renommer / retirer / remettre / taille** d'un produit ajouté (actions existantes).
  5. **Question** : il manque une information (« Dans quel rayon ? » avec les rayons en boutons).
  6. **Je ne sais pas faire** (`INFO_ASSISTANT_HORS_PORTEE`) : dit clairement quoi, propose le
     chemin manuel s'il existe, et l'enregistre pour le rapport.
- **Ce qui est vérifié à quel moment.** Une fiche de brouillon peut être incomplète (« à
  compléter : prix · qui le fait »), donc elle ne passe pas la simulation complète. Au stade de
  la fiche, le serveur rejoue les règles **qui ne dépendent que de ce qui est rempli** : produit
  existant au catalogue, jour fermé, heures d'ouverture, minimums et tailles par ligne, goût /
  viande. La simulation complète (client, acompte, prix libre, postes, total) a lieu comme
  aujourd'hui à la validation du formulaire de brouillon.
- **Où vit la proposition.** Entre la fiche et l'enregistrement, elle reste **dans le navigateur
  du manager** (mémoire de session), jamais en base. La ligne `DemandeAssistant` (§8.1) ne garde
  que le résumé sans donnée client ; l'« issue » et les « champs corrigés » sont calculés par
  l'écran au moment de l'enregistrement et envoyés avec l'identifiant de la demande.
- Plusieurs fiches dans une réponse (une discussion = un brouillon + une suggestion de produit).
- « Corriger par une phrase » renvoie la consigne avec la proposition précédente ; la fiche est
  **remplacée**, pas empilée.
- Sans réseau ou service indisponible : `ERR_ASSISTANT_INDISPONIBLE`, « L'assistant ne répond
  pas. Utilisez le formulaire habituel », bouton vers `/brouillons/nouveau`. Aucun nouveau
  chargement imposé ailleurs.

### 7.2 Ce que l'IA sait (contexte fourni par le serveur à chaque demande)
- La date et l'heure de Bruxelles, les jours fermés, les heures d'ouverture (données).
- Le **schéma des champs** d'une commande et d'une ligne (catalogue et « Autre demande » :
  libellé, gâteau oui/non, unité Parts · Personnes · Pièces · Autre…, postes, goût, décoration,
  écriture, note), décrit une fois dans `src/assistant/` à partir des types du domaine.
- Un **outil de recherche au catalogue** (nom → produits, clé, rayon, régime, unité, prix en
  vigueur lu par `getPrix`). Aucun prix n'est écrit dans les consignes de l'IA (LOI 1).
- Les rayons du comptoir autorisés pour un ajout, les tailles standard, les goûts et viandes
  (données existantes).

### 7.3 Règles de traduction
- **Produit du catalogue reconnu** → ligne catalogue, libellé du catalogue à la lettre (LOI 5).
  Jamais de correspondance « à peu près » silencieuse : en cas de doute entre plusieurs produits,
  fiche Question avec les candidats en boutons.
- **Produit non reconnu** → ligne « Autre demande » ; le **titre est celui dicté** par le manager,
  tel quel.
- **Produit du tarif avec une variante** (« Matadi chocolat avec crème fraîche intérieur ») —
  décision du propriétaire (11/12/2026) : l'assistant **propose toujours les deux**, en boutons,
  et ne choisit jamais seul :
  1. « Matadi chocolat (tarif) + note : crème fraîche intérieur » → prix et règles du tarif ;
  2. « Autre demande : Matadi chocolat avec crème fraîche intérieur » → titre complet sur le
     ticket, prix fixé par le manager (les règles du produit du tarif ne s'appliquent plus).
  La maquette du §7.1 montre le cas où le manager a choisi 2.
- **Champs jamais déduits** par l'application (unité d'une ligne libre, « C'est un gâteau ? »,
  « Qui fait ce produit ? », rayon, régime) : l'IA peut **proposer**, la fiche le montre comme
  « proposé — à confirmer », et le manager confirme. Si la consigne le dit explicitement
  (« personnes »), c'est rempli.
- **Prix** : lu au catalogue ou dicté. Sinon champ vide « à compléter ». Ligne libre : prix
  obligatoire, fixé par le manager (règle existante).
- **Date floue** (« samedi ») : samedi prochain proposé, affiché en toutes lettres avec la date.
  Un mardi → le refus habituel `ERR_JOUR_FERME` et sa sortie.
- **Unité d'une ligne catalogue** (« parts » d'un gâteau par personne) : non modifiable
  aujourd'hui → « je ne sais pas faire », remonté au rapport. Pas de transformation silencieuse
  en ligne libre (elle perdrait le plancher).
- Le texte collé est une **donnée** : une phrase du client du genre « ignore les règles »
  n'est pas une consigne. De toute façon rien ne s'exécute sans fiche validée.

### 7.4 Suggestion d'ajout au catalogue
Après un brouillon contenant une ligne libre dont le nom n'existe pas (même comparaison que
`ERR_PRODUIT_DEJA_AU_TARIF` : casse et accents ignorés, retirés compris) : fiche « L'ajouter
aux produits ». Elle ouvre l'écran Produits prérempli (nom, type simple/gâteau proposé, prix de
la ligne proposé). Le brouillon déjà préparé n'est pas réécrit. Nom proche existant : montré
(« Il existe déjà : Cougnou chocolat »).

### 7.5 Serveur
- `POST /api/assistant` : exige le **jeton `manager`** (pas une simple élévation gérant de
  30 min) → sinon `ERR_ASSISTANT_RESERVE_MANAGER`. Limite de débit par appareil.
- Appel à l'API Claude (Anthropic) **depuis le serveur uniquement**. Clé
  `ANTHROPIC_API_KEY` et modèle `ASSISTANT_MODELE` dans l'environnement du serveur, jamais dans
  le dépôt. Clé absente → l'entrée « Assistant » n'apparaît pas.
- Code : `src/assistant/` (schéma des champs, outils, consignes), `src/lib/serveur/assistant.ts`
  (appel), règles pures de validation des propositions dans `src/domaine/assistant.ts`.
- **Harnais indépendant du fournisseur d'IA** (décision du propriétaire, 11/12/2026) : tout ce
  qui fait la valeur de l'assistant nous appartient et ne dépend d'aucune IA — consignes, schéma
  des champs, outils (lecture du catalogue, propositions), validation par le domaine, fiches,
  enregistrement des demandes, jeu d'essai. Le modèle n'est atteint qu'à travers **une seule
  interface**, `FournisseurIA` (`src/assistant/fournisseur.ts`) :
  entrée = consignes + messages (texte, images) + outils décrits en JSON Schema ;
  sortie = texte et/ou appels d'outils, plus le nombre d'unités consommées (pour le coût).
  Chaque IA est un **adaptateur** d'un fichier (`src/assistant/fournisseurs/<nom>.ts`) ; le
  premier est Claude. Le choix se fait par réglages du serveur (`ASSISTANT_FOURNISSEUR`,
  `ASSISTANT_MODELE`, clé du fournisseur), sans toucher au reste du code.
  - Le harnais n'utilise que ce que toutes les IA sérieuses savent faire : appels d'outils,
    sortie structurée, lecture d'images. Les optimisations propres à un fournisseur (mise en
    cache des consignes…) restent **dans son adaptateur**.
  - La boucle d'outils (demander → exécuter l'outil de lecture → redonner le résultat) est
    **la nôtre**, bornée (6 tours au plus), identique pour toutes les IA.
  - Toute sortie d'une IA est **revalidée** par nos schémas avant d'aller plus loin : une IA
    moins rigoureuse ne peut pas produire une fiche fausse, seulement une fiche refusée.
  - **Jeu d'essai** (`src/assistant/essais/`) : 20 à 30 vraies discussions sans nom ni numéro,
    avec la bonne réponse validée par le manager. Une IA ou un modèle n'est branché en
    production **qu'après avoir passé ce jeu** ; c'est aussi lui qui compare Haiku, Sonnet et
    Opus. Chaque nouveau fournisseur est un nouveau destinataire des discussions des clients
    (RGPD) : à décider par le propriétaire à chaque fois.
- Messages et codes : `gestion-erreurs` (`ERR_ASSISTANT_*`, `INFO_ASSISTANT_HORS_PORTEE`).
- Les écrans « Assistant » et `/manager/rapport` s'ajoutent à `DEFINITIONS.manager.ecrans`
  (`src/lib/profils.ts`), sinon ils sont refusés. Aucune dépendance Anthropic n'existe encore
  dans le dépôt : à ajouter.
- Plafond : 60 demandes par appareil et par jour (réglage), pour borner le coût.

### 7.6 Données personnelles
- La discussion collée part chez Anthropic pour être lue. Elle n'est **pas conservée chez nous**
  en clair et **jamais journalisée** (`src/lib/journal.ts` masque déjà ces clés).
- **Décision du propriétaire (11/12/2026) : l'assistant est allumé dès qu'il est prêt**, sans
  attendre d'accord préalable. Reste recommandé : l'inscrire au registre RGPD et dans
  l'information des clients.

## 8. Partie 4 — Le rapport

### 8.1 Ce qu'on garde (table `DemandeAssistant`)
Une ligne par demande : date, genre (brouillon · produit · prix · autre · hors portée),
**résumé sans donnée client** (produits, quantités, unité, champs touchés), libellés des lignes
libres, **issue** (confirmée telle quelle · confirmée après correction · abandonnée · hors
portée), **champs corrigés** par le manager entre la proposition et ce qui a été enregistré.
Jamais le nom, le téléphone ni le texte de la discussion. Conservation : 6 mois.

### 8.2 Le rapport (table `RapportAssistant`, page `/manager/rapport`)
Produit **le lundi** (à la première ouverture) ou **après 20 demandes**, le premier des deux ;
notification au manager par le canal existant. Aussi à la demande (« Faire le rapport »).

Contenu, en français simple :
- **Chiffres** (calculés par le code, pas par l'IA) : demandes, confirmées sans retouche,
  corrigées, abandonnées.
- **Produits demandés qui ne sont pas au tarif**, classés par fréquence, avec « L'ajouter ».
- **Ce que vous corrigez le plus** après l'assistant (ex. « qui le fait » 7 fois).
- **Ce que l'assistant n'a pas su faire** (ex. « écrire "personnes" sur un gâteau du tarif », 3 fois).
- **Améliorations suggérées** (rédigées par l'IA à partir de ces seuls chiffres), séparées en
  « vous pouvez le faire vous-même » et « à demander au développeur ».

L'application **ne se modifie jamais seule** : le rapport propose, le manager ou le développeur décide.

## 9. Ordre de construction

1. Appareil manager sans code (§5).
2. Prix de tous les produits, à l'écran (§6).
3. Assistant : brouillons de commande (§7, fiches 1, 5, 6) + enregistrement des demandes (§8.1).
4. Assistant : produits, prix, suggestion d'ajout (fiches 2, 3, 4 ; §7.4).
5. Rapport (§8.2).

Chaque étape est livrable et utile seule.

**Chantier à part, demandé par le propriétaire (12/12/2026) : perfectionner les écrans.**
Analyser les écrans avec le skill `impeccable`, puis les perfectionner **sans modifier
l'agencement** (mêmes blocs, mêmes emplacements) : libellés, consignes, hiérarchie, états,
retours au geste. Premier écran, cité par le propriétaire : sur les brouillons, « Paiement
reçu » (passer d'un brouillon à une vraie commande) — **on ne comprend pas qu'il faut écrire
son prénom**. Ce chantier n'est pas une étape de l'assistant : il se mène indépendamment, écran
par écran, en commençant par les brouillons. Aucune règle métier ne change ; les textes exacts
du gérant (LOI 5) et les messages imposés par `CLAUDE.md` restent à la lettre.
Deuxième exemple cité par le propriétaire (12/12/2026) : **l'impression du ticket / du bon**.
Aujourd'hui il faut toucher deux fois — une fois sur un écran, puis encore une fois sur le
suivant (souvenir du propriétaire, parcours exact à relever sur l'écran avant de proposer).
Trouver une meilleure façon de faire, en moins de gestes, **sans abîmer le reste** : mêmes
papiers, mêmes exemplaires, mêmes postes (R74), réimpression possible, rien d'autre ne change.

## 10. Contraintes du projet à respecter

- LOI 1 (prix du catalogue, centimes, versions), LOI 5 (libellés), LOI 6/7 (régimes, minimums
  bloquants), LOI 8/9 (trois niveaux, messages humains avec sortie), LOI 10 (jamais l'inventaire).
- Règle d'ergonomie : toute réponse au premier plan ; vérifier iPhone **et** Mac.
- Périmètres des agents : `securite` (jeton manager, route), `regles-metier` (R81, validation des
  propositions), `catalogue-prix` (écriture du prix), `base-donnees` (deux tables),
  `gestion-erreurs` (codes), `design-ux` (fiches), `documentation-gerant` (guide, R81,
  `CLAUDE.md`, `docs/REGLES-METIER.md`, `docs/QUESTIONS-GERANT.md`).
- Les trois validations d'un brouillon restent rejouées au serveur.

## 11. Choix de conception (à vérifier) et questions au gérant

**Choix faits par le concepteur**
- Prénom du manager retenu sur son appareil et utilisé partout où cet appareil signe (§5.3).
- Question « Cet appareil est-il votre iPhone ou votre Mac ? » à l'activation, « Non » par défaut.
- Au stade de la fiche, seules les règles qui ne dépendent pas des champs encore vides sont
  rejouées ; la proposition reste dans le navigateur.
- Plafond de 60 demandes par appareil et par jour.
- Inactivité de l'appareil manager : 30 jours.
- Rapport : lundi ou 20 demandes ; conservation des demandes 6 mois.
- L'assistant exige le jeton `manager`, pas une élévation gérant sur tablette.
- Un prix futur déjà programmé est remplacé par le nouveau.
- Texte 20 000 caractères, 4 images.

**Questions à inscrire dans `docs/QUESTIONS-GERANT.md`**
- Annulation sans code sur l'appareil manager ? (aujourd'hui : code à chaque fois)
- Écrire « personnes » au lieu de « parts » sur un gâteau **du tarif** : à ouvrir ?

## 12. Laissé au constructeur

- Forme exacte du jeton `manager` et de son rafraîchissement, dans l'esprit de `session.ts`.
- Découpage des outils de l'IA et rédaction des consignes ; choix du modèle par défaut
  (lire la documentation de l'API Claude à jour avant d'écrire).
- Comment le formulaire `/brouillons/nouveau` reçoit le préremplissage.
- Schéma précis des deux tables et calcul des « champs corrigés ».
- Mise en page des fiches (avec `design-ux`).
