import { useNavigate } from 'react-router-dom';
import { Body1, Caption1, Card, MessageBar, MessageBarBody, Spinner, Subtitle2, makeStyles, tokens } from '@fluentui/react-components';
import { DataBarVerticalRegular } from '@fluentui/react-icons';
import { PageHeader } from '../../components/PageHeader';
import { useReports } from './reports.api';
import { getReportIcon } from './reportIcons';

const useStyles = makeStyles({
  grid: { display: 'flex', flexWrap: 'wrap', gap: '16px' },
  card: { flex: '1 1 240px', maxWidth: '360px', minWidth: '220px', padding: '18px', display: 'flex', flexDirection: 'column', gap: '10px', cursor: 'pointer' },
  badge: {
    width: '40px',
    height: '40px',
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorBrandBackground2,
    color: tokens.colorBrandForeground1,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '22px',
  },
});

/** Every report (whether or not it's in the menu or on Home); click one to open it. */
export function ReportsListPage() {
  const styles = useStyles();
  const navigate = useNavigate();
  const { data, isLoading, isError } = useReports();

  return (
    <div>
      <PageHeader title="Reports" icon={<DataBarVerticalRegular />} />
      {isLoading && <Spinner label="Loading reports..." />}
      {isError && (
        <MessageBar intent="error">
          <MessageBarBody>Couldn't load reports. Is the API running?</MessageBarBody>
        </MessageBar>
      )}
      {data && data.length === 0 && <Body1>No reports have been added yet.</Body1>}
      <div className={styles.grid}>
        {data?.map((report) => {
          const Icon = getReportIcon(report.icon);
          return (
          <Card key={report.id} className={styles.card} onClick={() => navigate(`/reports/${report.id}`, { state: { fromLabel: 'Reports' } })}>
            <div className={styles.badge}>
              <Icon />
            </div>
            <Subtitle2>{report.displayName}</Subtitle2>
            <Caption1>Open report</Caption1>
          </Card>
          );
        })}
      </div>
    </div>
  );
}
