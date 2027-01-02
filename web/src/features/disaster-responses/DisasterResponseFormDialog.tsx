import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import type { ColumnDef } from '@tanstack/react-table';
import { GoToButton } from '../../components/GoToButton';
import {
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,  DialogTrigger,
  Field,
  Input,
  Label,
  MessageBar,
  MessageBarBody,
  Option,
  Tab,
  TabList,
  Text,
  makeStyles,
} from '@fluentui/react-components';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import { RecordStamp, type Stamped } from '../history/RecordStamp';
import { ActivityTab } from '../history/ActivityTab';
import { DataTable } from '../../components/DataTable';
import {
  CLIENT_STATUS_LABELS,
  CONTRACT_STATUS_LABELS,
  LODGING_REQUEST_ACTION_TYPE_LABELS,
  LODGING_REQUEST_STATUS_LABELS,
  formatContractVersion,
} from '../../api/labels';
import { useLookupCategory } from '../lookups/lookups.api';
import { useClients } from '../clients/clients.api';
import { tabLabel } from '../../utils/tabLabel';
import { useContracts } from '../contracts/contracts.api';
import { useHotels } from '../hotels/hotels.api';
import { availableRoomColumns, buildDrHotelRows, today, type DrHotelRow } from './drHotels';
import { DisasterResponseUsersPanel } from './DisasterResponseUsersPanel';
import { useLodgingRequests } from '../lodging-requests/lodgingRequests.api';
import type { Client, Contract, DisasterResponse, DisasterResponseStatus, LodgingRequest, UpsertDisasterResponse } from '../../api/types';
import { ClientStatusPill, ContractStatusPill, LodgingRequestStatusPill, LodgingRequestTypePill } from '../../components/Pills';
import { Dropdown } from '../../components/Dropdown';


const useStyles = makeStyles({
  row: {
    display: 'grid',
    gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
    gap: '16px',
    alignItems: 'start',
    '@media (max-width: 480px)': { gridTemplateColumns: '1fr' },
  },
  field: { minWidth: 0, '& .fui-Combobox, & .fui-Input': { minWidth: 0, width: '100%', boxSizing: 'border-box' } },
  surface: { width: 'min(900px, 95vw)', maxWidth: 'min(900px, 95vw)' },
  content: { display: 'flex', flexDirection: 'column', gap: '20px', width: '100%', minWidth: 0, minHeight: 'min(520px, 65vh)' },
  tabPanel: { display: 'flex', flexDirection: 'column', gap: '20px', paddingTop: '8px' },
});

export type DisasterResponseFormTab = 'details' | 'users' | 'clients' | 'contracts' | 'hotels' | 'lodgingRequests' | 'activity';

export const EMPTY_DISASTER_RESPONSE_FORM: UpsertDisasterResponse = {
  name: '',
  drNumber: 0,
  fiscalYear: new Date().getFullYear(),
  status: 'Open',
  allowStaffRequests: true,
  allowClientRequests: true,
};

export function disasterResponseToFormValues(dr: DisasterResponse): UpsertDisasterResponse {
  return {
    rowVersion: dr.rowVersion,
    name: dr.name,
    drNumber: dr.drNumber,
    fiscalYear: dr.fiscalYear,
    status: dr.status,
    allowStaffRequests: dr.allowStaffRequests ?? true,
    allowClientRequests: dr.allowClientRequests ?? true,
  };
}

interface DisasterResponseFormDialogProps {
  record?: Stamped;
  /** Shown at the top of the dialog, e.g. the 'record was changed' banner. */
  notice?: ReactNode;
  mode: 'create' | 'edit';
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialValue: UpsertDisasterResponse;
  isSubmitting: boolean;
  errorMessage?: string | null;
  onSubmit: (dto: UpsertDisasterResponse) => void;
  /** Edit mode only — shows live related-record counts, each linking to that filtered screen. */
  disasterResponseId?: number;
  /** Tab to show when the dialog opens (e.g. when returning from a related Client). Defaults to Details. */
  initialTab?: DisasterResponseFormTab;
}

