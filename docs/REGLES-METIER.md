# Référentiel des règles métier

> Document à faire relire **au gérant**. La colonne « Confirmé » est votre liste de questions :
> toute ligne à « non » est une hypothèse que l'application applique en attendant sa réponse.
> Une règle se modifie ici et dans `CLAUDE.md`, jamais dans un composant.

Niveaux : 🔴 **bloquant** (refus) · 🟠 **avertissement** (accepté, signalé) · 🔵 **information**

---

## A. Calendrier et délais

| # | Règle | Niveau | Code | Confirmé |
|---|---|---|---|---|
| R1 | Fermé le mardi — toute date de retrait un mardi est refusée à la saisie, aux 3 niveaux (UI, domaine, serveur), avec le mercredi proposé. **Seul le mardi est fermé** | 🔴 | `ERR_JOUR_FERME` | **oui — propriétaire 18/10/2026** |
| R1b | Les **jours fériés sont ouverts**. Une fermeture exceptionnelle reste possible (liste réglable en base, même refus que le mardi), mais **aucune n'est prévue** : rien n'est ajouté automatiquement (pas de calendrier des fériés) | 🔴 si une fermeture est saisie | `ERR_JOUR_FERME` | **oui — propriétaire 18/10/2026** |
| R1c | **Pas de congés annuels.** Le mécanisme existe (période fermée en base) mais aucune période n'est enregistrée | 🔴 si une période est saisie | `ERR_PERIODE_CONGES` | **oui — propriétaire 18/10/2026** |
| R2 | Délai minimum de commande, en **jours ouvrés** (fermetures exclues) : **aucun** (0) — le retrait **le jour même** est autorisé. Seul un gâteau à étages (mariage, pièce montée) peut avoir un délai, **réglé par le gérant** (0 par défaut) ; en dessous, refus avec la première date possible proposée | 🔴 (gâteau à étages, si un délai est réglé) | `ERR_DELAI_TROP_COURT` | **oui — propriétaire 18/10/2026** |
| R2b | Délai court (jour même, lendemain) : **accepté**, simple message pour prévenir l'atelier (voir R53 et R53b) | 🔵 | `INFO_COMMANDE_JOUR_MEME` · `INFO_COMMANDE_LENDEMAIN` | **oui — propriétaire 15/10 et 18/10/2026** |
| ~~R2c~~ | ~~Heure limite de commande dans la journée (cut-off)~~ | — | — | **écarté par le gérant — 15/10/2026** |
| R2d | Production la veille ouverte du retrait (retrait mercredi → production lundi, mardi fermé), **jamais avant le jour de la prise** : une commande pour le jour même se produit le jour même | — | — | **non** |

**Délais appliqués** (décision du propriétaire, 18/10/2026) : comptoir commandé, plateau salé,
gâteau simple → **aucun délai** (le jour même passe) · gâteau de mariage / pièce montée →
**réglage du gérant**, 0 jour par défaut (écran des réglages).

## B. Prix

| # | Règle | Niveau | Code | Confirmé |
|---|---|---|---|---|
| R3 | Montants en centimes entiers, jamais de flottant | 🔴 | — | oui (technique) |
| R4 | Prix figé à la date de prise de commande : une hausse ultérieure ne change pas ce que paie le client | 🔴 | — | **non** |
| R5 | Régime C — `total = nb_parts × prix_par_personne`, pré-rempli au plancher, modifiable vers le haut | — | — | oui (affiche) |
| R5b | Prix/personne saisi **sous** le plancher → refus, sauf déverrouillage gérant tracé | 🔴 | `ERR_SOUS_PLANCHER` | **non** |
| R6 | Produits au kilo : `total = poids × prix_kg`, arrondi half-up au centime | 🔴 | — | oui (catalogue) |
| R7 | Suppléments photo 15 € / écriture 2 € : **une fois par gâteau**, jamais par personne (une ligne = un gâteau, R66). Exception : la **Pâte à sucre** se compte par personne (R64) | 🔴 | — | oui (affiche) |
| R8 | Arrondi espèces belge à 5 centimes sur le **total payé en liquide** uniquement, jamais sur les prix unitaires — *optionnel, activable plus tard, utile seulement si l'application encaisse* | — | — | **reporté — 15/10/2026** |
| R9 | TVA 6 % emporter / 12 % sur place — champ par produit, configurable | — | — | **non** |
| R60 | Gâteau simple commandé dans une taille qui **existe au comptoir** : il se vend **au prix du comptoir**. La ligne devient le gâteau du comptoir (1 pièce, prix exact du tarif en vigueur, **jamais modifiable, même par le gérant**). **Jusqu'à 8 parts seulement** (propriétaire, 19/11/2026). Correspondances : Bavarois sur commande 4 / 6 / 8 parts → Bavarois 4P / 6P / 8P du comptoir, ou le gâteau du comptoir de son goût (Fraisier, Matadi chocolat, Mousse chocolat, Forêt noire, Bavarois framboise / fruits de la passion / mangue) · Crème fraîche 6 / 8 parts → Crème fraîche 6P / 8P. **Au-dessus de 8 parts** (10, 15, 20…) et Crème fraîche 4 parts : prix par personne (R5) — un Fraisier de 10 parts = 10 × le prix par personne du Bavarois, et la ligne garde le nom « Fraisier ». La Forêt noire suit le Bavarois. Sur l'écran, le bouton de taille affiche le prix du comptoir (« 6 · 31,00 € ») et le toucher remplace la ligne ; une ligne au prix par personne dans une de ces tailles est refusée avec le bouton « Prendre le gâteau du comptoir ». Le gâteau du comptoir compte comme un gâteau (photo, écriture) | 🔴 | `ERR_PRIX_COMPTOIR` · `ERR_TARIF_INCOHERENT` | **oui — propriétaire 18/10/2026**, limite à 8 parts et Forêt noire : **19/11/2026** |
| R61 | Gâteau par personne **à minimum** (Layer Cake, Number Cake, Pièce montée 2 étages, Pièce montée 3 étages) : choisi aux **boutons de taille** à partir de son minimum, **de 5 en 5** (9 tailles + « Autre » au pavé). Raccourcis, pas une limite ; sous le minimum, R12 refuse. Number Cake : sans pavé au toucher, « Combien de formes ? » (boutons 1–4, « Autre » au pavé), puis « Quelles formes ? » (chiffres/lettres : le nombre suit le texte ; « Autre forme » en texte libre fait imprimer la zone de dessin), puis la taille ; le prix n'apparaît qu'ensuite. Formes imprimées en gras, espacées (« 2  5 »). « Gâteau de mariage » renommé **Pièce montée 2 étages** (40 parts), « Pièce montée » → **Pièce montée 3 étages** (60 parts). Dans tous les pavés chiffrés, le nombre affiché est **remplacé** par le premier chiffre tapé | — (aide à la saisie) | — | **oui — propriétaire 22/10/2026** |
| R62 | **Goût obligatoire** d'un gâteau sur commande (Cake nature, Crème fraîche, Bavarois, Layer Cake, Number Cake, pièces montées) : un goût, choisi en gros boutons sous la taille (8 premiers visibles, liste du gérant). **Bavarois** : d'abord les goûts que le magasin fait déjà au comptoir — Mangue, Fruits de la passion, Framboise, Fraisier, Matadi chocolat, Mousse chocolat — puis la liste du manager (propriétaire, 28/10/2026). **Entremet** : une **recette** (Saint-Michel (noix – amandes), Fleur caramel chocolat, Forêt noire, Bavarois fruits de la passion, Bavarois framboise, Mousse chocolat, Javanais, Morceau praline, Crème au beurre moka). **Pièce montée** : un goût **par étage**. Sortie « Au choix du pâtissier ». Décorations (Oreo, Speculoos, Kinder, Raffaello, Ferrero, Nutella…) facultatives, à part. Gâteaux du comptoir et minis non concernés. Imprimé en gras (« GOÛT : FRAMBOISE ») | 🔴 | `ERR_GOUT_MANQUANT` | **oui — propriétaire 22/10/2026** |

