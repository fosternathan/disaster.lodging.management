import { describe, expect, it } from 'vitest'
import { moveReport } from './reportOrder'

describe('moveReport', () => {
  it('moves an item down onto a later item, taking its position', () => {
    expect(moveReport([1, 2, 3, 4], 1, 3)).toEqual([2, 3, 1, 4])
  })

  it('moves an item up onto an earlier item', () => {
    expect(moveReport([1, 2, 3, 4], 4, 2)).toEqual([1, 4, 2, 3])
  })

  it('leaves the order alone for the same item or an unknown id', () => {
    const ids = [1, 2, 3]
    expect(moveReport(ids, 2, 2)).toBe(ids)
    expect(moveReport(ids, 9, 2)).toBe(ids)
    expect(moveReport(ids, 2, 9)).toBe(ids)
  })

  it('does not mutate its input', () => {
    const ids = [1, 2, 3]
    moveReport(ids, 1, 3)
    expect(ids).toEqual([1, 2, 3])
  })
})
