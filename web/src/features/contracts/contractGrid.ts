import type { ColumnFiltersState } from '@tanstack/react-table';
import type { Contract, ContractAmendment, ContractAvailability, ContractStatus } from '../../api/types';
import { formatSigningStatus } from '../../api/labels';

export type SortColumn =
  | 'contractId' | 'version' | 'changeDescription' | 'requestId' | 'vcn' | 'hotel' | 'disasterResponse'
  | 'startDate' | 'endDate' | 'lodgingRequestCount' | 'availability' | 'status' | 'pandaDocStatus';

/** One Contract Id: its latest version (the parent) and the older versions beneath it. */
export interface ContractGroup {
  key: string;
  parent: Contract;
  siblingContracts: Contract[];
}

export type GridRow =
  | { kind: 'contract'; contract: Contract; indent: number; isGroupParent: boolean; hasChildren: boolean; groupKey: string }
  | { kind: 'amendment'; amendment: ContractAmendment; parentContract: Contract; indent: number; groupKey: string };

export interface ContractGridFilters {
  statusFilter: ReadonlySet<ContractStatus>;
  availabilityFilter: ReadonlySet<ContractAvailability>;
  /** Disaster Response ids to show; empty means all. */
  drFilter: ReadonlySet<number>;
  columnFilters: ColumnFiltersState;
  sortColumn: SortColumn;
  sortDirection: 'ascending' | 'descending';
  /** A Disaster Response's display text by id ('' when unknown); the Disaster Response column filters and sorts on it. */
  drLabel: (disasterResponseId: number) => string;
}

/**
 * Each Contract Id is its own group. Its amendment history nests beneath the contract, while contracts for the same hotel or
 * Disaster Response remain independent rows.
 */
export function groupContracts(data: Contract[] | undefined): ContractGroup[] {
  if (!data) return [];
  const byKey = new Map<string, Contract[]>();
  for (const c of data) {
    const key = String(c.contractId);
    const list = byKey.get(key);
    if (list) list.push(c);
    else byKey.set(key, [c]);
  }
  return [...byKey.entries()].map(([key, contracts]) => {
    const parent = [...contracts].sort((a, b) => b.version - a.version)[0];
    return { key, parent, siblingContracts: contracts.filter((c) => c.id !== parent.id).sort((a, b) => b.version - a.version) };
  });
}

/** The text a column shows for a contract (or one of its amendments); the column filters match against it. */
export function columnValue(contract: Contract, columnId: string, drLabel: (id: number) => string, amendment?: ContractAmendment): string {
  switch (columnId) {
    case 'contractId':
      return String(contract.contractId);
    case 'version':
      return String(amendment?.sequence ?? contract.version);
    case 'changeDescription':
      return amendment?.changeDescription ?? contract.changeDescription ?? '';
    case 'requestId':
      return amendment ? `${contract.originalRequestId ?? ''}-A${amendment.sequence}` : contract.versionRequestId ?? '';
    case 'vcn':
      return (contract.staffRequestNumbers ?? []).join(', ');
    case 'hotel':
      return contract.hotelName ?? '';
    case 'disasterResponse':
      return drLabel(contract.disasterResponseId);
    case 'startDate':
      return amendment?.startDate ?? contract.startDate;
    case 'endDate':
      return amendment?.endDate ?? contract.endDate;
    case 'lodgingRequestCount':
      return String(contract.lodgingRequestCount);
    case 'availability':
      return amendment?.availability ?? contract.availability;
    case 'status':
      return amendment?.status ?? contract.status;
    case 'pandaDocStatus':
      return !amendment && contract.signingStatus ? formatSigningStatus(contract.signingStatus) : '';
    default:
      return '';
  }
}

/**
 * Keeps the groups that have at least one version or amendment passing the Status / Availability / Disaster Response filters and the
 * column filters, then orders them by their latest version. (Nested amendment rows are ordered separately, by `sortAmendments`.)
 */
