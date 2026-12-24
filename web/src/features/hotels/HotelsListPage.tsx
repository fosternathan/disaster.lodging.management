import { useEffect, useMemo, useState } from 'react';
import { useContracts } from '../contracts/contracts.api';
import { useDisasterResponses } from '../disaster-responses/disasterResponses.api';
import { useClients } from '../clients/clients.api';
import { availableRoomColumns, buildDrHotelRows, today } from '../disaster-responses/drHotels';
import { useLodgingRequests } from '../lodging-requests/lodgingRequests.api';
import { useLocation } from 'react-router-dom';
import {
  Button,
  Checkbox,
  Field,
  Input,
  Link,
  MessageBar,
  MessageBarBody,
  Option,
  Spinner,
  ToggleButton,
  tokens,
  Tooltip,
} from '@fluentui/react-components';
import type { ColumnDef } from '@tanstack/react-table';
import { AddRegular, DeleteRegular, DismissRegular, EditRegular, EyeRegular, AnimalPawPrintRegular, MapRegular, SearchRegular, ServiceBellFilled, TableRegular } from '@fluentui/react-icons';
import { PageHeader } from '../../components/PageHeader';
import { DataTable } from '../../components/DataTable';
import { EntityDetailsDialog } from '../../components/EntityDetailsDialog';
import { useRecordChange } from '../../components/useRecordChange';
import { HotelsMap } from '../../components/HotelsMap';
import { sanitizeHtml } from '../../components/RichTextEditor';
import { formatAddress } from '../../utils/address';
import { useAuth } from '../../auth/AuthContext';
import { useCreateHotel, useDeleteHotel, useGeocodeSearch, useHotels, useUpdateHotel } from './hotels.api';
import { EMPTY_HOTEL_FORM, HotelFormDialog, hotelToFormValues, type HotelFormTab } from './HotelFormDialog';
import { getErrorMessage } from '../../api/errors';
import { haversineMiles } from '../../utils/distance';
import type { Hotel } from '../../api/types';
import { Pill } from '../../components/Pills';
import { Dropdown } from '../../components/Dropdown';

const RADIUS_OPTIONS_MILES = [5, 10, 25, 50, 100];

type HotelWithDistance = Hotel & { distanceMiles?: number };

