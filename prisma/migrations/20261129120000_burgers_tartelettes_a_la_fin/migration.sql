-- Produits a compter EN DERNIER, au rangement des restes dans les plateaux (proprietaire, 29/11/2026).
ALTER TABLE "Produit" ADD COLUMN "aLaFin" BOOLEAN NOT NULL DEFAULT false;

-- Cinq nouveaux produits de la liste d'INVENTAIRE (LOI 10 : rien a voir avec le
-- catalogue de commande). Burgers : juste apres les wraps (ordres 730, 740).
-- Tartelettes : sur la page des eclairs, en fin de rayon — elles se comptent a la fin.
-- Un nom deja present n'est pas touche.
INSERT INTO "Produit" ("nom", "ordre", "categorie", "poste", "aLaFin", "indication") VALUES
  ('Burger poulet', 742, 'Salé', 'traiteur', false, NULL),
  ('Burger viande hachée', 744, 'Salé', 'traiteur', false, NULL),
  ('Tartelette fruits', 1240, 'Pâtisserie', 'patissier', true, 'À compter à la fin'),
  ('Tartelette fraise', 1250, 'Pâtisserie', 'patissier', true, 'À compter à la fin'),
  ('Tartelette framboise', 1260, 'Pâtisserie', 'patissier', true, 'À compter à la fin')
ON CONFLICT ("nom") DO NOTHING;
