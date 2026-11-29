// src/app/historique-previsions/page.tsx
//
// L'historique des prévisions est remplacé par le tableau de bord (propriétaire,
// 29/11/2026) : « prévu / resté » se lit maintenant dans la fiche de chaque
// produit. L'adresse reste valable pour les favoris et les anciens liens.

import { redirect } from 'next/navigation';

export default function HistoriquePrevisions() {
  redirect('/dashboard');
}
