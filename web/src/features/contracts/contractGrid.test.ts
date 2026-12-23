import { describe, expect, it } from 'vitest'
import type { Contract, ContractAmendment, ContractAvailability, ContractStatus } from '../../api/types'
import {
  buildRows, columnValue, expandableGroupKeys, filterAndSortGroups, groupContracts, sortAmendments,
  type ContractGridFilters,
} from './contractGrid'

const amendment = (id: number, sequence: number, extra: Partial<ContractAmendment> = {}) =>
  ({ id, sequence, changeDescription: `A${sequence}`, startDate: '2026-11-01', endDate: '2026-11-09', availability: 'Active', status: 'Draft', ...extra }) as ContractAmendment

const contract = (id: number, contractId: number, version: number, extra: Partial<Contract> = {}) =>
  ({
    id, contractId, version, disasterResponseId: 7, hotelName: 'Seaside Inn', startDate: '2026-11-01', endDate: '2026-11-06',
    availability: 'Active', status: 'Draft', lodgingRequestCount: 0, amendments: [], staffRequestNumbers: [], originalRequestId: '789-26C-01', ...extra,
  }) as unknown as Contract

const filters = (extra: Partial<ContractGridFilters> = {}): ContractGridFilters => ({
  statusFilter: new Set<ContractStatus>(['Draft', 'Sent', 'Executed', 'Error', 'Voided']),
  availabilityFilter: new Set<ContractAvailability>(['Active', 'Inactive', 'Archived']),
  drFilter: new Set<number>(),
  columnFilters: [],
  sortColumn: 'startDate',
  sortDirection: 'descending',
  drLabel: (id) => (id === 7 ? '789-26 Winter Storm' : ''),
  ...extra,
})

