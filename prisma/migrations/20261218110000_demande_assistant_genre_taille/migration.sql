-- Assistant étape 4 (18/12/2026) : le genre « taille » (ouvrir / fermer une taille de gâteau, R87)
-- s'ajoute à la liste fermée des genres de DemandeAssistant. Rien d'autre ne change.
-- Aucune donnée réécrite : les valeurs déjà permises le restent.
-- Retour arrière : remettre le CHECK sans 'taille' (impossible tant qu'une ligne 'taille' existe).
ALTER TABLE "DemandeAssistant" DROP CONSTRAINT "DemandeAssistant_genre_valide";
ALTER TABLE "DemandeAssistant" ADD CONSTRAINT "DemandeAssistant_genre_valide"
  CHECK ("genre" IN ('brouillon', 'question', 'hors_portee', 'echec', 'produit', 'prix', 'taille', 'autre'));
