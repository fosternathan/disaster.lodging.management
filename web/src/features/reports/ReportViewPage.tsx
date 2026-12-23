import { useParams } from 'react-router-dom';
import { MessageBar, MessageBarBody, Spinner, makeStyles, tokens } from '@fluentui/react-components';
import { PageHeader } from '../../components/PageHeader';
import { useReports } from './reports.api';
import { ReportIcon } from './ReportIcon';
import { getBuiltInReport } from './builtInReports';

const useStyles = makeStyles({
  frame: {
    width: '100%',
    // Keeps a typical Power BI 16:9-ish shape while scaling with the page width.
    aspectRatio: '1140 / 541.25',
    minHeight: '400px',
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusMedium,
  },
});

/**
 * One report. A report set up with a built-in screen opens that screen (which may link on to its Power BI embed);
 * any other report is its Power BI embed, full width. Power BI reports using autoAuth may ask the viewer to sign in.
 */
export function ReportViewPage({ powerBiOnly = false }: { powerBiOnly?: boolean }) {
  const styles = useStyles();
  const { id } = useParams();
  const { data, isLoading, isError } = useReports();
  const report = data?.find((r) => String(r.id) === id);

  if (isLoading) return <Spinner label="Loading report..." />;
  if (isError || (data && !report)) {
    return (
      <MessageBar intent="warning">
        <MessageBarBody>{isError ? "Couldn't load the report. Is the API running?" : 'That report no longer exists.'}</MessageBarBody>
      </MessageBar>
    );
  }
  if (!report) return null;

  const builtIn = getBuiltInReport(report.builtInReport);
  if (builtIn && !powerBiOnly) return <builtIn.View report={report} />;

  if (!report.embedUrl) {
    return (
      <div>
        <PageHeader title={report.displayName} icon={<ReportIcon name={report.icon} />} />
        <MessageBar intent="info">
          <MessageBarBody>This report has no Power BI embed.</MessageBarBody>
        </MessageBar>
      </div>
    );
  }
  return (
    <div>
      <PageHeader title={report.displayName} breadcrumbLabel={builtIn ? 'Power BI' : undefined} icon={<ReportIcon name={report.icon} />} />
      <iframe className={styles.frame} title={report.displayName} src={report.embedUrl} allowFullScreen />
    </div>
  );
}