export function filterAndSortGroups(groups: ContractGroup[], filters: ContractGridFilters): ContractGroup[] {
  const { statusFilter, availabilityFilter, drFilter, columnFilters, sortColumn, sortDirection, drLabel } = filters;

  const matchesColumnFilters = (contract: Contract, amendment?: ContractAmendment) =>
    columnFilters.every(({ id, value }) => {
      const filter = String(value).trim().toLowerCase();
      return !filter || columnValue(contract, id, drLabel, amendment).toLowerCase().includes(filter);
    });
  const groupMatchesColumnFilters = ({ parent, siblingContracts }: ContractGroup) =>
    [parent, ...siblingContracts].some(
      (contract) => matchesColumnFilters(contract) || contract.amendments.some((amendment) => matchesColumnFilters(contract, amendment)),
    );
  const matchesAvailabilityAndStatus = (contract: Contract, amendment?: ContractAmendment) => {
    const status = amendment?.status ?? contract.status;
    const availability = amendment?.availability ?? contract.availability;
    return statusFilter.has(status) && availabilityFilter.has(availability) && (drFilter.size === 0 || drFilter.has(contract.disasterResponseId));
  };

  return groups
    .filter(({ parent, siblingContracts }) =>
      [parent, ...siblingContracts].some(
        (contract) =>
          matchesAvailabilityAndStatus(contract) || contract.amendments.some((amendment) => matchesAvailabilityAndStatus(contract, amendment)),
      ),
    )
    .filter(groupMatchesColumnFilters)
    .sort((a, b) => {
      // Version and Request Id order the amendment rows inside a group; the groups themselves then go by start date.
      if (sortColumn === 'version' || sortColumn === 'requestId') return b.parent.startDate.localeCompare(a.parent.startDate);

      const sign = sortDirection === 'ascending' ? 1 : -1;
      const value = (c: Contract): string | number => {
        switch (sortColumn) {
          case 'contractId':
            return c.contractId;
          case 'changeDescription':
            return c.changeDescription ?? '';
          case 'vcn':
            return (c.staffRequestNumbers ?? []).join(', ');
          case 'hotel':
            return c.hotelName ?? '';
          case 'disasterResponse':
            return drLabel(c.disasterResponseId);
          case 'startDate':
            return c.startDate;
          case 'endDate':
            return c.endDate;
          case 'lodgingRequestCount':
            return c.lodgingRequestCount;
          case 'availability':
            return c.availability;
          case 'status':
            return c.status;
          case 'pandaDocStatus':
            return c.signingStatus ? formatSigningStatus(c.signingStatus) : '';
          default:
            return '';
        }
      };
      const av = value(a.parent);
      const bv = value(b.parent);
      if (typeof av === 'number' && typeof bv === 'number') return sign * (av - bv);
      return sign * String(av).localeCompare(String(bv));
    });
}

/**
 * Orders one contract's amendment rows: by sequence (Version) or by the displayed "{originalRequestId}-A{n}" text (Request Id)
 * when that is the active sort column, otherwise the natural creation order (sequence ascending).
 */
export function sortAmendments(
  amendments: ContractAmendment[],
  contract: Contract,
  sortColumn: SortColumn,
  sortDirection: 'ascending' | 'descending',
): ContractAmendment[] {
  const sign = sortDirection === 'ascending' ? 1 : -1;
  if (sortColumn === 'version') return [...amendments].sort((a, b) => sign * (a.sequence - b.sequence));
  if (sortColumn === 'requestId') {
    const label = (a: ContractAmendment) => `${contract.originalRequestId ?? ''}-A${a.sequence}`;
    return [...amendments].sort((a, b) => sign * label(a).localeCompare(label(b)));
  }
  return amendments;
}

/** The flat list of grid rows: each group's parent, then (unless collapsed) its amendments and older versions with their own amendments. */
export function buildRows(
  groups: ContractGroup[],
  collapsedGroups: ReadonlySet<string>,
  sortColumn: SortColumn,
  sortDirection: 'ascending' | 'descending',
): GridRow[] {
  const result: GridRow[] = [];
  for (const group of groups) {
    const hasChildren = group.siblingContracts.length > 0 || group.parent.amendments.length > 0;
    result.push({ kind: 'contract', contract: group.parent, indent: 0, isGroupParent: true, hasChildren, groupKey: group.key });
    if (hasChildren && !collapsedGroups.has(group.key)) {
      for (const amendment of sortAmendments(group.parent.amendments, group.parent, sortColumn, sortDirection)) {
        result.push({ kind: 'amendment', amendment, parentContract: group.parent, indent: 1, groupKey: group.key });
      }
      for (const sibling of group.siblingContracts) {
        result.push({ kind: 'contract', contract: sibling, indent: 1, isGroupParent: false, hasChildren: sibling.amendments.length > 0, groupKey: group.key });
        for (const amendment of sortAmendments(sibling.amendments, sibling, sortColumn, sortDirection)) {
          result.push({ kind: 'amendment', amendment, parentContract: sibling, indent: 2, groupKey: group.key });
        }
      }
    }
  }
  return result;
}

/** The keys of the groups that have something to expand (older versions or amendments). */
export function expandableGroupKeys(groups: ContractGroup[]): string[] {
  return groups.filter(({ parent, siblingContracts }) => siblingContracts.length > 0 || parent.amendments.length > 0).map(({ key }) => key);
}
