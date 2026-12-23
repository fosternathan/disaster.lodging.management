import { useMemo } from 'react';
import { MapContainer, Marker, Popup, TileLayer } from 'react-leaflet';
import L from 'leaflet';
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';
import { makeStyles, tokens } from '@fluentui/react-components';
import type { Hotel } from '../api/types';
import { formatAddress } from '../utils/address';
import { useMapsConfig } from '../features/hotels/maps.api';

// Vite rewrites Leaflet's default marker image paths to broken relative URLs
// when bundled — point the default icon at the bundled asset URLs instead.
const defaultIcon = L.icon({
  iconUrl: markerIcon,
  iconRetinaUrl: markerIcon2x,
  shadowUrl: markerShadow,
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41],
});
L.Marker.prototype.options.icon = defaultIcon;

const useStyles = makeStyles({
  container: {
    height: '560px',
    width: '100%',
    borderRadius: tokens.borderRadiusMedium,
    overflow: 'hidden',
    border: `1px solid ${tokens.colorNeutralStroke2}`,
  },
  empty: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    height: '200px',
    color: tokens.colorNeutralForeground3,
  },
  popupTitle: {
    fontWeight: tokens.fontWeightSemibold,
    fontSize: tokens.fontSizeBase300,
  },
  popupAddress: {
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorNeutralForeground3,
  },
});

interface HotelsMapProps {
  hotels: Hotel[];
  /** Zoom in on the pins (e.g. after a search). Without it the map stays zoomed out on the whole United States. */
  zoomToHotels?: boolean;
  /** When set, each pin's popup shows a "Select" button (used by the hotel picker). */
  onSelectHotel?: (hotel: Hotel) => void;
  /** Map height in px (default 560). */
  height?: number;
}

// Geographic center of the contiguous US at a zoom that shows the whole country.
const US_CENTER: [number, number] = [39.8283, -98.5795];
const US_ZOOM = 4;

/** Map tiles come from Azure Maps; the key is fetched from the API (see maps.api.ts). */
export function HotelsMap({ hotels, zoomToHotels = false, onSelectHotel, height }: HotelsMapProps) {
  const styles = useStyles();
  const { data: mapsConfig } = useMapsConfig();
  const tileKey = mapsConfig?.subscriptionKey;
  const located = useMemo(() => hotels.filter((h) => h.latitude != null && h.longitude != null), [hotels]);

  if (located.length === 0) {
    return (
      <div className={styles.empty}>
        {zoomToHotels ? 'No hotels with a known location match this search.' : 'No hotels have a geocoded address yet. Saving a hotel geocodes its address.'}
      </div>
    );
  }

  const unlocated = hotels.length - located.length;
  // MapContainer only reads center/zoom/bounds on mount, so remount when the pins or the zoom mode change.
  const mapKey = `${zoomToHotels ? 'zoom' : 'us'}:${located.map((h) => h.id).join(',')}`;
  // Initially (no search) show the whole US; only after a search zoom in on the matching pins (a lone pin gets a street-level zoom).
  const bounds = zoomToHotels && located.length > 1
    ? L.latLngBounds(located.map((h) => [h.latitude!, h.longitude!] as [number, number]))
    : undefined;
  const center: [number, number] = zoomToHotels && located.length === 1 ? [located[0].latitude!, located[0].longitude!] : US_CENTER;
  const zoom = zoomToHotels && located.length === 1 ? 12 : US_ZOOM;

  return (
    <div>
      {unlocated > 0 && (
        <div className={styles.empty} style={{ height: 'auto', padding: '0 0 8px', justifyContent: 'flex-start' }}>
          {unlocated} hotel{unlocated === 1 ? '' : 's'} in the grid {unlocated === 1 ? 'has' : 'have'} no coordinates yet and {unlocated === 1 ? 'is' : 'are'} not shown. Save {unlocated === 1 ? 'it' : 'them'} to geocode the address.
        </div>
      )}
    <div className={styles.container} style={height ? { height } : undefined}>
      <MapContainer
        key={mapKey}
        center={center}
        zoom={zoom}
        bounds={bounds}
        boundsOptions={{ padding: [40, 40], maxZoom: 12 }}
        style={{ height: '100%', width: '100%' }}
      >
        {tileKey && (
          <TileLayer
            attribution="&copy; Microsoft, &copy; TomTom"
            url={`https://atlas.microsoft.com/map/tile?api-version=2024-04-01&tilesetId=microsoft.base.road&zoom={z}&x={x}&y={y}&tileSize=256&subscription-key=${encodeURIComponent(tileKey)}`}
          />
        )}
        {located.map((hotel) => (
          <Marker key={hotel.id} position={[hotel.latitude!, hotel.longitude!]}>
            <Popup>
              <div className={styles.popupTitle}>{hotel.name}</div>
              <div className={styles.popupAddress}>
                {formatAddress(hotel) || 'No address on file'}
              </div>
              {onSelectHotel && (
                <button type="button" style={{ marginTop: 6, cursor: 'pointer' }} onClick={() => onSelectHotel(hotel)}>
                  Select
                </button>
              )}
            </Popup>
          </Marker>
        ))}
      </MapContainer>
    </div>
    </div>
  );
}
