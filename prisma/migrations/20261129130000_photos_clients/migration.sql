-- Photos envoyees par les clients depuis leur telephone (proprietaire, 29/11/2026).
CREATE TABLE "DepotPhoto" (
    "id" SERIAL NOT NULL,
    "empreinte" TEXT NOT NULL,
    "expireLe" TIMESTAMP(3) NOT NULL,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "commandeId" INTEGER,
    CONSTRAINT "DepotPhoto_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PhotoClient" (
    "id" SERIAL NOT NULL,
    "depotId" INTEGER NOT NULL,
    "recueLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PhotoClient_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "DepotPhoto_empreinte_key" ON "DepotPhoto"("empreinte");
CREATE INDEX "DepotPhoto_commandeId_idx" ON "DepotPhoto"("commandeId");
CREATE INDEX "DepotPhoto_creeLe_idx" ON "DepotPhoto"("creeLe");
CREATE INDEX "PhotoClient_depotId_idx" ON "PhotoClient"("depotId");

ALTER TABLE "DepotPhoto" ADD CONSTRAINT "DepotPhoto_commandeId_fkey"
  FOREIGN KEY ("commandeId") REFERENCES "Commande"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PhotoClient" ADD CONSTRAINT "PhotoClient_depotId_fkey"
  FOREIGN KEY ("depotId") REFERENCES "DepotPhoto"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- L'empreinte est un SHA-256 en hexadecimal, rien d'autre.
ALTER TABLE "DepotPhoto" ADD CONSTRAINT "DepotPhoto_empreinte_format" CHECK ("empreinte" ~ '^[0-9a-f]{64}$');
