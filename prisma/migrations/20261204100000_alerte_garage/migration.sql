-- R80 (propriétaire, 04/12/2026) — « Fermez le garage » : le manager touche un
-- bouton, les tablettes des vendeurs le disent à voix haute et l'affichent
-- jusqu'à « J'ai appuyé » ("vuLe"). Une ligne par demande.
-- Additive : nouvelle table, aucune donnée réécrite.
CREATE TABLE "AlerteGarage" (
    "id" SERIAL NOT NULL,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "vuLe" TIMESTAMP(3),

    CONSTRAINT "AlerteGarage_pkey" PRIMARY KEY ("id")
);
