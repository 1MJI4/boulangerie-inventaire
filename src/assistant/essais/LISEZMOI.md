# Jeu d'essai de l'assistant

## À quoi ça sert

L'assistant du manager lit une discussion WhatsApp collée et prépare un brouillon de
commande. Ce dossier contient quatorze discussions **inventées** (six commandes, huit demandes de réglage : taille, prix, nouveau produit, hors portée) et ce que l'assistant doit en
tirer (les produits, les quantités, la date, et les refus attendus, comme un Layer Cake de
12 parts ou un retrait un jour de fermeture).

Il sert à deux choses :

1. **Tous les jours, gratuitement** : `npm test` rejoue les quatorze discussions avec une fausse
   IA qui répond juste. Cela prouve que nos règles et le catalogue donnent bien la bonne
   fiche. Cela ne juge pas l'IA.
2. **À la main, quand on change d'IA ou de modèle** : on passe les quatorze discussions à la
   vraie IA, et on regarde si elle trouve les mêmes réponses.

Une IA ou un modèle n'est branché dans l'application **qu'après avoir passé ce jeu sans
écart**.

## Lancer l'essai avec la vraie IA (payant)

Cela appelle la vraie IA avec la clé de la recette : chaque lancement coûte un peu d'argent.
Ce n'est jamais lancé automatiquement.

```
node --env-file=.env.recette src/assistant/essais/lancer.ts
node --env-file=.env.recette src/assistant/essais/lancer.ts layer
```

Le second exemple ne passe que l'essai dont le nom contient « layer ». Le résultat dit,
pour chaque discussion, « RÉUSSI » ou la liste des écarts (ce qui était attendu, ce qui a
été reçu), le nombre de tours, et ce que l'essai a consommé. Le programme s'arrête avec une
erreur s'il y a un écart. La clé n'est jamais affichée.

## Ajouter une vraie discussion

1. Copiez une discussion du dossier `discussions/` sous un nouveau nom (`07-…json`).
2. Collez le texte du client dans `texte`. **Retirez avant : le nom, le numéro de
   téléphone, l'adresse, tout ce qui permet de reconnaître la personne.** Gardez le ton et
   les fautes, c'est ce qui rend l'essai utile.
3. Remplissez `aujourdhui` (le jour où la discussion a eu lieu) et `heure`.
4. Dans `attendu`, écrivez ce que le manager aurait voulu voir : les produits avec leur nom
   **exact du catalogue**, les quantités, la date et l'heure de retrait, les refus attendus
   (par leur code). Un produit absent du tarif s'écrit avec `"libre": true`.
5. Lancez `npm test` : l'essai doit réussir avec la fausse IA. Puis, si besoin, passez-le à
   la vraie IA.

Les discussions sont des fichiers `.json` : un prix écrit par un client (« 45 € ») y est une
donnée, il ne compte pas comme un prix du code.