describe('contractGrid', () => {
  it('groups versions by Contract Id with the latest version as the parent', () => {
    const groups = groupContracts([contract(1, 42, 1), contract(2, 42, 3), contract(3, 42, 2), contract(4, 50, 1)])
    expect(groups.map((g) => g.key)).toEqual(['42', '50'])
    expect(groups[0].parent.version).toBe(3)
    expect(groups[0].siblingContracts.map((c) => c.version)).toEqual([2, 1])
    expect(groupContracts(undefined)).toEqual([])
  })

  it('shows an amendment’s own values and the contract’s where an amendment has none', () => {
    const c = contract(1, 42, 2, { versionRequestId: 'R-2', staffRequestNumbers: ['V1', 'V2'] })
    const a = amendment(9, 3)
    const dr = (id: number) => `DR${id}`
    expect(columnValue(c, 'version', dr)).toBe('2')
    expect(columnValue(c, 'version', dr, a)).toBe('3')
    expect(columnValue(c, 'requestId', dr)).toBe('R-2')
    expect(columnValue(c, 'requestId', dr, a)).toBe('789-26C-01-A3')
    expect(columnValue(c, 'vcn', dr)).toBe('V1, V2')
    expect(columnValue(c, 'disasterResponse', dr)).toBe('DR7')
    expect(columnValue(c, 'pandaDocStatus', dr, a)).toBe('')
    expect(columnValue(c, 'nonsense', dr)).toBe('')
  })

  it('keeps a group when any version or amendment passes the status filter', () => {
    const old = contract(1, 42, 1, { status: 'Executed' })
    const latest = contract(2, 42, 2, { status: 'Voided' })
    const groups = groupContracts([old, latest])
    expect(filterAndSortGroups(groups, filters({ statusFilter: new Set<ContractStatus>(['Executed']) }))).toHaveLength(1)
    expect(filterAndSortGroups(groups, filters({ statusFilter: new Set<ContractStatus>(['Sent']) }))).toHaveLength(0)

    const withAmendment = groupContracts([contract(3, 50, 1, { status: 'Voided', amendments: [amendment(1, 1, { status: 'Sent' })] })])
    expect(filterAndSortGroups(withAmendment, filters({ statusFilter: new Set<ContractStatus>(['Sent']) }))).toHaveLength(1)
  })

  it('filters by availability and Disaster Response', () => {
    const groups = groupContracts([contract(1, 42, 1, { availability: 'Archived' }), contract(2, 50, 1, { disasterResponseId: 8 })])
    expect(filterAndSortGroups(groups, filters({ availabilityFilter: new Set<ContractAvailability>(['Active']) })).map((g) => g.key)).toEqual(['50'])
    expect(filterAndSortGroups(groups, filters({ drFilter: new Set([7]) })).map((g) => g.key)).toEqual(['42'])
  })

  it('applies column filters across a group’s versions and amendments, case-insensitively', () => {
    const groups = groupContracts([
      contract(1, 42, 1, { hotelName: 'Seaside Inn', amendments: [amendment(1, 1, { changeDescription: 'Extend two nights' })] }),
      contract(2, 50, 1, { hotelName: 'Mountain Lodge' }),
    ])
    expect(filterAndSortGroups(groups, filters({ columnFilters: [{ id: 'hotel', value: 'LODGE' }] })).map((g) => g.key)).toEqual(['50'])
    expect(filterAndSortGroups(groups, filters({ columnFilters: [{ id: 'changeDescription', value: 'two nights' }] })).map((g) => g.key)).toEqual(['42'])
  })

  it('sorts groups by the chosen column on the parent, and by start date when sorting by version', () => {
    const groups = groupContracts([
      contract(1, 42, 1, { startDate: '2026-11-01', hotelName: 'B' }),
      contract(2, 50, 1, { startDate: '2026-12-01', hotelName: 'A' }),
      contract(3, 7, 1, { startDate: '2026-10-01', hotelName: 'C' }),
    ])
    const order = (f: Partial<ContractGridFilters>) => filterAndSortGroups(groups, filters(f)).map((g) => g.key)
    expect(order({ sortColumn: 'hotel', sortDirection: 'ascending' })).toEqual(['50', '42', '7'])
    expect(order({ sortColumn: 'contractId', sortDirection: 'ascending' })).toEqual(['7', '42', '50'])
    expect(order({ sortColumn: 'contractId', sortDirection: 'descending' })).toEqual(['50', '42', '7'])
    expect(order({ sortColumn: 'version' })).toEqual(['50', '42', '7'])
  })

  it('orders amendments by sequence for Version, by displayed id for Request Id, and naturally otherwise', () => {
    const c = contract(1, 42, 1)
    const list = [amendment(1, 2), amendment(2, 10), amendment(3, 1)]
    expect(sortAmendments(list, c, 'version', 'ascending').map((a) => a.sequence)).toEqual([1, 2, 10])
    expect(sortAmendments(list, c, 'version', 'descending').map((a) => a.sequence)).toEqual([10, 2, 1])
    expect(sortAmendments(list, c, 'requestId', 'ascending').map((a) => a.sequence)).toEqual([1, 10, 2]) // text order: A1, A10, A2
    expect(sortAmendments(list, c, 'startDate', 'ascending')).toBe(list)
  })

  it('builds rows: parent, its amendments, then older versions with theirs, and nothing under a collapsed group', () => {
    const groups = groupContracts([
      contract(1, 42, 1, { amendments: [amendment(10, 1)] }),
      contract(2, 42, 2, { amendments: [amendment(11, 1), amendment(12, 2)] }),
      contract(3, 50, 1),
    ])
    const rows = buildRows(groups, new Set(), 'startDate', 'descending')
    expect(rows.map((r) => (r.kind === 'contract' ? `c${r.contract.id}@${r.indent}` : `a${r.amendment.id}@${r.indent}`))).toEqual([
      'c2@0', 'a11@1', 'a12@1', 'c1@1', 'a10@2', 'c3@0',
    ])
    expect(rows[0]).toMatchObject({ isGroupParent: true, hasChildren: true })
    expect(rows[5]).toMatchObject({ isGroupParent: true, hasChildren: false })

    const collapsed = buildRows(groups, new Set(['42']), 'startDate', 'descending')
    expect(collapsed.map((r) => (r.kind === 'contract' ? r.contract.id : -1))).toEqual([2, 3])
  })

  it('lists only the groups that have something to expand', () => {
    const groups = groupContracts([contract(1, 42, 1), contract(2, 42, 2), contract(3, 50, 1), contract(4, 60, 1, { amendments: [amendment(1, 1)] })])
    expect(expandableGroupKeys(groups)).toEqual(['42', '60'])
  })
})
