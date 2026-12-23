import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  emails: [] as string[],
  save: { mutate: vi.fn(), isPending: false, isError: false },
}))

vi.mock('./disasterResponses.api', () => ({
  useDisasterResponseUsers: () => ({ data: mocks.emails, isLoading: false, isError: false }),
  useSetDisasterResponseUsers: () => mocks.save,
}))

import { DisasterResponseUsersPanel } from './DisasterResponseUsersPanel'

function renderPanel() {
  return render(<FluentProvider theme={webLightTheme}><DisasterResponseUsersPanel disasterResponseId={7} /></FluentProvider>)
}

describe('Disaster Response Users panel', () => {
  beforeEach(() => {
    mocks.emails = ['a@x.org']
    mocks.save.mutate.mockReset()
  })
  afterEach(() => cleanup())

  it('lists the assigned users and starts with nothing to save', () => {
    renderPanel()
    expect(screen.getByText('a@x.org')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save users' })).toBeDisabled()
  })

  it('adds a lower-cased, de-duplicated email and saves the whole list', async () => {
    const user = userEvent.setup()
    renderPanel()
    await user.type(screen.getByLabelText('User email'), 'New.User@X.org')
    await user.click(screen.getByRole('button', { name: 'Add' }))
    await user.type(screen.getByLabelText('User email'), 'A@x.org{Enter}')

    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['a@x.org', 'new.user@x.org'])
    await user.click(screen.getByRole('button', { name: 'Save users' }))
    expect(mocks.save.mutate).toHaveBeenCalledWith({ id: 7, emails: ['a@x.org', 'new.user@x.org'] }, expect.anything())
  })

  it('rejects an invalid email and removes a user', async () => {
    const user = userEvent.setup()
    renderPanel()
    await user.type(screen.getByLabelText('User email'), 'not-an-email')
    expect(screen.getByRole('button', { name: 'Add' })).toBeDisabled()
    expect(screen.getByText('Enter a valid email address')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Remove a@x.org' }))
    expect(screen.getByText(/No DR users are assigned/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Save users' }))
    expect(mocks.save.mutate).toHaveBeenCalledWith({ id: 7, emails: [] }, expect.anything())
  })
})
