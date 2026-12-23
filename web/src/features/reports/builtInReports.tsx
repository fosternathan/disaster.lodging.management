import type { ComponentType } from 'react';
import type { Report } from '../../api/types';
import { AccrualReportView } from './AccrualReportView';
import { CumulativeReportView } from './CumulativeReportView';
import { NcsClientInformationView, NcsSiteSummaryView, NcsSitesView } from './NcsReports';

/**
 * Reports implemented as screens in this app. Keys match the API's BuiltInReports; an admin picks one in the Reports
 * settings. The three NCS Dashboard pages are separate reports here, all part of one Power BI report.
 */
export const BUILT_IN_REPORTS: { key: string; label: string; View: ComponentType<{ report: Report }> }[] = [
  { key: 'Accrual', label: 'Accrual Report (built-in screen)', View: AccrualReportView },
  { key: 'Cumulative', label: 'Rapid Response Reservation Cumulative (built-in screen)', View: CumulativeReportView },
  { key: 'NcsSiteSummary', label: 'NCS Site Summary (built-in screen)', View: NcsSiteSummaryView },
  { key: 'NcsSites', label: 'NCS Sites (built-in screen)', View: NcsSitesView },
  { key: 'NcsClientInformation', label: 'NCS Client Information (built-in screen)', View: NcsClientInformationView },
];

export function getBuiltInReport(key: string | null | undefined) {
  return BUILT_IN_REPORTS.find((r) => r.key === key);
}
