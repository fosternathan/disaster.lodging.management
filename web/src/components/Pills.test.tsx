import { cleanup, render, screen } from '@testing-library/react'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { afterEach, describe, expect, it } from 'vitest'
import {
  CLIENT_STATUS_LABELS,
  CONTRACT_AVAILABILITY_LABELS,
  CONTRACT_STATUS_LABELS,
  DISASTER_RESPONSE_STATUS_LABELS,
  LODGING_REQUEST_ACTION_TYPE_LABELS,
  LODGING_REQUEST_STATUS_LABELS,
} from '../api/labels'
import {
  ClientStatusPill,
  ContractAvailabilityPill,
  ContractStatusPill,
  DisasterResponseStatusPill,
  LodgingRequestStatusPill,
  LodgingRequestTypePill,
} from './Pills'
import type { ClientStatus, ContractAvailability, ContractStatus, DisasterResponseStatus, LodgingRequestActionType, LodgingRequestStatus } from '../api/types'

afterEach(cleanup)
const wrap = (node: React.ReactNode) => render(<FluentProvider theme={webLightTheme}>{node}</FluentProvider>)

describe('status and type pills', () => {
  it.each(Object.entries(CLIENT_STATUS_LABELS))('shows the Client status %s as a pill', (status, label) => {
    wrap(<ClientStatusPill status={status as ClientStatus} />)
    expect(screen.getByText(label)).toHaveClass('fui-Badge')
  })

  it.each(Object.entries(CONTRACT_STATUS_LABELS))('shows the Contract status %s as a pill', (status, label) => {
    wrap(<ContractStatusPill status={status as ContractStatus} />)
    expect(screen.getByText(label)).toHaveClass('fui-Badge')
  })

  it.each(Object.entries(CONTRACT_AVAILABILITY_LABELS))('shows the Contract availability %s as a pill', (availability, label) => {
    wrap(<ContractAvailabilityPill availability={availability as ContractAvailability} />)
    expect(screen.getByText(label)).toHaveClass('fui-Badge')
  })

  it.each(Object.entries(DISASTER_RESPONSE_STATUS_LABELS))('shows the Disaster Response status %s as a pill', (status, label) => {
    wrap(<DisasterResponseStatusPill status={status as DisasterResponseStatus} />)
    expect(screen.getByText(label)).toHaveClass('fui-Badge')
  })

  it.each(Object.entries(LODGING_REQUEST_STATUS_LABELS))('shows the Lodging Request status %s as a pill', (status, label) => {
    wrap(<LodgingRequestStatusPill status={status as LodgingRequestStatus} />)
    expect(screen.getByText(label)).toHaveClass('fui-Badge')
  })

  it.each(Object.entries(LODGING_REQUEST_ACTION_TYPE_LABELS))('shows the Lodging Request type %s as a pill', (type, label) => {
    wrap(<LodgingRequestTypePill type={type as LodgingRequestActionType} />)
    expect(screen.getByText(label)).toHaveClass('fui-Badge')
  })

  it('uses an admin-renamed lookup label when one is passed', () => {
    wrap(<><LodgingRequestStatusPill status="OnHold" label="Paused" /><LodgingRequestTypePill type="New" label="Brand new" /></>)
    expect(screen.getByText('Paused')).toHaveClass('fui-Badge')
    expect(screen.getByText('Brand new')).toHaveClass('fui-Badge')
  })

  it('still renders a pill for a value it does not know, showing the raw value', () => {
    wrap(<ContractStatusPill status={'Mystery' as ContractStatus} />)
    expect(screen.getByText('Mystery')).toHaveClass('fui-Badge')
  })
})
