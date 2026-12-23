import { describe, expect, it } from 'vitest'
import { DEFAULT_REPORT_ICON, REPORT_ICONS, getReportIcon } from './reportIcons'

describe('report icons', () => {
  it('has unique keys and the default is the first entry', () => {
    const keys = REPORT_ICONS.map((i) => i.key)
    expect(new Set(keys).size).toBe(keys.length)
    expect(keys[0]).toBe(DEFAULT_REPORT_ICON)
  })

  it('resolves a stored key to its icon and falls back to the default for unknown or missing keys', () => {
    const money = REPORT_ICONS.find((i) => i.key === 'Money')!.Icon
    expect(getReportIcon('Money')).toBe(money)
    expect(getReportIcon('Nope')).toBe(REPORT_ICONS[0].Icon)
    expect(getReportIcon(undefined)).toBe(REPORT_ICONS[0].Icon)
  })
})
