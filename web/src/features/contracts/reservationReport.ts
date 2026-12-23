import { getAppTheme } from '../../app/theme';
import { CANCELLATION_POLICY_LABELS, formatContractVersion } from '../../api/labels';
import type { ReservationReport, ReservationReportHotel } from '../../api/types';

export type Rgb = [number, number, number];

/** Falls back to the Production teal if a theme token is ever not a plain hex color. */
const FALLBACK_BRAND: Rgb = [15, 118, 110];

export function hexToRgb(hex: string): Rgb {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return FALLBACK_BRAND;
  const h = m[1].length === 3 ? m[1].replace(/./g, (c) => c + c) : m[1];
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

/** The site's brand color for the current environment: blue in Test, teal in Production. */
export function reportBrandColor(): Rgb {
  return hexToRgb(getAppTheme().theme.colorBrandBackground);
}

export function formatReportMoney(n: number): string {
  return n.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
}

/** "48 Hours Prior to Arrival", like the canvas report. */
export function cancellationText(hotel: Pick<ReservationReportHotel, 'cancellationPolicy'>): string {
  const label = CANCELLATION_POLICY_LABELS[hotel.cancellationPolicy];
  return label ? `${label.replace('hours', 'Hours')} Prior to Arrival` : '';
}

/** "2026-10-20" -> "10/20/2026", the canvas report's date format. Anything that isn't an ISO date is returned unchanged. */
export function formatReportDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[2]}/${m[3]}/${m[1]}` : iso;
}

/** "646-27 - Invest 96W - HUR": the DR number and name, like the canvas report. */
export function reportDrLabel(report: Pick<ReservationReport, 'droNumber' | 'disasterResponseName'>): string {
  return [report.droNumber, report.disasterResponseName].map((p) => p?.trim()).filter(Boolean).join(' - ');
}

/** Name, street lines, "City, ST Zip", then the confirmation number if there is one — one entry per printed line. */
export function hotelLines(hotel: ReservationReportHotel): string[] {
  const stateZip = [hotel.stateCode, hotel.zipCode].map((p) => p?.trim()).filter(Boolean).join(' ');
  const cityLine = [hotel.city?.trim(), stateZip].filter(Boolean).join(', ');
  const confirmation = hotel.confirmationNumber?.trim();
  return [hotel.hotelName, hotel.addressLine1?.trim(), hotel.addressLine2?.trim(), cityLine, confirmation && `Conf #: ${confirmation}`]
    .filter((l): l is string => !!l);
}

/** "DR_789-26_11102026_143005.pdf" — used for both the download and the attachment. */
export function reportFileName(report: Pick<ReservationReport, 'droNumber'>, now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  const stamp = `${p(now.getMonth() + 1)}${p(now.getDate())}${now.getFullYear()}_${p(now.getHours())}${p(now.getMinutes())}${p(now.getSeconds())}`;
  return `DR_${report.droNumber}_${stamp}.pdf`;
}

