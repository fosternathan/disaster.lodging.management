import { useState } from 'react';

const DAY_MS = 86_400_000;
const time = (date: string) => (/^\d{4}-\d{2}-\d{2}$/.test(date) ? Date.parse(`${date}T00:00:00Z`) : Number.NaN);

/** Nights from the start date to the end date (both yyyy-mm-dd); 0 unless the end is after the start. */
export function nightsBetween(start: string, end: string): number {
  const nights = Math.round((time(end) - time(start)) / DAY_MS);
  return nights > 0 ? nights : 0;
}

/** The date that many nights after the start date, or '' when it cannot be worked out. */
export function addNights(start: string, nights: number): string {
  const end = new Date(time(start) + nights * DAY_MS);
  return nights > 0 && !Number.isNaN(end.getTime()) ? end.toISOString().slice(0, 10) : '';
}

/**
 * Keeps a request form's End Date and Length of Stay in step. Only the start date and the nights are saved: the end date
 * shown is the one the user picked, otherwise the start date plus the nights.
 */
export function useStayDates(startDate: string, nights: number, onChange: (patch: { startDate?: string; nights?: number }) => void) {
  const [picked, setPicked] = useState<string | null>(null);
  return {
    endDate: picked ?? addNights(startDate, nights),
    error: picked && startDate && !nightsBetween(startDate, picked) ? 'The end date must be after the start date.' : undefined,
    setStartDate: (start: string) => {
      const recalculated = picked ? nightsBetween(start, picked) : 0;
      onChange({ startDate: start, ...(recalculated ? { nights: recalculated } : {}) });
    },
    setEndDate: (end: string) => {
      setPicked(end || null);
      const calculated = nightsBetween(startDate, end);
      if (!end) onChange({ nights: 0 });
      else if (calculated) onChange({ nights: calculated });
    },
    setNights: (value: number) => {
      setPicked(null);
      onChange({ nights: value });
    },
    /** Forgets a picked end date; call when the form is cleared. */
    reset: () => setPicked(null),
  };
}
