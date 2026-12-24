import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Button, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, DialogTrigger, MessageBar, MessageBarBody,
  Spinner, Table, TableBody, TableCell, TableHeader, TableHeaderCell, TableRow,
} from '@fluentui/react-components';
import { HistoryRegular } from '@fluentui/react-icons';
import { apiClient } from '../../api/client';
import type { AuditLogEntry } from '../../api/types';

export type HistoryRecordType = 'client' | 'hotel' | 'lodging-request';

/** A button that opens the field-by-field change history of one record. */
export function RecordHistoryButton({ type, id, title }: { type: HistoryRecordType; id: number; title: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button appearance="subtle" icon={<HistoryRegular />} onClick={() => setOpen(true)}>
        History
      </Button>
      {open && <HistoryDialog type={type} id={id} title={title} onClose={() => setOpen(false)} />}
    </>
  );
}

function HistoryDialog({ type, id, title, onClose }: { type: HistoryRecordType; id: number; title: string; onClose: () => void }) {
  const history = useQuery({
    queryKey: ['record-history', type, id],
    queryFn: async () => (await apiClient.get<AuditLogEntry[]>(`/record-history/${type}/${id}`)).data,
  });

  return (
    <Dialog open onOpenChange={(_, data) => !data.open && onClose()}>
      <DialogSurface style={{ maxWidth: 'min(960px, 96vw)' }}>
        <DialogBody>
          <DialogTitle>{title}</DialogTitle>
          <DialogContent>
            {history.isLoading && <Spinner label="Loading history..." />}
            {history.isError && (
              <MessageBar intent="error">
                <MessageBarBody>Couldn't load the history.</MessageBarBody>
              </MessageBar>
            )}
            {history.data && (
              <Table aria-label={title}>
                <TableHeader>
                  <TableRow>
                    {['Changed At', 'Changed By', 'Field', 'Old Value', 'New Value'].map((header) => (
                      <TableHeaderCell key={header}>{header}</TableHeaderCell>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {history.data.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={5}>No changes recorded yet.</TableCell>
                    </TableRow>
                  )}
                  {history.data.map((entry) => (
                    <TableRow key={entry.id}>
                      <TableCell>{new Date(entry.changedAtUtc).toLocaleString()}</TableCell>
                      <TableCell>{entry.changedBy}</TableCell>
                      <TableCell>{entry.fieldName || entry.changeType}</TableCell>
                      <TableCell style={{ wordBreak: 'break-word' }}>{entry.oldValue}</TableCell>
                      <TableCell style={{ wordBreak: 'break-word' }}>{entry.newValue}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </DialogContent>
          <DialogActions>
            <DialogTrigger disableButtonEnhancement>
              <Button appearance="secondary">Close</Button>
            </DialogTrigger>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
