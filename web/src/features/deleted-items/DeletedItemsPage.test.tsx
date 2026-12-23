import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  isAdmin: true,
  restore: vi.fn(),
  items: [
    { type: 'hotel', id: 3, label: 'Old Inn', hiddenAtUtc: '2026-11-20T10:00:00Z', hiddenBy: 'boss@x.org' },
  ] as unknown[],
}))

vi.mock('../../auth/AuthContext', () => ({ useAuth: () => ({ isAdmin: mocks.isAdmin, user: { displayName: 'Boss', role: 'Admin' } }) }))
vi.mock('./deletedItems.api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./deletedItems.api')>()),
  useDeletedItems: () => ({ data: mocks.items, isLoading: false, isError: false }),
  useRestoreDeletedItem: () => ({ mutate: mocks.restore, isPending: false }),
}))

import { DeletedItemsPage } from './DeletedItemsPage'

const renderPage = () =>
  render(
    <FluentProvider theme={webLightTheme}>
      <MemoryRouter>
        <DeletedItemsPage />
      </MemoryRouter>
    </FluentProvider>,
  )

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  mocks.isAdmin = true
  mocks.items = [{ type: 'hotel', id: 3, label: 'Old Inn', hiddenAtUtc: '2026-11-20T10:00:00Z', hiddenBy: 'boss@x.org' }]
})

describe('DeletedItemsPage', () => {
  it('lists the deleted item with its type, when it was deleted and by whom', () => {
    renderPage()

    expect(screen.getByText('Old Inn')).toBeInTheDocument()
    expect(screen.getByText('Hotel')).toBeInTheDocument()
    expect(screen.getByText('boss@x.org')).toBeInTheDocument()
  })

  it('restores an item when Restore is clicked', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(screen.getByRole('button', { name: 'Restore Old Inn' }))

    expect(mocks.restore).toHaveBeenCalledWith(expect.objectContaining({ type: 'hotel', id: 3 }), expect.anything())
  })

  it('says when nothing has been deleted', () => {
    mocks.items = []
    renderPage()

    expect(screen.getByText('Nothing has been deleted.')).toBeInTheDocument()
  })

  it('shows the admin-only message to anyone else', () => {
    mocks.isAdmin = false
    renderPage()

    expect(screen.getByText('Admin access required')).toBeInTheDocument()
    expect(screen.queryByText('Old Inn')).not.toBeInTheDocument()
  })
})
