import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { usePreferences } from '../../app/PreferencesContext';
import { useDrDisasterResponses, type DrDisasterResponse } from './drRequests.api';

/** The disaster responses a DR user may use, and the one they have picked (remembered for them). */
export interface DrSelectionValue {
  options: DrDisasterResponse[];
  selectedId: number | null;
  select: (id: number) => void;
}

const DrSelectionContext = createContext<DrSelectionValue | undefined>(undefined);
const PREFERENCE_KEY = 'dr:selected';

/** Provides the DR selection to the DR screens and the header. Only used for the DR User layout. */
export function DrSelectionProvider({ children }: { children: ReactNode }) {
  const { data } = useDrDisasterResponses();
  const prefs = usePreferences();
  const options = useMemo(() => data ?? [], [data]);
  const [chosen, setChosen] = useState<number | null>(() => prefs.get<number>(PREFERENCE_KEY) ?? null);
  // A remembered choice that is no longer one of the options falls back to the first.
  const selectedId = options.some((o) => o.id === chosen) ? chosen : (options[0]?.id ?? null);

  const value = useMemo<DrSelectionValue>(() => ({
    options,
    selectedId,
    select: (id) => {
      setChosen(id);
      prefs.set(PREFERENCE_KEY, id);
    },
  }), [options, selectedId, prefs]);

  return <DrSelectionContext.Provider value={value}>{children}</DrSelectionContext.Provider>;
}

/** The DR selection, or undefined outside the DR User layout. */
export function useDrSelection(): DrSelectionValue | undefined {
  return useContext(DrSelectionContext);
}
