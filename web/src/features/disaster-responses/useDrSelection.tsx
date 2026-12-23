import { useCallback, useMemo, useState } from 'react';
import { Button, Caption1 } from '@fluentui/react-components';
import type { DisasterResponse } from '../../api/types';

const STORAGE_KEY = 'lodgingops.drSelection';

/** The saved Disaster Response selection for this browser tab (null = never changed, so the default applies). */
function readStored(): number[] | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (raw === null) return null;
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is number => typeof id === 'number') : null;
  } catch {
    return null;
  }
}

function writeStored(ids: number[] | null) {
  try {
    if (ids === null) sessionStorage.removeItem(STORAGE_KEY);
    else sessionStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // Storage can be unavailable (private mode); the selection then just lasts for the screen.
  }
}

export interface DrSelection {
  /** The Disaster Responses being shown. Empty means all of them (the grids and reports treat an empty filter as "no filter"). */
  selected: Set<number>;
  /** For slicers that show nothing ticked while unfiltered (the reports): the picked Disaster Responses, or empty when showing all. */
  picked: Set<number>;
  setSelected: (next: Set<number>) => void;
  selectAll: () => void;
  /** Back to the default: every Disaster Response, so archived records stay visible. */
  reset: () => void;
  /** True when the selection narrows the default (all Disaster Responses). */
  isChanged: boolean;
  /** How many Disaster Responses are shown, and how many exist. */
  shownCount: number;
  totalCount: number;
}

/**
 * The Disaster Response filter shared by the grids and the report screens: one selection per browser tab, so it is set once and
 * follows the user from screen to screen. Until it is changed every Disaster Response is shown, so records of closed ones are never
 * hidden unless the user narrows the filter. A link that names a Disaster Response (`arrivalId`) shows just that one for the visit without saving it.
 */
export function useDrSelection(disasterResponses: DisasterResponse[] | undefined, arrivalId?: number | null): DrSelection {
  const [stored, setStored] = useState<number[] | null>(readStored);
  const [arrival, setArrival] = useState<number | null>(arrivalId ?? null);

  const all = useMemo(() => disasterResponses ?? [], [disasterResponses]);
  const allIds = useMemo(() => all.map((d) => d.id), [all]);

  const selected = useMemo(() => {
    if (arrival !== null) return new Set([arrival]);
    if (stored === null) return new Set(allIds);
    // Forget Disaster Responses that no longer exist.
    const existing = new Set(all.map((d) => d.id));
    return new Set(stored.filter((id) => existing.has(id)));
  }, [arrival, stored, allIds, all]);

  const setSelected = useCallback(
    (next: Set<number>) => {
      // Everything picked is the default, so a Disaster Response added later still shows. Nothing picked ("Clear all") is
      // kept as an empty selection: no boxes ticked, and every Disaster Response shown.
      const ids = next.size > 0 && all.every((d) => next.has(d.id)) ? null : [...next];
      setArrival(null);
      setStored(ids);
      writeStored(ids);
    },
    [all],
  );

  const selectAll = useCallback(() => setSelected(new Set(all.map((d) => d.id))), [all, setSelected]);

  const reset = useCallback(() => {
    setArrival(null);
    setStored(null);
    writeStored(null);
  }, []);

  // An empty selection also shows everything, so only a real subset counts as changed.
  const isChanged = selected.size > 0 && selected.size < all.length;

  const picked = isChanged ? selected : new Set<number>();

  return { selected, picked, setSelected, selectAll, reset, isChanged, shownCount: selected.size === 0 ? all.length : selected.size, totalCount: all.length };
}

/** "Showing 2 of 14 Disaster Responses" with a Reset back to all of them, shown beside the Disaster Response filter. */
/** `withReset` is off on the reports, whose own Reset button already does this. */
/** `onResetOthers` / `othersChanged`: the screen's own filters, so Reset puts them back to their defaults along with the Disaster Response one. */
export function DrSelectionStatus({
  selection,
  withReset = true,
  onResetOthers,
  othersChanged = false,
}: {
  selection: DrSelection;
  withReset?: boolean;
  onResetOthers?: () => void;
  othersChanged?: boolean;
}) {
  if (selection.totalCount === 0) return null;
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
      <Caption1 role="status">
        Showing {selection.shownCount} of {selection.totalCount} Disaster Responses
      </Caption1>
      {withReset && (selection.isChanged || othersChanged) && (
        <Button
          appearance="transparent"
          size="small"
          onClick={() => {
            selection.reset();
            onResetOthers?.();
          }}
        >
          Reset
        </Button>
      )}
    </span>
  );
}