## C. Quantités

| # | Règle | Niveau | Code | Confirmé |
|---|---|---|---|---|
| R10 | Minimum 10 pièces (régime B) : mini pizza/quiche, mini wrap, mini burger, mini batbout, mini-sandwichs | 🔴 | `ERR_QUANTITE_MIN` | oui (affiche) |
| R11 | Minimum 15 pièces (mini-pâtisseries) : mini tartelette, mini bavarois, mini éclair/mille-feuille | 🔴 | `ERR_QUANTITE_MIN` | oui (affiche) |
| R12 | Minimum de **parts** non atteint (Layer 20, Number 15/symbole, Mariage 40, Pièce montée 60) → **refus**, avec bouton « passer à N parts ». Pas de supplément, pas de dérogation | 🔴 | `ERR_QUANTITE_MIN` | **oui — 15/10/2026** |
| R13 | Number Cake : minimum × nombre de symboles (« 25 » = 2 symboles = 30 parts) | 🔴 | `ERR_QUANTITE_MIN` | **oui** |
| R13b | Tout refus de quantité propose la correction en un geste (passer au minimum, ajouter un 2e pain) | 🔴 | — | oui |
| R14 | Pain surprise : max 20 sandwichs — au-delà, **proposer un 2e pain** plutôt que refuser | 🟠 | `AVERT_PAIN_SUPPLEMENTAIRE` | oui (affiche) |
| R15 | Garnitures mini-sandwichs : la somme par garniture doit égaler le total de la ligne | 🔴 | `ERR_REPARTITION` | oui |

## D. Saisonnalité

| # | Règle | Niveau | Code | Confirmé |
|---|---|---|---|---|
| ~~R16~~ | ~~Quota journalier par famille de production~~ | — | — | **écarté par le gérant — 15/10/2026** |
| ~~R17~~ | ~~Jauge de charge du jour à la prise de commande~~ | — | — | **écarté — 15/10/2026** |
| R18 | Périodes de pointe (fin d'année, Ramadan/Aïd, communions, fête des mères) : délais allongés | 🟠 | `AVERT_PERIODE_POINTE` | **non** |
| R19 | Produits « Special fin d'année » : fenêtre de disponibilité par date, invisibles hors fenêtre | 🔴 | `ERR_HORS_SAISON` | **non** |

## E. Inventaire

| # | Règle | Niveau | Code | Confirmé |
|---|---|---|---|---|
| R20 | Comptage **à l'aveugle** : le stock théorique n'est jamais affiché pendant le comptage | 🔴 | — | oui (méthode) |
| R21 | Un produit scanné deux fois dans la même zone : **addition** + signalement, jamais écrasement | 🟠 | `AVERT_DOUBLE_SCAN` | oui |
| R22 | Deux comptages de la même zone par deux personnes → arbitrage explicite, jamais « le dernier gagne » | 🔴 | `ERR_CONFLIT_COMPTAGE` | oui |
| R23 | Un favori n'est compté qu'une fois (LOI N°4) | 🔴 | — | oui |
| R24 | Écart d'inventaire **catégorisé** : vendu / casse / invendu jeté / offert / consommation personnel / erreur de saisie | 🔴 | `ERR_MOTIF_ECART_MANQUANT` | **non** |
| R25 | Produits frais (Frigo-S) : saisie de la date limite de consommation la plus courte du lot, alerte 2 jours avant | 🟠 | `AVERT_DLC_PROCHE` | **non — à expliquer au gérant** |
| R26 | Inventaire validé = **immuable**. Correction par écriture corrective tracée, jamais par modification | 🔴 | `ERR_INVENTAIRE_CLOS` | **non** |
| R27 | Valorisation du stock au prix de revient — **hors périmètre** : le tarif sert à la prise de commande (éviter les erreurs de prix), pas à la comptabilité | — | — | **écarté — 15/10/2026** |

## F. Droits et traçabilité

| # | Règle | Niveau | Code | Confirmé |
|---|---|---|---|---|
| R28 | Qui peut modifier un tarif : gérant uniquement (code gérant, voir R35) | 🔴 | `ERR_DROIT_INSUFFISANT` | **oui — 15/10/2026** |
| R29 | Qui peut descendre sous un plancher de prix : gérant, avec traçabilité nominative | 🔴 | `ERR_DROIT_INSUFFISANT` | **non** |
| R30 | Qui peut clore un inventaire : responsable de dépôt | 🔴 | `ERR_DROIT_INSUFFISANT` | **non** |
| R31 | Toute commande modifiée conserve ses versions antérieures (litige client) | 🔴 | — | oui |

## G. Conformité

| # | Règle | Niveau | Code | Confirmé |
|---|---|---|---|---|
| R32 | Allergènes (règlement UE 1169/2011) : les 14 allergènes déclarables par produit, affichés à la commande et imprimés sur le bon | 🔵 puis obligatoire | `INFO_ALLERGENES` | **non — à cadrer** |
| R33 | Mentions légales sur le bon de commande : raison sociale, TVA, acompte, conditions d'annulation | — | — | **non** |

## H. Accès et saisie — décisions du propriétaire du 15/10/2026

| # | Règle | Niveau | Code | Confirmé |
|---|---|---|---|---|
| R34 | Chaque tablette reçoit un code **une seule fois**, à l'installation, et reste connectée plusieurs mois. L'employé choisit son nom dans une liste, sans code personnel | — | — | **oui — 15/10/2026** |
| R35 | Le code gérant est demandé **uniquement** pour changer un prix ou un produit, et pour **annuler une commande** (R68, propriétaire 11/11/2026) | 🔴 | `ERR_DROIT_INSUFFISANT` | **oui — 15/10/2026** · annulation : **oui — propriétaire 11/11/2026** |
| R36 | L'inventaire a **ses propres produits**. Le catalogue de commande n'apparaît jamais dans l'inventaire, et l'inverse. Un produit inconnu de la liste d'inventaire est refusé au comptage | 🔴 | `ERR_PRODUIT_INCONNU` | **oui — 15/10/2026** |
| R37 | Tous les chiffres de la prise de commande (quantité, parts, poids, prix par personne, acompte) se tapent sur le **pavé de l'application**, comme pour l'inventaire | — | — | **oui — 15/10/2026** |
| R38 | Tous les minimums (R10 à R13) sont **bloquants**, vérifiés dès la saisie de la ligne, jamais à la fin. Chaque refus propose la sortie en un geste (« Passer à 20 parts », « Ajouter un 2e pain ») | 🔴 | `ERR_QUANTITE_MIN` | **oui — 15/10/2026** |

## I. Contrôles de cohérence de la commande

| # | Règle | Niveau | Code | Confirmé |
|---|---|---|---|---|
| R39 | Un acompte plus élevé que le total est refusé | 🔴 | `ERR_ACOMPTE_SUPERIEUR_TOTAL` | **oui — 15/10/2026** |
| R40 | Une ligne sans produit choisi est refusée | 🔴 | `ERR_LIGNE_SANS_PRODUIT` | **oui — 15/10/2026** |
| R41 | Une commande sans aucune ligne est refusée | 🔴 | `ERR_COMMANDE_VIDE` | **principe oui (15/10/2026), niveau à confirmer** |
| R42 | Un chiffre impossible (négatif, illisible) est refusé, avec la valeur à corriger proposée | 🔴 | `ERR_SAISIE_INVALIDE` | **principe oui (15/10/2026), niveau à confirmer** |
| R43 | Un champ obligatoire laissé vide est refusé | 🔴 | `ERR_CHAMP_OBLIGATOIRE` | **principe oui (15/10/2026), niveau à confirmer** |
| R44 | Un total qui ne correspond pas à la somme des lignes est refusé | 🔴 | `ERR_TOTAL_INCOHERENT` | **principe oui (15/10/2026), niveau à confirmer** |
| R45 | Un prix de ligne différent du tarif en vigueur est refusé (LOI N°1) | 🔴 | `ERR_TARIF_INCOHERENT` | oui (LOI N°1) |
| R46 | Le même produit ajouté deux fois dans une commande : accepté, signalé | 🟠 | `AVERT_PRODUIT_EN_DOUBLE` | **principe oui (15/10/2026), niveau à confirmer** |
| R47 | Une ligne ou une commande à 0 € est refusée | 🔴 | `ERR_MONTANT_NUL` | **non** — question 13 |
| R48 | Une date de retrait déjà passée est refusée | 🔴 | — | **non** — question 41 |
| R49 | Une commande « à imprimer » ne passe pas directement à « remise » | 🔴 | `ERR_STATUT_INCOHERENT` | **non** — question 45 |
| R50 | Téléphone ni belge ni international : accepté, signalé | 🟠 | `AVERT_TELEPHONE_IMPROBABLE` | **non** — question 47 |
| R51 | Ligne libre (« autre demande ») : prix fixé avec l'accord du gérant | 🔴 | `ERR_DROIT_INSUFFISANT` | **non** — question 42 |

## J. Règlement intérieur — commandes et inventaire

Ces règles viennent du règlement de la direction et des décisions du propriétaire du
15/10/2026 et du 18/10/2026.

| # | Règle | Niveau | Code | Confirmé |
|---|---|---|---|---|
| R52 | On essaie d'obtenir un acompte d'**au moins 50 %** du total (pourcentage réglable). Sous 50 % (même 0 €) : la commande est **acceptée**, avec un message « Essayez d'obtenir au moins 50 % d'acompte (45,00 €) » et le bouton « Mettre l'acompte à 45,00 € » ; le message est enregistré avec la commande. Exemple : commande de 90 € → 45 € conseillés. Un acompte **plus élevé que le total** reste refusé (R39) | 🟠 | `AVERT_ACOMPTE_INSUFFISANT` | **oui — propriétaire 18/10/2026** |
| R53 | Commande à retirer **le lendemain** (premier jour ouvert suivant : prise un lundi → mercredi) : **acceptée**, sans code gérant. Simple message « prévenez l'atelier » | 🔵 | `INFO_COMMANDE_LENDEMAIN` | **oui — propriétaire 15/10/2026** |
| R53b | Commande à retirer **le jour même** : **acceptée**, sans code gérant. Message « Commande pour aujourd'hui : prévenez l'atelier tout de suite. » Une date passée reste refusée, le mardi aussi | 🔵 | `INFO_COMMANDE_JOUR_MEME` | **oui — propriétaire 18/10/2026** |
| R54 | Heure de retrait **obligatoire** (propriétaire, 22/10/2026 ; `ERR_CHAMP_OBLIGATOIRE`). **Heures d'ouverture du magasin**, pour **tous** les produits : une heure de retrait doit tomber entre l'ouverture et la fermeture du jour (incluses). Défaut : **6h00 → 20h00 tous les jours**, réglable par le gérant **jour par jour** et **pour une date précise** (ex. 24 décembre : 6h00 → 16h00). Hors horaires : refus, « Le magasin est ouvert de 6h00 à 20h00 le samedi — choisissez une heure dans ces horaires », bouton vers l'heure la plus proche (« Passer à 6h00 » si trop tôt, « Passer à 20h00 » si trop tard). L'heure de retrait est **obligatoire** depuis le 22/10/2026 (facultative du 18 au 22/10). L'ancienne règle « pâtisserie à partir de 9h en semaine, 12h le week-end » est **supprimée** | 🔴 | `ERR_HEURE_HORS_OUVERTURE` | **oui — propriétaire 18/10/2026** · retrait possible pile à l'heure de fermeture : **non** (q. 64) · une même date exceptionnelle ne se règle qu'une fois : **oui** (q. 63, 18/10/2026) |
| R55 | Commande inhabituelle (ingrédient particulier, moule spécial…) : acceptée mais signalée, avec la sortie « Appeler le responsable » ou « Passer par WhatsApp » | 🟠 | `AVERT_COMMANDE_INHABITUELLE` | **oui — règlement intérieur 15/10/2026** |
| R56 | Nom et téléphone du client **obligatoires**. La date et l'heure de prise de commande s'enregistrent toutes seules | 🔴 | `ERR_CHAMP_OBLIGATOIRE` | **oui — règlement intérieur 15/10/2026** |
| R57 | Inventaire commencé **avant l'heure de fermeture du jour** (20h00 par défaut, celle des heures d'ouverture R54, donc 16h00 un 24 décembre réglé ainsi) : accepté mais signalé | 🟠 | `AVERT_INVENTAIRE_AVANT_FERMETURE` | **oui — règlement intérieur 15/10/2026** · fermeture du jour plutôt que 20h00 fixe : **non** (q. 51) |
| R58 | À la remise de la commande : liste des articles à cocher **devant le client**. Tant qu'un article n'est pas coché, la remise est refusée | 🔴 | `ERR_DECOMPTE_INCOMPLET` | **oui — règlement intérieur 15/10/2026** |
| R59 | Gâteau simple sur commande : **tailles standard uniquement** — 4, 6, 8, 10, 15, 20, 25, 30 parts (liste réglable). Autre taille refusée à la saisie, avec deux boutons vers les tailles voisines : 13 parts → « Passer à 10 » / « Passer à 15 » ; 1 part → « Passer à 4 » ; 35 parts → « Passer à 30 ». Exception possible par code gérant, nom enregistré | 🔴 (🟠 si gérant) | `ERR_TAILLE_NON_STANDARD` · `AVERT_TAILLE_NON_STANDARD_AUTORISEE` | **oui — propriétaire 15/10/2026** · définition du « gâteau simple » : **non** (q. 61) · liste vide = aucune taille imposée : **non** (q. 62) |

