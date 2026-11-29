-- Indication du produit d'inventaire (proprietaire, 29/11/2026) : ce qui le
-- distingue de ses voisins au comptage. Le nom reste celui de la feuille (LOI 5).
ALTER TABLE "Produit" ADD COLUMN "indication" TEXT;

-- Premieres indications, dictees par le proprietaire. Un nom absent de la
-- liste n'est simplement pas touche.
UPDATE "Produit" SET "indication" = 'Carrée' WHERE "nom" = 'Brioche';
UPDATE "Produit" SET "indication" = 'Au sucre, sans raisins' WHERE "nom" = 'Craquelin';
UPDATE "Produit" SET "indication" = 'Aux raisins' WHERE "nom" = 'Cramique';
UPDATE "Produit" SET "indication" = 'Mini baguette' WHERE "nom" IN ('Piccolo blanc', 'Piccolo gris');
UPDATE "Produit" SET "indication" = 'Rond, bombé' WHERE "nom" IN ('Pistolet blanc', 'Pistolet gris');
