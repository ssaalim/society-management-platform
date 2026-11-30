import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from './auth';
import { isGuardOnly } from './roles';
import { storage } from './storage';
import { useApi } from './use-api';

/** How I am linked to a flat: owner living there (or empty), owner who has let it out, or tenant. */
export type FlatRelation = 'OWNER_RESIDENT' | 'OWNER_LET' | 'TENANT';
export interface MyFlat {
  flatId: string;
  flatLabel: string;
  relation: FlatRelation;
}

export const RELATION_LABEL: Record<FlatRelation, string> = {
  OWNER_RESIDENT: 'Owner',
  OWNER_LET: 'Owner · rented out',
  TENANT: 'Tenant',
};

/** "Wing A1-301" → "301, Wing A1" (how the flat is shown in titles). */
export const flatTitle = (label?: string | null) => (label ? label.replace(/^(.*)-([^-]+)$/, '$2, $1') : '');

interface FlatsState {
  flats: MyFlat[];
  loading: boolean;
  /** The flat being looked at, or null for all my flats. */
  selected: MyFlat | null;
  select: (flatId: string | null) => void;
  /** True when an item for this flat belongs in the current view. */
  inView: (flatId?: string | null) => boolean;
  reload: () => Promise<void>;
}

const FlatsContext = createContext<FlatsState | null>(null);

/**
 * The resident's flats in the selected society and which one they are looking at. People with several flats (or a
 * flat they rent out) pick one at the top of Home, or "All flats"; the choice is remembered per society. Everything
 * the app loads is already limited to the person's own flats by the server; this only narrows what is shown.
 */
export function FlatsProvider({ children }: { children: React.ReactNode }) {
  const { society } = useAuth();
  const key = society ? `housive.flat.${society.societyId}` : null;
  const { data, loading, reload } = useApi<MyFlat[]>(society && !isGuardOnly(society.role) ? '/residents/my-flats' : null);
  const flats = useMemo(() => data || [], [data]);
  const [selectedId, setSelectedId] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    if (!key) return;
    storage.get(key).then((v) => setSelectedId(v || null));
  }, [key]);

  const select = useCallback(
    (flatId: string | null) => {
      setSelectedId(flatId);
      if (key) (flatId ? storage.set(key, flatId) : storage.remove(key)).catch(() => undefined);
    },
    [key],
  );

  // With one flat there is nothing to choose; a remembered flat that is no longer mine falls back to all.
  const selected = flats.length === 1 ? flats[0] : flats.find((f) => f.flatId === selectedId) || null;
  const value = useMemo<FlatsState>(
    () => ({
      flats,
      loading,
      selected,
      select,
      inView: (flatId) => !selected || !flatId || flatId === selected.flatId,
      reload,
    }),
    [flats, loading, selected, select, reload],
  );
  return <FlatsContext.Provider value={value}>{children}</FlatsContext.Provider>;
}

export function useFlats() {
  const ctx = useContext(FlatsContext);
  if (!ctx) throw new Error('useFlats outside FlatsProvider');
  return ctx;
}