export function HotelsListPage() {
  const { data, isLoading, isError, dataUpdatedAt, isFetching } = useHotels();
  const { canEdit } = useAuth();
  const { data: contracts } = useContracts();
  const { data: lodgingRequests } = useLodgingRequests();
  const { data: disasterResponses } = useDisasterResponses();
  const { data: clients } = useClients();
  // Rooms still free at each hotel across the open Disaster Responses.
  const roomsByHotel = useMemo(() => {
    if (!data || !contracts || !lodgingRequests || !disasterResponses || !clients) return undefined;
    const open = new Set(disasterResponses.filter((d) => d.status === 'Open').map((d) => d.id));
    const rows = buildDrHotelRows(
      contracts.filter((c) => open.has(c.disasterResponseId)),
      lodgingRequests.filter((r) => open.has(r.disasterResponseId)),
      data,
      clients,
      today(),
    );
    return new Map(rows.map((row) => [row.hotelId, row]));
  }, [data, contracts, lodgingRequests, disasterResponses, clients]);
  const createHotel = useCreateHotel();
  const updateHotel = useUpdateHotel();
  const deleteHotel = useDeleteHotel();

  const [createOpen, setCreateOpen] = useState(false);
  const [editingHotel, setEditingHotel] = useState<Hotel | null>(null);
  const recordChange = useRecordChange({
    live: editingHotel ? data?.find((r) => r.id === editingHotel.id) : undefined,
    id: editingHotel?.id,
    onRefresh: setEditingHotel,
  });
  const [viewingHotel, setViewingHotel] = useState<Hotel | null>(null);

  const [showPetsAllowed, setShowPetsAllowed] = useState(true);
  const [showPetsNotAllowed, setShowPetsNotAllowed] = useState(true);
  const [view, setView] = useState<'grid' | 'map'>('grid');

  const geocodeSearch = useGeocodeSearch();
  const [searchQuery, setSearchQuery] = useState('');
  const [radiusMiles, setRadiusMiles] = useState(25);
  const [searchCenter, setSearchCenter] = useState<{
    latitude: number;
    longitude: number;
    radiusMiles: number;
    // A "state"/"country" match (e.g. searching just "TX") is too broad for point+radius —
    // a radius around the state's geometric center misses most of the state's own cities —
    // so those matches filter by bounding-box containment instead.
    isRegionMatch: boolean;
    boundingBox?: { south: number; north: number; west: number; east: number };
  } | null>(null);

  const runSearch = () => {
    if (!searchQuery.trim()) return;
    geocodeSearch.mutate(searchQuery.trim(), {
      onSuccess: (result) => {
        const isRegionMatch = result.addressType === 'state' || result.addressType === 'country';
        const boundingBox = result.boundingBoxSouth != null && result.boundingBoxNorth != null && result.boundingBoxWest != null && result.boundingBoxEast != null
          ? { south: result.boundingBoxSouth, north: result.boundingBoxNorth, west: result.boundingBoxWest, east: result.boundingBoxEast }
          : undefined;
        setSearchCenter({ latitude: result.latitude, longitude: result.longitude, radiusMiles, isRegionMatch, boundingBox });
      },
    });
  };

  const clearSearch = () => {
    setSearchQuery('');
    setSearchCenter(null);
    geocodeSearch.reset();
  };

  // Arriving from a related-record link (e.g. a Contract's Hotel cell) opens that Hotel for editing.
  const location = useLocation();
  const { editId, tab: initialTab } = (location.state as { editId?: number; tab?: HotelFormTab } | null) ?? {};
  useEffect(() => {
    if (editId && data) {
      const match = data.find((h) => h.id === editId);
      if (match) setEditingHotel(match);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editId, data]);

  const filteredData = useMemo((): HotelWithDistance[] | undefined => {
    if (!data) return data;
    let items: HotelWithDistance[] = data.filter((item) => item.arePetsAllowed ? showPetsAllowed : showPetsNotAllowed);
    if (searchCenter?.isRegionMatch && searchCenter.boundingBox) {
      const { south, north, west, east } = searchCenter.boundingBox;
      items = items.filter((item) =>
        item.latitude != null && item.longitude != null
        && item.latitude >= south && item.latitude <= north
        && item.longitude >= west && item.longitude <= east);
    } else if (searchCenter) {
      items = items
        .filter((item) => item.latitude != null && item.longitude != null)
        .map((item) => ({ ...item, distanceMiles: haversineMiles(searchCenter.latitude, searchCenter.longitude, item.latitude!, item.longitude!) }))
        .filter((item) => item.distanceMiles! <= searchCenter.radiusMiles)
        .sort((a, b) => a.distanceMiles! - b.distanceMiles!);
    }
    return items;
  }, [data, showPetsAllowed, showPetsNotAllowed, searchCenter]);

  const columns: ColumnDef<HotelWithDistance>[] = [
    { id: 'name', accessorFn: (item) => item.name, header: 'Name', sortingFn: (a, b) => a.original.name.localeCompare(b.original.name), cell: ({ row }) => row.original.name },
    ...(searchCenter && !searchCenter.isRegionMatch
      ? [{
          id: 'distance',
          accessorFn: (item: HotelWithDistance) => item.distanceMiles ?? 0,
          header: 'Distance',
          sortingFn: (a: { original: HotelWithDistance }, b: { original: HotelWithDistance }) => (a.original.distanceMiles ?? 0) - (b.original.distanceMiles ?? 0),
          cell: ({ row }: { row: { original: HotelWithDistance } }) => `${row.original.distanceMiles!.toFixed(1)} mi`,
        } satisfies ColumnDef<HotelWithDistance>]
      : []),
    { id: 'city', accessorFn: (item) => item.city ?? '', header: 'City', sortingFn: (a, b) => (a.original.city ?? '').localeCompare(b.original.city ?? ''), cell: ({ row }) => row.original.city ?? '—' },
    { id: 'state', accessorFn: (item) => item.stateCode ?? '', header: 'State', sortingFn: (a, b) => (a.original.stateCode ?? '').localeCompare(b.original.stateCode ?? ''), cell: ({ row }) => row.original.stateCode ?? '—' },
    // A hotel with no contract on an open Disaster Response has no rooms to offer.
    ...availableRoomColumns<HotelWithDistance>((item) => roomsByHotel && (roomsByHotel.get(item.id) ?? { availableSingle: 0, availableDouble: 0, availableAda: 0 })),
    { id: 'zip', accessorFn: (item) => item.zipCode ?? '', header: 'Zip Code', cell: ({ row }) => row.original.zipCode ?? '—' },
    { id: 'contactName', accessorFn: (item) => item.contactName ?? '', header: 'Contact Name', sortingFn: (a, b) => (a.original.contactName ?? '').localeCompare(b.original.contactName ?? ''), cell: ({ row }) => row.original.contactName ?? '—' },
    { id: 'contactPhone', accessorFn: (item) => item.contactPhone ?? '', header: 'Contact Phone', cell: ({ row }) => row.original.contactPhone ?? '—' },
    {
      id: 'contactEmail',
      accessorFn: (item) => item.contactEmail ?? '',
      header: 'Contact Email',
      cell: ({ row }) => {
        const email = row.original.contactEmail;
        return email ? (
          <Tooltip content={email} relationship="description">
            <Link href={`mailto:${email}`} style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {email}
            </Link>
          </Tooltip>
        ) : '—';
      },
    },
    {
      id: 'pets',
      accessorFn: (item) => item.arePetsAllowed ? 'Allowed' : '',
      header: 'Pets Allowed',
      sortingFn: (a, b) => Number(a.original.arePetsAllowed) - Number(b.original.arePetsAllowed),
      cell: ({ row }) =>
        row.original.arePetsAllowed ? (
        <Pill icon={<AnimalPawPrintRegular />} color="success">
          Allowed
        </Pill>
        ) : '—',
    },
    {
          id: 'actions',
          size: canEdit ? 96 : 56,
          header: '',
          enableSorting: false,
          enableColumnFilter: false,
          cell: ({ row }) => (
            <div style={{ display: 'flex', gap: 4 }}>
              {!canEdit && (
                <Tooltip content={`View ${row.original.name}`} relationship="label">
                  <Button appearance="subtle" icon={<EyeRegular />} onClick={() => setViewingHotel(row.original)} />
                </Tooltip>
              )}
              {canEdit && (
                <>
              <Tooltip content={`Edit ${row.original.name}`} relationship="label">
                <Button appearance="subtle" icon={<EditRegular />} onClick={() => setEditingHotel(row.original)} />
              </Tooltip>
              <Tooltip content={`Delete ${row.original.name}`} relationship="label">
                <Button appearance="subtle" icon={<DeleteRegular />} onClick={() => deleteHotel.mutate(row.original.id)} />
              </Tooltip>
                </>
              )}
            </div>
          ),
    } satisfies ColumnDef<HotelWithDistance>,
  ];

  return (
    <div>
      <PageHeader
        title="Hotels"
        icon={<ServiceBellFilled style={{ color: tokens.colorPaletteGoldForeground2 }} />}
        actions={
          canEdit && (
            <Button appearance="primary" icon={<AddRegular />} onClick={() => setCreateOpen(true)}>
              New Hotel
            </Button>
          )
        }
      />

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: 12 }}>
        <Field label="Search by address, city, state, or zip" style={{ flex: 1, minWidth: 240 }}>
          <Input
            value={searchQuery}
            placeholder="e.g. Dallas, TX or 78701"
            onChange={(_, d) => setSearchQuery(d.value)}
            onKeyDown={(e) => e.key === 'Enter' && runSearch()}
          />
        </Field>
        <Field label="Radius">
          <Dropdown
            value={`${radiusMiles} mi`}
            selectedOptions={[String(radiusMiles)]}
            onOptionSelect={(_, d) => setRadiusMiles(Number(d.optionValue))}
            style={{ minWidth: 100 }}
          >
            {RADIUS_OPTIONS_MILES.map((mi) => (
              <Option key={mi} value={String(mi)}>{`${mi} mi`}</Option>
            ))}
          </Dropdown>
        </Field>
        <Button icon={<SearchRegular />} onClick={runSearch} disabled={!searchQuery.trim() || geocodeSearch.isPending}>
          Search
        </Button>
        {searchCenter && (
          <Button icon={<DismissRegular />} appearance="subtle" onClick={clearSearch}>
            Clear
          </Button>
        )}
      </div>
      {geocodeSearch.isError && (
        <MessageBar intent="error" style={{ marginBottom: 12 }}>
          <MessageBarBody>Couldn't find that location. Try a different address, city, state, or zip code.</MessageBarBody>
        </MessageBar>
      )}
      {searchCenter && (
        <MessageBar intent="info" style={{ marginBottom: 12 }}>
          <MessageBarBody>
            {searchCenter.isRegionMatch
              ? `Showing hotels in "${searchQuery}" (radius doesn't apply to a state or country search).`
              : `Showing hotels within ${searchCenter.radiusMiles} miles of "${searchQuery}".`}
          </MessageBarBody>
        </MessageBar>
      )}

      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'center' }}>
          <Checkbox label="Pets Allowed" checked={showPetsAllowed} onChange={(_, d) => setShowPetsAllowed(!!d.checked)} />
          <Checkbox label="Not Allowed" checked={showPetsNotAllowed} onChange={(_, d) => setShowPetsNotAllowed(!!d.checked)} />
        </div>
        <div style={{ display: 'flex', gap: 4 }}>
          <ToggleButton checked={view === 'grid'} icon={<TableRegular />} onClick={() => setView('grid')}>
            Grid
          </ToggleButton>
          <ToggleButton checked={view === 'map'} icon={<MapRegular />} onClick={() => setView('map')}>
            Map
          </ToggleButton>
        </div>
      </div>

      {isLoading && <Spinner label="Loading hotels..." />}
      {isError && (
        <MessageBar intent="error">
          <MessageBarBody>Couldn't load hotels. Is the API running?</MessageBarBody>
        </MessageBar>
      )}
      {deleteHotel.isError && (
        <MessageBar intent="error">
          <MessageBarBody>Couldn't delete that hotel — it may still be on a contract.</MessageBarBody>
        </MessageBar>
      )}

      {filteredData && view === 'grid' && (
        <DataTable
          updatedAt={dataUpdatedAt}
          isRefreshing={isFetching}
          key={searchCenter ? (searchCenter.isRegionMatch ? 'search-region' : 'search-radius') : 'all'}
          data={filteredData}
          columns={columns}
          getRowId={(item) => String(item.id)}
          initialSorting={[{ id: searchCenter && !searchCenter.isRegionMatch ? 'distance' : 'name', desc: false }]}
          gridId="hotels" exportFileName="hotels.csv"
        />
      )}
      {filteredData && view === 'map' && <HotelsMap hotels={filteredData} zoomToHotels={!!searchCenter} />}

      <HotelFormDialog
        mode="create"
        open={createOpen}
        onOpenChange={setCreateOpen}
        initialValue={EMPTY_HOTEL_FORM}
        isSubmitting={createHotel.isPending}
        errorMessage={createHotel.isError ? getErrorMessage(createHotel.error) : null}
        onSubmit={(dto) => createHotel.mutate(dto, { onSuccess: () => setCreateOpen(false) })}
      />

      {editingHotel && (
        <HotelFormDialog
          key={recordChange.version}
          notice={recordChange.notice}
          mode="edit"
          open={!!editingHotel}
          onOpenChange={(open) => !open && setEditingHotel(null)}
          initialValue={hotelToFormValues(editingHotel)}
          record={editingHotel}
          isSubmitting={updateHotel.isPending}
          errorMessage={updateHotel.isError ? getErrorMessage(updateHotel.error) : null}
          onSubmit={(dto) => updateHotel.mutate({ id: editingHotel.id, dto }, { onSuccess: () => setEditingHotel(null) })}
          hotelId={editingHotel.id}
          hotelName={editingHotel.name}
          initialTab={editingHotel.id === editId ? initialTab : undefined}
        />
      )}
      {viewingHotel && (
        <EntityDetailsDialog
          title={viewingHotel.name}
          open={!!viewingHotel}
          onOpenChange={(open) => !open && setViewingHotel(null)}
          details={[
            { label: 'Address', value: formatAddress(viewingHotel) },
            { label: 'Contact', value: viewingHotel.contactName },
            { label: 'Phone', value: viewingHotel.contactPhone },
            { label: 'Email', value: viewingHotel.contactEmail ? <Link href={`mailto:${viewingHotel.contactEmail}`}>{viewingHotel.contactEmail}</Link> : null },
            { label: 'Pets Allowed', value: viewingHotel.arePetsAllowed ? 'Yes' : 'No' },
            {
              label: 'Coordinates',
              value: viewingHotel.latitude != null && viewingHotel.longitude != null
                ? `${viewingHotel.latitude.toFixed(5)}, ${viewingHotel.longitude.toFixed(5)}`
                : 'Not geocoded',
            },
            { label: 'Notes', value: <div dangerouslySetInnerHTML={{ __html: sanitizeHtml(viewingHotel.notes) }} /> },
          ]}
        />
      )}
    </div>
  );
}
