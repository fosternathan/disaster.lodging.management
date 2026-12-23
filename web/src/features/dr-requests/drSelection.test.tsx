import { act, cleanup, render, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

const mocks = vi.hoisted(() => ({
  options: [
    { id: 1, droNumber: '123-26', name: 'Hurricane', allowStaffRequests: true, allowClientRequests: true },
    { id: 2, droNumber: '456-26', name: 'Wildfire', allowStaffRequests: true, allowClientRequests: true },
  ],
  saved: undefined as number | undefined,
  set: vi.fn(),
}))

vi.mock('./drRequests.api', () => ({ useDrDisasterResponses: () => ({ data: mocks.options }) }))
vi.mock('../../app/PreferencesContext', () => ({
  usePreferences: () => ({ get: () => mocks.saved, set: mocks.set }),
}))

import { DrSelectionProvider, useDrSelection } from './drSelection'

const wrapper = ({ children }: { children: ReactNode }) => <DrSelectionProvider>{children}</DrSelectionProvider>

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  mocks.saved = undefined
})

describe('DR selection', () => {
  it('starts on the first disaster response when nothing is remembered', () => {
    const { result } = renderHook(() => useDrSelection(), { wrapper })

    expect(result.current?.selectedId).toBe(1)
    expect(result.current?.options).toHaveLength(2)
  })

  it('starts on the remembered choice when it is still one of the options', () => {
    mocks.saved = 2
    const { result } = renderHook(() => useDrSelection(), { wrapper })

    expect(result.current?.selectedId).toBe(2)
  })

  it('falls back to the first option when the remembered one is no longer assigned', () => {
    mocks.saved = 99
    const { result } = renderHook(() => useDrSelection(), { wrapper })

    expect(result.current?.selectedId).toBe(1)
  })

  it('remembers the choice when it is changed', () => {
    const { result } = renderHook(() => useDrSelection(), { wrapper })

    act(() => result.current?.select(2))

    expect(result.current?.selectedId).toBe(2)
    expect(mocks.set).toHaveBeenCalledWith('dr:selected', 2)
  })

  it('is undefined outside the DR layout', () => {
    const { result } = renderHook(() => useDrSelection())

    expect(result.current).toBeUndefined()
    render(<div />)
  })
})
