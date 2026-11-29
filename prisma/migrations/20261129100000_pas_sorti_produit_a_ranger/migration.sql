-- Comptage du soir (propriétaire, 29/11/2026) :
--  1. « Pas sorti » : le produit n'a pas été fait / mis en rayon ce jour-là.
--     Le reste vaut 0 (rien en rayon), le drapeau dit POURQUOI : ce n'est ni
--     « tout vendu » ni une rupture. Les lignes existantes restent à false.
--  2. Produit ajouté par un vendeur pendant le comptage : compté le soir même,
--     « à ranger » jusqu'à ce que le manager lui donne son rayon et sa place.
-- Aucune donnée réécrite.
ALTER TABLE "Inventaire" ADD COLUMN "pasSorti" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "Inventaire" ADD CONSTRAINT "Inventaire_pasSorti_reste_zero"
  CHECK (NOT "pasSorti" OR "quantiteRestante" = 0);

ALTER TABLE "Produit" ADD COLUMN "aRanger" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX "Produit_aRanger_idx" ON "Produit" ("aRanger") WHERE "aRanger";
