'use client';

// Monte les alertes de l'appareil selon son profil : alarme sonore au comptoir
// (vendeur), notifications système pour le manager.
import { useProfil } from '@/components/ProfilAppareil';
import { AlarmeSalle } from './AlarmeSalle';
import { NotificationsManager } from './NotificationsManager';
import { BandeauFournil } from './BandeauFournil';
import { AlerteGarage } from './AlerteGarage';

export function Alertes() {
  const { profil, prete } = useProfil();
  if (!prete) return null;
  if (profil === 'vendeur') {
    return (
      <>
        <AlarmeSalle />
        {/* R80 : « Fermez le garage », demandé par le manager. */}
        <AlerteGarage />
      </>
    );
  }
  if (profil === 'manager') {
    return (
      <>
        <NotificationsManager />
        {/* R79 : « Fournil à modifier », au premier plan tant que ce n'est pas corrigé. */}
        <BandeauFournil />
      </>
    );
  }
  return null;
}
