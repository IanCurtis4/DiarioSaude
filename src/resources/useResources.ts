import { useCallback, useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { evaluateResources, probe, readPrefs, type Prefs, type Probes, type Resource } from './resources';

/** Mede o aparelho ao abrir e de novo quando a conexão muda ou a pessoa volta para o app. */
export function useResources(): { resources?: Resource[]; refresh: () => void } {
  const [probes, setProbes] = useState<Probes>();
  const prefs = useLiveQuery<Prefs>(readPrefs, []);
  const foods = useLiveQuery(() => db.foods.count(), []);
  const refresh = useCallback(() => {
    probe().then(setProbes, () => {});
  }, []);
  useEffect(() => {
    refresh();
    const visible = () => document.visibilityState === 'visible' && refresh();
    navigator.serviceWorker?.ready.then(refresh, () => {});
    window.addEventListener('online', refresh);
    window.addEventListener('offline', refresh);
    document.addEventListener('visibilitychange', visible);
    navigator.serviceWorker?.addEventListener('controllerchange', refresh);
    return () => {
      window.removeEventListener('online', refresh);
      window.removeEventListener('offline', refresh);
      document.removeEventListener('visibilitychange', visible);
      navigator.serviceWorker?.removeEventListener('controllerchange', refresh);
    };
  }, [refresh]);
  return { resources: probes && prefs && foods !== undefined ? evaluateResources({ ...probes, foods }, prefs) : undefined, refresh };
}
