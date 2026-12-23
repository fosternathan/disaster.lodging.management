import { act, cleanup, renderHook } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { addNights, nightsBetween, useStayDates } from './stayDates'

afterEach(() => cleanup())

describe('nightsBetween / addNights', () => {
  it('counts nights across month, year and daylight saving boundaries', () => {
    expect(nightsBetween('2026-12-30', '2027-01-02')).toBe(3)
    expect(nightsBetween('2026-03-07', '2026-03-09')).toBe(2)
    expect(addNights('2026-02-27', 2)).toBe('2026-03-01')
  })

  it('gives nothing for a missing date or an end that is not after the start', () => {
    expect(nightsBetween('2026-12-05', '2026-12-05')).toBe(0)
    expect(nightsBetween('2026-12-05', '2026-12-01')).toBe(0)
    expect(nightsBetween('', '2026-12-01')).toBe(0)
    expect(addNights('', 3)).toBe('')
    expect(addNights('2026-12-05', 0)).toBe('')
    expect(addNights('2026-12-05', 1e12)).toBe('')
  })
})

describe('useStayDates', () => {
  function setup(start = '2026-12-01', nights = 0) {
    return renderHook(() => {
      const [form, setForm] = useState({ start, nights })
      const stay = useStayDates(form.start, form.nights, (p) => setForm((f) => ({ start: p.startDate ?? f.start, nights: p.nights ?? f.nights })))
      return { form, stay }
    })
  }

  it('calculates the nights from a picked end date, and again when the start date moves', () => {
    const { result } = setup()
    act(() => result.current.stay.setEndDate('2026-12-08'))
    expect(result.current.form.nights).toBe(7)

    act(() => result.current.stay.setStartDate('2026-12-03'))
    expect(result.current.form.nights).toBe(5)
    expect(result.current.stay.endDate).toBe('2026-12-08')
  })

  it('moves the end date when the nights are typed', () => {
    const { result } = setup('2026-12-01', 1)
    expect(result.current.stay.endDate).toBe('2026-12-02')

    act(() => result.current.stay.setNights(4))
    expect(result.current.stay.endDate).toBe('2026-12-05')
  })

  it('flags an end date on or before the start and leaves the nights alone', () => {
    const { result } = setup('2026-12-10', 2)
    act(() => result.current.stay.setEndDate('2026-12-10'))

    expect(result.current.stay.error).toBe('The end date must be after the start date.')
    expect(result.current.form.nights).toBe(2)
  })

  it('clears the nights when the end date is cleared', () => {
    const { result } = setup('2026-12-01', 3)
    act(() => result.current.stay.setEndDate(''))

    expect(result.current.form.nights).toBe(0)
    expect(result.current.stay.endDate).toBe('')
  })
})