## K. Gâteaux sur commande — décisions du propriétaire du 26/10/2026

| # | Règle | Niveau | Code | Confirmé |
|---|---|---|---|---|
| R63 | **Forme du gâteau** (Bavarois — tous ses goûts : forêt noire, framboise, mangue, passion… —, Crème fraîche, Entremet, Cake nature ; liste réglable). **De 4 à 8 parts : carré ou rond**, la forme est **obligatoire** (bouton « Choisir carré ou rond »). **Au-dessus de 8 parts : carré d'office**, rien à demander (le chiffre 8 est réglable). Un client qui veut un **rond au-dessus de 8 parts** : refus, avec deux boutons « **Passer en carré** » et « **Passer en Layer Cake** » — le Layer Cake garde le nombre de parts, relevé à son minimum : un Bavarois rond de 10 parts devient un Layer Cake de **20 parts** (minimum du Layer Cake), un rond de 25 parts un Layer Cake de 25 parts. Un gâteau sur commande devenu gâteau du comptoir (R60, ex. Bavarois 6 parts → Bavarois 6P) garde sa forme (un Bavarois de 10 parts est au prix par personne depuis le 19/11/2026, carré d'office ; une commande plus ancienne en « Bavarois 10P » reste carrée). Layer Cake, Number Cake, pièces montées, minis et gâteaux de vitrine : pas de forme demandée | 🔴 | `ERR_FORME_MANQUANTE` · `ERR_FORME_ROND_IMPOSSIBLE` | **oui — propriétaire 26/10/2026** · libellé « Carré » pour carré **et** rectangle : **non** (q. 65) · Bavarois 10P carré : **non** (q. 66) |
| R64 | **Pâte à sucre = un supplément, pas un gâteau.** Prix **par personne** (lu au tarif : 6,00 €/pers ; gâteau de 20 parts → +120,00 €), contrairement à la photo et à l'écriture (une fois par gâteau, R7). Se met sur un **Layer Cake** ou un **gâteau carré/rectangle** (Bavarois, Crème fraîche, Entremet, Cake nature). La ligne « Pâte à sucre » porte **autant de parts que le gâteau**. Le gâteau doit faire **au moins 20 parts** (minimum bloquant, réglable) : sinon refus « Minimum 20 parts pour « Entremet » (avec « Pâte à sucre ») » et le bouton « **Passer à 20 parts** » sur le gâteau. Parts différentes de celles du gâteau : bouton « Passer à N parts ». Pâte à sucre sans gâteau, ou sur un gâteau qui ne la reçoit pas (Number Cake, pièce montée) : bouton « Supprimer la ligne ». Deux Pâte à sucre pour un seul gâteau : refus. Elle n'ouvre jamais droit à une photo ou une écriture de plus. **Rond au-dessus de 8 parts → Layer Cake, même en pâte à sucre** : les gâteaux ronds bas en pâte à sucre sont des Layer Cakes (un Bavarois, une Crème fraîche, un Entremet ou un Cake nature reçoit la pâte à sucre seulement s'il est carré) | 🔴 | `ERR_QUANTITE_MIN` · `ERR_SUPPLEMENT_PARTS` · `ERR_SUPPLEMENT_SANS_GATEAU` · `ERR_SUPPLEMENT_NON_ADMIS` · `ERR_SUPPLEMENT_TROP_NOMBREUX` | **oui — propriétaire 26/10/2026** · rond en pâte à sucre = Layer Cake : **oui — propriétaire 26/10/2026** · pas sur Number Cake ni pièce montée : **non** (q. 67) · cumul avec photo / écriture : **non** (q. 68) |
| R65 | **Matadi chocolat 4P ne se fait pas** (le Matadi chocolat commence à 6P). La ligne reste au tarif du comptoir (on ne touche pas à votre fichier), mais elle est **refusée à la commande** avec deux boutons : « **Passer en Matadi chocolat 6P** » et « **Prendre Mousse chocolat 4P** ». Le nombre de gâteaux est gardé. Pas de dérogation, même par le gérant. Liste des tailles interdites et de leurs remplaçants : réglable. **Ajout du propriétaire (07/12/2026) : ni Fraisier ni Crème fraîche en 4 parts** — case « 4 » grisée ; Fraisier 4P du comptoir refusé (« Passer en Fraisier 6P »), Crème fraîche sous 6 parts refusée (`ERR_QUANTITE_MIN`, « Passer à 6 parts ») | 🔴 | `ERR_TAILLE_INTERDITE` | **oui — propriétaire 26/10/2026** · goût « Matadi » des Bûches 4P : **non** (q. 71) |
| R66 | **Une ligne par gâteau.** « 2 Bavarois comptent pour 2 gâteaux différents, avec leurs propres caractéristiques » : chaque gâteau du bon a **sa ligne**, avec son goût, sa forme, son écriture, sa photo de modèle, sa photo à imprimer, sa précision. Toucher deux fois « Bavarois 6P » (ou sa photo) = **deux gâteaux**, jamais « 2 × » ; un gâteau du comptoir affiche « 1 gâteau », sans pavé. Un gâteau par personne (Layer Cake…) garde ses **parts** ; un nouveau toucher ajoute un 2e gâteau dès que le premier a sa taille. Les autres produits (viennoiserie, salé, minis) : un toucher = +1, inchangé. Une ligne « 2 × Bavarois 6P » (ancienne) est **refusée** avec le bouton « **Séparer en 2 gâteaux** » : goût, forme, photo de modèle et précision copiés sur chaque gâteau ; l'écriture et la photo à imprimer restent sur le premier (à demander pour les autres — rien n'est facturé en plus sans un geste). Deux lignes du même gâteau ne sont jamais proposées « à fusionner ». Écriture et photo à imprimer : un supplément **par gâteau** qui en porte (R7) | 🔴 | `ERR_QUANTITE_INVALIDE` (sortie « Séparer en N gâteaux ») | **oui — propriétaire 28/10/2026** (q. 89) · petites pièces de fin d'année (Bûchette, Petit Cœurs) : **non** (q. 93) |
| R67 | **Goût obligatoire des Bûches et des Cœurs** (rayon « Special fin d'année ») : comme pour un gâteau sur commande (R62), la vendeuse choisit **un goût** — mais dans la **liste du produit** (les goûts écrits sur votre tarif, à la lettre), pas dans la liste des goûts réglée par le manager. Un seul goût, jamais un par étage. Sans goût : refus, avec le bouton « **Au choix du pâtissier** ». Quels produits demandent un goût, et lesquels : une donnée du catalogue, jamais déduite du nom | 🔴 | `ERR_GOUT_MANQUANT` | **oui — propriétaire 11/11/2026** · un goût tapé à la main, hors de la liste du produit, est accepté : **non** (q. 97) · goût « Matadi » des Bûches 4P et Cœurs 5P : **non** (q. 71) |
| R68 | **Annuler une commande : le manager seulement, avec un motif.** Il faut le **code du manager, ressaisi à chaque annulation** — même si son accès est déjà ouvert sur la tablette (sinon refus, bouton « Saisir le code du manager » ; code faux : « Code incorrect ») et un **motif** écrit (sinon refus : « Indiquez pourquoi la commande est annulée. »). Une commande **déjà retirée par le client** ou **déjà annulée** ne s'annule pas. L'annulation est ensuite acceptée, avec deux rappels qui ne bloquent pas : **acompte déjà reçu** → « Acompte de 45,00 € reçu — voyez avec le manager ce qu'il devient. » ; **bon déjà imprimé** → « Le bon est déjà imprimé — retirez-le de l'atelier. » Le motif et le nom du manager sont enregistrés avec la commande | 🔴 (🟠 pour les deux rappels) | `ERR_DROIT_INSUFFISANT` · `ERR_CHAMP_OBLIGATOIRE` · `ERR_STATUT_INCOHERENT` · `AVERT_ACOMPTE_A_REGLER` · `AVERT_BON_A_RETIRER` | **oui — propriétaire 11/11/2026** (code du manager, motif) · ce que devient l'acompte : **non** (q. 95) · prévenir l'atelier autrement quand le bon est imprimé : **non** (q. 96) |
| R69 | **Prévisions en plateaux** (Croissant, Couque au chocolat ; 1 plateau = **36 pièces**). Sur l'écran des prévisions, le manager tape un **nombre de plateaux entiers** (jamais de demi-plateau), écrit « plateaux » à côté du champ ; la feuille du pâtissier affiche « **3 plateaux** = 48 pièces ». La part due à une commande client (le « + ») reste **en pièces** : « + 5 pièces commandées » ; les commandes prises dans l'application s'y ajoutent toutes seules (R72). Le **comptage des restes** et la **production réalisée** restent **en pièces**. L'application garde des pièces (3 plateaux + 5 = 53) : historiques et statistiques ne changent pas. La contenance d'un plateau est un réglage du produit, jamais déduite du nom | 🔵 | — | **oui — propriétaire 17/11/2026** · arrondi du repère en plateaux : **non** (q. 98) · autres produits en plateaux : **non** (q. 99) |
| R70 | **Crème fraîche à la vanille.** Une Crème fraîche sur commande arrive avec le goût **Vanille déjà choisi**. Tout autre goût (y compris « Au choix du pâtissier ») est refusé tant que le **manager** n'a pas tapé son code : « Remettre Vanille » ou « Saisir le code du manager ». L'accord est enregistré sur la ligne avec le nom du manager et l'heure ; si on change encore le goût ensuite, le code est redemandé. Le goût par défaut et la réserve au manager sont une donnée du produit (`goutsSurCommande.ts`) | 🔴 | `ERR_GOUT_RESERVE` · `AVERT_GOUT_AUTORISE` | **oui — propriétaire 17/11/2026** · s'applique aussi aux tailles du comptoir (6P, 8P) : à confirmer (q. 100) |
| R71 | **Gâteaux du comptoir en accès direct.** En touchant la famille « Gâteau », treize tuiles viennent en tête : Fraisier, Matadi chocolat, Mousse chocolat, Forêt noire, Bavarois framboise, Bavarois fruits de la passion, Bavarois mangue, Bavarois fraise, Bavarois chocolat au lait praliné, Fleur caramel chocolat (ces trois derniers sans ligne propre au tarif : au prix du Bavarois, q. 103) — un toucher, puis les boutons de taille, le goût est déjà rempli — et Croûte Fraises, Croûte framboises, Croûte Fruits, avec leurs trois boutons 6P, 8P et 10P au prix du comptoir (10P ajouté le 07/12/2026). La recherche les trouve aussi (« frais » → Fraisier, Croûte Fraises). Ce sont des raccourcis : mêmes prix (R60), mêmes refus (Matadi chocolat 4P, R65), une ligne par gâteau. La tuile « Bavarois » reste, pour un goût qui n'est pas au comptoir. Croûtes : rien au-dessus de 10P | ⚪ | — | **oui — propriétaire 19/11/2026** |
| R74 | **Un papier par poste de production.** En plus des bons CLIENT et MAGASIN (complets, avec les prix — **le bon BUREAU ne sort plus**, propriétaire 19/11/2026), il sort **un bon par poste concerné** : PÂTISSIER, ATELIER (salé), BOULANGER — avec **ses seules lignes, sans prix ni total**, les remarques, et « Aussi : pâtissier, atelier » quand d'autres postes travaillent sur la commande. Une commande de pâtisserie seule n'a **plus de bon ATELIER** ; des boissons seules, aucun bon de production. **Qui fait quoi** : gâteaux, individuelles, minis sucrés, viennoiseries → pâtissier ; traiteur salé, sandwichs → atelier ; **pain des burgers et du batbout farci** → atelier **et** boulanger (« À FAIRE : LE PAIN » chez le boulanger, « Pain : boulanger, prêt à 8h00 » chez l'atelier) ; **Batbout (tous), Msemen, Meloui, Petit et Grand Makla** → **boulanger fait la pâte, atelier la cuit** (et la garnit : farci, healthy, confiture — propriétaire 20/11/2026 ; Healthy comme le farci : à confirmer) ; **Harcha, Baghrir (avec ou sans confiture)** → **atelier seul** (20/11/2026) ; **crêpes farcies** → atelier, et le boulanger est prévenu **au-delà de 5 sur le total de la commande** (3 + 3 = prévenu). **Échéance du boulanger : 2 heures avant le retrait**, en gros et encadrée (« PRÊT POUR 8h00 » pour un retrait à 10h00 ; avant minuit : « PRÊT POUR 23h00 LA VEILLE (20/11) ») ; avance = réglage (`AVANCE_POSTE_MINUTES`). **Réimpression** : chaque papier peut ressortir seul, en 1 ou 2 exemplaires. Ligne libre : au pâtissier si c'est un gâteau, sinon à l'atelier ; rayon inconnu de la donnée : à tous les postes. Qui fait quoi : une donnée (`postesProduction.ts`), jamais déduite du nom | 🔵 | — | **oui — propriétaire 19/11/2026** · pains du rayon Boulangerie au boulanger, reste du rayon Oriental au pâtissier : **non** (q. 111) · pain du Grand pain surprise et des mini-sandwichs : **non** (q. 112) · bons de production sans prix : **non** (q. 113) |
| R73 | **Viande obligatoire sur les burgers.** Burger, Mini-Burger (comptoir) et Mini burger (sur commande) portent une viande : Poulet tenders, Kefta ou Viande hachée de poulet. Sans viande, ou avec une viande hors de la liste, la ligne est refusée à la saisie, avec un bouton par viande ; il n'y a pas de sortie « au choix ». **Une viande par ligne** : 15 kefta et 15 tenders font deux lignes (bouton « ＋ Autre viande »), qui ne sont pas signalées comme doublon. Le minimum de 10 mini burgers se compte sur le **total des lignes** du même burger : 15 + 5 est accepté, 3 + 3 est refusé avec « Passer à 7 ». Sur le bon : « VIANDE : KEFTA » | 🔴 | `ERR_VIANDE_MANQUANTE` · `ERR_QUANTITE_MIN` | **oui — propriétaire 19/11/2026** · liste exacte des produits et minimum sur le total : **non** (q. 110) |
| R76 | **Rappels d'inventaire du soir (manager).** Notification à **19h30** (« l'inventaire du soir approche : N produits à compter, à faire à 20h, pas avant ») et à **20h30** si des produits restent pas comptés (« inventaire pas terminé », urgente). Basés sur l'**heure**, pas sur les zéros posés pendant la journée (un produit épuisé se met à 0 avant le soir) ; jamais un jour de fermeture ; rien si tout est compté | 🔵 | — | **oui — propriétaire 21/11/2026** |
| R75 | **Brouillons de commande WhatsApp (écran du profil Manager).** Une commande reçue par WhatsApp se crée d'abord en **brouillon** : même fiche qu'une commande, mêmes contrôles (rejoués par le serveur), total calculé par le serveur. Le manager envoie au client un message (français ou anglais, modèles du manager) avec le **total à virer**, l'IBAN et la communication « Commande JJ/MM-N ». **Délai de paiement : 5 minutes si le retrait est le jour même, 1 heure sinon.** Passé le délai, le brouillon **reste** dans « Expirés » (jamais effacé) ; il se relance en un geste. **5 minutes après l'expiration**, le manager reçoit une notification. Un brouillon **ne compte pour rien** (ni fournil, ni prévisions, ni bon) tant que le paiement n'est pas confirmé. « Paiement reçu » : tout est revérifié (date, prix) ; si le total a changé depuis le message, la confirmation est refusée ; sinon la commande est créée (virement, **acompte = total**, nom du manager et heure tracés, référence dans les remarques) et le brouillon passe en « Traités ». Pas de code gérant à chaque action : la protection est celle du profil Manager. Le compte (bénéficiaire, IBAN) vient de l'environnement du serveur, jamais du dépôt. Pas de néerlandais ; les « rajouts » à une commande existante ne sont pas gérés (un rajout = un brouillon ordinaire) | 🔵 | — | **oui — propriétaire 21/11/2026** · rajout à une commande existante : à décider · lien de paiement automatique (Payconiq / Mollie) : à décider |
| R72 | **Commandes de viennoiserie : elles s'ajoutent toutes seules à la feuille du fournil.** Le **Croissant à la pâte d'amande** (croissant cuit, ouvert et garni après) et la **Couque au chocolat double** (couque + couche de chocolat) n'ont pas de ligne au fournil : chaque pièce commandée ajoute **une pièce à leur base**, Croissant ou Couque au chocolat. Les commandes de Croissant et de Pain chocolat simples comptent aussi. « Croissant aux amandes » et « Croissant au chocolat » sont des produits à part : rien ne change pour eux. **Plateaux — simplifié le 21/11/2026** : pour Croissant et Couque au chocolat, **plus de plateau complété**. Les pièces commandées **préremplissent** les champs du manager, qu'il **modifie ensuite** : 6 commandées → « + 6 », 7 → « + 7 », 10 → « + 10 » ; **à 16, directement 1 plateau**. **Tolérance de 9 gardée (25 % d’un plateau de 36)** : jusqu’à 9 pièces rien n'est rempli, mais l'écran dit « 9 en commande » avec un bouton « Ajouter 9 » (45 → 1 plateau + « 9 en commande »). Le préremplissage vaut pour **tous** les produits reliés (Couque au beurre comme Croissant ; la tolérance de 9 (25 % d’un plateau) ne concerne que les plateaux) : plus rien ne s'ajoute tout seul à la feuille (sinon les commandes compteraient deux fois), et l'écran du pâtissier signale « N commandés pas encore dans la prévision » tant que le manager n'a pas ouvert les prévisions. Le pâtissier lit « 3 plateaux = 48 pièces · + 10 pièces commandées · dont 7 Croissant à la pâte d'amande ». *(Ancienne règle remplacée : jusqu’à 4 pièces sur la vente normale, dès 5 un plateau en plus.)* Une commande **annulée ne compte plus** ; modifiée, tout est recompté. L'historique garde la part : « prévu 48 + 16 pour les commandes ». Journée de production = jour du retrait. Le « + » tapé par le manager reste, pour une commande prise hors de l'application. Quel produit repose sur quelle base : une donnée (`basesFournil.ts`), jamais déduite du nom | 🔵 | — | **oui — propriétaire 19/11/2026** · le plateau ajouté part plein, complété par la sorte la plus commandée : **non** (q. 105) · Couque au chocolat double absente du tarif, nom exact à confirmer : **non** (q. 106) · Pain chocolat = Couque au chocolat : à confirmer (q. 107) · pas d'alerte quand la feuille change après coup : à confirmer (q. 108) |
| R77 | **Produits ajoutés par le manager (Réglages → onglet « Produits », code gérant).** Le manager ajoute lui-même un produit à la **commande**, sans import de tarif. **Règle du lot : aucun comportement actuel n'est modifié** — un produit ajouté se comporte comme son équivalent d'aujourd'hui. **Quatre sortes** : (1) **produit simple** — nom, rayon (parmi les rayons **du comptoir** en vente, à la pièce ; jamais un rayon traiteur ni sur commande), prix à la pièce, « montrer dans la grille de départ » ; (2) **gâteau à tailles fixes seulement** — une tuile dans la famille « Gâteau », un bouton par taille, rien au-dessus (comme Croûte) ; (3) **gâteau à tailles fixes puis prix par personne** — tailles fixes au prix exact, non modifiable, jusqu'à 8 parts (R60) ; les autres tailles au prix par personne (comme la Crème fraîche) ; il apparaît comme une carte de la grille, sans tuile en plus ; (4) **gâteau au prix par personne** — prix plancher, minimum de parts bloquant facultatif (comme le Layer Cake). Un gâteau ajouté **ne demande ni goût** (son nom est sa recette — choix approuvé) **ni forme** (carré / rond — question 127). **Nom** : 60 caractères au plus. **Prix** en centimes entiers, dans le tarif versionné à partir du jour de l'ajout, tracés avec le prénom du manager (redemandé à chaque fois, jamais retenu). Un **récapitulatif** est montré avant d'enregistrer. **Changer un prix** : il vaut **à partir du lendemain** (un prix en vigueur n'est jamais réécrit) ; les commandes déjà prises gardent leur prix. **Retirer / remettre** : jamais effacé ; un produit retiré n'est plus proposé pour une nouvelle ligne, les commandes déjà prises restent lisibles, modifiables et imprimables. Pour un gâteau : ajouter une taille, retirer / remettre une taille, ajouter un prix par personne plus tard. **Corriger le nom** : seulement tant qu'aucune commande ne porte le produit. Une commande prise avant le jour de l'ajout d'un gâteau n'est pas touchée. **Refus** (tous bloquants, chacun avec sa sortie) : champ manquant ; nom de plus de 60 caractères ; prix nul, négatif ou illisible ; nom déjà au tarif dans ce rayon (« Voir ce produit » / « Le remettre en vente » / « Changer le nom ») ; taille hors des tailles standard (« Passer à N parts ») ; taille fixe de plus de 8 parts avec un prix par personne ; taille en double ; retrait de la dernière taille d'un gâteau sans prix par personne (retirer tout le gâteau) ; nom à corriger alors qu'une commande porte le produit. **Import de tarif** : un produit ajouté dans les réglages reste géré dans les réglages ; l'import ne le modifie, ne l'archive et ne le signale jamais ; si un fichier de tarif porte le même produit, la ligne du fichier est **ignorée et signalée**. **Pas dans ce lot** : produit au kilo, traiteur salé à minimum (régime B), pièce montée / Number Cake / suppléments, modification d'un produit venu du tarif importé, liste de comptage du soir (LOI 10 : liste séparée), lien avec le fournil, retrait du prix par personne d'un gâteau existant. Accès : manager seulement (vérifié à l'écran et au serveur). Le lien gâteau → tailles est une donnée, jamais déduit du nom | 🔴 | `ERR_CHAMP_OBLIGATOIRE` · `ERR_NOM_TROP_LONG` · `ERR_PRIX_INVALIDE` · `ERR_PRODUIT_DEJA_AU_TARIF` · `ERR_TAILLE_AJOUT_NON_STANDARD` · `ERR_TAILLE_FIXE_TROP_GRANDE` · `ERR_TAILLE_EN_DOUBLE` · `ERR_DERNIERE_TAILLE` · `ERR_PRODUIT_DEJA_COMMANDE` · `INFO_GERE_DANS_REGLAGES` | **oui — propriétaire 30/11/2026** · liste des tailles standard vidée : **non** (q. 123) · prix mal tapé corrigé le jour même : **non** (q. 124) · retirer le prix par personne d'un gâteau : **non** (q. 125) · produit ajouté dans le comptage / le fournil : **non** (q. 126) · forme d'un gâteau ajouté : **non** (q. 127) · « Pâte à sucre » sur un gâteau ajouté : **non** (q. 128) · noms « Pâte à sucre » / « Supplément » : **à refuser ?** (q. 129) · minimum corrigé après création : **non** (q. 130) · écart de prix signalé à l'import : **non** (q. 131) |
| R78 | **« Autre demande » : qui fait ce produit ?** Défaut vu en production le 30/11/2026 (commande 2026-0050 : « Matadi individuels — 10 pièces », pas déclaré gâteau, parti sur le papier de l'**atelier** au lieu du pâtissier). Sur toute ligne « Autre demande », juste après « C'est un gâteau ? » (qui reste **inchangée** : parts, goût, compte des gâteaux), le vendeur répond **« Qui fait ce produit ? »** : **Boulanger**, **Cuisine (atelier)**, **Pâtissier** — un, deux ou trois à la fois (cases à cocher, retoucher décoche) — ou **Ne sais pas** (seul : le toucher décoche les postes, toucher un poste le décoche). **Rien n'est coché d'office**, jamais déduit du nom ni de « C'est un gâteau ? ». Sans réponse : **refus** à la saisie de la ligne, « Touchez qui fait ce produit : boulanger, cuisine, pâtissier — ou « ne sais pas ». ». **Papiers** : chaque poste coché reçoit la ligne sur son bon (le boulanger avec son échéance habituelle) ; **Ne sais pas** → les **trois** bons, avec « À FAIRE : POSTE À CONFIRMER ». Mention interne : « à confirmer par le boulanger et l'atelier » (les postes cochés), « à confirmer : qui le fait ? » (Ne sais pas). **Ligne ancienne** (prise avant ce changement, sans réponse) : papiers comme avant (gâteau → pâtissier, sinon atelier), mention « à confirmer par le pâtissier » inchangée ; à la modification de la commande, la question est **reposée**, sans rien deviner. La réponse est enregistrée sur la ligne (rangée, sans doublon) ; la changer change les bons de production (réimpression, historique). Qui fait quoi = donnée (`src/catalogue/postesProduction.ts`) | 🔴 | `ERR_CHAMP_OBLIGATOIRE` · `ERR_SAISIE_INVALIDE` (« Ne sais pas » avec un poste, réponse inconnue : seulement par une donnée abîmée) | **oui — propriétaire 30/11/2026** · mention selon le poste : **à confirmer** (q. 133) · ligne ancienne reposée sans rien deviner : **à confirmer** (q. 134) |
| R79 | **« Fournil à modifier » : alerte urgente au manager.** Une commande **prise, modifiée ou annulée après 13h**, à retirer **le jour même ou le lendemain**, et qui contient un produit **relié au fournil** (tous ceux de `src/catalogue/basesFournil.ts`, pas seulement le rayon Viennoiserie, dérivés compris), prévient le manager **en urgence** sur sa tablette et son téléphone : « URGENT — Fournil à modifier · Commande n° … pour demain : + 30 Croissant, − 12 Couque au chocolat. Touchez pour corriger les prévisions. » **Aucune tolérance** : même 1 pièce alerte (la tolérance de 9 pièces ne vaut que pour le préremplissage des prévisions, R72). Une **baisse** ou une **annulation** alerte aussi (« − 30 »). Le toucher ouvre les prévisions **du jour concerné**. Tant que le manager n'a pas touché **« C'est corrigé »**, un **bandeau rouge** reste au premier plan sur tous ses écrans, et l'écran comme la feuille imprimée du fournil portent « ATTENTION — COMMANDES EN PLUS ». Sans réponse : **une relance à 20h** le jour même. Aucun nom de client dans l'alerte. Heure (13h) et relance (20h) = réglages (`src/domaine/alerteFournil.ts`) ; l'heure retenue est celle où la commande **arrive au serveur**. Rien n'est bloqué : la commande est toujours acceptée | 🟠 | — (alerte, pas un refus) | **oui — propriétaire 03/12/2026** · « C'est corrigé » touché à la main plutôt que déduit des prévisions : **à confirmer** (q. 135) · commande gardée hors ligne, heure d'arrivée retenue : **à confirmer** (q. 136) |
| R80 | **« Fermez le garage » : bouton du manager.** Sur le profil **Manager**, un bouton « Garage » est dans la barre du haut de tous les écrans. **Un toucher** prévient les tablettes des **vendeurs** (dans les 10 secondes) : sirène courte, la tablette **dit à voix haute** « Fermez le garage, s'il vous plaît », et une alerte rouge au premier plan écrit « Fermez le garage, s'il vous plaît. Appuyez sur le bouton pour fermer le garage. » avec **un seul bouton, « J'ai appuyé »**. Sans réponse, la voix **répète chaque minute** ; l'alerte s'éteint seule après **30 minutes**. Le bouton du manager dit « Vendeurs prévenus… », puis « Fermé · 14h32 » (ou « Sans réponse — retoucher »). Pas de capteur sur la porte pour l'instant. Rien n'est bloqué. Durées et phrases = `src/domaine/garage.ts` ; table `AlerteGarage` | 🟠 | — (alerte, pas un refus) | **oui — propriétaire 04/12/2026** · tablette sans voix française : sirène et alerte seules (**à essayer en magasin**) |
| R81 | **Le manager change le prix de n'importe quel produit.** Dans Réglages → Produits → « Prix du tarif », vous **cherchez** un produit de la commande (venu d'un fichier de tarif ou ajouté par vous), vous tapez le **nouveau prix** et votre **prénom**. Le nouveau prix vaut **dès le lendemain** : les commandes d'aujourd'hui gardent l'ancien. L'ancien prix est **conservé**, jamais effacé. Le minimum, le maximum et la TVA du produit restent **ceux d'avant**. **L'unité ne change pas** : un produit au kilo se règle au kilo, un gâteau « par personne » se règle par personne. Un prix « à partir de » reste un **prix minimum**, par personne comme à la pièce (minis sur commande). Si une **date de fin** était déjà prévue pour le produit, elle est **gardée** : votre prix s'arrête le même jour. Un produit qui s'arrête ce soir ne change plus de prix (rien après lui). Prix vide ou à zéro : **refusé**. Prénom vide : **refusé**. Si un autre changement était déjà prévu pour plus tard, **le vôtre le remplace** (message « remplace le prix prévu ») : ce sont alors **les minimums et la TVA de ce changement prévu** qui valent dès demain. **À l'arrivée d'un nouveau fichier de tarif, votre prix gagne** : il est gardé, l'application le dit (« prix du manager gardé »), et le reste du fichier s'applique. Les **minimums, le maximum et l'unité de prix** du fichier ne s'appliquent pas non plus à ce produit : rien n'est changé, l'application le signale à l'import. En revanche, **si le fichier retire le produit du tarif, le retrait s'applique** : votre prix s'arrête à la date du fichier, l'application le signale. **Renommer ou retirer** un produit venu d'un fichier reste **impossible**. Un vendeur n'a pas accès à cet écran | 🔴 | `ERR_PRIX_INVALIDE` · `ERR_CHAMP_OBLIGATOIRE` · `ERR_PRODUIT_INCONNU` · `AVERT_SEUIL_TARIF_IGNORE` · `AVERT_PRODUIT_MANAGER_RETIRE` | **oui — propriétaire 11/12/2026** · un changement déjà prévu est remplacé par votre prix, avec ses minimums dès demain : **à confirmer** (q. 138) · le produit ne suit plus les fichiers de tarif, pour toujours (prix et minimums), sauf un retrait du tarif qui s'applique : **à confirmer** (q. 139) |
| R82 | **Appareil manager : plus de code à retaper sur votre iPhone ou votre Mac.** Vous tapez le code gérant **une seule fois**, en choisissant le profil Manager. L'application demande alors : « Cet appareil est-il **votre** iPhone ou **votre** Mac ? ». **« Non, une tablette du magasin » est la réponse d'office** : rien ne change, l'accès gérant dure 30 minutes comme avant. **« Oui, c'est le mien »** : l'application demande votre **prénom** et le garde sur l'appareil. L'appareil est ensuite reconnu **30 jours sans servir** ; tant que vous vous en servez, il reste reconnu, sans limite. **Il se referme** si vous quittez le profil Manager, si le code gérant est changé (tous les appareils manager sont alors déconnectés) ou si la tablette est désinstallée. Sur un appareil reconnu : la fenêtre du code n'apparaît plus ; les accords (ligne libre, prix sous le minimum, commande sans acompte, goût réservé, taille hors standard) sont signés « Karim - appareil manager » ; votre prénom est **déjà choisi** (modifiable) pour l'auteur d'un brouillon, « Paiement reçu » et l'écran Produits. Si l'appareil n'est plus reconnu, une fenêtre le dit : « Cet appareil n'est plus reconnu comme manager. Saisissez le code pour continuer. ». **Annuler une commande : le code est redemandé à chaque fois, même sur votre appareil** (règle du 11/11/2026 gardée, la plus sûre pour l'instant). **Tablettes des vendeurs : rien ne change** — le prénom y reste à choisir à chaque commande, jamais retenu. Règles : `src/lib/auth/garde.ts` (`sourceAccesGerant`), `src/lib/appareilManager.ts` | 🔴 | — (fenêtre « plus reconnu », pas un refus muet) | **oui — propriétaire 11/12/2026** · annulation sans code sur l'appareil manager : **non** (q. 137) |
| R83 | **Bûches de fin d'année : une tuile par bûche.** Dans « Special fin d'année », 11 bûches passent avant les autres produits : passion exotique, framboise, beurre moka, beurre choco, mousse chocolat, crème fruitée, spéculos, pistache, citron, Matadi chocolat, 3 chocolats. Chaque tuile propose l'individuelle et les tailles 4P, 6P, 8P, 10P, au prix du tarif ; un toucher ajoute la bûche avec son goût. « Passion exotique », « Crème fruitée » et « 3 chocolats » sont de nouveaux goûts, au prix des autres bûches. Les anciens goûts restent possibles en passant par « Bûches 6P » puis le goût. | 🔵 | — | **oui — propriétaire 12/12/2026** |

Les autres points du règlement (tenue, hygiène, pauses, respect, avantages du personnel) ne
bloquent jamais une saisie. Ils apparaissent sous forme de **petits rappels sympathiques**,
pendant un chargement, après une commande validée ou après un inventaire terminé. Jamais
visibles du client.

---

## Décisions du gérant — 15/10/2026

- **Minimum de parts non atteint → refus.** Pas de supplément, pas de dérogation.
  L'application oblige à atteindre le minimum, en proposant la correction en un geste.
- **Capacité de production journalière** : hors périmètre pour l'instant.
- **Heure limite de commande dans la journée** : hors périmètre pour l'instant.
- **Arrondi espèces** : reporté, probablement inutile (l'application n'encaisse pas).
- **Prix de revient / valorisation du stock** : hors périmètre. Le tarif est dans
  l'application pour **fiabiliser la prise de commande**, pas pour valoriser le stock.
- **Accès** : un code par tablette, le nom choisi dans la liste, le code gérant pour les
  prix et les produits (R34, R35).
- **Inventaire et catalogue de commande séparés** (R36).
- **Pavé de l'application** pour tous les chiffres de la commande (R37).
- **Contrôles de cohérence** de la commande (R39 à R46).
- **Règlement intérieur** : acompte d'au moins 50 %, horaires de retrait pâtisserie,
  commande inhabituelle, nom et téléphone, inventaire à 20h00, décompte à la remise
  (R52 à R58).
- **Commande pour le lendemain acceptée**, simple information (R53).
- **Tailles standard des gâteaux simples** : 4, 6, 8, 10, 15, 20, 25, 30 parts (R59).

## Décisions du propriétaire — 18/10/2026

- **Retrait le jour même autorisé** (R2, R53b) : simple information « prévenez l'atelier ».
- **Gâteau à étages** : plus de délai minimum par défaut ; le gérant peut en régler un (R2).
- **Acompte sous 50 %** : accepté avec un avertissement et le bouton « Mettre l'acompte à X € » (R52).
- **Heures d'ouverture du magasin** (6h00 → 20h00, réglables jour par jour et par date) pour
  tous les produits ; la règle « pâtisserie 9h / 12h » est supprimée ; l'heure de retrait
  est facultative (R54).
- **Fermetures** : seul le mardi est fermé, les jours fériés sont ouverts, pas de congés (R1, R1b, R1c).
- **Gâteau simple commandé dans une taille du comptoir, jusqu'à 8 parts** : prix du comptoir, ligne remplacée par le gâteau du comptoir, prix non modifiable (R60). Au-dessus de 8 parts : prix par personne.

## Décisions du propriétaire — 26/10/2026

- **Forme du gâteau** : carré ou rond de 4 à 8 parts, carré d'office au-dessus ; un grand rond = un Layer Cake (R63).
- **Pâte à sucre** : supplément par personne, sur un Layer Cake ou un gâteau carré, gâteau de 20 parts au moins (R64).
- **Matadi chocolat 4P** : ne se fait pas ; Matadi chocolat 6P ou Mousse chocolat 4P à la place (R65).
- **Fraisier et Crème fraîche** : pas de 4 parts, case grisée, à partir de 6 (R65, propriétaire 07/12/2026).

## Décisions du propriétaire — 28/10/2026

- **Une ligne par gâteau** : deux Bavarois = deux gâteaux, chacun ses caractéristiques ; une
  ligne « 2 × » se sépare en un geste (R66).

## Décisions du propriétaire — 11/11/2026

- **Bûches et Cœurs** : un goût obligatoire, choisi dans la liste du produit (R67).
- **Annulation d'une commande** : code du manager et motif obligatoires (R35, R68).

## Décisions du propriétaire — 17/11/2026

- **Croissants et couques au chocolat** : demandés au fournil en plateaux entiers de 36 ; les
  restes se comptent toujours en pièces (R69).
- **Crème fraîche** : goût Vanille par défaut ; un autre goût demande le code du manager (R70).

## Décisions du propriétaire — 19/11/2026 (fournil)

- **Croissant à la pâte d'amande, Couque au chocolat double** : pas de ligne au fournil, leurs
  commandes augmentent le Croissant et la Couque au chocolat (R72).
- **Plateaux des commandes** : *remplacé le 21/11/2026* par un préremplissage modifiable
  (« + N », 1 plateau à 36) — voir R72.
- **Historique** : la part sortie pour les commandes y est écrite (« prévu 48 + 16 ») (R72).

## Décisions du propriétaire — 19/11/2026 (viande, postes)

- **Burgers** : une viande obligatoire (Poulet tenders, Kefta, Viande hachée de poulet), une viande par ligne (R73).
- **Un papier par poste** : pâtissier, atelier, boulanger — seulement les postes concernés (R74).
- **Boulanger** : pain des burgers, pâte du msemen et du meloui (cuits), batbout ; prévenu pour plus de 5 crêpes farcies
  sur la commande ; son papier dit l'heure, 2 heures avant le retrait (R74).
- **Viennoiseries et minis sucrés** : pâtissier (R74).
- **Réimpression** d'un papier seul, en 1 ou 2 exemplaires (R74).
- **Bon BUREAU supprimé** : une commande sort CLIENT, MAGASIN et les postes concernés — 3 papiers pour un
  gâteau seul, 5 au maximum (R74).
- **Gâteau par personne** : à l'écran, sur la fiche et dans le message WhatsApp, il s’écrit « 1 gâteau · 10 personnes » (« personnes », pas « parts »),
  jamais « 10 parts » ou « 10 × » seul, qui se confond avec 10 individuels.

## Décisions du propriétaire — 19/11/2026 (prévisions)

- *(Remplacé le 21/11/2026 par le préremplissage modifiable, R72.)* **Plateaux des commandes déjà dans le champ** : sur l'écran des prévisions, le champ « plateaux » du Croissant et de la
  Couque au chocolat montre d'office les plateaux sortis pour les commandes de l'application (55 couques commandées → 4
  plateaux), et le manager modifie ce total pour y ajouter les siens (R72). Il ne descend pas sous ce que les commandes
  demandent (q. 115).
- **« Commandes pour demain »** : un gâteau vendu par personne ne s'additionne plus en pièces — deux Bavarois de 10 et 12
  personnes se lisent « 1 gâteau · Bavarois — 10 personnes » et « 1 gâteau · Bavarois — 12 personnes », plus « 22 × Bavarois ».

## Décisions du propriétaire — 19/11/2026 (acompte, WhatsApp)

- **Acompte obligatoire** : une commande sans aucun acompte est refusée, avec le bouton « Mettre l'acompte à X € » (la moitié
  du total). N'importe quel montant suffit ; sous 50 % il reste un simple avertissement (R52). Le bouton « Pas d'acompte »
  devient « Sans acompte : code du gérant » : l'accord est noté sur la commande (nom + heure) et revérifié par le serveur.
  Si le réglage « acompte minimum » est mis à 0 %, plus aucun acompte n'est exigé.
- **Plus de « Virement à vérifier »** : un acompte saisi est un acompte reçu, espèces ou virement (il est vérifié tout de
  suite, sinon la commande est annulée). La mention, le groupe de la liste et le bouton « Virement reçu » sont retirés.
- **Commande WhatsApp** : à l'étape Client, « WhatsApp » met le nom « WhatsApp » (modifiable) et n'exige plus le numéro.
  La fiche dit « prise par WhatsApp ».

## Comportements par défaut appliqués en l'absence de réponse

Chacun est marqué `// HYPOTHÈSE À VALIDER` dans le code et visible à l'écran :

1. ~~**Délais** → mariage / pièce montée 5 jours ouvrés~~ → **tranché** (18/10/2026) : aucun délai, sauf réglage du gérant pour un gâteau à étages (R2)
2. **Minimum 10/15 pièces** → par ligne de produit, pas par panier
3. ~~**Acompte** → aucun acompte exigé automatiquement~~ → **tranché** : au moins 50 % (R52)
