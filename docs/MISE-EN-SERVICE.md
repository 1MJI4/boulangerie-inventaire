# Mise en service — VPS OVH

> Agent `deploiement`. Ce document est la procédure de référence. Il est
> **incomplet** : seules les parties « photos modèles », « sauvegarde » et
> « retour arrière » sont rédigées (26/10/2026). La liste de contrôle complète
> et les contacts restent à écrire.

Production : VPS OVH (Gravelines), Ubuntu 24.04. Fichiers dans `deploiement/vps/`.

| Chemin sur le serveur | Contenu | Écrasé au déploiement ? |
|---|---|---|
| `/opt/pain-patisserie` | le code (clone git, propriétaire `pain`) | **oui** (`git reset --hard`) |
| `/etc/pain-patisserie/env` | secrets + réglages (root:pain, 640) | non — jamais dans le dépôt |
| `/var/lib/pain-patisserie/modeles` | photos modèles de la galerie (pain:pain, 750) | **non** — ce sont des données |
| `/var/backups/pain-patisserie` | sauvegardes vérifiées (root, 700) | non |

## Règles (rappel)

- Jamais de déploiement sans l'accord explicite du gérant. Jamais un vendredi,
  ni la veille d'un pic. Le bon moment : **lundi matin** (mardi fermé).
- Avant toute migration : une sauvegarde **vérifiée** (voir plus bas — le
  script la restaure dans une base jetable avant de la déclarer valide).

## Photos modèles (dossier de données)

Le gérant ajoute des photos modèles depuis la tablette. Un fichier ajouté à
l'exécution dans `public/` n'est pas servi par `next start` et serait écrasé au
déploiement suivant : les photos vivent donc **hors du code**, dans le dossier
désigné par la variable `DOSSIER_PHOTOS_MODELES` (chemin absolu, pas un secret).

| Environnement | Valeur | Posée par |
|---|---|---|
| Production | `/var/lib/pain-patisserie/modeles` | `installer.sh` ou, s'il manque, `deployer.sh` (dans `/etc/pain-patisserie/env`) |
| Recette | `<projet>/donnees/modeles` (ignoré par git) | `npm run recette:base` (dans `.env.recette`) ; défaut appliqué par le lanceur si la ligne manque |
| Dev simple | à poser dans `.env.local`, voir `.env.example` | à la main |

