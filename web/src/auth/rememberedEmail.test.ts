import { afterEach, describe, expect, it, vi } from 'vitest'
import { getRememberedEmail, setRememberedEmail } from './rememberedEmail'

describe('remembered email address', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
  })

  it('is empty until one is remembered, and again once it is forgotten', () => {
    expect(getRememberedEmail()).toBe('')
    setRememberedEmail('viewer@example.org')
    expect(getRememberedEmail()).toBe('viewer@example.org')
    setRememberedEmail(null)
    expect(getRememberedEmail()).toBe('')
  })

  it('does not break signing in when the browser blocks storage', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked') })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked') })

    expect(getRememberedEmail()).toBe('')
    expect(() => setRememberedEmail('viewer@example.org')).not.toThrow()
  })
})
