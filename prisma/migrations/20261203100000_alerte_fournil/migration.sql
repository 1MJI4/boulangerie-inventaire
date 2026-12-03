-- R79 (propriétaire, 03/12/2026) — « Fournil à modifier » : alerte urgente au
-- manager quand une commande prise, modifiée ou annulée après 13h (retrait le
-- jour même ou le lendemain) change ce que le fournil doit sortir. L'alerte
-- reste « à traiter » ("traiteeLe" NULL) jusqu'à « C'est corrigé ».
-- Additive : nouvelle table, aucune donnée réécrite.
CREATE TABLE "AlerteFournil" (
    "id" SERIAL NOT NULL,
    "journee" DATE NOT NULL,
    "commandeId" INTEGER NOT NULL,
    "numero" TEXT NOT NULL,
    "ecarts" JSONB NOT NULL,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "relanceLe" TIMESTAMP(3),
    "traiteeLe" TIMESTAMP(3),
    "traiteePar" TEXT,

    CONSTRAINT "AlerteFournil_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AlerteFournil_traiteeLe_journee_idx" ON "AlerteFournil"("traiteeLe", "journee");
