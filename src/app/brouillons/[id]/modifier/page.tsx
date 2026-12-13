'use client';

// src/app/brouillons/[id]/modifier/page.tsx
//
// « Modifier un brouillon » (propriétaire, 13/12/2026) — profil Manager. Avant, il fallait
// valider le brouillon puis modifier la commande. Le brouillon se rouvre dans la même fiche
// qu'à sa création, préremplie avec SA saisie (celle que le serveur rejoue à « Paiement
// reçu ») ; à l'enregistrement, le serveur rejoue tous les contrôles et recalcule le total.
// Aucune règle ici : « modifiable ou non » vient du domaine.

import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Alerte, Chargement, LienBouton } from '@/components/ui';
import { FormulaireCommande, type BrouillonAModifier } from '@/components/FormulaireCommande';
import { echecReseau, lireReponse } from '@/components/commande/modele';
import { ecranDepuisSaisie } from '@/components/commande/depuisBrouillon';
import { brouillonModifiable } from '@/domaine/brouillons';
import type { BrouillonVue } from '@/lib/serveur/brouillons';

type Etat =
  | { genre: 'chargement' }
  | { genre: 'refus'; message: string }
  | { genre: 'pret'; brouillon: BrouillonAModifier; lecture: string };

export default function ModifierBrouillon() {
  const params = useParams<{ id: string }>();
  const [etat, setEtat] = useState<Etat>({ genre: 'chargement' });

  const charger = useCallback(async (): Promise<Etat> => {
    try {
      const r = await lireReponse<{ maintenant: string; brouillon: BrouillonVue; saisie: unknown }>(
        await fetch(`/api/brouillons?id=${encodeURIComponent(params.id)}`, { cache: 'no-store' }),
      );
      if (!r.ok) return { genre: 'refus', message: r.message };
      const { brouillon, saisie } = r.donnees;
      if (!brouillonModifiable(brouillon.etat)) {
        return {
          genre: 'refus',
          message:
            brouillon.etat === 'confirme'
              ? `Le brouillon ${brouillon.reference} est déjà payé : c’est maintenant une commande. Modifiez-la depuis l’écran des commandes.`
              : `Le brouillon ${brouillon.reference} a été écarté : il ne se modifie plus. Créez un nouveau brouillon, s’il vous plaît.`,
        };
      }
      const ecran = ecranDepuisSaisie(saisie);
      if (!ecran) {
        return {
          genre: 'refus',
          message: `Le brouillon ${brouillon.reference} ne peut pas être rouvert tel quel. Écartez-le et créez un nouveau brouillon, s’il vous plaît.`,
        };
      }
      return {
        genre: 'pret',
        brouillon: { id: brouillon.id, reference: brouillon.reference, langue: brouillon.langue, ecran },
        lecture: r.donnees.maintenant,
      };
    } catch {
      const e = echecReseau();
      return { genre: 'refus', message: e.ok ? '' : e.message };
    }
  }, [params.id]);

  useEffect(() => {
    let annule = false;
    (async () => {
      const lu = await charger();
      if (!annule) setEtat(lu);
    })();
    return () => {
      annule = true;
    };
  }, [charger]);

  if (etat.genre === 'chargement') return <Chargement libelle="Ouverture du brouillon…" />;
  if (etat.genre === 'refus') {
    return (
      <div className="grid gap-3">
        <Alerte>{etat.message}</Alerte>
        <div>
          <LienBouton href="/brouillons">Revenir aux brouillons</LienBouton>
        </div>
      </div>
    );
  }
  // `key` : chaque lecture du serveur repart de la saisie REÇUE — jamais d'un formulaire resté en mémoire
  // de l'écran (autre brouillon, ou le même rouvert après une première modification).
  return <FormulaireCommande key={`${etat.brouillon.id}-${etat.lecture}`} brouillon brouillonAModifier={etat.brouillon} />;
}
