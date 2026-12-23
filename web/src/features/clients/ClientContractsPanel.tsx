import { Link, Text, makeStyles, tokens } from '@fluentui/react-components';
import { Pill } from '../../components/Pills';
import { GoToButton } from '../../components/GoToButton';
import { CONTRACT_AVAILABILITY_LABELS, RESERVATION_TYPE_LABELS, formatContractVersion } from '../../api/labels';
import { useLookupCategory } from '../lookups/lookups.api';
import type { Contract, Hotel, LodgingRequest } from '../../api/types';
import { formatAddress } from '../../utils/address';

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', gap: '16px', minWidth: 0 },
  card: {
    display: 'flex',
    flexDirection: 'column',
    gap: '10px',
    padding: '12px 16px',
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusMedium,
    minWidth: 0,
  },
  cardHeader: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' },
  grid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px 24px' },
  label: { color: tokens.colorNeutralForeground3, fontWeight: tokens.fontWeightSemibold, display: 'block' },
  value: { overflowWrap: 'anywhere' },
  sectionLabel: { color: tokens.colorBrandForeground1, fontWeight: tokens.fontWeightSemibold },
});

export interface ClientStay {
  hotelId: number;
  hotel?: Hotel;
  contract?: Contract;
  requests: LodgingRequest[];
}

/**
 * The contract a hotel stay is on. In order of preference: the contract set on the Client's Lodging Request, a contract
 * that lists one of those requests (links can be made from the Contract side), then the hotel's own contract in the
 * Disaster Response — the Active, highest-version one.
 */
function findStayContract(stay: ClientStay, contracts: Contract[]): Contract | undefined {
  const requestContractId = [...stay.requests].reverse().find((r) => r.contractId)?.contractId;
  const direct = contracts.find((c) => c.id === requestContractId);
  if (direct) return direct;

  const requestIds = new Set(stay.requests.map((r) => r.id));
  const linked = contracts.filter((c) => c.hotelId === stay.hotelId && c.lodgingRequestIds?.some((id) => requestIds.has(id)));
  const candidates = linked.length > 0 ? linked : contracts.filter((c) => c.hotelId === stay.hotelId);
  return [...candidates].sort(
    (a, b) => Number(b.availability === 'Active') - Number(a.availability === 'Active') || b.version - a.version,
  )[0];
}

/**
 * Groups a Client's Lodging Requests into one stay per hotel, oldest first. When a RoomHotelMove has taken place the
 * client has more than one stay: the last is the current hotel and the earlier ones are previous hotels.
 */
export function buildClientStays(requests: LodgingRequest[], hotels: Hotel[] = [], contracts: Contract[] = []): ClientStay[] {
  const ordered = [...requests]
    .filter((r) => r.hotelId)
    .sort((a, b) => a.requestDate.localeCompare(b.requestDate) || a.id - b.id);
  const stays: ClientStay[] = [];
  for (const request of ordered) {
    let stay = stays.find((s) => s.hotelId === request.hotelId);
    if (!stay) {
      stay = { hotelId: request.hotelId!, requests: [] };
      stays.push(stay);
    } else if (stay !== stays[stays.length - 1]) {
      // Moved back to an earlier hotel: it becomes the most recent stay again.
      stays.splice(stays.indexOf(stay), 1);
      stays.push(stay);
    }
    stay.requests.push(request);
  }
  for (const stay of stays) {
    stay.hotel = hotels.find((h) => h.id === stay.hotelId);
    stay.contract = findStayContract(stay, contracts);
  }
  return stays;
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  const styles = useStyles();
  return (
    <div>
      <Text size={200} className={styles.label}>{label}</Text>
      <Text className={styles.value}>{children || '—'}</Text>
    </div>
  );
}

const hotelName = (stay: ClientStay) => stay.hotel?.name ?? stay.requests[0].hotelName ?? `Hotel ${stay.hotelId}`;

