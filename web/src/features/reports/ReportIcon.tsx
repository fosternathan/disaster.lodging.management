import { createElement } from 'react';
import { getReportIcon } from './reportIcons';

/** The icon an admin chose for a report (the default when none, or an unknown one, is stored). */
export function ReportIcon({ name }: { name?: string | null }) {
  return createElement(getReportIcon(name));
}
