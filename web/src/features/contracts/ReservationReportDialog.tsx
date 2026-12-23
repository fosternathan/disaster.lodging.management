import { useEffect, useState } from 'react';
import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  MessageBar,
  MessageBarBody,
  Spinner,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
  makeStyles,
  tokens,
} from '@fluentui/react-components';
import { ArrowDownloadRegular, AttachRegular, MailRegular } from '@fluentui/react-icons';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import { getErrorMessage } from '../../api/errors';
import { formatContractVersion } from '../../api/labels';
import type { ReservationReport } from '../../api/types';
import { useEmailReservationReport, useReservationReport, useUploadContractDocument } from './contracts.api';
import { REPORT_COLUMNS, buildReservationReportPdf, formatReportDate, reportDrLabel, reportFileName, reportRunDate } from './reservationReport';

const useStyles = makeStyles({
  surface: { maxWidth: 'min(1100px, 96vw)', width: 'min(1100px, 96vw)' },
  content: { display: 'flex', flexDirection: 'column', gap: '12px', width: '100%' },
  // Brand colors follow the active theme (blue in Test, teal in Production).
  banner: {
    backgroundColor: tokens.colorBrandBackground,
    color: tokens.colorNeutralForegroundOnBrand,
    padding: '10px 16px',
    borderRadius: tokens.borderRadiusMedium,
    fontSize: tokens.fontSizeBase500,
    fontWeight: tokens.fontWeightBold,
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'baseline',
  },
  runDate: { fontSize: tokens.fontSizeBase300, fontWeight: tokens.fontWeightRegular },
  sectionBand: {
    backgroundColor: tokens.colorNeutralForeground1,
    color: tokens.colorNeutralBackground1,
    padding: '4px 16px',
    fontWeight: tokens.fontWeightSemibold,
  },
  info: { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', columnGap: '32px', rowGap: '6px', padding: '4px 16px' },
  infoItem: { display: 'flex', gap: '12px', minWidth: 0 },
  infoLabel: { fontWeight: tokens.fontWeightSemibold, width: '110px', flexShrink: 0 },
  scroll: { overflowX: 'auto' },
  totalRow: { fontWeight: tokens.fontWeightBold },
  cellPre: { whiteSpace: 'pre-line' },
});

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The Contract's database id. */
  contractPk: number;
  /** Email and Attach change data, so view-only users get just Show/Download. */
  canEdit: boolean;
}

export function ReservationReportDialog({ open, onOpenChange, contractPk, canEdit }: Props) {
  const styles = useStyles();
  const { data: report, isLoading, isError, error } = useReservationReport(contractPk, open);
  const emailReport = useEmailReservationReport();
  const uploadDocument = useUploadContractDocument();
  const [notice, setNotice] = useState<string | null>(null);
  const runDate = reportRunDate();

  useEffect(() => {
    if (open) {
      setNotice(null);
      emailReport.reset();
      uploadDocument.reset();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const makeFile = async (r: ReservationReport) => {
    const name = reportFileName(r);
    return new File([(await buildReservationReportPdf(r, runDate)).output('blob')], name, { type: 'application/pdf' });
  };

  const download = async (r: ReservationReport) => {
    const file = await makeFile(r);
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.download = file.name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setNotice(`Report downloaded with file name ${file.name}`);
  };

  const email = async (r: ReservationReport) => {
    setNotice(null);
    emailReport.mutate({ contractPk, file: await makeFile(r) }, { onSuccess: () => setNotice('Email report successfully sent') });
  };

  const attach = async (r: ReservationReport) => {
    setNotice(null);
    const file = await makeFile(r);
    uploadDocument.mutate({ contractId: contractPk, file }, { onSuccess: () => setNotice(`Report attached to contract with file name ${file.name}`) });
  };

  const busy = emailReport.isPending || uploadDocument.isPending;
  const actionError = emailReport.isError ? getErrorMessage(emailReport.error) : uploadDocument.isError ? getErrorMessage(uploadDocument.error) : null;

  return (
    <Dialog open={open} onOpenChange={(_, data) => onOpenChange(data.open)}>
      <DialogSurface className={styles.surface}>
        <DialogBody>
          <ThemedDialogTitle>
            Reservation Report{report ? ` — Contract ${formatContractVersion(report.contractId, report.version)}` : ''}
          </ThemedDialogTitle>
          <DialogContent className={styles.content}>
            {isLoading && <Spinner label="Loading report..." />}
            {isError && (
              <MessageBar intent="error">
                <MessageBarBody>{getErrorMessage(error)}</MessageBarBody>
              </MessageBar>
            )}
            {notice && (
              <MessageBar intent="success">
                <MessageBarBody>{notice}</MessageBarBody>
              </MessageBar>
            )}
            {actionError && (
              <MessageBar intent="error">
                <MessageBarBody>{actionError}</MessageBarBody>
              </MessageBar>
            )}

            {report && (
              <>
                <div className={styles.banner}>
                  <span>Reservation Report</span>
                  <span className={styles.runDate}>Run Date: {runDate}</span>
                </div>
                <div className={styles.sectionBand}>Report Details</div>
                <div className={styles.info}>
                  <div className={styles.infoItem}><span className={styles.infoLabel}>DR #</span><span>{reportDrLabel(report)}</span></div>
                  <div className={styles.infoItem}><span className={styles.infoLabel}>Contract Id</span><span>{report.contractId}</span></div>
                  <div className={styles.infoItem}><span className={styles.infoLabel}>Arrival Date</span><span>{formatReportDate(report.startDate)}</span></div>
                  <div className={styles.infoItem}><span className={styles.infoLabel}>Contract Version</span><span>{report.version}</span></div>
                  <div className={styles.infoItem}><span className={styles.infoLabel}>Nbr. Nights</span><span>{report.nights}</span></div>
                  <div className={styles.infoItem}><span className={styles.infoLabel}>Request(s)</span><span>{report.requestIds.join(', ') || '—'}</span></div>
                </div>
                <div className={styles.scroll}>
                  <Table size="small" aria-label="Reservation report">
                    <TableHeader>
                      <TableRow>
                        {REPORT_COLUMNS.map((c) => (
                          <TableHeaderCell key={c.header} style={{ textAlign: c.align }}>{c.header}</TableHeaderCell>
                        ))}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {report.hotels.map((h) => (
                        <TableRow key={h.hotelId}>
                          {REPORT_COLUMNS.map((c) => (
                            <TableCell key={c.header} className={styles.cellPre} style={{ textAlign: c.align }}>{c.cell(h)}</TableCell>
                          ))}
                        </TableRow>
                      ))}
                      <TableRow className={styles.totalRow}>
                        {REPORT_COLUMNS.map((c) => (
                          <TableCell key={c.header} style={{ textAlign: c.align }}>{c.total ? c.total(report.totals) : ''}</TableCell>
                        ))}
                      </TableRow>
                    </TableBody>
                  </Table>
                </div>
              </>
            )}
          </DialogContent>
          <DialogActions>
            {canEdit && (
              <Button appearance="secondary" icon={<MailRegular />} disabled={!report || busy} onClick={() => report && email(report)}>
                Email
              </Button>
            )}
            <Button appearance="primary" icon={<ArrowDownloadRegular />} disabled={!report || busy} onClick={() => report && download(report)}>
              Download
            </Button>
            {canEdit && (
              <Button appearance="secondary" icon={<AttachRegular />} disabled={!report || busy} onClick={() => report && attach(report)}>
                Attach to Contract
              </Button>
            )}
            <Button appearance="secondary" onClick={() => onOpenChange(false)}>Close</Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