interface ClientHotelsPanelProps {
  stays: ClientStay[];
  onOpenHotel: (hotelId: number) => void;
}

/** The hotel(s) the Client is assigned to — current first, then any previous hotel(s) after a move. */
export function ClientHotelsPanel({ stays, onOpenHotel }: ClientHotelsPanelProps) {
  const styles = useStyles();

  if (stays.length === 0) return <Text>No hotel is assigned to this Client's Lodging Requests yet.</Text>;

  return (
    <div className={styles.root}>
      {stays.length > 1 && <Text className={styles.sectionLabel}>This Client has moved hotels.</Text>}
      {[...stays].reverse().map((stay, index) => {
        const { hotel } = stay;
        const isCurrent = index === 0;
        const address = formatAddress(hotel);
        return (
          <div key={stay.hotelId} className={styles.card} aria-label={isCurrent ? 'Current hotel' : 'Previous hotel'}>
            <div className={styles.cardHeader}>
              <GoToButton label={`Go to hotel ${hotelName(stay)}`} onClick={() => onOpenHotel(stay.hotelId)} />
              <Pill color={isCurrent ? 'success' : 'informative'}>{isCurrent ? 'Current Hotel' : 'Previous Hotel'}</Pill>
              <Text>{hotelName(stay)}</Text>
            </div>
            <div className={styles.grid}>
              <Detail label="Address">{address}</Detail>
              <Detail label="Contact">{hotel?.contactName}</Detail>
              <Detail label="Phone">{hotel?.contactPhone}</Detail>
              <Detail label="Email">{hotel?.contactEmail ? <Link href={`mailto:${hotel.contactEmail}`}>{hotel.contactEmail}</Link> : null}</Detail>
              <Detail label="Pets Allowed">{hotel ? (hotel.arePetsAllowed ? 'Yes' : 'No') : undefined}</Detail>
              <Detail label="Lodging Requests">{stay.requests.map((r) => r.requestId).join(', ')}</Detail>
            </div>
          </div>
        );
      })}
    </div>
  );
}

interface ClientContractsPanelProps {
  stays: ClientStay[];
  onOpenContract: (contractId: number) => void;
}

/** The contract(s) the Client's Lodging Requests are on — one per hotel stay, current first. */
export function ClientContractsPanel({ stays, onOpenContract }: ClientContractsPanelProps) {
  const reservation = useLookupCategory('ReservationType', RESERVATION_TYPE_LABELS);
  const styles = useStyles();

  if (stays.length === 0) return <Text>No contract is associated with this Client's Lodging Requests yet.</Text>;

  return (
    <div className={styles.root}>
      {[...stays].reverse().map((stay, index) => {
        const { contract } = stay;
        return (
          <div key={stay.hotelId} className={styles.card} aria-label={`Contract for ${hotelName(stay)}`}>
            <div className={styles.cardHeader}>
              {contract && (
                <GoToButton
                  label={`Go to contract ${formatContractVersion(contract.contractId, contract.version)}`}
                  onClick={() => onOpenContract(contract.id)}
                />
              )}
              <Pill color={index === 0 ? 'success' : 'informative'}>{index === 0 ? 'Current' : 'Previous'}</Pill>
              <Text>{hotelName(stay)}</Text>
            </div>
            {contract ? (
              <div className={styles.grid}>
                <Detail label="Contract">{formatContractVersion(contract.contractId, contract.version)}</Detail>
                <Detail label="Availability">{CONTRACT_AVAILABILITY_LABELS[contract.availability]}</Detail>
                <Detail label="Reservation Type">{reservation.labelFor(contract.reservationType)}</Detail>
                <Detail label="Dates">{`${contract.startDate} – ${contract.endDate}`}</Detail>
              </div>
            ) : (
              <Text>No contract is linked to this hotel stay.</Text>
            )}
          </div>
        );
      })}
    </div>
  );
}
