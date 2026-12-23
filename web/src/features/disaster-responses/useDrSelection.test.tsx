import { cleanup, render, renderHook, screen, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import type { DisasterResponse } from '../../api/types'
import { DrSelectionStatus, useDrSelection } from './useDrSelection'

const drs = [
  { id: 1, status: 'Open' },
  { id: 2, status: 'Closed' },
  { id: 3, status: 'Open' },
] as DisasterResponse[]

describe('useDrSelection', () => {
  it('shows every Disaster Response, closed ones included, until it is narrowed', () => {
    const { result } = renderHook(() => useDrSelection(drs))

    expect([...result.current.selected]).toEqual([1, 2, 3])
    expect(result.current.isChanged).toBe(false)
  })

  it('remembers a narrowed selection on the next screen, and Reset goes back to all', () => {
    const first = renderHook(() => useDrSelection(drs))
    act(() => first.result.current.setSelected(new Set([3])))
    first.unmount()

    const second = renderHook(() => useDrSelection(drs))
    expect([...second.result.current.selected]).toEqual([3])
    expect(second.result.current.isChanged).toBe(true)
    expect(second.result.current.shownCount).toBe(1)

    act(() => second.result.current.reset())
    expect([...second.result.current.selected]).toEqual([1, 2, 3])
  })

  it('does not save the selection when everything is picked (so later DRs still show), and keeps Clear all cleared', () => {
    const { result } = renderHook(() => useDrSelection(drs))

    act(() => result.current.setSelected(new Set([1, 2, 3])))
    expect(sessionStorage.getItem('lodgingops.drSelection')).toBeNull()
    act(() => result.current.setSelected(new Set()))
    expect([...result.current.selected]).toEqual([])
    expect(result.current.shownCount).toBe(3)
    expect(result.current.isChanged).toBe(false)
  })

  it('drops a remembered Disaster Response that no longer exists', () => {
    sessionStorage.setItem('lodgingops.drSelection', JSON.stringify([3, 99]))
    const { result } = renderHook(() => useDrSelection(drs))

    expect([...result.current.selected]).toEqual([3])
  })

  it('shows just the linked Disaster Response for the visit without saving it', () => {
    const { result } = renderHook(() => useDrSelection(drs, 2))

    expect([...result.current.selected]).toEqual([2])
    expect(sessionStorage.getItem('lodgingops.drSelection')).toBeNull()
  })
})

describe('DrSelectionStatus', () => {
  afterEach(() => cleanup())

  it('shows how many are shown and offers Reset only when narrowed', async () => {
    sessionStorage.setItem('lodgingops.drSelection', JSON.stringify([1]))
    function Probe() {
      const selection = useDrSelection(drs)
      return <DrSelectionStatus selection={selection} />
    }
    render(<Probe />)

    expect(screen.getByRole('status')).toHaveTextContent('Showing 1 of 3 Disaster Responses')
    await userEvent.click(screen.getByRole('button', { name: 'Reset' }))
    expect(screen.getByRole('status')).toHaveTextContent('Showing 3 of 3 Disaster Responses')
    expect(screen.queryByRole('button', { name: 'Reset' })).not.toBeInTheDocument()
  })

  it('offers Reset when only another filter changed, and resets that filter too', async () => {
    function Probe() {
      const selection = useDrSelection(drs)
      const [changed, setChanged] = useState(true)
      return (
        <>
          <DrSelectionStatus selection={selection} othersChanged={changed} onResetOthers={() => setChanged(false)} />
          <span data-testid="other">{changed ? 'changed' : 'default'}</span>
        </>
      )
    }
    render(<Probe />)

    expect(screen.getByRole('status')).toHaveTextContent('Showing 3 of 3 Disaster Responses')
    await userEvent.click(screen.getByRole('button', { name: 'Reset' }))
    expect(screen.getByTestId('other')).toHaveTextContent('default')
    expect(screen.queryByRole('button', { name: 'Reset' })).not.toBeInTheDocument()
  })
})
