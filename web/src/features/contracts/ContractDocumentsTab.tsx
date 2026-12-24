import { useRef, useState } from 'react';
import {
  Button,
  Checkbox,
  Field,
  Select,
  Link,
  MessageBar,
  MessageBarBody,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
  Tooltip,
  tokens,
} from '@fluentui/react-components';
import { ArrowUploadRegular, DeleteRegular } from '@fluentui/react-icons';
import { useAuth } from '../../auth/AuthContext';
import type { ContractDocument } from '../../api/types';
import { useDownloadContractDocument } from './contracts.api';
import { useTabStyles } from './contractTabStyles';

/** A file queued on the form; it is only uploaded when the contract is saved. */
export interface PendingUpload {
  key: string;
  file: File;
  adminOnly: boolean;
  category?: string;
}

const DOCUMENT_CATEGORIES = ['Contract', 'Amendment', 'Folio', 'Invoice', 'Receipt', 'Reservation report', 'Other'];

interface ContractDocumentsTabProps {
  contractId: number;
  documents: ContractDocument[] | undefined;
  pendingUploads: PendingUpload[];
  removedDocumentIds: Set<number>;
  onAddUpload: (upload: PendingUpload) => void;
  onRemovePending: (key: string) => void;
  onRemoveExisting: (documentId: number) => void;
  /** Saved documents whose visibility will change on Save. */
  visibility?: Map<number, boolean>;
  onSetAdminOnly?: (documentId: number, adminOnly: boolean) => void;
}

/** The Documents tab: saved documents plus the ones queued for upload and the ones queued for removal. Nothing is written until Save. */
export function ContractDocumentsTab({ contractId, documents, pendingUploads, removedDocumentIds, onAddUpload, onRemovePending, onRemoveExisting, visibility = new Map(), onSetAdminOnly }: ContractDocumentsTabProps) {
  const tab = useTabStyles();
  const { isAdmin } = useAuth();
  const downloadDocument = useDownloadContractDocument();
  const [uploadAdminOnly, setUploadAdminOnly] = useState(false);
  const [category, setCategory] = useState(DOCUMENT_CATEGORIES[0]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  return (
        <div className={tab.tabPanel}>
          <span className={tab.sectionLabel}>Documents — PDF, DOC, DOCX, XLSX, or PNG, up to 20 MB.</span>
          {downloadDocument.isError && (
            <MessageBar intent="error">
              <MessageBarBody>Couldn't download that document.</MessageBarBody>
            </MessageBar>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.doc,.docx,.xlsx,.png"
            style={{ display: 'none' }}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onAddUpload({ key: `${Date.now()}-${file.name}`, file, adminOnly: isAdmin && uploadAdminOnly, category });
              e.target.value = '';
            }}
          />
          <Field label="Category for new files" style={{ width: 220 }}>
            <Select value={category} onChange={(_, d) => setCategory(d.value)}>
              {DOCUMENT_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </Select>
          </Field>
          <Button
            appearance="secondary"
            icon={<ArrowUploadRegular />}
            onClick={() => fileInputRef.current?.click()}
            style={{ alignSelf: 'flex-start' }}
          >
            Upload Document
          </Button>
          {isAdmin && <Checkbox label="Admin only (only Admins can see this document)" checked={uploadAdminOnly} onChange={(_, d) => setUploadAdminOnly(!!d.checked)} />}
          <Table>
            <TableHeader>
              <TableRow>
                <TableHeaderCell>File Name</TableHeaderCell>
                <TableHeaderCell style={{ width: 150 }}>Category</TableHeaderCell>
                <TableHeaderCell style={{ width: 100 }}>Size</TableHeaderCell>
                <TableHeaderCell style={{ width: 140 }}>Uploaded</TableHeaderCell>
                <TableHeaderCell style={{ width: 220 }} />
              </TableRow>
            </TableHeader>
            <TableBody>
              {(documents ?? []).filter((d) => !removedDocumentIds.has(d.id)).length === 0 && pendingUploads.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5}>No documents uploaded yet.</TableCell>
                </TableRow>
              )}
              {pendingUploads.map((u) => (
                <TableRow key={u.key} style={u.adminOnly ? { backgroundColor: tokens.colorPaletteYellowBackground1 } : undefined}>
                  <TableCell>
                    {u.file.name}
                    <em style={{ marginLeft: 8 }}>Pending — saved when you click Save</em>
                    {u.adminOnly && <strong style={{ marginLeft: 8, color: tokens.colorPaletteRedForeground1 }}>Admin only</strong>}
                  </TableCell>
                  <TableCell>{u.category}</TableCell>
                  <TableCell>{(u.file.size / 1024).toFixed(0)} KB</TableCell>
                  <TableCell>—</TableCell>
                  <TableCell>
                    <Tooltip content={`Remove ${u.file.name}`} relationship="label">
                      <Button appearance="subtle" icon={<DeleteRegular />} onClick={() => onRemovePending(u.key)} />
                    </Tooltip>
                  </TableCell>
                </TableRow>
              ))}
              {(documents ?? []).filter((d) => !removedDocumentIds.has(d.id)).map((saved) => ({ ...saved, adminOnly: visibility.get(saved.id) ?? saved.adminOnly })).map((d) => (
                <TableRow key={d.id} style={d.adminOnly ? { backgroundColor: tokens.colorPaletteYellowBackground1 } : undefined}>
                  <TableCell>
                    <Link as="button" onClick={() => downloadDocument.mutate({ contractId, documentId: d.id, fileName: d.fileName })}>
                      {d.fileName}
                    </Link>
                    {d.adminOnly && <strong style={{ marginLeft: 8, color: tokens.colorPaletteRedForeground1 }}>Admin only</strong>}
                  </TableCell>
                  <TableCell>{d.category}</TableCell>
                  <TableCell>{(d.sizeBytes / 1024).toFixed(0)} KB</TableCell>
                  <TableCell>{d.createdAtUtc.slice(0, 10)}</TableCell>
                  <TableCell>
                    {isAdmin && onSetAdminOnly && (
                      <Button appearance="subtle" size="small" onClick={() => onSetAdminOnly(d.id, !d.adminOnly)}>
                        {d.adminOnly ? 'Make visible to all' : 'Make admin only'}
                      </Button>
                    )}
                    <Tooltip content={`Delete ${d.fileName}`} relationship="label">
                      <Button
                        appearance="subtle"
                        icon={<DeleteRegular />}
                        onClick={() => onRemoveExisting(d.id)}
                      />
                    </Tooltip>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
  );
}
