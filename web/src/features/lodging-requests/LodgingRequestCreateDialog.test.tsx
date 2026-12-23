import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { state } = vi.hoisted(() => ({
  state: { email: undefined as string | undefined, nextId: 'ID-1' as string | undefined, regenerate: vi.fn(), lastIdArgs: [] as unknown[] },
}))

const DR = { id: 7, name: 'Invest 96W - HUR', drNumber: 646, fiscalYear: 27, status: 'Open' }
const DR2 = { id: 8, name: 'Other Response', drNumber: 700, fiscalYear: 27, status: 'Open' }
const CLIENT = { id: 1, disasterResponseId: 7, firstName: 'Ken', lastName: 'Quintanilla' }

vi.mock('../../auth/AuthContext', () => ({ useAuth: () => ({ user: { displayName: 'Nathan Foster', role: 'Admin', email: state.email } }) }))
vi.mock('../disaster-responses/disasterResponses.api', () => ({ useDisasterResponses: () => ({ data: [DR, DR2] }) }))
vi.mock('./directory.api', () => ({ useRequestorDirectory: () => ({ data: [], isError: false, isLoading: false }) }))
vi.mock('../clients/clients.api', () => ({ useClients: () => ({ data: [CLIENT] }) }))
vi.mock('./lodgingRequests.api', () => ({
  useNextRequestId: (...args: unknown[]) => {
    state.lastIdArgs = args
    return { data: args[2] ? state.nextId : undefined, refetch: state.regenerate }
  },
}))

import { LodgingRequestCreateDialog } from './LodgingRequestCreateDialog'

function setup() {
  const onSubmit = vi.fn()
  const user = userEvent.setup()
  render(
    <FluentProvider theme={webLightTheme}>
      <LodgingRequestCreateDialog open onOpenChange={vi.fn()} isSubmitting={false} onSubmit={onSubmit} />
    </FluentProvider>,
  )
  return { user, onSubmit }
}

const idInput = () => screen.getByRole('textbox', { name: /Request Id/ }) as HTMLInputElement

async function pickDr(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('combobox', { name: /Disaster Response/ }))
  await user.click(await screen.findByRole('option', { name: '646-27 Invest 96W - HUR', hidden: true }))
}

beforeEach(() => {
  state.nextId = '646-27-0001'
  state.email = undefined
  state.regenerate.mockReset()
})
afterEach(() => cleanup())

