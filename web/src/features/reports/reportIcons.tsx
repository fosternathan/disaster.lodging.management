import type { ComponentType } from 'react';
import {
  BriefcaseFilled,
  BuildingFilled,
  CalendarLtrFilled,
  ChartMultipleFilled,
  ClipboardTaskFilled,
  DataBarVerticalFilled,
  DataPieFilled,
  DataTrendingFilled,
  DocumentBulletListFilled,
  DocumentDataFilled,
  GlobeFilled,
  LocationFilled,
  MoneyFilled,
  PeopleFilled,
  ReceiptFilled,
  TableFilled,
  type FluentIcon,
} from '@fluentui/react-icons';

export const DEFAULT_REPORT_ICON = 'DataBar';

/** The icons an admin can give a report. The key is what's stored; the API accepts any key and the app falls back to the default. */
export const REPORT_ICONS: { key: string; label: string; Icon: FluentIcon }[] = [
  { key: 'DataBar', label: 'Bar chart', Icon: DataBarVerticalFilled },
  { key: 'DataPie', label: 'Pie chart', Icon: DataPieFilled },
  { key: 'DataTrending', label: 'Trend', Icon: DataTrendingFilled },
  { key: 'ChartMultiple', label: 'Charts', Icon: ChartMultipleFilled },
  { key: 'DocumentData', label: 'Data document', Icon: DocumentDataFilled },
  { key: 'DocumentList', label: 'List document', Icon: DocumentBulletListFilled },
  { key: 'Table', label: 'Table', Icon: TableFilled },
  { key: 'Money', label: 'Money', Icon: MoneyFilled },
  { key: 'Receipt', label: 'Receipt', Icon: ReceiptFilled },
  { key: 'Calendar', label: 'Calendar', Icon: CalendarLtrFilled },
  { key: 'Location', label: 'Location', Icon: LocationFilled },
  { key: 'Globe', label: 'Globe', Icon: GlobeFilled },
  { key: 'Building', label: 'Building', Icon: BuildingFilled },
  { key: 'People', label: 'People', Icon: PeopleFilled },
  { key: 'Briefcase', label: 'Briefcase', Icon: BriefcaseFilled },
  { key: 'Clipboard', label: 'Clipboard', Icon: ClipboardTaskFilled },
];

/** The icon component for a stored key; unknown or missing keys get the default. */
export function getReportIcon(key: string | null | undefined): ComponentType<{ fontSize?: number }> {
  return (REPORT_ICONS.find((i) => i.key === key) ?? REPORT_ICONS[0]).Icon;
}
