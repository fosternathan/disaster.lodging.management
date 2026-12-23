import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ReservationReport, ReservationReportHotel } from '../../api/types'
import { REPORT_COLUMNS, buildReservationReportPdf, cancellationText, formatReportDate, formatReportMoney, hexToRgb, hotelLines, reportBrandColor, reportDrLabel, reportFileName, reportRunDate } from './reservationReport'

const hotel: ReservationReportHotel = {
  hotelId: 3, hotelName: 'Seaside Inn', addressLine1: '1 Main St', addressLine2: 'Suite 4', city: 'Tampa', stateCode: 'FL', zipCode: '33602',
  singles: 4, doubles: 2, adas: 1, confs: 0, arrival: '2026-11-01', departure: '2026-11-06',
  singleRate: 99, doubleRate: 120.5, adaRate: 99, confRate: -1, cancellationPolicy: 'Hours48',
}
const report: ReservationReport = {
  id: 5, contractId: 42, version: 1, disasterResponseId: 7, droNumber: '789-26', disasterResponseName: 'Winter Storm',
  startDate: '2026-11-01', endDate: '2026-11-06', nights: 5, requestIds: ['789-26C-Smith-01', '789-26C-Smith-02'],
  hotels: [hotel], totals: { singles: 4, doubles: 2, adas: 1, confs: 0 },
}

describe('reservation report helpers', () => {
  it('formats money, cancellation text and the hotel address block', () => {
    expect(formatReportMoney(120.5)).toBe('$120.50')
    expect(cancellationText(hotel)).toBe('48 Hours Prior to Arrival')
    expect(hotelLines(hotel)).toEqual(['Seaside Inn', '1 Main St', 'Suite 4', 'Tampa, FL 33602'])
  })

  it('matches the canvas report: MM/DD/YYYY dates, "<DR> - <name>" and "Hours Prior to Arrival"', () => {
    expect(formatReportDate('2026-10-20')).toBe('10/20/2026')
    expect(formatReportDate('not a date')).toBe('not a date')
    expect(reportDrLabel({ droNumber: '646-27', disasterResponseName: 'Invest 96W - HUR' })).toBe('646-27 - Invest 96W - HUR')
    expect(reportDrLabel({ droNumber: '646-27', disasterResponseName: '  ' })).toBe('646-27')
    expect(cancellationText({ cancellationPolicy: 'Hours24' })).toBe('24 Hours Prior to Arrival')
    expect(cancellationText({ cancellationPolicy: 'Hours73Plus' })).toBe('73+ Hours Prior to Arrival')
    const dates = REPORT_COLUMNS.filter((c) => c.header === 'Arrival' || c.header === 'Departure').map((c) => c.cell(hotel))
    expect(dates).toEqual(['11/01/2026', '11/06/2026'])
  })

  it('prints the confirmation number under the address, only when there is one', () => {
    expect(hotelLines({ ...hotel, confirmationNumber: ' CONF-1 ' })).toEqual(['Seaside Inn', '1 Main St', 'Suite 4', 'Tampa, FL 33602', 'Conf #: CONF-1'])
    expect(hotelLines({ ...hotel, confirmationNumber: '  ' })).toEqual(hotelLines(hotel))
    expect(REPORT_COLUMNS.find((c) => c.header === 'Hotel Name')!.cell({ ...hotel, confirmationNumber: 'CONF-1' })).toContain('Conf #: CONF-1')
  })

  it('skips blank address parts', () => {
    expect(hotelLines({ ...hotel, addressLine1: '', addressLine2: null, city: 'Tampa', stateCode: null, zipCode: null })).toEqual(['Seaside Inn', 'Tampa'])
  })

  it('names the file DR_<dro>_<mmddyyyy_hhmmss>.pdf', () => {
    expect(reportFileName(report, new Date(2026, 10, 9, 14, 5, 3))).toBe('DR_789-26_11092026_140503.pdf')
    expect(reportRunDate(new Date(2026, 10, 9))).toBe('11/09/2026')
  })

  it('shows a non-positive conference rate as $0.00 and totals only the room counts', () => {
    const confRate = REPORT_COLUMNS.find((c) => c.header === 'Conf Rm Rate')!
    expect(confRate.cell(hotel)).toBe('$0.00')
    const totalsRow = REPORT_COLUMNS.map((c) => c.total?.(report.totals) ?? '')
    expect(totalsRow.filter(Boolean)).toEqual(['4', '2', '1', '0'])
  })
})

describe('report brand color follows the site theme', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('parses hex colors, falling back to the Production teal for anything else', () => {
    expect(hexToRgb('#0f6cbd')).toEqual([15, 108, 189])
    expect(hexToRgb('#fff')).toEqual([255, 255, 255])
    expect(hexToRgb('rgb(1, 2, 3)')).toEqual([15, 118, 110])
  })

  it('is blue in Test and teal in Production', () => {
    vi.stubEnv('VITE_APP_ENVIRONMENT', 'Test')
    const [tr, , tb] = reportBrandColor()
    expect(tb).toBeGreaterThan(tr) // blue

    vi.stubEnv('VITE_APP_ENVIRONMENT', 'Production')
    const [pr, pg, pb] = reportBrandColor()
    expect(pg).toBeGreaterThan(pr) // teal (#0F766E): green leads, blue close behind
    expect(pg).toBeGreaterThanOrEqual(pb)
    expect(pb).toBeGreaterThan(pr)
  })

  it('paints the title bar in that color', async () => {
    const fillOp = (rgb: [number, number, number]) => `${rgb.map((v) => +(v / 255).toFixed(2)).join(' ')} rg`
    const blue = await buildReservationReportPdf(report, '2026-11-10', [15, 108, 189])
    const teal = await buildReservationReportPdf(report, '2026-11-10', [15, 118, 110])

    expect(blue.output()).toContain(fillOp([15, 108, 189]))
    expect(blue.output()).not.toContain(fillOp([15, 118, 110]))
    expect(teal.output()).toContain(fillOp([15, 118, 110]))
  })

  it('defaults to the current environment when no color is given', async () => {
    vi.stubEnv('VITE_APP_ENVIRONMENT', 'Test')
    const doc = await buildReservationReportPdf(report, '2026-11-10')

    expect(doc.output()).toContain(`${reportBrandColor().map((v) => +(v / 255).toFixed(2)).join(' ')} rg`)
    expect(doc.output()).not.toContain('0.06 0.46 0.43 rg') // not the Production teal in Test
  })
})

describe('buildReservationReportPdf', () => {
  it('produces a single-page PDF', async () => {
    const doc = await buildReservationReportPdf(report, '2026-11-10')

    expect(doc.getNumberOfPages()).toBe(1)
    const bytes = new Uint8Array(doc.output('arraybuffer'))
    expect(String.fromCharCode(...bytes.slice(0, 5))).toBe('%PDF-')
  })

  it('still builds when there are no requests on the contract', async () => {
    const doc = await buildReservationReportPdf({ ...report, requestIds: [] })

    expect(doc.getNumberOfPages()).toBe(1)
  })
})
