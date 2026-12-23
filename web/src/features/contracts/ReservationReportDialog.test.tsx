import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AxiosError } from 'axios'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReservationReport } from '../../api/types'

const { state, email, upload } = vi.hoisted(() => ({
  state: { report: undefined as unknown, isLoading: false, isError: false, error: null as unknown },
  email: { mutate: vi.fn(), reset: vi.fn(), isPending: false, isError: false, error: null as unknown },
  upload: { mutate: vi.fn(), reset: vi.fn(), isPending: false, isError: false, error: null as unknown },
}))

vi.mock('./contracts.api', () => ({
  useReservationReport: () => ({ data: state.report, isLoading: state.isLoading, isError: state.isError, error: state.error }),
  useEmailReservationReport: () => email,
  useUploadContractDocument: () => upload,
}))

const pdfFile = new File(['%PDF'], 'DR_789-26_x.pdf', { type: 'application/pdf' })
vi.mock('./reservationReport', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./reservationReport')>()),
  buildReservationReportPdf: async () => ({ output: () => new Blob(['%PDF'], { type: 'application/pdf' }) }),
  reportFileName: () => pdfFile.name,
}))

import { ReservationReportDialog } from './ReservationReportDialog'

const report: ReservationReport = {
  id: 5, contractId: 42, version: 1, disasterResponseId: 7, droNumber: '789-26', disasterResponseName: 'Winter Storm',
  startDate: '2026-11-01', endDate: '2026-11-06', nights: 5, requestIds: ['789-26C-Smith-01', '789-26C-Smith-02'],
  hotels: [{
    hotelId: 3, hotelName: 'Seaside Inn', addressLine1: '1 Main St', city: 'Tampa', stateCode: 'FL', zipCode: '33602',
    singles: 4, doubles: 2, adas: 1, confs: 0, arrival: '2026-11-01', departure: '2026-11-06',
    singleRate: 99, doubleRate: 120, adaRate: 99, confRate: 0, cancellationPolicy: 'Hours48',
  }],
  totals: { singles: 4, doubles: 2, adas: 1, confs: 0 },
}

function renderDialog(canEdit = true, onOpenChange = vi.fn()) {
  const user = userEvent.setup()
  render(
    <FluentProvider theme={webLightTheme}>
      <ReservationReportDialog open onOpenChange={onOpenChange} contractPk={5} canEdit={canEdit} />
    </FluentProvider>,
  )
  return { user, onOpenChange }
}

describe('ReservationReportDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    Object.assign(state, { report, isLoading: false, isError: false, error: null })
    Object.assign(email, { isPending: false, isError: false, error: null })
    Object.assign(upload, { isPending: false, isError: false, error: null })
    URL.createObjectURL = vi.fn(() => 'blob:report')
    URL.revokeObjectURL = vi.fn()
  })
  afterEach(() => cleanup())

  it('shows the contract, request information and hotel line with totals', () => {
    renderDialog()

    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveTextContent('Contract 42-1')
    expect(dialog).toHaveTextContent('789-26 - Winter Storm')
    expect(dialog).toHaveTextContent('789-26C-Smith-01, 789-26C-Smith-02')
    expect(dialog).toHaveTextContent('Seaside Inn')
    expect(dialog).toHaveTextContent('48 Hours Prior to Arrival')
    expect(screen.getByRole('table', { name: 'Reservation report' })).toBeInTheDocument()
  })

  it("lists only the passed-in contract's hotel, with the contract id and version in the header", () => {
    renderDialog()

    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveTextContent('Contract Id')
    expect(dialog).toHaveTextContent('Contract Version')
    expect(screen.getAllByRole('row')).toHaveLength(3) // header + the one hotel + totals
  })

  it('shows a spinner while loading and an error when the report cannot be loaded', () => {
    Object.assign(state, { report: undefined, isLoading: true })
    renderDialog()
    expect(screen.getByText('Loading report...')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Download' })).toBeDisabled()
    cleanup()

    Object.assign(state, { isLoading: false, isError: true, error: new Error('nope') })
    renderDialog()
    expect(screen.getByText('Something went wrong.')).toBeInTheDocument()
  })

  it('downloads the PDF as a file', async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
    const { user } = renderDialog()

    await user.click(screen.getByRole('button', { name: 'Download' }))

    await waitFor(() => expect(click).toHaveBeenCalled())
    expect(URL.createObjectURL).toHaveBeenCalled()
    expect(screen.getByText(`Report downloaded with file name ${pdfFile.name}`)).toBeInTheDocument()
    click.mockRestore()
  })

  it('emails the PDF and confirms when sent', async () => {
    email.mutate.mockImplementation((_vars, opts) => opts.onSuccess())
    const { user } = renderDialog()

    await user.click(screen.getByRole('button', { name: 'Email' }))

    await waitFor(() => expect(email.mutate).toHaveBeenCalled())
    const vars = email.mutate.mock.calls[0][0]
    expect(vars.contractPk).toBe(5)
    expect(vars.file).toBeInstanceOf(File)
    expect(vars.file.name).toBe(pdfFile.name)
    expect(screen.getByText('Email report successfully sent')).toBeInTheDocument()
  })

  it('attaches the PDF to the contract as a document', async () => {
    upload.mutate.mockImplementation((_vars, opts) => opts.onSuccess())
    const { user } = renderDialog()

    await user.click(screen.getByRole('button', { name: 'Attach to Contract' }))

    await waitFor(() => expect(upload.mutate).toHaveBeenCalled())
    const vars = upload.mutate.mock.calls[0][0]
    expect(vars.contractId).toBe(5)
    expect(vars.file.type).toBe('application/pdf')
    expect(vars.adminOnly).toBeUndefined()
    expect(screen.getByText(`Report attached to contract with file name ${pdfFile.name}`)).toBeInTheDocument()
  })

  it('surfaces an email failure from the API', () => {
    const error = new AxiosError('bad', 'ERR_BAD_REQUEST', undefined, undefined, { data: 'Send to for DR Emails has not been set.', status: 400, statusText: 'Bad Request', headers: {}, config: {} as never })
    Object.assign(email, { isError: true, error })
    renderDialog()

    expect(screen.getByText('Send to for DR Emails has not been set.')).toBeInTheDocument()
  })

  it('lets view-only users show and download but not email or attach', () => {
    renderDialog(false)

    expect(screen.getByRole('button', { name: 'Download' })).toBeEnabled()
    expect(screen.queryByRole('button', { name: 'Email' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Attach to Contract' })).not.toBeInTheDocument()
  })

  it('disables the actions while an email is being sent, and closes with Close', async () => {
    email.isPending = true
    const { user, onOpenChange } = renderDialog()

    expect(screen.getByRole('button', { name: 'Email' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Attach to Contract' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Close' }))

    expect(onOpenChange).toHaveBeenCalledWith(false)
  })
})
