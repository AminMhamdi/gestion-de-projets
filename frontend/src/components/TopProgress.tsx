import { useEffect, useState } from 'react';
import { useIsFetching, useIsMutating } from '@tanstack/react-query';

export function TopProgress() {
  // pas de barre pour les vérifications pendant la saisie ni pour le relevé des notifications
  const fetching = useIsFetching({ predicate: (q) => q.queryKey[0] !== 'availability' && q.queryKey[0] !== 'notifications' });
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
