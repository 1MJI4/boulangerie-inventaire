'use client';

// Rappel discret sur les écrans du manager : des produits ajoutés pendant le
// comptage attendent leur rayon (propriétaire, 29/11/2026). Rien à afficher
// s'il n'y en a pas, ou si la liste ne peut pas être lue (jamais bloquant).

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { URL_PRODUITS_A_RANGER } from '@/domaine/notifications';

export function BandeauProduitsARanger({ className = '' }: { className?: string }) {
  const [nombre, setNombre] = useState(0);

  useEffect(() => {
    let annule = false;
    fetch('/api/produits')
      .then((r) => (r.ok ? r.json() : []))
      .then((produits: { aRanger?: boolean }[]) => {
        if (!annule) setNombre(produits.filter((p) => p.aRanger).length);
      })
      .catch(() => {});
    return () => {
      annule = true;
    };
  }, []);

  if (nombre === 0) return null;
  return (
    <Link
      href={URL_PRODUITS_A_RANGER}
      className={`sans-impression flex min-h-12 items-center justify-between gap-3 rounded-2xl bg-accent-doux px-4 py-2 text-[15px] font-semibold text-ink ${className}`}
    >
      <span>
        {nombre} {nombre > 1 ? 'nouveaux produits à ranger' : 'nouveau produit à ranger'}
      </span>
      <span aria-hidden className="text-accent">
        Ranger ›
      </span>
    </Link>
  );
}