describe('LodgingRequestCreateDialog', () => {
  it('shows a General tab, the staff/client toggle and an empty requestor dropdown', () => {
    setup()

    expect(screen.getByRole('tab', { name: 'General' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Client' })).toBeChecked()
    expect(screen.getByRole('textbox', { name: /Requestor Email/ })).toHaveValue('')
    expect(screen.getByRole('button', { name: 'Submit' })).toBeDisabled()
    expect(screen.getByRole('checkbox', { name: 'Include On Res. Report?' })).toBeChecked()
  })

  it('lets the requestor email be typed in', async () => {
    const { user } = setup()
    const requestor = screen.getByRole('textbox', { name: /Requestor Email/ })

    await user.clear(requestor)
    await user.type(requestor, 'someone@example.org')

    expect(requestor).toHaveValue('someone@example.org')
  })

  it('defaults the requestor to the signed-in user email', () => {
    state.email = 'nathan.foster@bluegrassdevgroup.com'
    setup()

    expect(screen.getByRole('textbox', { name: /Requestor Email/ })).toHaveValue('nathan.foster@bluegrassdevgroup.com')
  })

  it('defaults the requestor name to the signed-in user and submits name and email', async () => {
    state.email = 'nathan@example.org'
    const { user, onSubmit } = setup()
    const name = screen.getByRole('textbox', { name: /^Requestor(?! Email)/ })
    expect(name).toHaveValue('Nathan Foster')

    await user.clear(name)
    await user.type(name, 'Pat Outside')
    await user.click(screen.getByRole('radio', { name: 'Staff' }))
    await pickDr(user)
    await user.type(screen.getByRole('spinbutton', { name: 'Nbr. Regular Beds' }), '1')
    await user.type(screen.getByRole('spinbutton', { name: 'Nbr. Rooms' }), '1')
    await user.click(screen.getByRole('button', { name: 'Submit' }))

    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ requestorName: 'Pat Outside', requestorEmail: 'nathan@example.org' }))
  })

  it('generates the staff Request Id as soon as the DR is selected', async () => {
    const { user } = setup()
    await user.click(screen.getByRole('radio', { name: 'Staff' }))
    expect(idInput().value).toBe('')

    await pickDr(user)

    expect(idInput().value).toBe('646-27-0001')
    expect(state.lastIdArgs).toEqual([7, null, true, ''])
  })

  it('waits for a client before generating a client Request Id', async () => {
    state.nextId = '646-27C-Quintanilla-01'
    const { user } = setup()
    await pickDr(user)
    expect(idInput().value).toBe('')

    await user.click(screen.getByRole('combobox', { name: /Client/ }))
    await user.click(await screen.findByRole('option', { name: 'Quintanilla, Ken', hidden: true }))

    expect(idInput().value).toBe('646-27C-Quintanilla-01')
    expect(state.lastIdArgs).toEqual([7, 1, true, undefined])
  })

  it('keeps a manually edited Request Id and offers Generate Id only then', async () => {
    const { user } = setup()
    await user.click(screen.getByRole('radio', { name: 'Staff' }))
    await pickDr(user)
    expect(screen.queryByRole('button', { name: 'Generate Id' })).not.toBeInTheDocument()

    await user.clear(idInput())
    await user.type(idInput(), 'CUSTOM-9')
    state.nextId = '646-27-0002' // a later generated value must not overwrite the edit
    await user.click(screen.getByRole('radio', { name: 'Staff' }))
    expect(idInput().value).toBe('CUSTOM-9')

    await user.click(screen.getByRole('button', { name: 'Generate Id' }))

    expect(state.regenerate).toHaveBeenCalled()
    expect(idInput().value).toBe('646-27-0002')
    expect(screen.queryByRole('button', { name: 'Generate Id' })).not.toBeInTheDocument()
  })

  it('toggles Include On Res. Report only when the status changes, letting the user override it', async () => {
    const { user } = setup()
    const include = screen.getByRole('checkbox', { name: 'Include On Res. Report?' })
    const pickStatus = async (name: string) => {
      await user.click(screen.getByRole('combobox', { name: /Status/ }))
      await user.click(await screen.findByRole('option', { name, hidden: true }))
    }

    await pickStatus('In Progress')
    expect(include).not.toBeChecked()

    await user.click(include) // manual override
    await pickStatus('In Progress') // same status: no change, override stands
    expect(include).toBeChecked()

    await pickStatus('Completed')
    expect(include).not.toBeChecked()
    await pickStatus('New')
    expect(include).toBeChecked()
  })

  it('keeps Submit disabled until a requestor is chosen (the requestor list is not sourced yet)', async () => {
    const { user, onSubmit } = setup()
    await user.click(screen.getByRole('radio', { name: 'Staff' }))
    await pickDr(user)

    await user.type(screen.getAllByRole('spinbutton', { name: 'Nbr. Rooms' })[0], '2')
    // No requestor can be chosen yet (empty dropdown), so Submit stays disabled.
    expect(screen.getByRole('button', { name: 'Submit' })).toBeDisabled()
    expect(onSubmit).not.toHaveBeenCalled()
  })
})

