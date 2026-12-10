/**
 * Fine barre de progression en haut de l'écran pendant un chargement de
 * données. Elle n'apparaît qu'après 250 ms : les chargements rapides restent
 * invisibles, sans clignotement.
 */
import { useEffect, useState } from 'react';
import { useIsFetching, useIsMutating } from '@tanstack/react-query';

export function TopProgress() {
  // Les vérifications de disponibilité pendant la saisie ne déclenchent pas la barre.
  const fetching = useIsFetching({ predicate: (q) => q.queryKey[0] !== 'availability' });
  const mutating = useIsMutating();
  const busy = fetching + mutating > 0;
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!busy) {
      setShown(false);
      return;
    }
    const t = window.setTimeout(() => setShown(true), 250);
    return () => window.clearTimeout(t);
  }, [busy]);
  return <div className={`top-progress ${shown ? 'is-active' : ''}`} role="presentation" aria-hidden />;
}