export function DisasterResponseFormDialog({
  record,
  notice,
  mode,
  open,
  onOpenChange,
  initialValue,
  isSubmitting,
  errorMessage,
  onSubmit,
  disasterResponseId,
  initialTab,
}: DisasterResponseFormDialogProps) {
  const styles = useStyles();
  const [form, setForm] = useState<UpsertDisasterResponse>(initialValue);
  const [selectedTab, setSelectedTab] = useState<DisasterResponseFormTab>(initialTab ?? 'details');

  const { data: clients } = useClients(disasterResponseId);
  const { data: contracts } = useContracts(disasterResponseId);
  const { data: lodgingRequests } = useLodgingRequests(disasterResponseId);
  const { data: hotels } = useHotels();
  const hotelRows = useMemo(
    () => (contracts && lodgingRequests && hotels && clients ? buildDrHotelRows(contracts, lodgingRequests, hotels, clients, today()) : undefined),
    [contracts, lodgingRequests, hotels, clients],
  );

  useEffect(() => {
    if (open) {
      setForm(initialValue);
      setSelectedTab(initialTab ?? 'details');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const navigate = useNavigate();
  const location = useLocation();
  /** Opens a related record, stamping this history entry so Back (breadcrumb or browser) reopens this dialog on `tab`. */
  const goToRelatedRecord = (path: string, editId: number, tab: DisasterResponseFormTab) => {
    navigate(`${location.pathname}${location.search}`, {
      replace: true,
      state: { ...(location.state as object | null), editId: disasterResponseId, tab },
    });
    navigate(path, {
      state: { editId, disasterResponseId, fromLabel: `Disaster Response ${initialValue.name}` },
    });
  };
  const goToClient = (client: Client) => goToRelatedRecord('/clients', client.id, 'clients');
  const goToContract = (contract: Contract) => goToRelatedRecord('/contracts', contract.id, 'contracts');
  const goToLodgingRequest = (request: LodgingRequest) => goToRelatedRecord('/lodging-requests', request.id, 'lodgingRequests');
  const requestType = useLookupCategory('RequestType', LODGING_REQUEST_ACTION_TYPE_LABELS);
  const requestStatus = useLookupCategory('LodgingRequestStatus', LODGING_REQUEST_STATUS_LABELS);
  const clientColumns = useMemo<ColumnDef<Client>[]>(() => [
    {
      id: 'actions',
      size: 56,
      header: '',
      enableSorting: false,
      enableColumnFilter: false,
      enableHiding: false,
      enableResizing: false,
      cell: ({ row }) => (
        <GoToButton label={`Go to ${row.original.firstName} ${row.original.lastName}`} onClick={() => goToClient(row.original)} />
      ),
    },
    { id: 'name', accessorFn: (c) => `${c.lastName}, ${c.firstName}`, header: 'Name', size: 180 },
    {
      id: 'status',
      accessorFn: (c) => CLIENT_STATUS_LABELS[c.status],
      header: 'Status',
      size: 110,
      enableColumnFilter: false,
      cell: ({ row }) => <ClientStatusPill status={row.original.status} />,
    },
    { id: 'room', accessorFn: (c) => c.roomNumber ?? '', header: 'Room', size: 80, cell: ({ row }) => row.original.roomNumber ?? '—' },
    { id: 'checkIn', accessorFn: (c) => c.checkInDate ?? '', header: 'Check In', size: 130, cell: ({ row }) => row.original.checkInDate ?? '—' },
    { id: 'checkOut', accessorFn: (c) => c.checkOutDate ?? '', header: 'Check Out', size: 130, cell: ({ row }) => row.original.checkOutDate ?? '—' },
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [location, disasterResponseId, initialValue.name]);
  const contractColumns = useMemo<ColumnDef<Contract>[]>(() => [
    {
      id: 'actions',
      size: 56,
      header: '',
      enableSorting: false,
      enableColumnFilter: false,
      enableHiding: false,
      enableResizing: false,
      cell: ({ row }) => (
        <GoToButton label={`Go to contract ${formatContractVersion(row.original.contractId, row.original.version)}`} onClick={() => goToContract(row.original)} />
      ),
    },
    { id: 'contractId', accessorFn: (c) => formatContractVersion(c.contractId, c.version), header: 'Contract', size: 120 },
    { id: 'hotel', accessorFn: (c) => c.hotelName ?? '', header: 'Hotel', size: 200, cell: ({ row }) => row.original.hotelName ?? '—' },
    { id: 'startDate', accessorFn: (c) => c.startDate, header: 'Start Date', size: 130 },
    { id: 'endDate', accessorFn: (c) => c.endDate, header: 'End Date', size: 130 },
    {
      id: 'status',
      accessorFn: (c) => CONTRACT_STATUS_LABELS[c.status],
      header: 'Signed Status',
      size: 130,
      enableColumnFilter: false,
      cell: ({ row }) => <ContractStatusPill status={row.original.status} />,
    },
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [location, disasterResponseId, initialValue.name]);
  const hotelColumns = useMemo<ColumnDef<DrHotelRow>[]>(() => [
    {
      id: 'actions',
      size: 56,
      header: '',
      enableSorting: false,
      enableColumnFilter: false,
      enableHiding: false,
      enableResizing: false,
      cell: ({ row }) => (
        <GoToButton label={`Go to hotel ${row.original.name}`} onClick={() => goToRelatedRecord('/hotels', row.original.hotelId, 'hotels')} />
      ),
    },
    { id: 'name', accessorFn: (h) => h.name, header: 'Name', size: 200 },
    { id: 'city', accessorFn: (h) => h.city, header: 'City', size: 130 },
    { id: 'state', accessorFn: (h) => h.state, header: 'State', size: 80 },
    ...availableRoomColumns<DrHotelRow>((h) => h),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [location, disasterResponseId, initialValue.name]);
  const lodgingRequestColumns = useMemo<ColumnDef<LodgingRequest>[]>(() => [
    {
      id: 'actions',
      size: 56,
      header: '',
      enableSorting: false,
      enableColumnFilter: false,
      enableHiding: false,
      enableResizing: false,
      cell: ({ row }) => (
        <GoToButton label={`Go to ${row.original.requestId}`} onClick={() => goToLodgingRequest(row.original)} />
      ),
    },
    { id: 'requestId', accessorFn: (r) => r.requestId, header: 'Request Id', size: 190 },
    { id: 'requestor', accessorFn: (r) => r.clientDisplayName ?? r.staffRequestNumber ?? 'Staff', header: 'Requestor', size: 170 },
    {
      id: 'type',
      accessorFn: (r) => requestType.labelFor(r.actionType),
      header: 'Type',
      size: 140,
      enableColumnFilter: false,
      cell: ({ row }) => <LodgingRequestTypePill type={row.original.actionType} label={requestType.labelFor(row.original.actionType)} />,
    },
    {
      id: 'status',
      accessorFn: (r) => requestStatus.labelFor(r.status),
      header: 'Status',
      size: 120,
      enableColumnFilter: false,
      cell: ({ row }) => <LodgingRequestStatusPill status={row.original.status} label={requestStatus.labelFor(row.original.status)} />,
    },
    { id: 'requestDate', accessorFn: (r) => r.requestDate, header: 'Request Date', size: 130 },
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [location, disasterResponseId, initialValue.name, requestType.options, requestStatus.options]);

  const canSubmit = form.name.trim().length > 0 && form.drNumber > 0 && form.fiscalYear > 0;
  const showRelatedTabs = mode === 'edit' && !!disasterResponseId;

  return (
    <Dialog open={open} onOpenChange={(_, data) => onOpenChange(data.open)}>
      <DialogSurface className={styles.surface}>
        <DialogBody>
          <ThemedDialogTitle>{mode === 'create' ? 'New Disaster Response' : 'Edit Disaster Response'}</ThemedDialogTitle>
          <DialogContent className={styles.content}>
            {notice}
            {errorMessage && (
              <MessageBar intent="error">
                <MessageBarBody>{errorMessage}</MessageBarBody>
              </MessageBar>
            )}
            <TabList selectedValue={selectedTab} onTabSelect={(_, data) => setSelectedTab(data.value as DisasterResponseFormTab)}>
              <Tab value="details">Details</Tab>
              {showRelatedTabs && <Tab value="users">Users</Tab>}
              {showRelatedTabs && <Tab value="clients">{tabLabel('Clients', clients?.length)}</Tab>}
              {showRelatedTabs && <Tab value="contracts">{tabLabel('Contracts', contracts?.length)}</Tab>}
              {showRelatedTabs && <Tab value="hotels">{tabLabel('Hotels', hotelRows?.length)}</Tab>}
              {showRelatedTabs && <Tab value="lodgingRequests">{tabLabel('Lodging Requests', lodgingRequests?.length)}</Tab>}
              {showRelatedTabs && <Tab value="activity">Activity</Tab>}
            </TabList>

            {selectedTab === 'details' && (
              <div className={styles.tabPanel}>
                <Field label="Name" required className={styles.field}>
                  <Input value={form.name} onChange={(_, d) => setForm({ ...form, name: d.value })} />
                </Field>
                <div className={styles.row}>
                  <Field label="DR Number" required className={styles.field}>
                    <Input type="number" value={String(form.drNumber || '')} onChange={(_, d) => setForm({ ...form, drNumber: Number(d.value) || 0 })} />
                  </Field>
                  <Field label="Fiscal Year" required className={styles.field}>
                    <Input type="number" value={String(form.fiscalYear || '')} onChange={(_, d) => setForm({ ...form, fiscalYear: Number(d.value) || 0 })} />
                  </Field>
                  <Field label="Status" className={styles.field}>
                    <Dropdown
                      value={form.status}
                      selectedOptions={[form.status]}
                      onOptionSelect={(_, d) => setForm({ ...form, status: d.optionValue as DisasterResponseStatus })}
                    >
                      <Option value="Open">Open</Option>
                      <Option value="Closed">Closed</Option>
                    </Dropdown>
                  </Field>
                </div>
                <div role="group" aria-label="DR user requests">
                  <Label weight="semibold">DR user requests</Label>
                  <Text block size={200}>Turn a kind off to keep this Disaster Response off that request form for DR users.</Text>
                  <Checkbox
                    label="Allow Staff requests"
                    checked={form.allowStaffRequests}
                    onChange={(_, d) => setForm({ ...form, allowStaffRequests: d.checked === true })}
                  />
                  <Checkbox
                    label="Allow Client requests"
                    checked={form.allowClientRequests}
                    onChange={(_, d) => setForm({ ...form, allowClientRequests: d.checked === true })}
                  />
                </div>
              </div>
            )}

            {selectedTab === 'users' && showRelatedTabs && disasterResponseId && (
              <DisasterResponseUsersPanel disasterResponseId={disasterResponseId} />
            )}

            {selectedTab === 'clients' && showRelatedTabs && (
              <div className={styles.tabPanel}>
                {(clients ?? []).length === 0 ? (
                  <MessageBar intent="info">
                    <MessageBarBody>No Clients are associated with this Disaster Response.</MessageBarBody>
                  </MessageBar>
                ) : (
                  <DataTable
                    columns={clientColumns}
                    data={clients ?? []}
                    getRowId={(client) => String(client.id)}
                    initialSorting={[{ id: 'name', desc: false }]}
                    gridId="dr-clients" exportFileName={`disaster-response-${disasterResponseId}-clients.csv`}
                  />
                )}
              </div>
            )}

            {selectedTab === 'contracts' && showRelatedTabs && (
              <div className={styles.tabPanel}>
                {(contracts ?? []).length === 0 ? (
                  <MessageBar intent="info">
                    <MessageBarBody>No Contracts are associated with this Disaster Response.</MessageBarBody>
                  </MessageBar>
                ) : (
                  <DataTable
                    columns={contractColumns}
                    data={contracts ?? []}
                    getRowId={(contract) => String(contract.id)}
                    initialSorting={[{ id: 'startDate', desc: true }]}
                    gridId="dr-contracts" exportFileName={`disaster-response-${disasterResponseId}-contracts.csv`}
                  />
                )}
              </div>
            )}

            {selectedTab === 'hotels' && showRelatedTabs && (
              <div className={styles.tabPanel}>
                {(hotelRows ?? []).length === 0 ? (
                  <MessageBar intent="info">
                    <MessageBarBody>No Hotels are associated with this Disaster Response.</MessageBarBody>
                  </MessageBar>
                ) : (
                  <>
                    <Text block size={200}>Available = contracted minus assigned rooms today. Ended contracts and checked-out clients are left out.</Text>
                    <DataTable
                      columns={hotelColumns}
                      data={hotelRows ?? []}
                      getRowId={(hotel) => String(hotel.hotelId)}
                      initialSorting={[{ id: 'name', desc: false }]}
                      gridId="dr-hotels" exportFileName={`disaster-response-${disasterResponseId}-hotels.csv`}
                    />
                  </>
                )}
              </div>
            )}

            {selectedTab === 'activity' && showRelatedTabs && disasterResponseId && <ActivityTab type="disaster-response" id={disasterResponseId} />}

            {selectedTab === 'lodgingRequests' && showRelatedTabs && (
              <div className={styles.tabPanel}>
                {(lodgingRequests ?? []).length === 0 ? (
                  <MessageBar intent="info">
                    <MessageBarBody>No Lodging Requests are associated with this Disaster Response.</MessageBarBody>
                  </MessageBar>
                ) : (
                  <DataTable
                    columns={lodgingRequestColumns}
                    data={lodgingRequests ?? []}
                    getRowId={(request) => String(request.id)}
                    initialSorting={[{ id: 'requestDate', desc: true }]}
                    gridId="dr-lodging-requests" exportFileName={`disaster-response-${disasterResponseId}-lodging-requests.csv`}
                  />
                )}
              </div>
            )}
          </DialogContent>
          {mode === 'edit' && record && (
            <DialogActions position="start">
              <RecordStamp record={record} />
            </DialogActions>
          )}
          <DialogActions position="end">
            <DialogTrigger disableButtonEnhancement>
              <Button appearance="secondary">Cancel</Button>
            </DialogTrigger>
            <Button appearance="primary" disabled={!canSubmit || isSubmitting} onClick={() => onSubmit(form)}>
              {mode === 'create' ? 'Create' : 'Save'}
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