/** Today as MM/DD/YYYY, shown after "Run Date:". */
export function reportRunDate(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(now.getMonth() + 1)}/${p(now.getDate())}/${now.getFullYear()}`;
}

export interface ReportColumn {
  header: string;
  /** Relative width; the PDF scales these to the page. */
  width: number;
  align: 'left' | 'right' | 'center';
  cell: (hotel: ReservationReportHotel) => string;
  total?: (totals: ReservationReport['totals']) => string;
}

export const REPORT_COLUMNS: ReportColumn[] = [
  { header: 'Hotel Id', width: 44, align: 'center', cell: (h) => String(h.hotelId) },
  { header: 'Hotel Name', width: 150, align: 'left', cell: (h) => hotelLines(h).join('\n') },
  { header: 'Singles', width: 48, align: 'right', cell: (h) => String(h.singles), total: (t) => String(t.singles) },
  { header: 'Doubles', width: 48, align: 'right', cell: (h) => String(h.doubles), total: (t) => String(t.doubles) },
  { header: 'ADA Rooms', width: 52, align: 'right', cell: (h) => String(h.adas), total: (t) => String(t.adas) },
  { header: 'Conf Rooms', width: 52, align: 'right', cell: (h) => String(h.confs), total: (t) => String(t.confs) },
  { header: 'Arrival', width: 62, align: 'center', cell: (h) => formatReportDate(h.arrival) },
  { header: 'Departure', width: 62, align: 'center', cell: (h) => formatReportDate(h.departure) },
  { header: 'Single Rate', width: 56, align: 'right', cell: (h) => formatReportMoney(h.singleRate) },
  { header: 'Double Rate', width: 56, align: 'right', cell: (h) => formatReportMoney(h.doubleRate) },
  { header: 'ADA Rate', width: 56, align: 'right', cell: (h) => formatReportMoney(h.adaRate) },
  { header: 'Conf Rm Rate', width: 56, align: 'right', cell: (h) => formatReportMoney(h.confRate > 0 ? h.confRate : 0) },
  { header: 'Cancellation Policy', width: 82, align: 'left', cell: cancellationText },
];

/**
 * Lays the report out on one landscape Letter page, mirroring the canvas app's Reservation Report.
 * jsPDF is loaded on demand so it stays out of the main bundle until someone actually produces a PDF.
 */
export async function buildReservationReportPdf(report: ReservationReport, runDate = reportRunDate(), brand: Rgb = reportBrandColor()) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'letter' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 36;
  const contentWidth = pageWidth - margin * 2;

  // Title bar, in the site's theme color
  doc.setFillColor(...brand);
  doc.rect(0, 0, pageWidth, 56, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.text('Reservation Report', margin, 36);

  doc.setTextColor(0, 0, 0);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(`Run Date: ${runDate}`, pageWidth - margin, 76, { align: 'right' });

  // Request information band
  doc.setFillColor(0, 0, 0);
  doc.rect(margin, 84, contentWidth, 20, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('Report Details', margin + 8, 98);

  doc.setTextColor(0, 0, 0);
  doc.setFontSize(10);
  const field = (label: string, value: string, x: number, y: number, valueWidth: number) => {
    doc.setFont('helvetica', 'bold');
    doc.text(label, x, y);
    doc.setFont('helvetica', 'normal');
    const lines = doc.splitTextToSize(value || '-', valueWidth) as string[];
    doc.text(lines, x + 92, y);
    return lines.length;
  };
  const rightX = margin + contentWidth / 2 + 20;
  field('DR #', reportDrLabel(report), margin + 8, 124, contentWidth / 2 - 120);
  field('Arrival Date', formatReportDate(report.startDate), margin + 8, 142, contentWidth / 2 - 120);
  field('Nbr. Nights', String(report.nights), margin + 8, 160, contentWidth / 2 - 120);
  field('Contract Id', String(report.contractId), rightX, 124, contentWidth / 2 - 130);
  field('Contract Version', String(report.version), rightX, 142, contentWidth / 2 - 130);
  const requestLines = field('Request(s)', report.requestIds.join(', '), rightX, 160, contentWidth / 2 - 130);

  // Table
  const tableTop = 160 + Math.max(0, requestLines - 1) * 12 + 22;
  const totalRelative = REPORT_COLUMNS.reduce((sum, c) => sum + c.width, 0);
  const widths = REPORT_COLUMNS.map((c) => (c.width / totalRelative) * contentWidth);
  const xs = widths.map((_, i) => margin + widths.slice(0, i).reduce((a, b) => a + b, 0));
  const textX = (i: number) => {
    const pad = 3;
    const { align } = REPORT_COLUMNS[i];
    return align === 'left' ? xs[i] + pad : align === 'right' ? xs[i] + widths[i] - pad : xs[i] + widths[i] / 2;
  };

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  const headerLines = REPORT_COLUMNS.map((c, i) => doc.splitTextToSize(c.header, widths[i] - 6) as string[]);
  const headerHeight = Math.max(...headerLines.map((l) => l.length)) * 10 + 6;
  headerLines.forEach((lines, i) => doc.text(lines, textX(i), tableTop + 10, { align: REPORT_COLUMNS[i].align }));
  doc.setDrawColor(0, 0, 0);
  doc.line(margin, tableTop + headerHeight, margin + contentWidth, tableTop + headerHeight);

  doc.setFont('helvetica', 'normal');
  let y = tableTop + headerHeight + 12;
  for (const hotel of report.hotels) {
    const cells = REPORT_COLUMNS.map((c, i) => doc.splitTextToSize(c.cell(hotel), widths[i] - 6) as string[]);
    cells.forEach((lines, i) => doc.text(lines, textX(i), y, { align: REPORT_COLUMNS[i].align }));
    y += Math.max(...cells.map((l) => l.length)) * 10 + 8;
  }

  // Totals row
  doc.setFont('helvetica', 'bold');
  doc.line(margin, y - 8, margin + contentWidth, y - 8);
  REPORT_COLUMNS.forEach((c, i) => {
    if (c.total) doc.text(c.total(report.totals), textX(i), y + 4, { align: c.align });
  });

  doc.setProperties({ title: `Reservation Report ${report.droNumber} ${formatContractVersion(report.contractId, report.version)}` });
  return doc;
}