**Reprise des 152 images du dépôt** (`public/modeles/`) : faite **une seule
fois**, sans jamais écraser un fichier présent, par
`deploiement/vps/preparer-photos-modeles.sh` (appelé par `installer.sh` et
`deployer.sh`) et, en recette, par l'étape 3/3 de `npm run recette:donnees`
(aussi rejouée sans effet au lancement de `recette:dev`/`recette:tablette`).
Un repère `.reprise-modeles-faite` est posé **à côté** du dossier (pas dedans) :
aux déploiements suivants plus rien n'est copié, une photo retirée ne revient pas.
Pour refaire une reprise volontairement : supprimer ce repère, relancer le script
(il n'écrase toujours rien).

Les fiches des photos (rayon, produit, note, masquée) sont en base (table
`PhotoModele`) ; les fichiers sont dans le dossier. **Les deux se sauvegardent
et se restaurent ensemble** (même horodatage).

Envoi d'une photo : Caddy accepte au plus **15 Mo** par requête
(`request_body max_size`), assez pour une photo de téléphone avant réduction.

## Sauvegarde automatique vérifiée

`deploiement/vps/sauvegarder.sh`, lancé chaque soir à 21h30 (heure du serveur)
par `pain-sauvegarde.timer` :

1. copie de la base locale (`pg_dump`, format custom) ;
2. archive du dossier des photos modèles ;
3. **vérification** : la copie est restaurée dans une base jetable
   `pain_verif`, le nombre de lignes est comparé table par table avec la base
   réelle ; l'archive des photos est relue et doit contenir autant de fichiers
   que le dossier ;
4. si tout concorde : `DERNIERE-VERIFICATION` = `OK`, rotation à 30 jours ;
   sinon le service passe en échec et **on ne déploie ni ne migre** tant que ce
   n'est pas résolu.

Contrôle : `sudo cat /var/backups/pain-patisserie/DERNIERE-VERIFICATION` ·
`systemctl list-timers pain-sauvegarde.timer` · `journalctl -u pain-sauvegarde -n 50`.

**Limite connue — à traiter :** ces copies sont sur le même serveur. Elles
protègent d'une erreur ou d'une migration ratée, pas de la perte du VPS. Il
manque une copie hors du serveur que le gérant peut récupérer lui-même (à
décider : téléchargement depuis l'écran de gestion, ou copie OVH Object Storage).

### Restaurer

Toujours restaurer la base **et** les photos du **même horodatage**.

```bash
sudo systemctl stop pain-patisserie
# Base (remplace le contenu) :
sudo -u postgres dropdb pain && sudo -u postgres createdb -O pain pain
sudo cat /var/backups/pain-patisserie/base-AAAAMMJJ-HHMMSS.dump | sudo -u postgres pg_restore --no-owner --role=pain --exit-on-error --dbname=pain
# Photos (le dossier actuel est mis de côté, jamais supprimé) :
sudo mv /var/lib/pain-patisserie/modeles /var/lib/pain-patisserie/modeles.avant-restauration
sudo tar -xzf /var/backups/pain-patisserie/photos-AAAAMMJJ-HHMMSS.tar.gz -C /var/lib/pain-patisserie
sudo chown -R pain:pain /var/lib/pain-patisserie/modeles
sudo systemctl start pain-patisserie
```

## Retour arrière du code

`deployer.sh` ne redémarre rien si une étape échoue : l'ancienne version
continue de tourner. Si la nouvelle version tourne mais se comporte mal :

```bash
cd /opt/pain-patisserie
sudo -u pain git log --oneline -5          # repérer le commit précédent
sudo -u pain git reset --hard <commit>
sudo -u pain npm ci --no-audit --no-fund
sudo -u pain bash -c 'set -a; . /etc/pain-patisserie/env; set +a; npm run build'
sudo systemctl restart pain-patisserie
```

(`deployer.sh` ne sait viser qu'une branche distante, pas un commit.)
Durée estimée : 3 à 6 minutes (surtout la construction). **Non encore
chronométrée sur le VPS — à tester avant la prochaine mise en ligne.**

Photos et retour arrière : le dossier des photos est hors du code, un retour
arrière n'y touche pas. Une version antérieure à la galerie en base lit encore
`public/modeles/` : elle montre les 152 photos d'origine, les photos ajoutées
restent sur le disque et réapparaissent au redéploiement. Les migrations de la
galerie sont additives (aucune colonne retirée) : pas besoin d'annuler la
migration pour revenir en arrière.

## Prochain déploiement (galerie modifiable) — ce que le propriétaire fait

À faire un lundi matin, après accord du gérant, sur le serveur :

1. Mettre en place la sauvegarde (une seule fois, le VPS étant déjà installé) :
   ```bash
   # Récupère le code sans toucher à la version en marche (pas de redémarrage ici).
   cd /opt/pain-patisserie && sudo -u pain git pull --ff-only
   sudo install -m 644 deploiement/vps/pain-sauvegarde.service deploiement/vps/pain-sauvegarde.timer /etc/systemd/system/
   sudo systemctl daemon-reload && sudo systemctl enable --now pain-sauvegarde.timer
   sudo systemctl start pain-sauvegarde    # sauvegarde vérifiée AVANT la migration
   sudo cat /var/backups/pain-patisserie/DERNIERE-VERIFICATION   # doit commencer par OK
   ```
2. Mettre à jour Caddy (limite d'envoi 15 Mo), en remplaçant le domaine :
   ```bash
   sudo sed "s/{\$DOMAINE}/vps-xxxx.vps.ovh.net/" deploiement/vps/Caddyfile | sudo tee /etc/caddy/Caddyfile.nouveau >/dev/null
   sudo caddy validate --config /etc/caddy/Caddyfile.nouveau --adapter caddyfile \
     && sudo mv /etc/caddy/Caddyfile.nouveau /etc/caddy/Caddyfile && sudo systemctl reload caddy
   ```
3. Déployer : `sudo bash /opt/pain-patisserie/deploiement/vps/deployer.sh`
   — il ajoute `DOSSIER_PHOTOS_MODELES` au fichier env s'il manque, crée
   `/var/lib/pain-patisserie/modeles`, y copie les 152 images une fois, puis
   installe (`sharp` compris), migre, construit, redémarre.
4. Vérifier en vrai : ouvrir la galerie sur la tablette, ajouter une photo prise
   au téléphone, la retrouver après `sudo systemctl restart pain-patisserie`.

## Prochain déploiement (produits ajoutés par le manager) — ce que le propriétaire fait

Cette version ajoute **une colonne** (`ProduitCatalogue.ajoutePar`) et **deux tables**
(`GateauAjoute`, `TailleGateauAjoute`). **Toute lecture du catalogue et toute commande en
dépendent désormais** : un code neuf sur une base non migrée casse l'écran de
commande.

**Seule façon de déployer : le script.** Jamais un `git pull` suivi d'un redémarrage à la
main (la migration et la construction seraient sautées).

1. Sauvegarde vérifiée d'abord :
   ```bash
   sudo systemctl start pain-sauvegarde
   sudo cat /var/backups/pain-patisserie/DERNIERE-VERIFICATION   # doit commencer par OK
   ```
2. Déployer, **en nommant la branche** (sans `BRANCHE=`, le script vise `main`, qui est très en
   retard sur la production) :
   ```bash
   sudo BRANCHE=refonte/lot-2 bash /opt/pain-patisserie/deploiement/vps/deployer.sh
   ```
   Il installe, migre, construit, redémarre ; si une étape échoue, rien n'est redémarré et
   l'ancienne version continue de tourner. **Avant cela**, la branche de travail
   `feat/produits-ajoutes` doit avoir été fusionnée dans `refonte/lot-2` et poussée : tant que
   ce n'est pas fait, la commande déploie une version **sans** cette fonction.

**Avant le magasin : un essai complet sur la base de recette et une tablette**
(`npm run recette:base`, `npm run recette:migrer`, `npm run recette:donnees`, puis
`npm run recette:tablette`). Les 13 vérifications :

1. La base de recette démarre et la migration passe (y compris la règle « nombre de parts
   supérieur à zéro » sur les tailles).
2. Sans aucun produit ajouté : ouvrir l'écran de commande, prendre une commande au comptoir et
   une commande de Bavarois 6P, modifier une commande d'un jour précédent — tout se passe comme
   aujourd'hui.
3. Ajouter « Brioche nature » : elle apparaît tout de suite dans son rayon, le total est juste,
   le bouton « Salé » n'a pas changé.
4. Ajouter « Brésilienne » 6P / 8P : une tuile dans « Gâteau », deux boutons, les prix exacts,
   le papier du pâtissier est juste.
5. Ajouter un gâteau 6P / 8P avec un prix par personne (sans minimum : l'application refuse
   un minimum sur un gâteau qui a des tailles fixes) : 6 parts au prix du comptoir, non
   modifiable ; 10 parts au prix par personne. Ajouter un gâteau vendu seulement par personne
   avec un minimum : sous le minimum, refus avec son bouton. Le serveur accepte exactement ce
   que l'écran montre.
6. Changer un prix : « demain : » s'affiche, la commande du jour garde le prix du jour ; le
   changer une deuxième fois le même jour.
7. Retirer puis remettre un produit, et une seule taille ; rouvrir une commande qui le porte.
8. Corriger un nom avant la première commande, puis après (refusé).
9. Ajouter en double un produit du tarif importé, puis un produit ajouté et retiré : le bouton
   proposé fait bien ce qu'il annonce.
10. Les fenêtres, en largeur téléphone et tablette : par-dessus la page, pavé numérique
    utilisable dedans, la touche Échap sans effet pendant l'envoi.
11. Laisser expirer l'accès manager avec une fenêtre ouverte, pour voir ce qui est perdu.
12. Essai à blanc d'un import de tarif avec un produit ajouté présent, puis avec un produit
    ajouté dont l'identifiant est aussi dans le fichier.
13. Chronométrer un ajout : s'il prend une dizaine de secondes, la base n'accepte qu'une
    connexion à la fois (réglage de connexion à corriger avant le magasin).

**Essai du 30/11/2026 (base de recette, écran en largeur tablette et téléphone)** : points 1,
3 à 10, 12 et 13 passés. Trois défauts trouvés et corrigés le jour même (minimum avec tailles
fixes, doublon de nom après une correction de nom, libellé d'un bouton). **Restent à faire sur
une vraie tablette avant le magasin** : le point 2 pour une commande ancienne encore ouverte
(celles de la recette étaient archivées : elles s'ouvrent avec les bons prix mais ne se
modifient plus), et le point 11 (accès manager expiré avec une fenêtre ouverte). L'import de
la recette était déjà refusé avant l'essai (dates de prix de la base de test) : les produits
ajoutés n'y ajoutent aucun blocage, mais la ligne « géré dans les réglages » n'a pas pu être
lue à l'écran.

**Même déploiement : « Autre demande — Qui fait ce produit ? » (R78).** Une colonne de plus
(`LigneCommande.postesLibres`), ajoutée par la même commande. **Avant de déployer, vérifier
qu'aucun brouillon WhatsApp n'attend un paiement** (écran Manager → Brouillons, « En attente »
et « Expirés » à relancer) : un brouillon créé avant la mise à jour et qui porte une « Autre
demande » ne pourra plus être confirmé par « Paiement reçu » — il faudrait ressaisir la
commande. De même, une commande restée en file sur une tablette hors ligne avec une « Autre
demande » sera refusée et devra être reprise à l'écran. Essai du 30/11/2026 en recette :
« Matadi individuels », Boulanger + Cuisine cochés → bons Boulanger et Atelier, pas de bon
Pâtissier, mention « à confirmer par le boulanger et l'atelier ».

**Retour arrière du code** (procédure plus haut) : sans danger **tant que le manager n'a ajouté
aucun produit**. Après un premier ajout, l'ancienne version ne connaît pas ces produits : ne pas
revenir en arrière sans en parler.
