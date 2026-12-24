import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DisasterResponse } from '../../api/types'
import { ArchiveDisasterResponseDialog, ImportDisasterResponseDialog } from './ArchiveDialogs'

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }))
vi.mock('../../api/client', () => ({ apiClient: api }))

const dr = { id: 7, name: 'Winter Storm', drNumber: 646, fiscalYear: 2027, droNumber: '646-27', status: 'Open' } as DisasterResponse
const counts = { clients: 1, lodgingRequests: 2, contracts: 3, hotels: 4 }
const show = (node: React.ReactNode) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <FluentProvider theme={webLightTheme}>{node}</FluentProvider>
    </QueryClientProvider>,
  )

beforeEach(() => {
  vi.clearAllMocks()
  api.get.mockResolvedValue({ data: new Blob(['{}']), headers: {} })
  URL.createObjectURL = vi.fn(() => 'blob:x')
  URL.revokeObjectURL = vi.fn()
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('ArchiveDisasterResponseDialog', () => {
  it('only downloads unless the delete is ticked', async () => {
    show(<ArchiveDisasterResponseDialog disasterResponse={dr} onClose={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: 'Archive' }))
    expect(await screen.findByText('Saved DR-646-27.json.')).toBeInTheDocument()
    expect(api.post).not.toHaveBeenCalled()
  })

  it('deletes only after the DR number is typed', async () => {
    api.post.mockResolvedValue({ data: counts })
    show(<ArchiveDisasterResponseDialog disasterResponse={dr} onClose={vi.fn()} />)
    await userEvent.click(screen.getByRole('checkbox'))
    const button = screen.getByRole('button', { name: 'Archive and delete' })
    expect(button).toBeDisabled()
    await userEvent.type(screen.getByRole('textbox'), '646-27')
    await userEvent.click(button)
    expect(await screen.findByText(/then deleted 2 lodging requests/)).toBeInTheDocument()
    expect(api.post.mock.calls[0][0]).toBe('/disaster-responses/7/archive-delete')
  })
})

describe('ImportDisasterResponseDialog', () => {
  it('sends the file and the chosen target, then reports what arrived', async () => {
    api.post.mockResolvedValue({ data: { droNumber: '646-27', imported: counts, hotelsCreated: 1, skippedDocuments: 0 } })
    show(<ImportDisasterResponseDialog disasterResponses={[dr]} onClose={vi.fn()} />)
    await userEvent.upload(screen.getByLabelText('Archive file'), new File(['{}'], 'a.json', { type: 'application/json' }))
    await userEvent.click(screen.getByRole('checkbox'))
    expect(screen.getByRole('button', { name: 'Import' })).toBeDisabled()
    await userEvent.selectOptions(screen.getByRole('combobox'), '7')
    await userEvent.click(screen.getByRole('button', { name: 'Import' }))
    expect(await screen.findByText(/into 646-27. 1 hotels were new/)).toBeInTheDocument()
    expect((api.post.mock.calls[0][1] as FormData).get('targetDisasterResponseId')).toBe('7')
  })
})