describe('LodgingRequestCreateDialog layout and rooms', () => {
  it('puts the Request Id beside the Client/Staff toggle, ahead of the Requestor', () => {
    setup()
    const position = (el: HTMLElement, other: HTMLElement) => el.compareDocumentPosition(other)

    expect(position(screen.getByRole('radio', { name: 'Staff' }), idInput())).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    expect(position(idInput(), screen.getByRole('combobox', { name: /Disaster Response/ }))).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    expect(position(screen.getByRole('textbox', { name: /Requestor Email/ }), screen.getByRole('combobox', { name: /Request Type/ }))).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  })

  it('shows regular and ADA rooms for staff and a separately entered room count', async () => {
    const { user } = setup()
    await user.click(screen.getByRole('radio', { name: 'Staff' }))

    await user.type(screen.getByRole('spinbutton', { name: 'Nbr. Regular Beds' }), '3')
    await user.type(screen.getByRole('spinbutton', { name: 'Nbr. ADA Beds' }), '2')

    // A New request must have a room count of its own: the field starts empty (invalid) and is not worked out from the beds.
    const total = screen.getByRole('spinbutton', { name: 'Nbr. Rooms' }) as HTMLInputElement
    expect(total.value).toBe('')
    expect(total).not.toHaveAttribute('readonly')
  })

  it('takes conference rooms for staff, submits them, and keeps them separate from the room count', async () => {
    state.email = 'nathan@example.org'
    const { user, onSubmit } = setup()
    await user.click(screen.getByRole('radio', { name: 'Staff' }))
    await pickDr(user)

    await user.type(screen.getByRole('spinbutton', { name: 'Nbr. Regular Beds' }), '3')
    await user.type(screen.getByRole('spinbutton', { name: 'Nbr. Conf. Rooms' }), '2')
    expect((screen.getByRole('spinbutton', { name: 'Nbr. Rooms' }) as HTMLInputElement).value).toBe('')
    await user.type(screen.getByRole('spinbutton', { name: 'Nbr. Rooms' }), '2')

    await user.click(screen.getByRole('button', { name: 'Submit' }))
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ staffRoomsNeeded: 3, staffConferenceRoomsNeeded: 2, numberOfRooms: 2 }))
  })

  it('lets a client request enter its room count directly', async () => {
    const { user } = setup()
    const rooms = screen.getByRole('spinbutton', { name: 'Nbr. Rooms' }) as HTMLInputElement
    expect(rooms).not.toHaveAttribute('readonly')

    await user.clear(rooms)
    await user.type(rooms, '2')

    expect(rooms.value).toBe('2')
  })

  it('uses a rich text editor for the notes', () => {
    setup()

    expect(screen.getByRole('textbox', { name: 'Room Request Notes' })).toHaveAttribute('contenteditable', 'true')
    expect(screen.getByRole('button', { name: 'Bold' })).toBeInTheDocument()
  })
})

describe('LodgingRequestCreateDialog request type change', () => {
  it('clears the Request Id when the request type changes, then refills once the data is specified', async () => {
    const { user } = setup()
    await user.click(screen.getByRole('radio', { name: 'Staff' }))
    await pickDr(user)
    expect(idInput().value).toBe('646-27-0001')

    await user.click(screen.getByRole('radio', { name: 'Client' }))
    expect(idInput().value).toBe('') // a client is needed before a client id can be generated

    await user.click(screen.getByRole('radio', { name: 'Staff' }))
    expect(idInput().value).toBe('646-27-0001')
  })

  it('also discards a manually typed Request Id when the request type changes', async () => {
    const { user } = setup()
    await user.click(screen.getByRole('radio', { name: 'Staff' }))
    await pickDr(user)
    await user.clear(idInput())
    await user.type(idInput(), 'CUSTOM-9')

    await user.click(screen.getByRole('radio', { name: 'Client' }))
    await user.click(screen.getByRole('radio', { name: 'Staff' }))

    expect(idInput().value).toBe('646-27-0001')
    expect(screen.queryByRole('button', { name: 'Generate Id' })).not.toBeInTheDocument()
  })
})

describe('LodgingRequestCreateDialog disaster response change', () => {
  it('generates the Request Id again when the Disaster Response changes, discarding a typed id', async () => {
    const { user } = setup()
    await user.click(screen.getByRole('radio', { name: 'Staff' }))
    await pickDr(user)
    await user.clear(idInput())
    await user.type(idInput(), 'CUSTOM-9')
    expect(screen.getByRole('button', { name: 'Generate Id' })).toBeInTheDocument()

    state.nextId = '700-27-0001'
    await user.click(screen.getByRole('combobox', { name: /Disaster Response/ }))
    await user.click(await screen.findByRole('option', { name: '700-27 Other Response', hidden: true }))

    expect(idInput().value).toBe('700-27-0001')
    expect(screen.queryByRole('button', { name: 'Generate Id' })).not.toBeInTheDocument()
  })

  it('puts the Requestor and its email at the end of the first row, after the Disaster Response', () => {
    setup()
    const follows = (a: HTMLElement, b: HTMLElement) => a.compareDocumentPosition(b) === Node.DOCUMENT_POSITION_FOLLOWING

    expect(follows(screen.getByRole('combobox', { name: /Disaster Response/ }), screen.getByRole('textbox', { name: /Requestor Email/ }))).toBe(true)
    expect(follows(screen.getByRole('textbox', { name: /Requestor Email/ }), screen.getByRole('combobox', { name: /Request Type/ }))).toBe(true)
  })
})
