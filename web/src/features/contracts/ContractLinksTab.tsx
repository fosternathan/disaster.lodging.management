import { useState } from 'react';
import {
  Button,
  Checkbox,
  Field,
  Input,
  Link,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
  Tooltip,
  tokens,
} from '@fluentui/react-components';
import { DeleteRegular } from '@fluentui/react-icons';
import { useAuth } from '../../auth/AuthContext';
import type { ContractLink } from '../../api/types';
import { useTabStyles } from './contractTabStyles';

/** A link queued on the form; it is only written when the contract is saved. */
export interface PendingLink {
  key: string;
  name: string;
  url: string;
  adminOnly: boolean;
}

interface ContractLinksTabProps {
  links: ContractLink[] | undefined;
  pendingLinks: PendingLink[];
  removedLinkIds: Set<number>;
  onAdd: (link: PendingLink) => void;
  onRemovePending: (key: string) => void;
  onRemoveExisting: (linkId: number) => void;
  /** Saved links whose visibility will change on Save. */
  visibility?: Map<number, boolean>;
  onSetAdminOnly?: (linkId: number, adminOnly: boolean) => void;
}

/** The Links tab: saved links plus the ones queued to add or remove, and the form for a new one. Nothing is written until Save. */
export function ContractLinksTab({ links, pendingLinks, removedLinkIds, onAdd, onRemovePending, onRemoveExisting, visibility = new Map(), onSetAdminOnly }: ContractLinksTabProps) {
  const tab = useTabStyles();
  const { isAdmin } = useAuth();
  const [newLinkName, setNewLinkName] = useState('');
  const [newLinkUrl, setNewLinkUrl] = useState('');
  const [newLinkAdminOnly, setNewLinkAdminOnly] = useState(false);

  return (
        <div className={tab.tabPanel}>
          <span className={tab.sectionLabel}>Links</span>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHeaderCell>Name</TableHeaderCell>
                <TableHeaderCell>URL</TableHeaderCell>
                <TableHeaderCell style={{ width: 220 }} />
              </TableRow>
            </TableHeader>
            <TableBody>
              {(links ?? []).filter((l) => !removedLinkIds.has(l.id)).length === 0 && pendingLinks.length === 0 && (
                <TableRow>
                  <TableCell colSpan={3}>No links added yet.</TableCell>
                </TableRow>
              )}
              {pendingLinks.map((l) => (
                <TableRow key={l.key} style={l.adminOnly ? { backgroundColor: tokens.colorPaletteYellowBackground1 } : undefined}>
                  <TableCell>
                    {l.name}
                    <em style={{ marginLeft: 8 }}>Pending — saved when you click Save</em>
                    {l.adminOnly && <strong style={{ marginLeft: 8, color: tokens.colorPaletteRedForeground1 }}>Admin only</strong>}
                  </TableCell>
                  <TableCell>{l.url}</TableCell>
                  <TableCell>
                    <Tooltip content={`Remove ${l.name}`} relationship="label">
                      <Button appearance="subtle" icon={<DeleteRegular />} onClick={() => onRemovePending(l.key)} />
                    </Tooltip>
                  </TableCell>
                </TableRow>
              ))}
              {(links ?? []).filter((l) => !removedLinkIds.has(l.id)).map((saved) => ({ ...saved, adminOnly: visibility.get(saved.id) ?? saved.adminOnly })).map((l) => (
                <TableRow key={l.id} style={l.adminOnly ? { backgroundColor: tokens.colorPaletteYellowBackground1 } : undefined}>
                  <TableCell>{l.name}{l.adminOnly && <strong style={{ marginLeft: 8, color: tokens.colorPaletteRedForeground1 }}>Admin only</strong>}</TableCell>
                  <TableCell>
                    <Link href={l.url} target="_blank" rel="noopener noreferrer">
                      {l.url}
                    </Link>
                  </TableCell>
                  <TableCell>
                    {isAdmin && onSetAdminOnly && (
                      <Button appearance="subtle" size="small" onClick={() => onSetAdminOnly(l.id, !l.adminOnly)}>
                        {l.adminOnly ? 'Make visible to all' : 'Make admin only'}
                      </Button>
                    )}
                    <Tooltip content={`Delete ${l.name}`} relationship="label">
                      <Button
                        appearance="subtle"
                        icon={<DeleteRegular />}
                        onClick={() => onRemoveExisting(l.id)}
                      />
                    </Tooltip>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <div className={tab.row}>
            <Field label="Name" style={{ width: 180 }}>
              <Input value={newLinkName} onChange={(_, d) => setNewLinkName(d.value)} />
            </Field>
            <Field label="URL" style={{ width: 300 }}>
              <Input placeholder="https://..." value={newLinkUrl} onChange={(_, d) => setNewLinkUrl(d.value)} />
            </Field>
            {isAdmin && <Checkbox label="Admin only" checked={newLinkAdminOnly} onChange={(_, d) => setNewLinkAdminOnly(!!d.checked)} style={{ alignSelf: 'flex-end' }} />}
            <Button
              appearance="secondary"
              disabled={!newLinkName.trim() || !newLinkUrl.trim()}
              onClick={() => {
                onAdd({ key: `${Date.now()}-${newLinkName}`, name: newLinkName.trim(), url: newLinkUrl.trim(), adminOnly: isAdmin && newLinkAdminOnly });
                setNewLinkName('');
                setNewLinkUrl('');
                setNewLinkAdminOnly(false);
              }}
              style={{ alignSelf: 'flex-end' }}
            >
              Add Link
            </Button>
          </div>
        </div>
  );
}
