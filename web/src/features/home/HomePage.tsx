import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Body1Strong, Caption1, Card, makeStyles, tokens } from '@fluentui/react-components';
import {
  ClipboardTaskFilled,
  DocumentCheckmarkFilled,
  DocumentProhibitedFilled,
  HomeColor,
  PeopleFilled,
  PeopleTeamFilled,
  PersonProhibitedFilled,
  ServiceBellFilled,
  VehicleTruckFilled,
} from '@fluentui/react-icons';
import { PageHeader } from '../../components/PageHeader';
import { useHomeFigures } from './home.api';
import { useReports } from '../reports/reports.api';
import { getReportIcon } from '../reports/reportIcons';
import { WelcomeMessage } from '../welcome/WelcomeMessage';

// Pastel-badge + saturated-icon pairs, in the same spirit as the legacy
// Home screen's cmpKPI cards (IconBg/IconColor per tile).
const SWATCH = {
  blue: { bg: '#2196F326', icon: '#2196F3' },
  green: { bg: '#4CAF5026', icon: '#4CAF50' },
  amber: { bg: '#FF980026', icon: '#FF9800' },
  indigo: { bg: '#7986CB26', icon: '#7986CB' },
  purple: { bg: '#BA68C826', icon: '#BA68C8' },
  gold: { bg: '#FFB30026', icon: '#FFB300' },
} as const;

const useStyles = makeStyles({
  kpiRow: {
    display: 'grid',
    gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
    gap: '16px',
    marginBottom: '28px',
  },
  kpiCard: {
    padding: '18px',
    display: 'flex',
    flexDirection: 'column',
    gap: '14px',
    cursor: 'pointer',
    boxShadow: tokens.shadow4,
    borderTop: `3px solid ${tokens.colorBrandStroke1}`,
    transitionProperty: 'transform, box-shadow',
    transitionDuration: '0.15s',
    transitionTimingFunction: 'ease',
    animationName: {
      from: { opacity: 0, transform: 'scale(0.94) translateY(6px)' },
      to: { opacity: 1, transform: 'scale(1) translateY(0)' },
    },
    animationDuration: '0.25s',
    animationTimingFunction: 'ease-out',
    animationFillMode: 'backwards',
    ':hover': {
      transform: 'translateY(-3px)',
      boxShadow: tokens.shadow16,
    },
  },
  badge: {
    width: '44px',
    height: '44px',
    borderRadius: tokens.borderRadiusLarge,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  kpiValue: {
    fontSize: '32px',
    lineHeight: '36px',
    fontWeight: tokens.fontWeightSemibold,
    color: tokens.colorNeutralForeground1,
  },
  reportCard: {
    flex: '1 1 170px',
    minWidth: '170px',
    padding: '18px',
    display: 'flex',
    flexDirection: 'column',
    gap: '14px',
    cursor: 'pointer',
  },
  sectionTitle: {
    marginBottom: '12px',
    display: 'block',
  },
});

export function HomePage() {
  const styles = useStyles();
  const navigate = useNavigate();

  const { data: figures } = useHomeFigures();
  const { data: reportData } = useReports();

  const kpis = useMemo(
    () => [
      {
        label: 'Active Disaster Operations',
        value: figures?.activeDisasterOperations,
        icon: <VehicleTruckFilled fontSize={22} />,
        swatch: SWATCH.blue,
        to: '/disaster-responses',
      },
      {
        label: 'Active Contracts',
        value: figures?.activeContracts,
        icon: <DocumentCheckmarkFilled fontSize={22} />,
        swatch: SWATCH.green,
        to: '/contracts',
        state: { availability: 'Active' },
      },
      {
        label: 'Inactive Contracts',
        value: figures?.inactiveContracts,
        icon: <DocumentProhibitedFilled fontSize={22} />,
        swatch: SWATCH.amber,
        to: '/contracts',
        state: { availability: 'Inactive' },
      },
      {
        label: 'Current Active Staff Rooms',
        value: figures?.activeStaffRooms,
        icon: <PeopleTeamFilled fontSize={22} />,
        swatch: SWATCH.green,
        to: '/contracts',
        state: { availability: 'Active' },
      },
      {
        label: 'Current Inactive Staff Rooms',
        value: figures?.inactiveStaffRooms,
        icon: <PersonProhibitedFilled fontSize={22} />,
        swatch: SWATCH.amber,
        to: '/contracts',
        state: { availability: 'Inactive' },
      },
      {
        label: 'New Lodging Requests',
        value: figures?.newLodgingRequests,
        icon: <ClipboardTaskFilled fontSize={22} />,
        swatch: SWATCH.indigo,
        to: '/lodging-requests',
      },
      {
        // Matches legacy's "Housed Clients": checked in, not yet checked out.
        label: 'Housed Clients',
        value: figures?.housedClients,
        icon: <PeopleFilled fontSize={22} />,
        swatch: SWATCH.purple,
        to: '/clients',
      },
      {
        label: 'Hotels',
        value: figures?.hotels,
        icon: <ServiceBellFilled fontSize={22} />,
        swatch: SWATCH.gold,
        to: '/hotels',
      },
    ],
    [figures],
  );

  // Admin-managed reports flagged for Home, in their display order; tile colors cycle through the swatches.
  const swatches = Object.values(SWATCH);
  const reports = (reportData ?? [])
    .filter((r) => r.showOnHome)
    .map((r, i) => ({ id: r.id, label: r.displayName, Icon: getReportIcon(r.icon), swatch: swatches[i % swatches.length] }));

  return (
    <div>
      <PageHeader title="Home" icon={<HomeColor />} />
      <WelcomeMessage />

      <div className={styles.kpiRow}>
        {kpis.map((kpi, i) => (
          <Card
            key={kpi.label}
            className={styles.kpiCard}
            style={{ animationDelay: `${i * 40}ms` }}
            onClick={() => navigate(kpi.to, { state: { ...kpi.state, fromLabel: 'Home' } })}
          >
            <div className={styles.badge} style={{ backgroundColor: kpi.swatch.bg, color: kpi.swatch.icon }}>
              {kpi.icon}
            </div>
            <div className={styles.kpiValue}>{kpi.value ?? '—'}</div>
            <Caption1>{kpi.label}</Caption1>
          </Card>
        ))}
      </div>

      {reports.length > 0 && (
        <>
          <Body1Strong as="h2" className={styles.sectionTitle}>
            Reports
          </Body1Strong>
          <div className={styles.kpiRow}>
            {reports.map((report) => (
              <Card
                key={report.id}
                className={styles.reportCard}
                onClick={() => navigate(`/reports/${report.id}`, { state: { fromLabel: 'Home' } })}
              >
                <div className={styles.badge} style={{ backgroundColor: report.swatch.bg, color: report.swatch.icon }}>
                  <report.Icon fontSize={22} />
                </div>
                <Caption1>{report.label}</Caption1>
              </Card>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
