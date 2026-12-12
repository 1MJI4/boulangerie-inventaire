# « Garage ouvert » — conception

Date : 03/12/2026 · Statut : **capteur mis de côté** (propriétaire, 04/12/2026) · Règle : R80

## Décision du 04/12/2026 — un bouton, pas de capteur

Le propriétaire a choisi la version la plus simple : « oublions le capteur pour l'instant ».

- **Retenue** : le manager touche « Garage » (barre du haut). Les tablettes des vendeurs sonnent, disent
  « Fermez le garage, s'il vous plaît » et affichent une alerte avec un seul bouton, « J'ai appuyé ».
- **Mise de côté** : capteur Wi-Fi sur la porte (tout ce qui suit). Il pourra créer la même alerte plus tard.
- **Écartée** : boîtier d'alarme autonome (pas de lien avec les tablettes).

Choix de Claude, à corriger : voix de la tablette (aucun fichier son) ; vendeurs seulement ; répétition
chaque minute ; extinction après 30 min ; un seul toucher côté manager, sans confirmation.
Réalisé : `src/domaine/garage.ts`, `/api/garage`, `BoutonGarage`, `AlerteGarage`, table `AlerteGarage`.

---

_Conception d'origine (capteur), gardée pour plus tard :_

## Pourquoi

Les fournisseurs (ou d'autres) laissent la porte du garage ouverte, parfois longtemps.
Personne en magasin ne le sait. Le propriétaire veut que **les vendeurs le sachent tout de
suite** dès que la porte est ouverte depuis plus de 15 minutes.

## Buts, hors-buts

- **But** : porte ouverte ≥ 15 min → alerte visible sur toutes les tablettes, sans aucun geste.
- **But** : l'alerte disparaît toute seule quand la porte se ferme.
- **But** : garder l'historique des ouvertures (heure, durée) pour voir quand ça arrive.
- **Hors-but** : fermer la porte à distance, caméra, savoir *qui* a ouvert.
- **À éviter** : une alerte qui reste affichée porte fermée, ou qui gêne la prise de commande
  (rien n'est jamais bloqué — LOI 8, niveau avertissement).

## Approches étudiées

1. **Capteur connecté + alerte dans l'application — retenue** (Wi-Fi confirmé au garage,
   03/12/2026). Les vendeurs regardent déjà la tablette ; historique ; manager prévenu.
2. Boîtier d'alarme autonome (buzzer / voyant en magasin). Sans réseau ni développement,
   mais pas d'historique, pas de manager, et un buzzer finit débranché. Peut s'ajouter plus tard.
3. Signalement à la main dans l'application. Écartée : ne résout rien, personne ne voit la porte.

## Fonctionnement

**Matériel.** Un capteur d'ouverture Wi-Fi sur la porte (contact magnétique). Seule exigence :
il doit pouvoir **appeler une adresse web à l'ouverture et une autre à la fermeture**
(« action URL » / webhook). À vérifier sur la fiche du modèle avant achat.

**Signal.** Le capteur appelle le serveur :
`/api/garage/capteur?etat=ouvert|ferme&jeton=…`. Route publique (le capteur n'a pas de
session), protégée par un **jeton secret** (`GARAGE_JETON_CAPTEUR`, dans l'environnement du
serveur, jamais dans le dépôt). Jeton faux ou absent : refus, journalisé.

**Données.** Table `OuvertureGarage` : `ouvertLe`, `fermeLe`, `alerteLe`, `derniereRelanceLe`,
`prisEnChargeLe`, `prisEnChargePar`. Une ligne par ouverture ; « ouvert » reçu alors qu'une
ouverture est déjà en cours : ignoré. Ménage après 90 jours.

**Règle** (`src/domaine/garage.ts`, fonctions pures, testées) :
- `alerteGarageDue` : ouverture en cours depuis ≥ `DELAI_GARAGE_MINUTES` (défaut **15**, réglage).
- `relanceGarageDue` : toujours ouverte → relance toutes les `RELANCE_GARAGE_MINUTES` (défaut **10**).
- Phrase unique : « Garage ouvert depuis 25 min — allez le fermer. »

**Tablettes (tous les profils).** Bandeau rouge au premier plan, sur le modèle de
`BandeauFournil` (interrogation régulière de `/api/garage`) :

```
┌──────────────────────────────────────────────────────────┐
│ ⚠ GARAGE OUVERT depuis 25 min — allez le fermer.          │
│                                    [ On s'en occupe ]     │
└──────────────────────────────────────────────────────────┘
```

- Porte fermée → le bandeau disparaît seul.
- « On s'en occupe » (livraison en cours, quelqu'un y va) : le bandeau se replie jusqu'à la
  prochaine relance ; s'il est toujours ouvert 10 min plus tard, il revient.
- Vérifié sur téléphone et tablette (règle d'ergonomie).

**Manager.** Notification urgente « Garage ouvert depuis 15 min » à l'alerte et à chaque
relance (`notifierManager`), vérifiée chaque minute par la boucle du serveur
(`src/instrumentation.ts`), y compris magasin fermé.

**Historique.** Réglages → « Garage » : ouvertures des 30 derniers jours (heure, durée),
celles de plus de 15 min mises en évidence.

## Choix faits par Claude (à corriger si besoin)

- Alerte à toute heure, même magasin fermé (seul le manager la reçoit alors).
- Relance toutes les 10 min, sans limite, tant que la porte est ouverte.
- « On s'en occupe » sans prénom ni code : un geste, pas une trace nominative.
- Si le signal « fermé » se perd (Wi-Fi coupé), l'alerte reste : le manager peut la clore à
  la main depuis l'historique (« La porte est fermée »).

## Questions pour le gérant (à ajouter à `docs/QUESTIONS-GERANT.md`)

- La nuit, faut-il une alerte plus tôt que 15 min (porte ouverte hors ouverture = anormal) ?
- Y a-t-il des créneaux de livraison où 15 min est trop court ?

## Laissé à la réalisation

Schéma et migration (`base-donnees`), droits de la route (`securite`), textes et codes
(`gestion-erreurs`), composant du bandeau (`design-ux`), tests de la règle (`tests`),
mise à jour de `CLAUDE.md`, `docs/REGLES-METIER.md` et consigne de déploiement (jeton, URL du capteur).
