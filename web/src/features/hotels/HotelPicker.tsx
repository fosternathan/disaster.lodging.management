import { useMemo, useState } from 'react';
import {
  Button,
  Checkbox,
  Dropdown,
  Field,
  Input,
  MessageBar,
  MessageBarBody,
  Option,
  Popover,
  PopoverSurface,
  PopoverTrigger,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
  ToggleButton,
} from '@fluentui/react-components';
import { DismissRegular, MapRegular, SearchRegular, TableRegular } from '@fluentui/react-icons';
import { HotelsMap } from '../../components/HotelsMap';
import { haversineMiles } from '../../utils/distance';
import { useGeocodeSearch, useHotels } from './hotels.api';
import type { Hotel } from '../../api/types';

const RADIUS_OPTIONS_MILES = [5, 10, 25, 50, 100];

/** Height (px) the popup would like; it opens on whichever side of the field has more room when the preferred side is short. */
const PREFERRED_POPUP_HEIGHT = 520;

type HotelWithDistance = Hotel & { distanceMiles?: number };

interface HotelPickerProps {
  hotelId: number;
  onSelect: (hotelId: number) => void;
  disabled?: boolean;
}

/** A dropdown-style field that opens a popup beneath it for finding a hotel by text, by distance, or on a map. */
export function HotelPicker({ hotelId, onSelect, disabled }: HotelPickerProps) {
  const { data: hotels } = useHotels();
  const geocodeSearch = useGeocodeSearch();
  const [open, setOpen] = useState(false);
  const [popupAbove, setPopupAbove] = useState(false);
  const [view, setView] = useState<'grid' | 'map'>('grid');
  const [textFilter, setTextFilter] = useState('');
  const [showPetsAllowed, setShowPetsAllowed] = useState(true);
  const [showPetsNotAllowed, setShowPetsNotAllowed] = useState(true);
  const [locationQuery, setLocationQuery] = useState('');
  const [radiusMiles, setRadiusMiles] = useState(25);
  const [center, setCenter] = useState<{
    latitude: number;
    longitude: number;
    radiusMiles: number;
    isRegionMatch: boolean;
    boundingBox?: { south: number; north: number; west: number; east: number };
  } | null>(null);

  const selected = hotels?.find((h) => h.id === hotelId);

  const runSearch = () => {
    if (!locationQuery.trim()) return;
    geocodeSearch.mutate(locationQuery.trim(), {
      onSuccess: (r) => {
        const boundingBox = r.boundingBoxSouth != null && r.boundingBoxNorth != null && r.boundingBoxWest != null && r.boundingBoxEast != null
          ? { south: r.boundingBoxSouth, north: r.boundingBoxNorth, west: r.boundingBoxWest, east: r.boundingBoxEast }
          : undefined;
        setCenter({
          latitude: r.latitude,
          longitude: r.longitude,
          radiusMiles,
          isRegionMatch: r.addressType === 'state' || r.addressType === 'country',
          boundingBox,
        });
      },
    });
  };

  const clearSearch = () => {
    setLocationQuery('');
    setCenter(null);
    geocodeSearch.reset();
  };

  const filtered = useMemo((): HotelWithDistance[] => {
    let items: HotelWithDistance[] = (hotels ?? []).filter((h) => (h.arePetsAllowed ? showPetsAllowed : showPetsNotAllowed));
    const q = textFilter.trim().toLowerCase();
    if (q) {
      items = items.filter((h) =>
        h.name.toLowerCase().includes(q)
        || (h.city ?? '').toLowerCase().includes(q)
        || (h.stateCode ?? '').toLowerCase().includes(q)
        || (h.zipCode ?? '').toLowerCase().includes(q));
    }
    if (center?.isRegionMatch && center.boundingBox) {
      const { south, north, west, east } = center.boundingBox;
      items = items.filter((h) =>
        h.latitude != null && h.longitude != null
        && h.latitude >= south && h.latitude <= north
        && h.longitude >= west && h.longitude <= east);
    } else if (center) {
      items = items
        .filter((h) => h.latitude != null && h.longitude != null)
        .map((h) => ({ ...h, distanceMiles: haversineMiles(center.latitude, center.longitude, h.latitude!, h.longitude!) }))
        .filter((h) => h.distanceMiles! <= center.radiusMiles)
        .sort((a, b) => a.distanceMiles! - b.distanceMiles!);
    }
    return items;
  }, [hotels, textFilter, center, showPetsAllowed, showPetsNotAllowed]);

  const showDistance = !!center && !center.isRegionMatch;

  /** Opens or closes the popup, choosing above/below the field so the popup is as tall as possible without scrolling. */
  const togglePopup = (field: HTMLElement) => {
    if (!open) {
      const rect = field.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      setPopupAbove(spaceBelow < PREFERRED_POPUP_HEIGHT && rect.top > spaceBelow);
    }
    setOpen(!open);
  };

  const choose = (id: number) => {
    onSelect(id);
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={(_, d) => setOpen(d.open)} positioning={{ position: popupAbove ? 'above' : 'below', align: 'start', fallbackPositions: popupAbove ? ['below'] : ['above'], autoSize: 'height-always', overflowBoundary: typeof document !== 'undefined' ? document.body : undefined, overflowBoundaryPadding: 8 }} trapFocus>
      <PopoverTrigger disableButtonEnhancement>
        <Dropdown
          placeholder="Select a Hotel"
          value={selected?.name ?? ''}
          selectedOptions={selected ? [String(selected.id)] : []}
          open={false}
          disabled={disabled}
          onClick={(e) => togglePopup(e.currentTarget)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') {
              e.preventDefault();
              if (!open) togglePopup(e.currentTarget);
            }
          }}
        >
          {selected && <Option value={String(selected.id)}>{selected.name}</Option>}
        </Dropdown>
      </PopoverTrigger>
      {/* A flex column: the filters keep their height and only the results list shrinks/scrolls when the popup is short. */}
      <PopoverSurface style={{ width: 'min(760px, 90vw)', padding: 12, overflowY: 'auto', display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, flex: '1 1 auto', minHeight: 0 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <Field label="Name, city, state or zip" style={{ flex: 1, minWidth: 180 }}>
              <Input value={textFilter} placeholder="Filter hotels..." onChange={(_, d) => setTextFilter(d.value)} />
            </Field>
            <Field label="Near address, city, or zip" style={{ flex: 1, minWidth: 180 }}>
              <Input
                value={locationQuery}
                placeholder="e.g. Dallas, TX"
                onChange={(_, d) => setLocationQuery(d.value)}
                onKeyDown={(e) => e.key === 'Enter' && runSearch()}
              />
            </Field>
            <Field label="Radius">
              <Dropdown
                value={`${radiusMiles} mi`}
                selectedOptions={[String(radiusMiles)]}
                onOptionSelect={(_, d) => setRadiusMiles(Number(d.optionValue))}
                style={{ minWidth: 90 }}
              >
                {RADIUS_OPTIONS_MILES.map((mi) => <Option key={mi} value={String(mi)}>{`${mi} mi`}</Option>)}
              </Dropdown>
            </Field>
            <Button icon={<SearchRegular />} onClick={runSearch} disabled={!locationQuery.trim() || geocodeSearch.isPending}>
              Search
            </Button>
            {center && <Button icon={<DismissRegular />} appearance="subtle" onClick={clearSearch}>Clear</Button>}
          </div>
          {geocodeSearch.isError && (
            <MessageBar intent="error"><MessageBarBody>Couldn't find that location.</MessageBarBody></MessageBar>
          )}
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
              <Checkbox label="Pets Allowed" checked={showPetsAllowed} onChange={(_, d) => setShowPetsAllowed(!!d.checked)} />
              <Checkbox label="Not Allowed" checked={showPetsNotAllowed} onChange={(_, d) => setShowPetsNotAllowed(!!d.checked)} />
            </div>
            <div style={{ display: 'flex', gap: 4 }}>
              <ToggleButton size="small" checked={view === 'grid'} icon={<TableRegular />} onClick={() => setView('grid')}>Grid</ToggleButton>
              <ToggleButton size="small" checked={view === 'map'} icon={<MapRegular />} onClick={() => setView('map')}>Map</ToggleButton>
            </div>
          </div>

          {view === 'grid' ? (
            <div style={{ flex: '1 1 auto', minHeight: 140, maxHeight: 380, overflow: 'auto' }}>
              {/* A minimum width keeps Name/City/State readable on phones; the wrapper scrolls sideways instead of squeezing columns. */}
              <Table size="small" style={{ minWidth: showDistance ? 640 : 560 }}>
                <TableHeader>
                  <TableRow>
                    <TableHeaderCell style={{ flex: '2 1 0', minWidth: 180 }}>Name</TableHeaderCell>
                    {showDistance && <TableHeaderCell style={{ width: 80 }}>Distance</TableHeaderCell>}
                    <TableHeaderCell style={{ flex: '1 1 0', minWidth: 110 }}>City</TableHeaderCell>
                    <TableHeaderCell style={{ width: 60 }}>State</TableHeaderCell>
                    <TableHeaderCell style={{ width: 80 }}>Zip</TableHeaderCell>
                    <TableHeaderCell style={{ width: 70 }}>Pets</TableHeaderCell>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.length === 0 && (
                    <TableRow><TableCell colSpan={showDistance ? 6 : 5}>No hotels match that search.</TableCell></TableRow>
                  )}
                  {filtered.map((h) => (
                    <TableRow
                      key={h.id}
                      onClick={() => choose(h.id)}
                      style={{ cursor: 'pointer', fontWeight: h.id === hotelId ? 600 : undefined }}
                    >
                      <TableCell style={{ flex: '2 1 0', minWidth: 180 }}>{h.name}</TableCell>
                      {showDistance && <TableCell>{h.distanceMiles!.toFixed(1)} mi</TableCell>}
                      <TableCell style={{ flex: '1 1 0', minWidth: 110 }}>{h.city ?? '—'}</TableCell>
                      <TableCell>{h.stateCode ?? '—'}</TableCell>
                      <TableCell>{h.zipCode ?? '—'}</TableCell>
                      <TableCell>{h.arePetsAllowed ? 'Allowed' : '—'}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : (
            <HotelsMap
              hotels={filtered}
              zoomToHotels={!!center || !!textFilter.trim()}
              height={320}
              onSelectHotel={(h) => choose(h.id)}
            />
          )}
        </div>
      </PopoverSurface>
    </Popover>
  );
}
