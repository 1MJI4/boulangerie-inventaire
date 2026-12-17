-- R87 (propriétaire, 18/12/2026) — journal des tailles de gâteaux ouvertes / fermées.
-- AJOUT SIMPLE, NON DESTRUCTIF : nouvelle table, aucune donnée existante réécrite.
-- Les trois lignes d'origine reprennent à l'identique l'ancienne constante
-- TAILLES_INTERDITES : Matadi chocolat 4P, Fraisier 4P, Crème fraîche sous 6 parts.
-- Retour arrière : DROP TABLE "ChangementTaille";
CREATE TABLE "ChangementTaille" (
    "id" SERIAL NOT NULL,
    "cle" TEXT NOT NULL,
    "partsMin" INTEGER,
    "fermee" BOOLEAN NOT NULL,
    "par" TEXT NOT NULL,
    "le" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChangementTaille_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ChangementTaille_cle_le_idx" ON "ChangementTaille"("cle", "le");

-- Un seuil de parts est un entier positif ; la signature n'est jamais vide.
ALTER TABLE "ChangementTaille" ADD CONSTRAINT "ChangementTaille_partsMin_positif"
  CHECK ("partsMin" IS NULL OR "partsMin" > 0);
ALTER TABLE "ChangementTaille" ADD CONSTRAINT "ChangementTaille_par_non_vide"
  CHECK (length(btrim("par")) > 0);

-- Journal : on ajoute, on ne corrige ni n'efface jamais (aucune suppression physique).
CREATE OR REPLACE FUNCTION "ChangementTaille_journal_seul"() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'ChangementTaille est un journal : ajout seulement';
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "ChangementTaille_sans_modification"
  BEFORE UPDATE OR DELETE ON "ChangementTaille"
  FOR EACH ROW EXECUTE FUNCTION "ChangementTaille_journal_seul"();

-- États d'origine (fermées).
INSERT INTO "ChangementTaille" ("cle", "partsMin", "fermee", "par") VALUES
  ('gateaux-et-tartes/matadi-chocolat/4p', NULL, true, 'Décision d''origine'),
  ('gateaux-et-tartes/fraisier/4p', NULL, true, 'Décision d''origine'),
  ('gateaux-sur-commande/creme-fraiche', 6, true, 'Décision d''origine');
