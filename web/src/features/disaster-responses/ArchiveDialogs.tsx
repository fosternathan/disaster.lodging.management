import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Button, Checkbox, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, Field, Input, MessageBar, MessageBarBody, Select,
} from '@fluentui/react-components';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import { apiClient } from '../../api/client';
import { getErrorMessage } from '../../api/errors';
import { formatDisasterResponse } from '../../api/labels';
import type { DisasterResponse } from '../../api/types';

interface ArchiveCounts {
  clients: number;
  lodgingRequests: number;
  contracts: number;
  hotels: number;
}

interface ImportResult {
  droNumber: string;
  imported: ArchiveCounts;
  hotelsCreated: number;
  skippedDocuments: number;
}

const summary = (c: ArchiveCounts) => `${c.lodgingRequests} lodging requests, ${c.clients} clients, ${c.contracts} contracts, ${c.hotels} hotels`;

function saveFile(content: Blob, fileName: string) {
  const url = URL.createObjectURL(content);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}

const form = (entries: Record<string, string | Blob>, file: Blob, fileName: string) => {
  const data = new FormData();
  data.append('file', file, fileName);
  for (const [key, value] of Object.entries(entries)) data.append(key, value);
  return data;
};
const multipart = { headers: { 'Content-Type': 'multipart/form-data' } };

/** Downloads a Disaster Response as an archive file and, when asked, then deletes it from the system. */
export function ArchiveDisasterResponseDialog({ disasterResponse, onClose }: { disasterResponse: DisasterResponse; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [alsoDelete, setAlsoDelete] = useState(false);
  const [confirmation, setConfirmation] = useState('');
  const archive = useMutation({
    mutationFn: async (deleteAfter: boolean) => {
      const response = await apiClient.get<Blob>(`/disaster-responses/${disasterResponse.id}/archive`, { responseType: 'blob' });
      const fileName = /filename="?([^";]+)/.exec(String(response.headers?.['content-disposition'] ?? ''))?.[1] ?? `DR-${disasterResponse.droNumber}.json`;
      saveFile(response.data, fileName);
      if (!deleteAfter) return `Saved ${fileName}.`;
      const { data } = await apiClient.post<ArchiveCounts>(
        `/disaster-responses/${disasterResponse.id}/archive-delete`,
        form({ confirmDroNumber: confirmation.trim() }, response.data, fileName),
        multipart,
      );
      return `Saved ${fileName}, then deleted ${summary(data)}.`;
    },
    // A delete removes rows from every screen.
    onSuccess: (_, deleteAfter) => (deleteAfter ? queryClient.invalidateQueries() : undefined),
  });
  const confirmed = !alsoDelete || confirmation.trim() === disasterResponse.droNumber;

  return (
    <Dialog open onOpenChange={(_, data) => !data.open && onClose()}>
      <DialogSurface style={{ maxWidth: 'min(520px, 95vw)' }}>
        <DialogBody>
          <ThemedDialogTitle>Archive disaster response</ThemedDialogTitle>
          <DialogContent style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {archive.isError && (
              <MessageBar intent="error">
                <MessageBarBody>The archive was not completed. {getErrorMessage(archive.error)}</MessageBarBody>
              </MessageBar>
            )}
            {archive.isSuccess ? (
              <MessageBar intent="success">
                <MessageBarBody>{archive.data}</MessageBarBody>
              </MessageBar>
            ) : (
              <>
                <span>
                  Downloads <strong>{formatDisasterResponse(disasterResponse)}</strong> with its clients, lodging requests and contracts as a file
                  that can be imported again. The file holds personal details, so keep it somewhere secure.
                </span>
                <Checkbox
                  label="Also delete this disaster response from the system after archiving"
                  checked={alsoDelete}
                  onChange={(_, d) => setAlsoDelete(!!d.checked)}
                />
                {alsoDelete && (
                  <Field label={`Type ${disasterResponse.droNumber} to confirm the delete`} hint="Hotels are kept. The delete can only be undone by importing the file.">
                    <Input value={confirmation} onChange={(_, d) => setConfirmation(d.value)} />
                  </Field>
                )}
              </>
            )}
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={onClose}>{archive.isSuccess ? 'Close' : 'Cancel'}</Button>
            {!archive.isSuccess && (
              <Button appearance="primary" disabled={!confirmed || archive.isPending} onClick={() => archive.mutate(alsoDelete)}>
                {archive.isPending ? 'Working...' : alsoDelete ? 'Archive and delete' : 'Archive'}
              </Button>
            )}
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

/** Imports an archive file into the Disaster Response it came from, or into another one. */
export function ImportDisasterResponseDialog({ disasterResponses, onClose }: { disasterResponses: DisasterResponse[]; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [different, setDifferent] = useState(false);
  const [targetId, setTargetId] = useState('');
  const run = useMutation({
    mutationFn: async () => {
      const entries: Record<string, string> = different ? { targetDisasterResponseId: targetId } : {};
      return (await apiClient.post<ImportResult>('/disaster-responses/import', form(entries, file!, file!.name), multipart)).data;
    },
    onSuccess: () => queryClient.invalidateQueries(),
  });
  const ready = !!file && (!different || !!targetId);

  return (
    <Dialog open onOpenChange={(_, data) => !data.open && onClose()}>
      <DialogSurface style={{ maxWidth: 'min(520px, 95vw)' }}>
        <DialogBody>
          <ThemedDialogTitle>Import disaster response from archive</ThemedDialogTitle>
          <DialogContent style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {run.isError && (
              <MessageBar intent="error">
                <MessageBarBody>{getErrorMessage(run.error)}</MessageBarBody>
              </MessageBar>
            )}
            {run.isSuccess ? (
              <MessageBar intent="success">
                <MessageBarBody>
                  Imported {summary(run.data.imported)} into {run.data.droNumber}. {run.data.hotelsCreated} hotels were new.
                  {run.data.skippedDocuments > 0 && ` ${run.data.skippedDocuments} documents have no stored file here and were left out.`}
                </MessageBarBody>
              </MessageBar>
            ) : (
              <>
                <Field label="Archive file">
                  <input type="file" accept=".json,application/json" aria-label="Archive file" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
                </Field>
                <span>By default it goes back to the disaster response it came from, which is created if it no longer exists.</span>
                <Checkbox label="Import into a different disaster response" checked={different} onChange={(_, d) => setDifferent(!!d.checked)} />
                {different && (
                  <Field label="Target disaster response" hint="Request IDs are renumbered to this DR number.">
                    <Select value={targetId} onChange={(_, d) => setTargetId(d.value)}>
                      <option value="">Choose one</option>
                      {disasterResponses.map((dr) => (
                        <option key={dr.id} value={dr.id}>{formatDisasterResponse(dr)}</option>
                      ))}
                    </Select>
                  </Field>
                )}
              </>
            )}
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={onClose}>{run.isSuccess ? 'Close' : 'Cancel'}</Button>
            {!run.isSuccess && (
              <Button appearance="primary" disabled={!ready || run.isPending} onClick={() => run.mutate()}>
                {run.isPending ? 'Importing...' : 'Import'}
              </Button>
            )}
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
