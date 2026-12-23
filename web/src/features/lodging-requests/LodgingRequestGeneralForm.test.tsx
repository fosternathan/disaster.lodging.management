import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FluentProvider, webLightTheme } from '@fluentui/react-components';
import { LodgingRequestGeneralForm, type LodgingRequestFormFields } from './LodgingRequestGeneralForm';

const state = vi.hoisted(() => ({
  isEntra: false,
  directory: { data: [{ displayName: 'Amy Adams', email: 'amy@x.org' }], isError: false, isLoading: false },
}));

vi.mock('../../auth/AuthContext', () => ({
  useAuth: () => ({ isEntra: state.isEntra, user: { displayName: 'Dee Dr', email: 'dee@x.org', role: 'DrUser' } }),
}));
vi.mock('./directory.api', () => ({ useRequestorDirectory: () => state.directory }));
vi.mock('../disaster-responses/disasterResponses.api', () => ({ useDisasterResponses: () => ({ data: [] }) }));
vi.mock('../clients/clients.api', () => ({ useClients: () => ({ data: [] }) }));
vi.mock('../lookups/lookups.api', () => ({
  useLookupCategory: () => ({ labelFor: (c: string) => c, optionsFor: () => [] }),
}));
vi.mock('../../components/RichTextEditor', () => ({ RichTextEditor: () => null }));

const values: LodgingRequestFormFields = {
  isStaff: true, requestId: 'R1', disasterResponseId: 0, clientId: null, requestorName: '', requestorEmail: '', requestDate: '2026-01-01',
  actionType: 'New' as never, status: 'New' as never, includeOnReservationReport: true, numberOfRooms: 0, lengthOfStayDays: 1,
  staffRoomsNeeded: 0, staffAdaRoomsNeeded: 0, staffConferenceRoomsNeeded: 0, staffRequestNumber: '', notes: '',
};

const renderForm = (patch: Partial<LodgingRequestFormFields> = {}, onChange: (p: Partial<LodgingRequestFormFields>) => void = () => {}) =>
  render(<FluentProvider theme={webLightTheme}><LodgingRequestGeneralForm values={{ ...values, ...patch }} onChange={onChange} /></FluentProvider>);

afterEach(() => {
  cleanup();
  state.isEntra = false;
  state.directory = { data: [{ displayName: 'Amy Adams', email: 'amy@x.org' }], isError: false, isLoading: false };
});

describe('Stay dates', () => {
  const endDate = () => screen.getByLabelText('End Date')

  it('shows the end date as the effective date plus the nights', () => {
    renderForm({ requestDate: '2026-12-01', lengthOfStayDays: 3 })

    expect(endDate()).toHaveValue('2026-12-04')
  })

  it('fills in the length of stay from the end date', () => {
    const onChange = vi.fn()
    renderForm({ requestDate: '2026-12-01' }, onChange)

    fireEvent.change(endDate(), { target: { value: '2026-12-11' } })

    expect(onChange).toHaveBeenLastCalledWith({ lengthOfStayDays: 10 })
  })

  it('says so when the end date is not after the effective date', () => {
    const onChange = vi.fn()
    renderForm({ requestDate: '2026-12-10' }, onChange)

    fireEvent.change(endDate(), { target: { value: '2026-12-09' } })

    expect(screen.getByText('The end date must be after the start date.')).toBeInTheDocument()
    expect(onChange).not.toHaveBeenCalled()
  })
})

describe('Requestor fields', () => {
  const nameBox = () => screen.queryByPlaceholderText(/Enter the name/)
  const emailBox = () => screen.queryByPlaceholderText(/Enter their email/)

  it('are typed name and email boxes when Entra is not connected, with the email as a mailto link', async () => {
    const onChange = vi.fn()
    renderForm({ requestorName: 'Pat Outside', requestorEmail: 'pat@x.org' }, onChange)

    expect(nameBox()).toHaveValue('Pat Outside')
    expect(emailBox()).toHaveValue('pat@x.org')
    expect(screen.getByRole('link', { name: 'pat@x.org' })).toHaveAttribute('href', 'mailto:pat@x.org')
    await userEvent.type(nameBox()!, '!')
    expect(onChange).toHaveBeenCalledWith({ requestorName: 'Pat Outside!' })
  })

  it('are a drop-down of tenant users and a display-only mailto email when Entra is connected', async () => {
    state.isEntra = true
    const onChange = vi.fn()
    renderForm({ requestorEmail: 'zed@x.org', requestorName: 'Zed Z' }, onChange)

    expect(nameBox()).toBeNull()
    expect(emailBox()).toBeNull()
    expect(screen.getByRole('combobox', { name: /Requestor/ })).toHaveDisplayValue('Zed Z') // saved, though no longer listed
    expect(screen.getByRole('link', { name: 'zed@x.org' })).toHaveAttribute('href', 'mailto:zed@x.org')

    await userEvent.click(screen.getByRole('combobox', { name: /Requestor/ }))
    await userEvent.click(await screen.findByRole('option', { name: 'Amy Adams' }))
    expect(onChange).toHaveBeenCalledWith({ requestorEmail: 'amy@x.org', requestorName: 'Amy Adams' })
  })

  it('offers the signed-in user when the Requestor is blank', async () => {
    state.isEntra = true
    renderForm()

    await userEvent.click(screen.getByRole('combobox', { name: /Requestor/ }))
    expect(await screen.findByRole('option', { name: 'Dee Dr' })).toBeInTheDocument()
  })

  it('wait on a disabled drop-down while the tenant list loads', () => {
    state.isEntra = true
    state.directory = { data: undefined as never, isError: false, isLoading: true }
    renderForm()

    expect(screen.getByRole('combobox', { name: /Requestor/ })).toBeDisabled()
    expect(emailBox()).toBeNull()
  })

  it('fall back to typing if the tenant list cannot be loaded', () => {
    state.isEntra = true
    state.directory = { data: undefined as never, isError: true, isLoading: false }
    renderForm()

    expect(nameBox()).toBeInTheDocument()
    expect(emailBox()).toBeInTheDocument()
  })
})
