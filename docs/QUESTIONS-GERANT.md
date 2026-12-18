# Questions pour le gérant

> Chaque question ci-dessous correspond à une règle que l'application applique **par
> hypothèse** en attendant votre réponse. Une réponse d'une phrase suffit.
> Entre parenthèses : ce que l'application fait en attendant.
> Dès qu'une réponse arrive : la reporter dans `CLAUDE.md` et `docs/REGLES-METIER.md`,
> jamais directement dans le code.
>
> **À traiter en premier : « Accès et comptes » et « Prix sur commande ».**
>
> Les numéros ne changent jamais : une question ajoutée prend le numéro suivant, même si
> elle est rangée plus haut dans la liste.

## Déjà tranché — 26/10/2026

- ✅ **Pâte à sucre : prix fixe de 6,00 € par personne** (« non laisse 6€ »). Ce n'est pas
  un prix « à partir de » : le pâtissier ne peut ni le baisser ni le monter, comme la photo
  et l'écriture.
- ✅ **Forme du gâteau** (Bavarois, Crème fraîche, Entremet, Cake nature) : carré ou rond
  de 4 à 8 parts, carré d'office au-dessus. Un rond plus grand devient un Layer Cake
  (20 parts minimum). (R63)
- ✅ **Pâte à sucre** : un supplément compté par personne, sur un Layer Cake ou un gâteau
  carré, gâteau de 20 parts au moins (« Passer à 20 parts »). (R64)
- ✅ **Matadi chocolat 4P : ne se fait pas.** La commande propose « Passer en Matadi
  chocolat 6P » ou « Prendre Mousse chocolat 4P ». La ligne de votre tarif n'est pas
  supprimée. (R65)
- ✅ **Rond au-dessus de 8 parts → Layer Cake, même en pâte à sucre.** Les gâteaux ronds
  bas en pâte à sucre sont des Layer Cakes ; un Bavarois, une Crème fraîche, un Entremet ou
  un Cake nature ne reçoit la pâte à sucre que s'il est carré. (R63, R64)

## Déjà tranché — 18/10/2026

- ✅ **Retrait le jour même : accepté.** Aucun délai minimum pour le comptoir commandé, les
  plateaux salés et les gâteaux simples. L'application affiche seulement « Commande pour
  aujourd'hui : prévenez l'atelier tout de suite. » Une date passée et le mardi restent
  refusés. *(ancienne question 40)*
- ✅ **Gâteau de mariage et pièce montée : aucun délai minimum par défaut.** Vous pouvez en
  régler un vous-même (nombre de jours ouvrés, dans les réglages). *(ancienne question 17)*
- ✅ **Acompte sous 50 % : accepté**, avec le message « Essayez d'obtenir au moins 50 %
  d'acompte (X €) » et le bouton « Mettre l'acompte à X € ». Le message est gardé avec la
  commande. Un acompte plus élevé que le total reste refusé.
- ✅ **Heures d'ouverture du magasin, pour tous les produits** : par défaut 6h00 → 20h00
  tous les jours, réglables par vous jour par jour et pour une date précise (exemple :
  24 décembre, 6h00 → 16h00). Une heure de retrait en dehors est refusée, avec l'heure la
  plus proche proposée en un geste. L'heure de retrait est facultative. La règle
  « pâtisserie à partir de 9h en semaine, 12h le week-end » est **supprimée** : la
  viennoiserie, les plateaux salés, les jours fériés suivent simplement les heures
  d'ouverture. *(anciennes questions 50, 52 et 56)*
- ✅ **Une même date ne se règle qu'une fois** dans les dates exceptionnelles : l'écran des
  réglages refuse un doublon, la question de deux heures pour un même jour ne se pose
  plus. *(ancienne question 63)*
- ✅ **Seul le mardi est fermé. Les jours fériés sont ouverts, il n'y a pas de congés.**
  Rien n'est inscrit d'office ; une fermeture exceptionnelle reste possible si un jour vous
  en avez besoin. *(ancienne question 15)*

## Déjà tranché — 15/10/2026

- ✅ **Minimum de parts non atteint → refusé.** Pas de supplément. L'application oblige à
  atteindre le minimum, en proposant la correction en un geste.
  *→ Pensez à corriger l'affiche « Gâteaux SIMPLES », qui promet encore un supplément.*
- ✅ Capacité de production journalière : **hors périmètre** pour l'instant.
- ✅ Heure limite de commande dans la journée : **hors périmètre**.
- ✅ Arrondi espèces : **reporté** (l'application n'encaisse pas).
- ✅ Prix de revient / valorisation du stock : **hors périmètre**. Le tarif est dans
  l'application pour fiabiliser la prise de commande, pas pour la comptabilité.
- ✅ **Pas de compte par employé.** Chaque tablette reçoit un code une seule fois, à
  l'installation, et reste connectée plusieurs mois. L'employé choisit son nom dans une
  liste, sans code personnel. Le code gérant n'est demandé que pour changer les prix ou les
  produits. *→ Les questions sur le code personnel, la déconnexion automatique et la
  coupure d'accès d'un employé qui part n'ont donc plus lieu d'être.*
- ✅ **L'inventaire a ses propres produits** : le catalogue de commande n'apparaît jamais
  dans l'inventaire.
- ✅ **Tous les chiffres de la prise de commande se tapent sur le pavé de l'application**,
  comme pour l'inventaire.
- ✅ **Acompte : au moins 50 % du total**, pour toute commande (règlement intérieur).
  *(ancienne question 25 — depuis le 18/10/2026 : conseillé, plus refusé, voir plus haut)*
- ✅ **Commande pour le lendemain : acceptée.** Pas de code gérant. L'application affiche
  seulement « commande pour demain : prévenez l'atelier ». *(ancienne question 49 — le
  jour même est accepté aussi depuis le 18/10/2026)*
- ✅ ~~Heures de retrait pâtisserie réglables jour par jour~~ → remplacées le 18/10/2026
  par les **heures d'ouverture du magasin** (voir plus haut).
- ✅ **Gâteaux simples sur commande : tailles standard 4, 6, 8, 10, 15, 20, 25, 30 parts.**
  Une autre taille est refusée. L'application propose les deux tailles voisines en un
  geste (13 parts → « Passer à 10 » ou « Passer à 15 » ; 1 part → « Passer à 4 »). Le code
  gérant permet une exception, avec son nom enregistré. Vous pouvez changer cette liste.
  *(anciennes questions 12 et 55)*

## Urgent — bloque le développement

### Accès et comptes

1. Combien de tablettes, et faut-il pouvoir en retirer une à distance si elle est perdue ?
   *(en attendant, l'application fait : changer le code de tablette déconnecte toutes les
   tablettes.)*

2. Qui est « responsable » — c'est-à-dire qui peut clôturer un inventaire : vous seul, ou
   plusieurs personnes ?
   *(Une fois clos, un inventaire ne se modifie plus : une correction s'ajoute à côté, avec
   le nom de celui qui la fait.)*

