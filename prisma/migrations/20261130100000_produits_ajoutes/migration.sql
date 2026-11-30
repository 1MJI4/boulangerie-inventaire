-- Produits ajoutes par le manager depuis l'application. Aucun comportement
-- existant modifie : colonne nullable, deux tables neuves.
ALTER TABLE "ProduitCatalogue" ADD COLUMN "ajoutePar" TEXT;

CREATE TABLE "GateauAjoute" (
    "id" SERIAL NOT NULL,
    "cle" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "surCommandeId" INTEGER,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "creePar" TEXT NOT NULL,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "GateauAjoute_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "TailleGateauAjoute" (
    "id" SERIAL NOT NULL,
    "gateauId" INTEGER NOT NULL,
    "parts" INTEGER NOT NULL,
    "comptoirId" INTEGER NOT NULL,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    CONSTRAINT "TailleGateauAjoute_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "GateauAjoute_cle_key" ON "GateauAjoute"("cle");
CREATE INDEX "GateauAjoute_surCommandeId_idx" ON "GateauAjoute"("surCommandeId");
CREATE UNIQUE INDEX "TailleGateauAjoute_comptoirId_key" ON "TailleGateauAjoute"("comptoirId");
CREATE UNIQUE INDEX "TailleGateauAjoute_gateauId_parts_key" ON "TailleGateauAjoute"("gateauId", "parts");

ALTER TABLE "GateauAjoute" ADD CONSTRAINT "GateauAjoute_surCommandeId_fkey"
  FOREIGN KEY ("surCommandeId") REFERENCES "ProduitCatalogue"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TailleGateauAjoute" ADD CONSTRAINT "TailleGateauAjoute_gateauId_fkey"
  FOREIGN KEY ("gateauId") REFERENCES "GateauAjoute"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TailleGateauAjoute" ADD CONSTRAINT "TailleGateauAjoute_comptoirId_fkey"
  FOREIGN KEY ("comptoirId") REFERENCES "ProduitCatalogue"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Une taille a au moins une part.
ALTER TABLE "TailleGateauAjoute" ADD CONSTRAINT "TailleGateauAjoute_parts_positif" CHECK ("parts" > 0);
