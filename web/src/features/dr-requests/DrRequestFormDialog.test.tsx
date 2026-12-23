import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DrDisasterResponse } from './drRequests.api'

const mocks = vi.hoisted(() => ({
  disasterResponses: [] as unknown[],
  submit: { mutate: vi.fn(), reset: vi.fn(), isPending: false, isError: false, error: null as unknown },
}))

vi.mock('./drRequests.api', async (orig) => ({
  ...(await orig<typeof import('./drRequests.api')>()),
  useDrDisasterResponses: () => ({ data: mocks.disasterResponses }),
  useDrClients: () => ({ data: [] }),
  useSubmitDrRequest: () => mocks.submit,
}))
vi.mock('../../auth/AuthContext', () => ({ useAuth: () => ({ user: { displayName: 'Pat Submitter', email: 'pat@example.org', role: 'DrUser' }, isAdmin: false, canEdit: false }) }))

import { DrRequestFormDialog } from './DrRequestFormDialog'

const DR = (over: Partial<DrDisasterResponse> = {}): DrDisasterResponse =>
  ({ id: 7, droNumber: '123-26', name: 'Storm', allowStaffRequests: true, allowClientRequests: true, ...over })

function renderDialog() {
  render(
    <FluentProvider theme={webLightTheme}>
      <DrRequestFormDialog open onOpenChange={vi.fn()} />
    </FluentProvider>,
  )
}

const drField = () => screen.getByRole('combobox', { name: /Disaster Response/ })

beforeEach(() => {
  mocks.disasterResponses = [DR()]
  mocks.submit.mutate.mockReset()
})
afterEach(() => cleanup())

describe('DrRequestFormDialog live validation', () => {
  it('does not flag a required field before the user has changed anything on the step', () => {
    renderDialog()
    expect(drField()).not.toHaveAttribute('aria-invalid', 'true')
  })

  it('flags a missing required field live as soon as the step is edited, without pressing Next', async () => {
    const user = userEvent.setup()
    renderDialog()

    await user.click(screen.getByRole('radio', { name: 'Staff / responders' }))

    expect(drField()).toHaveAttribute('aria-invalid', 'true')
  })
})

describe('DrRequestFormDialog requestor', () => {
  it('defaults to the signed-in name and shows their email as a mailto link', async () => {
    const user = userEvent.setup()
    renderDialog()
    await user.click(screen.getByRole('radio', { name: 'Staff / responders' }))
    await user.click(drField())
    await user.click(await screen.findByRole('option', { name: /Storm/, hidden: true }))
    // Walk to the review step, filling only what each step requires.
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await user.type(screen.getByRole('textbox', { name: /Responder name/ }), 'Sam')
    await user.type(screen.getByRole('textbox', { name: /Group/ }), 'Feeding')
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await user.type(screen.getByRole('textbox', { name: /New Work Location/ }), 'Tampa')
    await user.type(screen.getByLabelText(/New Lodging Start Date/), '2026-12-01')
    for (const no of screen.getAllByRole('radio', { name: 'No' })) await user.click(no)
    await user.click(screen.getByRole('button', { name: 'Next' }))

    expect(screen.getByRole('textbox', { name: /Your name/ })).toHaveValue('Pat Submitter')
    expect(screen.getByRole('link', { name: 'pat@example.org', hidden: true })).toHaveAttribute('href', 'mailto:pat@example.org')
  })
})
