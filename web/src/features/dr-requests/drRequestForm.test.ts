import { describe, expect, it } from 'vitest'
import { NEW_CLIENT_OPTION, emptyFormState, missingFields, missingFieldsByStep, toSubmitRequest, type DrRequestFormState } from './drRequestForm'

function clientForm(patch: Partial<DrRequestFormState> = {}): DrRequestFormState {
  return { ...emptyFormState('Pat'), disasterResponseId: 7, ...patch }
}

describe('missingFields', () => {
  it('asks for the DR and the Head of Household first on a client request', () => {
    expect(missingFields(emptyFormState('Pat'))).toEqual(['Disaster Response', 'Head of Household', 'Where should the client be housed', 'Lodging start date'])
  })

  it('requires the new Head of Household name when adding one', () => {
    const form = clientForm({ clientChoice: NEW_CLIENT_OPTION })
    expect(missingFields(form)).toEqual(expect.arrayContaining(['First name', 'Last name']))
    const filled = { ...form, newClient: { ...form.newClient, firstName: 'A', lastName: 'B' } }
    expect(missingFields(filled)).not.toContain('First name')
  })

  it('needs a reason, then a supporting reason, only when more than one room is requested', () => {
    const base = clientForm({ clientChoice: '5', intake: { ...emptyFormState('Pat').intake, desiredLocation: 'Tampa', submitterName: 'Pat' }, requestDate: '2026-11-20' })
    expect(missingFields(base)).toEqual([])
    const multi = { ...base, numberOfRooms: 2 }
    expect(missingFields(multi)).toEqual(['Why multiple rooms'])
    expect(missingFields({ ...multi, intake: { ...multi.intake, multiRoomReason: 'ADA Compliance' } })).toEqual(['Supporting reason'])
  })

  it.each([
    ['Extension', ['Current location', 'Current room number', 'How long to extend']],
    ['LockOut', ['Lock out date', 'Lock out reason']],
    ['CheckOut', ['Check out date', 'Current location', 'Current room number']],
  ] as const)('%s asks for its own fields', (actionType, expected) => {
    expect(missingFields(clientForm({ clientChoice: '5', actionType }))).toEqual(expected)
  })

  it('staff requests need responders, group, work location, start date, night shift and air travel', () => {
    expect(missingFields(clientForm({ isStaff: true }))).toEqual([
      'Responder name(s)', 'Group / Activity', 'New Work Location', 'New Lodging Start Date', 'Night shift', 'Air travel',
    ])
  })

  it('always needs the submitter name', () => {
    expect(missingFields(clientForm({ clientChoice: '5', actionType: 'LockOut', intake: { ...emptyFormState('').intake, eventDate: '2026-11-01', eventReason: 'x' } }))).toEqual(['Your name'])
  })
})

describe('toSubmitRequest', () => {
  it('sends an existing client by id and drops fields that do not apply to the type', () => {
    const form = clientForm({
      clientChoice: '5',
      actionType: 'Extension',
      intake: { ...emptyFormState('Pat').intake, currentLocation: ' Tampa ', currentRoomNumber: '12', extensionDays: 14, desiredLocation: 'stale', eventReason: 'stale' },
    })
    const dto = toSubmitRequest(form)
    expect(dto).toMatchObject({ disasterResponseId: 7, isStaff: false, actionType: 'Extension', clientId: 5, newClient: null })
    expect(dto.intake).toMatchObject({ currentLocation: 'Tampa', currentRoomNumber: '12', extensionDays: 14, desiredLocation: null, eventReason: null, isNewClient: false })
  })

  it('sends a new Head of Household instead of a client id, trimming names and dropping pet types without pets', () => {
    const form = clientForm({ clientChoice: NEW_CLIENT_OPTION, requestDate: '2026-11-20' })
    form.newClient = { firstName: ' Hannah ', lastName: 'House', rcCareCaseNumber: '', numberOfPeople: 3, numberOfPets: 0, petTypes: 'Dog', numberOfVehicles: 1 }
    const dto = toSubmitRequest(form)
    expect(dto.clientId).toBeNull()
    expect(dto.newClient).toEqual({ firstName: 'Hannah', lastName: 'House', rcCareCaseNumber: null, numberOfPeople: 3, numberOfPets: 0, petTypes: null, numberOfVehicles: 1 })
    expect(dto.intake.isNewClient).toBe(true)
    expect(dto.requestDate).toBe('2026-11-20')
  })

  it('uses the event date as the effective date for a lock out', () => {
    const dto = toSubmitRequest(clientForm({ clientChoice: '5', actionType: 'LockOut', intake: { ...emptyFormState('Pat').intake, eventDate: '2026-11-03', eventReason: 'Late' } }))
    expect(dto.requestDate).toBe('2026-11-03')
    expect(dto.intake.eventReason).toBe('Late')
  })

  it('builds a staff submission as a Modification with no client or room counts and no flight details without air travel', () => {
    const form = clientForm({
      isStaff: true,
      clientChoice: '5',
      requestDate: '2026-11-21',
      numberOfRooms: 4,
      intake: { ...emptyFormState('Pat').intake, responderNames: 'A, B', groupActivity: 'MC/SH', newWorkLocation: 'Miami', nightShift: false, airTravel: false, airport: 'MIA' },
    })
    const dto = toSubmitRequest(form)
    expect(dto).toMatchObject({ isStaff: true, actionType: 'Modification', clientId: null, newClient: null, numberOfRooms: 0, requestDate: '2026-11-21' })
    expect(dto.intake).toMatchObject({ responderNames: 'A, B', groupActivity: 'MC/SH', nightShift: false, airTravel: false, airport: null })
  })
})

describe('missingFieldsByStep', () => {
  it('groups the missing fields by the wizard step that asks for them', () => {
    const by = missingFieldsByStep({ ...emptyFormState(''), isStaff: true })
    expect(by).toEqual({
      request: ['Disaster Response'],
      who: ['Responder name(s)', 'Group / Activity'],
      details: ['New Work Location', 'New Lodging Start Date', 'Night shift', 'Air travel'],
      review: ['Your name'],
    })
  })

  it('puts the client pick on the Who step and the request fields on the Details step', () => {
    const by = missingFieldsByStep(emptyFormState('Pat'))
    expect(by.who).toEqual(['Head of Household'])
    expect(by.details).toEqual(['Where should the client be housed', 'Lodging start date'])
    expect(by.review).toEqual([])
  })
})