3. Un vendeur peut-il créer seul, au comptoir, un produit avec un prix qu'il choisit ?
   *(en attendant, l'application fait : réservé au gérant.)*

4. Qui a le droit de modifier un prix dans l'application, et à quelle fréquence vos prix
   changent-ils ?

5. Quand on découvre après coup une erreur de prix sur une commande passée, peut-on la
   corriger, et qui ?
   *(en attendant, l'application fait : interdit, le prix passé ne se modifie pas.)*

6. Votre projet sur GitHub est-il privé, et qui y a eu accès jusqu'ici ?

7. Qui a accès aux comptes Supabase et Netlify, et des sauvegardes sont-elles prévues ?

### Prix sur commande

8. Les prix « à partir de » de vos deux affiches remplacent-ils ceux de l'ancienne
    application, qui étaient tous plus bas (par exemple Bavarois 4,00 → 4,50 €/pers,
    Bestella 10 parts 65/85 → 75/90 €) ?
    *(en attendant, l'application fait : l'affiche fait foi.)*

9. Un Bavarois 6 parts **commandé** coûte-t-il le prix du comptoir (31 €) ou 6 × 4,50 =
    27 € ? Un client paie donc 4 € de moins en commandant qu'en vitrine : est-ce voulu ?
    *(en attendant, l'application fait : 6 × 4,50 = 27 €, prix modifiable vers le haut par
    le pâtissier.)*

10. Massepain (6 €, puis 5 € dès 20 parts), Ferrero (5,50 €), crème au beurre (4,50 €),
    tarte et cake (2,50 €), décorations (+5 €) : absents de l'affiche, sont-ils toujours
    valables ?
    *(en attendant, l'application fait : ils ne sont pas repris.)*

11. Le supplément « moins de 6 personnes » existe-t-il encore ? Si oui, combien ?

13. Un prix à 0 € peut-il exister (geste commercial, offert) ?
    *(en attendant, l'application fait : refusé.)*

14. Qui peut autoriser un prix par personne **sous** le prix « à partir de » de l'affiche :
    vous seul, le pâtissier aussi, ou personne ?
    *(en attendant, l'application fait : refusé, sauf autorisation du gérant, avec son nom
    enregistré.)*
    **À savoir** : pour cette autorisation, l'application vérifie le code gérant, mais pas le
    nom tapé à côté. Quelqu'un qui connaît le code peut écrire n'importe quel nom. Est-ce
    suffisant ?

57. Un accord sous le prix « à partir de » donné pour **20 parts** vaut-il encore si la
    commande passe ensuite à **30 parts** ?
    *(en attendant, l'application fait : non, le code gérant est redemandé.)*

42. Une « autre demande » (une ligne libre, hors catalogue) : le vendeur peut-il en fixer
    le prix seul ?
    *(en attendant, l'application fait : il faut l'accord du gérant.)*

43. Un client peut-il convenir d'un prix total **au-dessus** du tarif ?
    *(en attendant, l'application fait : non. Pour monter le prix, on augmente le prix par
    personne. Exemple : 20 parts × 5,00 € = 100 € au lieu de 20 × 4,50 € = 90 €.)*

53. **Commande du personnel** : votre règlement prévoit 10 % de réduction sur les commandes
    pour soi (point 40). Aujourd'hui, l'application refuse tout prix sous le tarif sans le
    code gérant. Faut-il une case « commande personnel » qui applique les 10 % ?
    *(en attendant, l'application fait : il faut le code gérant.)*

### Jours de fermeture et délais

16. Peut-il vous arriver d'ouvrir un jour normalement fermé (par exemple le mardi avant
    Noël) ?
    *(en attendant, l'application fait : aucune ouverture exceptionnelle n'est prévue, le
    mardi est toujours refusé.)*

41. Une date de retrait **déjà passée** doit-elle être refusée ?
    *(en attendant, l'application fait : refusée.)*

51. L'inventaire doit-il commencer à l'**heure de fermeture du jour** (celle que vous
    réglez dans les heures d'ouverture : 20h00 par défaut, 16h00 un 24 décembre réglé
    ainsi), ou toujours à 20h00 ?
    *(en attendant, l'application fait : l'heure de fermeture du jour ; un inventaire
    commencé avant est signalé, pas refusé.)*

64. Un client peut-il retirer sa commande **pile à l'heure de fermeture** (20h00 quand vous
    fermez à 20h00), ou faut-il un peu de marge (par exemple 19h45 au plus tard) ?
    *(en attendant, l'application fait : 20h00 est accepté, 20h01 est refusé avec 20h00
    proposé.)*

61. **Gâteau simple** : l'application range dans cette famille tout gâteau sur commande
    au prix par personne, sans minimum de parts et sans étages. Layer Cake, Number Cake,
    mariage et pièce montée gardent leurs propres minimums, sans tailles imposées. Est-ce
    juste ?
    *(en attendant, l'application fait : exactement cela. Un Layer Cake de 22 parts passe.)*

62. Si vous **videz la liste des tailles standard**, faut-il accepter toutes les tailles ?
    *(en attendant, l'application fait : oui, plus aucune taille n'est imposée.)*

54. **Inventaire avant 20h00** : votre règlement dit « jamais avant ». L'application, elle,
    prévient seulement. Faut-il le refuser, sauf code gérant ?
    *(en attendant, l'application fait : un message prévient, l'inventaire continue.)*

## Important — change le comportement de l'application

### Minimums

18. Le minimum de 10 pièces s'applique-t-il par produit, ou au total de la commande ?
    *(en attendant, l'application fait : par produit.)*

19. Mini cêpe farcie, mini bestella, mini briwate/cigare : l'affiche ne donne aucun minimum,
    l'ancienne application imposait 10. Lequel est le bon ?

20. « Mini morceau pâtisserie » correspond à quel produit de l'affiche : minimum 10 ou 15 ?

21. Number Cake : comment compte-t-on les symboles ? « 18+ », est-ce 3 symboles (45 parts) ?
    *(en attendant, l'application fait : chaque caractère visible compte. « 18+ » =
    3 symboles × 15 = 45 parts minimum.)*

22. Le grand pain surprise à 20 € comprend-il les sandwichs, ou se paient-ils en plus ?

60. Suppléments Photo / Écriture « une fois par gâteau » : qu'est-ce qui compte comme un
    gâteau ? *(en attendant, l'application fait : un gâteau sur commande = un gâteau, quel
    que soit le nombre de parts ; un plateau de minis sur commande = un gâteau ; au
    comptoir, chaque pièce du rayon pâtisserie = un gâteau. Plus de photos que de gâteaux,
    ou une photo sans gâteau : refusé.)*

59. **Grand pain surprise au-delà de 20 sandwichs** : faut-il seulement prévenir, ou
    refuser ?
    *(en attendant, l'application fait : elle prévient et propose d'ajouter un 2e pain,
    sans bloquer.)*

### Prix et dates

23. Les prix « à partir de » montent selon quoi (étages, décor, délai) ? Y a-t-il une
    grille, ou est-ce au cas par cas avec le pâtissier ?

24. Le tarif « 09/2026 » s'applique-t-il à partir du 01/09/2026 ? Et depuis quand vos deux
    affiches sont-elles en vigueur ?
    *(en attendant, l'application fait : affiches en vigueur depuis le 15/10/2026.)*

44. Une erreur dans un tarif découverte après coup : faut-il pouvoir corriger le tarif
    « depuis le début » ? Si oui, qui, et comment ?
    *(en attendant, l'application fait : un nouveau tarif ne compte qu'à partir
    d'aujourd'hui. Les commandes déjà prises gardent leur prix.)*

26. **Périodes de pointe** (fin d'année, Ramadan/Aïd, communions, fête des mères) : vos
    délais s'allongent-ils ? De combien ?

27. Les produits **« Special fin d'année »** sont disponibles de quelle date à quelle date ?

## Organisation et données

### Clients et impression

28. Combien de temps garder le nom et le téléphone d'un client : 30 jours après le retrait,
    ou plus longtemps (litige, comptabilité) ?
    *(en attendant, l'application fait : ils sont effacés 30 jours après le retrait.)*

29. Les exemplaires BUREAU, MAGASIN et ATELIER du ticket ont-ils besoin du téléphone du
    client ?

30. L'imprimante Star sera-t-elle branchée sur le réseau du magasin, et peut-on limiter
    son accès à ce seul réseau ?

47. Numéro de téléphone du client : l'application accepte sans remarque les numéros belges
    (02 123 45 67, 0470 12 34 56) et internationaux (+33…, +212…). Pour tout autre format,
    elle prévient mais laisse passer. Est-ce suffisant ?

### Suivi des commandes

58. Les **commandes prises avant la mise à jour** de l'application : leur modification
    doit-elle être réservée au gérant ?

45. Une commande « à imprimer » peut-elle passer directement à « remise au client », sans
    avoir été imprimée ?
    *(en attendant, l'application fait : non, il faut d'abord l'imprimer.)*

### Catalogue et libellés

31. **TVA** : faut-il deux taux par produit (6 % à emporter / 12 % sur place) ? À confirmer
    avec votre comptable. Faut-il l'afficher sur le bon de commande ?
    *(en attendant, l'application fait : aucun taux n'est appliqué.)*

32. **« Bastella »** (votre Excel) ou **« Bestella »** (votre affiche) : quelle orthographe
    affiche-t-on ?

33. **« Ecriture »** (votre Excel) ou **« Écriture simple »** (votre affiche) : quel nom
    affiche-t-on ?

34. Dans votre Excel, « Piccolo blanc » apparaît deux fois dans les favoris, et « CRABE |
    SURIMI » contient des caractères invisibles : peut-on nettoyer le fichier ?
    *(en attendant, l'application fait : les noms sont repris tels quels, à la lettre.)*

48. Les produits sur commande doivent-ils s'afficher dans un ordre à vous (les plus vendus
    en premier, par exemple) ?
    *(en attendant, l'application fait : même ordre que votre fichier Excel.)*

35. **Allergènes** : disposez-vous déjà des fiches par produit ? La réglementation
    européenne impose de pouvoir les communiquer, et l'application peut les porter sur les
    bons de commande.

### Inventaire

36. Vos produits ont-ils des **codes-barres** fournisseur exploitables, ou faut-il imprimer
    vos propres étiquettes ? *(Un rouleau Dymo/Brother et un code interne à 4 chiffres
    suffisent.)*

37. Combien de **zones/emplacements** dans le dépôt, et dans quel ordre physique les
    parcourt-on en comptant ?

38. Sur quels écarts d'inventaire voulez-vous un **motif obligatoire** (casse, invendu jeté,
    offert, consommation personnel) ? C'est ce qui transforme un écart en information utile.

39. **Dates limites de consommation sur le rayon frais.** Vos salades (thon, poulet,
    américain, crevettes) et vos boissons portent une date au-delà de laquelle elles ne se
    vendent plus. Aujourd'hui, personne ne sait combien de barquettes arrivent à échéance
    cette semaine — on s'en aperçoit le jour où il faut les jeter.
    **La proposition** : au moment de compter, l'employé saisit en plus la date la plus
    courte qu'il voit sur l'étagère. Deux jours avant, l'application prévient : « 8 salades
    crevettes à écouler avant jeudi » — vous avez encore le temps de les mettre en avant ou
    de les intégrer à un plateau, au lieu de les perdre.
    **La question** : est-ce que ça vaut le geste supplémentaire au comptage, et sur quels
    rayons ? *(Proposition : uniquement Frigo-S, pas sur le pain ni la viennoiserie.)*

46. **Quantités étonnantes au comptage.** L'application prévient (sans bloquer) quand un
    employé tape plus de 2000 pièces, ou plus de 4 fois ce qu'on compte d'habitude pour ce
    produit. Exemple : 400 croissants alors qu'on en compte 80 d'habitude → « Vérifiez ».
    Ces seuils vous conviennent-ils ?

- ❓ **Minis sur commande (tartelette, bavarois, éclair / mille-feuille) : faut-il un goût ?**
  Aujourd'hui l'application les traite comme des assortiments, sans goût obligatoire (R62).
- ❓ **« Morceau praline » dans la liste des entremets** : c'est le nom du tarif (catégorie
  Individuelle). Pour un entremet entier, voulez-vous l'appeler autrement (« Praliné ») ?
  Modifiable dans Réglages → Entremets.

### Gâteaux sur commande — forme, pâte à sucre, Matadi (26/10/2026)

65. **« Carré » ou « Carré / rectangle » ?** Vos gâteaux carrés sont souvent rectangulaires.
    Le bouton et le bon disent « Carré » : le pâtissier comprend-il « carré ou rectangle » ?
    *(en attendant, l'application fait : « Carré » veut dire carré ou rectangle.)*

66. *(Mise à jour du 19/11/2026 : un Bavarois commandé en 10 parts n'est plus le Bavarois 10P
    du comptoir — il est au prix par personne, carré d'office. Le reste de la question tient.)*
    **Bavarois 10 parts** : il devient le Bavarois 10P du comptoir (prix du comptoir), et
    au-dessus de 8 parts il est carré d'office. Le Bavarois 10P de la vitrine est-il bien
    carré / rectangle ? Et un gâteau de la vitrine commandé directement (Bavarois 6P choisi
    au comptoir, sans passer par « gâteau sur commande ») : faut-il aussi demander la forme ?
    *(en attendant, l'application fait : Bavarois 10P carré d'office ; pas de forme demandée
    pour un gâteau de vitrine choisi directement.)*

67. **Pâte à sucre sur un Number Cake ou une pièce montée** : est-ce possible ?
    *(en attendant, l'application fait : non, seulement sur un Layer Cake, un Bavarois, une
    Crème fraîche, un Entremet ou un Cake nature — carré, 20 parts au moins.)*

68. **Pâte à sucre et photo, ou pâte à sucre et écriture, sur le même gâteau** : est-ce
    possible ? *(en attendant, l'application fait : oui, rien ne l'empêche.)*

69. **Layer Cake, Number Cake, pièces montées** : faut-il aussi demander une forme
    (rond / carré) ? *(en attendant, l'application fait : non, pas de forme demandée.)*

70. **Rond au-dessus de 8 parts → Layer Cake** : le goût choisi est-il toujours possible en
    Layer Cake ? Pour un **Entremet** (une recette : Saint-Michel, Javanais…), quel goût de
    Layer Cake proposer ? *(en attendant, l'application fait : le goût d'un Bavarois ou d'une
    Crème fraîche est gardé ; pour un Entremet, le goût du Layer Cake est redemandé.)*

71. **Bûches 4P et Cœurs 5P au goût « Matadi »** (rayon fin d'année) : sont-ils possibles,
    alors que le Matadi chocolat 4P ne l'est pas ?
    *(en attendant, l'application fait : oui, rien n'est changé pour les bûches et les cœurs.)*

### Galerie de photos de modèles (26/10/2026)

Relevé en transcrivant les notes que vous avez écrites dans les noms des photos
(`src/catalogue/photosModeles.ts`). Aucun prix n'est repris de ces notes tant que vous ne
l'avez pas confirmé ici.

72. **Pâte à sucre « carré » (G068, G122, G134, G196)** : sur quel gâteau de base ces
    modèles sont-ils faits (Bavarois, Crème fraîche, Entremet ou Cake nature carré) ?
    *(en attendant, l'application fait : ces 4 photos ne sont pas dans la galerie.)*

73. **Layer Cake triple chocolat « 6,5 par part » (G010)** : votre tarif dit Layer Cake à
    partir de 5,00 € par personne. Le triple chocolat est-il toujours à 6,50 € par personne ?
    *(en attendant, l'application fait : prix « à partir de » du Layer Cake, que le pâtissier
    peut monter.)*

74. **Pochage « 5 euros » (G050, Crème fraîche)** : ce supplément n'est pas dans votre tarif.
    5,00 € par gâteau ? À ajouter au tarif ?
    *(en attendant, l'application fait : rien n'est ajouté ; la photo porte la note
    « Pochage (supplément à confirmer) ».)*

75. **Moelleux avec Smarties et Maltesers (G104)** : est-ce la « Tarte Moelleux 6P » du
    comptoir ? Le supplément Smarties / Maltesers coûte combien ?
    *(en attendant, l'application fait : la photo choisit la Tarte Moelleux 6P, sans
    supplément ; la photo porte la note « supplément à confirmer ».)*

76. **« Demi layer cake » (G011)** : qu'est-ce que c'est, et quel prix / quel minimum ?
    *(en attendant, l'application fait : Layer Cake normal, 20 parts minimum, note « Demi
    layer cake · Déco à valider sur WhatsApp ».)*

77. **Bavarois citron (G042)** : le citron n'est pas dans les goûts du Bavarois sur votre
    affiche (fraise, framboise, mangue, passion). Est-il possible sur commande ?
    *(en attendant, l'application fait : la photo choisit le Bavarois sur commande ; le goût
    reste à saisir.)*

78. **Entremet sur deux étages (G075)** : prix de l'Entremet par personne, ou prix de la
    Pièce montée 2 étages (40 parts minimum) ?
    *(en attendant, l'application fait : Entremet, comme vous l'avez rangé.)*

79. **Forêt noire ronde et Tiramisu « même prix que l'entremet » (G065, G071)** : faut-il
    les ajouter à la liste des recettes d'entremet (Réglages → Entremets) ?
    *(en attendant, l'application fait : la photo choisit l'Entremet ; la recette reste à
    choisir dans la liste actuelle.)*

80. **Photos sans produit au tarif** : la vendeuse choisit le produit elle-même pour
    - les **bûches** (4P, 6P, 8P, 10P ou bûchette : impossible à voir sur la photo) ;
    - la **tarte aux fraises** (G047) : Croûte fraises 6P ou 8P ?
    - la **tarte banane** (G081) et la **tarte citron meringuée** (G107) : pas au tarif ;
    - les **éclairs « Bonne Année »** (G083), les **gros macarons** (G101), les
      **pâtisseries individuelles** (G115, G139) et l'**assortiment** (G144) : pas au tarif
      sur commande.
    Faut-il créer ces produits, et à quel prix ? Même question pour les photos du dossier
    « Nouveaux produits » : mini choux (« 3 € pièce »), gâteau cœur (« 6,5 »), cupcake avec
    photo, macarons, macarons burger.
    *(en attendant, l'application fait : ces photos restent dans la galerie, sans produit
    choisi d'office ; les « nouveaux produits » ne sont pas dans la galerie.)*
    Les petits carrés G009 et G015 sont rangés en **Mini bavarois** : est-ce juste ?

81. **Note d'une photo : les chiffres à virgule sont refusés** (« 6,5 », « 3.90 »).
    Quand vous ajoutez ou modifiez une photo, la note ne peut contenir aucun prix : ni « € »,
    ni « euro », ni un nombre suivi de « eur » ou « cts », ni un nombre à virgule.
    « 2 étages » ou « 20 parts » restent acceptés. Avez-vous besoin d'écrire un nombre à
    virgule qui n'est pas un prix (par exemple « 1,5 kg ») dans une note ?
    *(en attendant, l'application fait : elle refuse le nombre à virgule — écrivez le prix
    dans le tarif, jamais sur la photo.)*

82. **« Autre demande » qui est un gâteau : faut-il un minimum de parts ?** Depuis le
    28/10/2026, une ligne « Autre demande » demande « C'est un gâteau ? ». Si oui, la quantité
    devient un nombre de parts et un goût est obligatoire.
    *(en attendant, l'application fait : aucun minimum de parts pour un gâteau libre.)*

83. **Number Cake : quels caractères comptent comme un chiffre ou une lettre ?** « 2 5 »,
    « 2-5 » et « 25 » comptent tous 2 (15 parts chacun).
    *(en attendant, l'application fait : espaces, tirets, points, virgules et barres ne
    comptent pas ; « + » compte comme un symbole.)*

84. **« Retrait en retard » : à partir de quand ?** Aujourd'hui, une commande est en retard
    le lendemain de son jour de retrait. Faut-il la marquer en retard dès le jour même, une
    fois l'heure de retrait passée ?

85. **« Mettre en vente » une commande non retirée : comment ?** (demande du propriétaire,
    28/10/2026, pour que les retards ne s'accumulent pas)
    - Qui peut le faire : tout vendeur, ou le manager seulement ?
    - Quand : seulement en fin de journée (après la fermeture), ou à tout moment pour une
      commande en retard ?
    - Ensuite : la commande sort de la liste et garde la trace « mise en vente le … par … » ?

86. **L'acompte d'une commande mise en vente** : il est gardé par le magasin ? Et si le client
    revient après la mise en vente, que lui dit-on ?

87. ✅ **Répondu le 19/11/2026** — au-dessus de 8 parts, tout gâteau commandé est au prix
    par personne : un Fraisier de 10 parts = 10 × le prix par personne du Bavarois, et il
    s'écrit « Fraisier ». Ce qui suit est l'ancienne question, gardée pour mémoire.
    **Bavarois goût Fraisier en 10 parts** : le comptoir ne fait le Fraisier qu'en 4P, 6P et
    8P. Un Bavarois commandé en 10 parts au goût Fraisier se fait-il, et à quel prix ?
    *(en attendant, l'application fait : il se vend comme le Bavarois 10P du comptoir, à son
    prix, et s'écrit « Fraisier 10P » à l'écran et sur le bon. Les autres goûts du comptoir
    (framboise, mangue, passion, Matadi, mousse chocolat) en 10 parts : Bavarois 10P avec le
    goût sur le bon.)*

88. **Bavarois goût Matadi chocolat en 4 parts** : le Matadi commence à 6P (votre décision du
    26/10). *(en attendant, l'application fait : refus avec deux boutons, « Passer en Matadi
    chocolat 6P » ou « Prendre Mousse chocolat 4P », comme au comptoir.)*

89. **Une écriture par gâteau : 2 Bavarois 6P du comptoir sur la même ligne, une seule écriture**
    saisie — faut-il écrire le même texte sur les deux gâteaux (2 suppléments Écriture), ou sur
    un seul ? *(en attendant, l'application fait : le même texte sur chaque gâteau de la ligne,
    donc 2 suppléments ; pour deux textes différents, saisir deux lignes. Même logique pour la
    photo à imprimer.)*
    **Réponse du propriétaire (28/10/2026)** : 2 Bavarois sont **2 gâteaux différents**, chacun
    avec ses propres caractéristiques (goût, forme, écriture, photo) : une ligne par gâteau.
    Les commandes actuellement en base sont des tests.
    **Appliqué (28/10/2026)** : chaque gâteau a sa ligne. Toucher deux fois « Bavarois 6P »
    met deux gâteaux au bon (jamais « 2 × ») ; une ancienne ligne « 2 × Bavarois 6P » est
    refusée avec le bouton « Séparer en 2 gâteaux » (goût, forme, photo de modèle et
    précision copiés ; écriture et photo à imprimer sur le premier, à demander pour l'autre).
    Une écriture = un supplément Écriture, par gâteau qui en porte une (R66).

90. **Commande gardée sur la tablette (coupure réseau) : jusqu'à quand l'accepter ?** Une
    commande prise hors ligne part toute seule au retour du réseau, au tarif du jour où elle
    a été prise.
    *(en attendant, l'application fait : jusqu'à 7 jours après la prise, elle est acceptée au
    prix de ce jour-là ; au-delà, elle est refusée et reste « à reprendre » sur la tablette
    avec le message « Rappelez le client pour la confirmer, puis prenez-la de nouveau ».)*

91. **Commande gardée sur la tablette dont le jour de retrait est passé à son arrivée** (prise
    lundi pour mercredi, réseau revenu jeudi).
    *(en attendant, l'application fait : refusée à l'arrivée, « date déjà passée », elle reste
    « à reprendre » sur la tablette — personne ne l'a produite. Faut-il plutôt l'enregistrer
    quand même, pour la trace ?)*

92. **Délai d'un gâteau à étages pour une commande gardée sur la tablette** : compté depuis
    la prise (devant le client) ou depuis son arrivée au magasin (quand l'atelier l'apprend) ?
    *(en attendant, l'application fait : depuis la prise. Sans effet tant que le délai réglé
    reste à 0 jour.)*

93. **Une ligne par gâteau : aussi pour les petites pièces de fin d'année ?** La règle « un
    gâteau = une ligne » (n°89) s'applique à tout le rayon gâteaux du comptoir, donc aussi à
    la **Bûchette** et aux **Petit Cœurs** (rayon « Special fin d'année ») : 6 bûchettes = 6
    lignes, chacune son goût et son écriture. *(en attendant, l'application fait : une ligne
    par pièce, comme pour un Bavarois — c'est le plus sûr pour l'atelier, mais plus long à
    saisir. Faut-il les traiter comme des pâtisseries individuelles, « 6 × Bûchette » sur une
    ligne, sans écriture ?)*

94. **Commande sans heure de retrait : quand est-elle en retard ?** Depuis le 29/10/2026, une
    commande passe « En retard » (orange) dès son heure de retrait passée, puis en rouge à 19h
    si elle était prévue avant 19h. *(en attendant, l'application fait : une commande sans
    heure est comptée « avant 19h » : rien dans la journée, rouge à 19h.)*

### Annulation d'une commande, goût des Bûches et des Cœurs (11/11/2026)

95. **Que devient l'acompte d'une commande annulée ?** Rendu au client, gardé par le
    magasin, gardé seulement si l'annulation arrive trop tard (à partir de quand) ? Même
    sujet que l'acompte d'une commande « mise en vente » (n°85 et n°86) : une seule règle
    pour les deux, ou deux règles ?
    *(en attendant, l'application fait : l'annulation est acceptée et la vendeuse lit
    « Acompte de 45,00 € reçu — voyez avec le manager ce qu'il devient. » L'application ne
    calcule rien et ne rend rien toute seule.)*

96. **Commande annulée alors que le bon est déjà imprimé : faut-il prévenir l'atelier
    autrement ?** Par exemple imprimer un bon « ANNULÉE » à l'atelier, ou l'afficher sur la
    liste de production.
    *(en attendant, l'application fait : la vendeuse lit « Le bon est déjà imprimé —
    retirez-le de l'atelier. » Rien n'est imprimé ni envoyé à l'atelier.)*

97. **Bûches et Cœurs : un goût qui n'est pas dans la liste du produit, on l'accepte ?**
    L'écran ne propose que les goûts écrits sur votre tarif, plus « Au choix du pâtissier ».
    *(en attendant, l'application fait : si un autre goût est quand même tapé à la main, il
    est accepté, comme pour un Bavarois — l'application ne juge pas le mot. Faut-il au
    contraire le refuser et obliger à choisir un goût de la liste ?)*

### Prévisions de viennoiserie en plateaux (17/11/2026)

98. **Le repère « semaine passée », traduit en plateaux : on arrondit comment ?** Le
    manager demande désormais les croissants et les couques au chocolat en plateaux de 16.
    Le bouton qui reprend la moyenne des jours passés doit la traduire en plateaux.
    *(en attendant, l'application fait : arrondi au plateau le plus proche, au moins 1 —
    40 pièces deviennent 3 plateaux, 39 pièces deviennent 2. Faut-il plutôt toujours
    arrondir au-dessus, pour ne jamais manquer ?)*

99. **D'autres viennoiseries se sortent-elles aussi par plateau ?** Pour l'instant :
    Croissant et Couque au chocolat, 16 pièces par plateau. Croissant au chocolat, Croissant
    aux amandes, Couque au beurre… restent à la pièce. *(La contenance est un réglage par
    produit : en ajouter un ne demande aucun changement de l'écran.)*

### Crème fraîche à la vanille (17/11/2026)

100. **La règle « vanille, sinon le manager » vaut-elle aussi pour une Crème fraîche 6 ou 8
     parts (la taille du comptoir) ?** *(en attendant, l'application fait : oui, partout où
     on choisit le goût d'une Crème fraîche sur commande ; « Au choix du pâtissier » demande
     aussi le code du manager.)*

### Gâteaux du comptoir en accès direct (19/11/2026)

101. ~~Croûte (fraises, framboises, fruits) en 10 parts : à quel prix ?~~ **Répondu le
     07/12/2026 : 40 €** (les trois). La tuile « Croûte » propose 6P, 8P et 10P.

102. **Les tartes (riz, fromage, pommes…) doivent-elles avoir leur tuile en accès direct ?**
     Elles n'existent qu'en 6P. *(en attendant, l'application fait : elles restent dans le
     rayon « Gâteaux et tartes » et se trouvent par la recherche.)*

103. **Bavarois fraise, Bavarois chocolat au lait praliné, Fleur caramel chocolat en gâteau
     entier : les noms sont-ils bien écrits ?** Ils n'ont pas de ligne en gâteau entier dans
     l'Excel ; vous avez dit « même prix que le Bavarois framboise » et « que la Forêt
     noire ». *(en attendant, l'application fait : trois tuiles, vendues au prix du Bavarois
     — 4P, 6P, 8P du comptoir, prix par personne au-dessus —, avec ces noms à l'écran et sur
     le bon. Si un jour leur prix diffère de celui du Bavarois, il faudra une ligne au
     tarif.)*

104. **Sablé breton en gâteau entier : à quel prix ?** L'Excel ne l'a qu'en viennoiserie, à la
     pièce. *(en attendant, l'application fait : pas de tuile ; la pièce se commande dans le
     rayon Viennoiserie.)* La tarte citron meringuée n'est pas ajoutée (votre réponse du
     19/11/2026 : « mets pas s'il n'y a pas »).

### Commandes de viennoiserie sur la feuille du fournil (19/11/2026)

105. **Le plateau ajouté pour une commande : il part plein ? Complété avec quoi ?** Quand
     les commandes dépassent de 5 pièces ou plus, un plateau est ajouté ; il reste des
     places (11 pour 5 pièces). *(en attendant, l'application fait : le plateau part plein,
     complété par la sorte la plus commandée ce jour-là — Croissant en cas d'égalité — et
     ce surplus va à la vente. Quand 1 à 4 pièces sont « prises sur la vente normale »,
     elles sont retirées de cette même sorte.)*

106. **« Couque au chocolat double » : quel nom exact dans votre Excel ?** Vous avez donné
     le prix (1,90 €) le 19/11/2026. Elle n'est pas encore au tarif : les vendeurs ne
     peuvent pas la commander. *(en attendant : le lien vers la Couque au chocolat est prêt
     mais éteint ; il s'allumera avec le prochain fichier de tarif qui la contient.)*

107. **« Pain chocolat » (tarif) et « Couque au chocolat » (fournil) : c'est bien le même
     produit ?** *(en attendant, l'application fait : oui — une commande de Pain chocolat
     s'ajoute à la Couque au chocolat du fournil.)*

108. **Une commande arrive, change ou est annulée alors que le pâtissier a déjà sa
     feuille : faut-il le prévenir ?** Votre réponse du 19/11/2026 : c'est rare, pas de
     traitement spécial. *(l'application fait : la feuille se met à jour toute seule dans
     la minute et la ligne est marquée « nouveau » ; pas d'alerte, pas de blocage. Une
     journée passée n'est plus modifiée.)*

109. **Tableau de bord : la part des commandes doit-elle y apparaître aussi ?** L'historique
     des prévisions la montre (« prévu 48 + 16 pour les commandes »). *(en attendant : le
     tableau de bord compare encore la production à la seule demande du manager.)*

### Viande des burgers (19/11/2026)

110. **Viande obligatoire : est-ce bien ces trois produits, et ce minimum ?** Vous avez donné
     les viandes (poulet tenders, kefta, viande hachée de poulet) et « une viande par ligne ».
     *(en attendant, l'application fait : la viande est demandée pour Burger, Mini-Burger du
     comptoir et Mini burger sur commande — pas pour le batbout farci, le wrap ni la crêpe ; et
     le minimum de 10 mini burgers se compte sur le total des lignes du même burger, donc
     15 kefta + 5 tenders est accepté.)*

### Un papier par poste (19/11/2026)

111. **Qui fait les pains, et le reste du rayon Oriental ?** Vous avez dit : pain des burgers,
     msemen, meloui, batbout → boulanger ; viennoiseries et minis sucrés → pâtissier.
     *(en attendant, l'application fait : tous les pains du rayon Boulangerie sortent sur le
     papier du boulanger ; harcha, baghrir, makla et pâtisseries orientales au kilo sur celui
     du pâtissier.)*
112. **Grand pain surprise et mini-sandwichs garnis : le boulanger doit-il être prévenu pour
     le pain ?** *(en attendant : atelier seul, le boulanger n'a pas de papier pour eux.)*
113. **Les papiers pâtissier / atelier / boulanger sortent sans aucun prix. C'est bien ce que
     vous voulez ?** Avant, le bon ATELIER portait les prix et le total. *(en attendant : pas
     de prix sur les papiers de production ; CLIENT et MAGASIN gardent tout.)*
114. **L'échéance du boulanger (2 heures avant) : faut-il aussi une heure pour l'atelier et le
     pâtissier ?** *(en attendant : seul le boulanger a son heure, les autres lisent l'heure
     de retrait.)*

### Prévisions : plateaux des commandes (19/11/2026)

115. **Le manager doit-il pouvoir demander MOINS de plateaux que ce que les commandes
     exigent ?** *(en attendant : le champ montre les plateaux des commandes et il peut en
     ajouter ; s'il tape moins, le champ revient au nombre des commandes — pour baisser, il
     faut modifier ou annuler la commande.)*
116. **« Les couques et les autres » : quels autres produits commandés doivent remplir tout
     seuls les prévisions ?** Aujourd'hui seuls Croissant, Croissant à la pâte d'amande et
     Pain chocolat sont reliés à la feuille du fournil. *(en attendant : les autres produits
     commandés restent affichés en haut, dans « Commandes pour demain », sans remplir de
     champ. Donnez la liste, produit commandé → produit de la feuille.)*

### Acompte obligatoire (19/11/2026)

117. **Anciennes commandes sans acompte : faut-il un acompte pour les modifier ?** *(en
     attendant : oui — dès qu'on change les produits, la date ou les montants d'une
     commande restée sans acompte, il faut saisir un acompte ou le code du gérant ; changer
     seulement le nom, le téléphone, l'heure ou une remarque reste possible sans rien.)*

### Commandes cochées « retirées » par le manager (29/11/2026)

118. **Une commande dont le bon n'a jamais été imprimé peut-elle être cochée « retirée » d'un
     geste par le manager ?** *(en attendant : non — la case n'apparaît que sur les commandes
     dont le bon est sorti ; pour les autres, il faut ouvrir la fiche.)*
119. **Faut-il le code du manager pour cocher les commandes retirées ?** *(en attendant : non,
     comme pour les brouillons — les cases n'apparaissent que sur le profil Manager, et
     l'historique de la commande écrit « Cochée par le manager depuis la liste, sans décompte ».)*

### Photo du client dans la commande (29/11/2026)

120. **« Effacer la photo après une semaine » : une semaine après quoi ?** *(en attendant : une
     semaine après le jour de RETRAIT de la commande — pour qu'une photo ne disparaisse pas
     avant que le gâteau soit fait. Une photo jamais rattachée à une commande est effacée une
     semaine après sa réception.)*
121. **Les sauvegardes du serveur gardent 30 jours de copies** : une photo effacée après une
     semaine reste donc dans les copies de sauvegarde jusqu'à leur rotation. *(en attendant :
     laissé ainsi ; dites-le si les photos des clients doivent être exclues des sauvegardes.)*
122. **Faut-il écrire sur le bon du pâtissier qu'une photo du client est dans l'application ?**
     *(en attendant : non — la photo se voit sur la fiche de la commande.)*

### Ajout d'un produit par le manager (30/11/2026)

123. **Si la liste des tailles standard de gâteau est vidée, que doit faire l'ajout d'un gâteau
     à tailles fixes ?** *(en attendant : toute taille est refusée, avec la consigne de choisir
     une taille standard — mieux vaut refuser que créer un gâteau dans une taille que le
     magasin ne fait pas.)*

124. **Un prix mal tapé le jour de l'ajout : peut-on le corriger le jour même ?** Un changement
     de prix ne vaut qu'à partir du lendemain. C'est pourquoi un récapitulatif est montré
     avant d'enregistrer. *(en attendant : un prix faux se corrige pour le lendemain
     seulement. Faut-il permettre la correction le jour même tant qu'aucune commande ne porte
     le produit ?)*

125. **Retirer le prix par personne d'un gâteau ajouté : en avez-vous besoin ?** *(en
     attendant : impossible. On peut ajouter ce prix après coup, mais pas l'enlever. Pour
     arrêter de le vendre, on retire tout le gâteau.)*

126. **Un produit ajouté à la commande doit-il aussi apparaître au comptage du soir, ou sur la
     feuille du fournil ?** Exemple : « Brioche nature ». *(en attendant : non — les listes
     sont séparées, le produit n'est que dans les commandes.)*

127. **Un gâteau ajouté par le manager ne demande pas de forme (carré / rond). Faut-il la
     demander ?** *(en attendant : non — le vendeur ne choisit que la taille ou le nombre de
     parts.)*

128. **Le supplément « Pâte à sucre » est refusé sur un gâteau ajouté. Faut-il l'accepter pour
     certains ?** *(en attendant : refusé sur tous les gâteaux ajoutés — on ne sait pas lesquels
     s'y prêtent.)*

129. **Un gâteau nommé « Pâte à sucre » ou « Supplément » serait pris pour un supplément.
     Faut-il refuser ces noms à l'ajout ?** *(en attendant : rien ne les refuse encore ; à
     éviter. Il faudrait probablement les refuser, avec la consigne de choisir un autre nom.)*

130. **Le minimum de parts d'un gâteau ajouté au prix par personne ne se corrige pas encore
     après sa création. En avez-vous besoin ?** *(en attendant : le minimum choisi à l'ajout
     reste ; l'écran ne permet pas de le changer.)*

131. **Un fichier de tarif contient un produit qui a été ajouté dans les réglages, avec un autre
     prix. L'import doit-il prévenir avec les deux montants ?** *(en attendant : l'import garde
     le prix des réglages et écrit seulement une ligne d'information « géré dans les
     réglages », sans montrer l'écart de prix.)*

132. **Un gâteau ajouté peut-il avoir à la fois des tailles à prix fixe (6P, 8P) et un minimum
     de parts pour le prix par personne (« au-dessus : par personne, à partir de 10 ») ?**
     *(trouvé à l'essai du 30/11/2026 : avec un minimum de 10, les tailles 6P et 8P ne
     pouvaient plus se vendre, le minimum les bloquait. En attendant : l'application refuse
     cette combinaison — le minimum n'existe que pour un gâteau vendu uniquement par
     personne. Un gâteau « 6P / 8P puis par personne » n'a pas de minimum, comme la Crème
     fraîche : 4 parts restent possibles au prix par personne.)*

133. **« Autre demande » : la mention « à confirmer par… » imprimée sur les bons doit-elle
     nommer les postes choisis à « Qui fait ce produit ? » ?** *(en attendant : oui —
     « à confirmer par le pâtissier », « par l'atelier », « par le boulanger », ou tous ceux
     cochés (« à confirmer par le boulanger et l'atelier ») ; « Ne sais pas » : « à
     confirmer : qui le fait ? ». Une ligne prise avant le 30/11/2026 garde « à confirmer
     par le pâtissier ».)*

134. **Commande prise avant le 30/11/2026 et modifiée ensuite : faut-il deviner qui fait une
     « Autre demande » déjà enregistrée ?** *(en attendant : non — la question « Qui fait ce
     produit ? » est reposée, rien n'est coché, même si la ligne porte un goût ; sans
     réponse, la modification est refusée. Tant qu'elle n'est pas modifiée, ses papiers
     suivent la règle d'avant : gâteau → pâtissier, sinon atelier.)*

135. **« Fournil à modifier » : l'alerte doit-elle s'éteindre toute seule quand le manager
     change les prévisions ?** *(en attendant : non — le bandeau rouge reste jusqu'au toucher
     de « C'est corrigé ». L'application ne peut pas savoir si le chiffre changé répond bien
     à cette commande-là ; dans le doute, elle continue d'alerter.)*

136. **« Fournil à modifier » : une commande prise à 12h50 sur une tablette sans réseau et
     arrivée à 13h10 doit-elle alerter ?** *(en attendant : oui — l'heure retenue est celle
     où la commande arrive au serveur, puisque c'est à ce moment-là que le manager peut
     l'apprendre.)*

137. **Sur votre iPhone ou votre Mac reconnu comme « appareil manager », faut-il aussi
     supprimer le code pour annuler une commande ?** Aujourd'hui, **non** : le code est
     redemandé à chaque annulation, même sur votre appareil. Une réponse en une phrase
     suffit : « Oui, plus de code pour annuler » ou « Non, gardez le code ». *(en attendant :
     code à chaque fois — c'est le comportement le plus sûr, décidé le 11/11/2026.)*

138. **Un nouveau tarif déjà prévu pour plus tard est-il bien remplacé par le prix que le
     manager tape ?** Exemple : un tarif arrive pour le mois prochain, puis vous changez le prix
     d'un produit aujourd'hui. Aujourd'hui, **oui** : votre prix vaut dès demain et ne revient
     pas au prix du fichier. Attention : ce sont alors **les minimums du changement prévu** (et sa
     TVA) qui entrent en vigueur **dès demain**, pas seulement à la date prévue. Une réponse en
     une phrase suffit : « Oui, mon prix remplace » ou « Non, gardez le prix du fichier prévu ». *(en attendant : le prix du manager remplace.)*

139. **Un produit dont le manager a changé le prix ne suit plus les fichiers de tarif : est-ce
     voulu pour toujours, ou seulement jusqu'au tarif suivant ?** Aujourd'hui, **pour toujours** :
     les fichiers suivants n'y touchent plus. L'application le signale à l'import **seulement si**
     le prix ou un minimum du fichier est différent. Pour revenir au prix du fichier, on change le
     prix dans l'application. En attendant votre réponse, deux choix ont été faits : **les
     minimums, le maximum et l'unité de prix du fichier sont ignorés** pour ce produit (avec un
     avertissement à l'import) ; **un fichier qui retire le produit du tarif le retire bien** (votre
     prix s'arrête à la date du fichier, avec un avertissement). Une réponse en une phrase
     suffit : « Pour toujours » ou « Jusqu'au prochain tarif ». *(en attendant : pour toujours.)*

140. **Un produit au prix changé par le manager, puis retiré par un tarif : deux cas rares restent
     à décider.** (a) Si un tarif suivant **remet** ce produit, l'application ne lui redonne pas de
     prix toute seule : il reste hors vente tant qu'on ne s'en occupe pas à la main. (b) Si vous
     changez un prix et qu'on importe **le même jour** un tarif qui retire ce produit dès le
     lendemain, l'import est **refusé en entier** ; la sortie est d'enlever ce produit du fichier
     puis de relancer l'import. Une réponse en une phrase suffit : « Laissez comme ça » ou
     « Corrigez les deux cas ». *(en attendant : comportement le plus sûr — rien n'est vendu à un
     prix non voulu.)*

### Assistant du manager (12/12/2026)

141. ~~Un client demande un gâteau du tarif pour « 10 personnes » : faut-il que l'assistant
     le comprenne ?~~ **Répondu par le propriétaire (12/12/2026) : oui.** « 10 personnes » =
     10 parts ; la fiche de l'assistant écrit « 10 personnes », comme le bon (décision du
     19/11/2026 : jamais « 10 parts »). Plus de message « je ne sais pas faire » pour cela.

142. **60 demandes par jour et par appareil, gardées 6 mois : ce sont les bons chiffres ?**
     Les demandes ratées comptent aussi. Au-delà de 60, l'assistant s'arrête jusqu'au lendemain
     et propose le formulaire habituel. Les demandes (sans nom ni téléphone) sont effacées après
     6 mois. Une réponse en une phrase suffit : « Gardez » ou « Mettez N par jour / N mois ».
     *(en attendant : 60 par jour, 6 mois.)*

143. **L'entrée « Assistant » est rangée sous « Plus », juste après « Brouillons » : où la
     voulez-vous ?** Par exemple dans les onglets du bas, pour un toucher de moins. Une réponse
     en une phrase suffit : « Laissez » ou « Dans les onglets du bas ». *(en attendant : sous
     « Plus ».)*

144. **Les clients doivent-ils être prévenus que leur discussion est lue par une IA ?** La
     discussion collée est envoyée au fournisseur d'IA pour être lue, puis **n'est pas gardée**
     par l'application. Mais les libellés des lignes libres sont gardés **tels que vous les
     avez écrits**, avec le mot d'unité de la ligne (« personnes », « pièces »…), et peuvent contenir un prénom (« Gâteau pour Yasmine »). Une réponse en une
     phrase suffit : « J'informe les clients, gardez les libellés » ou « Masquez les libellés ».
     L'inscription au registre RGPD reste à faire par vous. *(en attendant : discussion non
     gardée, libellés gardés tels quels pendant 6 mois.)*

145. **Une ligne libre proposée sans unité s'affiche avec le nombre seul (« 8 », pas « 8
     pièces ») tant que vous n'avez pas choisi l'unité : est-ce bien ce que vous voulez ?**
     L'assistant ne devine jamais l'unité : elle entre dans le formulaire seulement après votre
     « Confirmer ». Une réponse en une phrase suffit : « Oui, c'est bien » ou « Écrivez
     "unité à choisir" ». *(en attendant : le nombre seul.)*

146. **Sur la fiche, un seul refus par ligne est montré à la fois : est-ce assez ?** Exemple : le
     goût manquant n'apparaît qu'une fois la quantité remplie. Le formulaire, lui, redit tout
     avant d'enregistrer. Une réponse en une phrase suffit : « Suffisant » ou « Montrez tous les
     refus ». *(en attendant : un refus par ligne.)*

### Modifier un brouillon WhatsApp (13/12/2026)

147. **Quand vous modifiez un brouillon, le délai de paiement repart de zéro : est-ce bien ce que
     vous voulez ?** Le message est refait avec la commande modifiée (produits, jour, heure,
     total) et doit être renvoyé au client ; le délai repart donc comme avec « Relancer le
     délai » (5 minutes pour un retrait le jour même, 1 heure sinon), même si le total n'a pas
     changé. Une réponse en une phrase suffit : « Oui, il repart » ou « Non, gardez le délai
     en cours ». *(en attendant : le délai repart à chaque modification.)*

148. **Un brouillon créé par une personne et modifié par une autre : au nom de qui est la
     commande une fois payée ?** Aujourd'hui elle reste au nom de celle qui a **créé** le
     brouillon, comme une commande modifiée reste au nom de qui l'a prise ; le prénom de celle
     qui modifie est gardé dans le brouillon (avec l'heure, l'ancien et le nouveau total), mais
     il n'est montré sur aucun écran. Une réponse en une phrase suffit : « Gardez le premier
     prénom » ou « Mettez le dernier ». *(en attendant : le prénom de la création.)*

### Impression de la feuille du fournil (15/12/2026)

149. **Le pâtissier peut-il imprimer la feuille s'il manque une quantité obligatoire ?** Le manager,
     lui, ne peut pas : il doit remplir les champs (ou mettre 0). Le pâtissier, seul la nuit,
     garde un bouton « Imprimer avec « ? » à la place » : le produit oublié sort sur la feuille
     avec « ? à demander au manager ». Une réponse en une phrase suffit : « Oui, gardez le bouton »
     ou « Non, personne n'imprime ». *(en attendant : le bouton existe pour le pâtissier et le
     boulanger.)*

150. **La feuille du fournil est-elle parfois imprimée « Sur papier » plutôt qu'en ticket ?**
     L'alerte « Commande après le ticket » se base sur le ticket de l'imprimante du magasin :
     l'application ne sait pas qu'une feuille est sortie sur papier. *(en attendant : après une
     feuille « Sur papier », seule l'alerte d'après 13h, pour aujourd'hui ou demain, fonctionne.)*

### Tailles des gâteaux ouvertes ou fermées, et assistant (18/12/2026)

151. **Croûtes, tartes et bûches : faut-il pouvoir aussi ouvrir et fermer leurs tailles, une par
     une ?** Aujourd'hui seuls les gâteaux du comptoir en 4, 6 et 8 parts (Fraisier, Matadi
     chocolat, Bavarois…) et la Crème fraîche se règlent. Pour une croûte, une tarte ou une bûche,
     l'assistant répond « Je ne sais pas faire ». Une réponse en une phrase suffit : « Laissez
     comme ça » ou « Ajoutez les bûches » (ou les croûtes, les tartes). *(en attendant : seuls
     les gâteaux du comptoir et la Crème fraîche se règlent.)*

152. **Quand une taille est fermée, que doit-on proposer au vendeur ?** Aujourd'hui il voit un
     bouton vers **le même gâteau dans la taille ouverte la plus proche, d'abord au-dessus** :
     « Passer en Fraisier 6P ». Seul le Matadi chocolat 4P propose aussi **un autre gâteau** («
     Prendre Mousse chocolat 4P »), parce que vous l'avez demandé ainsi. Une réponse en une phrase
     suffit : « C'est bien comme ça » ou « Proposez aussi tel autre gâteau pour tel gâteau ».
     *(en attendant : la taille au-dessus d'abord, puis en dessous ; un autre gâteau seulement
     pour le Matadi chocolat 4P.)*

153. **Un prix dit à l'assistant : faut-il vraiment toucher « Confirmer ce prix » avant
     d'enregistrer ?** Aujourd'hui le bouton d'enregistrement reste gris tant que vous n'avez ni
     touché « Confirmer ce prix » ni retapé le prix ; votre prénom est demandé en plus. Une réponse
     en une phrase suffit : « Gardez la confirmation » ou « Le prénom suffit ». *(en attendant :
     confirmation obligatoire, c'est le choix le plus sûr.)*

154. **Commande déjà prise dans une taille fermée depuis : est-ce voulu qu'on ne puisse plus y
     revenir ?** La ligne est gardée quand on modifie la commande, mais la case de cette taille
     reste grisée. Si le vendeur change la taille puis se ravise, il ne peut plus remettre la
     taille d'origine. Une réponse en une phrase suffit : « Voulu » ou « Laissez-la
     choisissable sur une commande qui l'avait ». *(en attendant : case grisée, ligne gardée
     tant qu'on ne la change pas.)*

155. **Suggestion « L'ajouter aux produits » pour un gâteau : faut-il proposer aussi les tailles
     fixes ?** Aujourd'hui la carte ouvre l'ajout d'un gâteau **par personne** (« proposé — à
     confirmer ») ; pour des tailles fixes (6P, 8P à prix exact), il faut les choisir à la main
     dans la fenêtre. Une réponse en une phrase suffit : « Par personne suffit » ou « Proposez
     aussi les tailles fixes ». *(en attendant : par personne seulement.)*

156. **Commande WhatsApp à payer d'avance, dans une taille refermée avant le paiement : la
     créer quand même ?** Exemple : un brouillon est pris en Fraisier 4P (taille ouverte), puis
     vous refermez cette taille avant que le client ait payé. À « Paiement reçu », l'application
     contrôle la commande comme une commande neuve et **refuse de la créer**, alors que
     l'argent est reçu. Une commande déjà prise, elle, garde sa ligne. Une réponse en une phrase
     suffit : « Honorez le brouillon » ou « Gardez le refus ». *(en attendant : refus ; pour
     s'en sortir, le manager rouvre la taille, confirme le paiement, puis la referme.)*
