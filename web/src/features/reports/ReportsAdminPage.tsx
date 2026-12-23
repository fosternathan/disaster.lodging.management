import { useState } from 'react';
import {
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTrigger,
  Field,
  Input,
  Option,
  MessageBar,
  MessageBarBody,
  Spinner,
  Textarea,
  Tooltip,
} from '@fluentui/react-components';
import type { ColumnDef } from '@tanstack/react-table';
import { AddRegular, DataBarVerticalRegular, DeleteRegular, EditRegular, ReOrderDotsVerticalRegular } from '@fluentui/react-icons';
import { PageHeader } from '../../components/PageHeader';
import { DataTable } from '../../components/DataTable';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import { Pill } from '../../components/Pills';
import { useAuth } from '../../auth/AuthContext';
import { getErrorMessage } from '../../api/errors';
import type { Report, UpsertReport } from '../../api/types';
import { useCreateReport, useDeleteReport, useReorderReports, useReports, useUpdateReport } from './reports.api';
import { moveReport } from './reportOrder';
import { DEFAULT_REPORT_ICON, REPORT_ICONS, getReportIcon } from './reportIcons';
import { BUILT_IN_REPORTS } from './builtInReports';
import { Dropdown } from '../../components/Dropdown';

const NONE = 'none';

interface ReportFormDialogProps {
  /** null = adding a new report. */
  editing: Report | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isSubmitting: boolean;
  errorMessage?: string | null;
  onSubmit: (dto: UpsertReport) => void;
}

export function ReportFormDialog({ editing, open, onOpenChange, isSubmitting, errorMessage, onSubmit }: ReportFormDialogProps) {
  const [displayName, setDisplayName] = useState(editing?.displayName ?? '');
  const [embedUrl, setEmbedUrl] = useState(editing?.embedUrl ?? '');
  const [icon, setIcon] = useState(editing?.icon ?? DEFAULT_REPORT_ICON);
  const [adminOnly, setAdminOnly] = useState(editing?.adminOnly ?? false);
  const [showOnHome, setShowOnHome] = useState(editing?.showOnHome ?? true);
  const [showInNav, setShowInNav] = useState(editing?.showInNav ?? true);
  const [builtIn, setBuiltIn] = useState(editing?.builtInReport ?? NONE);
  const [showPowerBiButton, setShowPowerBiButton] = useState(editing?.showPowerBiButton ?? true);
  const isBuiltIn = builtIn !== NONE;

  return (
    <Dialog open={open} onOpenChange={(_, data) => onOpenChange(data.open)}>
      <DialogSurface>
        <DialogBody>
          <ThemedDialogTitle>{editing ? 'Edit Report' : 'New Report'}</ThemedDialogTitle>
          <DialogContent style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {errorMessage && (
              <MessageBar intent="error">
                <MessageBarBody>{errorMessage}</MessageBarBody>
              </MessageBar>
            )}
            <Field label="Display name" required>
              <Input value={displayName} onChange={(_, d) => setDisplayName(d.value)} />
            </Field>
            <Field label="Report type" hint="A built-in report opens a screen in this app (always live); a Power BI embed shows the Power BI report.">
              <Dropdown
                value={BUILT_IN_REPORTS.find((r) => r.key === builtIn)?.label ?? 'Power BI embed only'}
                selectedOptions={[builtIn]}
                onOptionSelect={(_, d) => d.optionValue && setBuiltIn(d.optionValue)}
              >
                <Option value={NONE} text="Power BI embed only">
                  Power BI embed only
                </Option>
                {BUILT_IN_REPORTS.map((r) => (
                  <Option key={r.key} value={r.key} text={r.label}>
                    {r.label}
                  </Option>
                ))}
              </Dropdown>
            </Field>
            <Field
              label="Power BI embed URL or code"
              required={!isBuiltIn}
              hint={isBuiltIn ? 'Optional. Add one to link the screen to its Power BI report.' : 'Paste the https embed URL, or the whole iframe embed code — the URL is picked out of it.'}
            >
              <Textarea rows={5} resize="vertical" value={embedUrl} onChange={(_, d) => setEmbedUrl(d.value)} />
            </Field>
            <Field label="Tile icon">
              <Dropdown
                value={REPORT_ICONS.find((i) => i.key === icon)?.label ?? icon}
                selectedOptions={[icon]}
                onOptionSelect={(_, d) => d.optionValue && setIcon(d.optionValue)}
              >
                {REPORT_ICONS.map(({ key, label, Icon }) => (
                  <Option key={key} value={key} text={label}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <Icon fontSize={20} />
                      {label}
                    </span>
                  </Option>
                ))}
              </Dropdown>
            </Field>
            {isBuiltIn && (
              <Checkbox
                label="Show a Power BI button on the screen"
                checked={showPowerBiButton && !!embedUrl.trim()}
                disabled={!embedUrl.trim()}
                onChange={(_, d) => setShowPowerBiButton(!!d.checked)}
              />
            )}
            <Checkbox label="Admin only (hidden from everyone else)" checked={adminOnly} onChange={(_, d) => setAdminOnly(!!d.checked)} />
            <Checkbox label="Show on the Home page" checked={showOnHome} onChange={(_, d) => setShowOnHome(!!d.checked)} />
            <Checkbox label="Show in the Reports menu" checked={showInNav} onChange={(_, d) => setShowInNav(!!d.checked)} />
          </DialogContent>
          <DialogActions>
            <DialogTrigger disableButtonEnhancement>
              <Button appearance="secondary">Cancel</Button>
            </DialogTrigger>
            <Button
              appearance="primary"
              disabled={!displayName.trim() || (!isBuiltIn && !embedUrl.trim()) || isSubmitting}
              onClick={() =>
                onSubmit({
                  displayName: displayName.trim(),
                  embedUrl: embedUrl.trim(),
                  icon,
                  adminOnly,
                  showOnHome,
                  showInNav,
                  builtInReport: isBuiltIn ? builtIn : null,
                  showPowerBiButton,
                })
              }
            >
              {editing ? 'Save' : 'Create'}
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

/** Admin-only: add, edit, delete and drag-and-drop reorder the embedded reports. */
export function ReportsAdminPage() {
  const { isAdmin } = useAuth();
  const { data, isLoading, isError } = useReports();
  const createReport = useCreateReport();
  const updateReport = useUpdateReport();
  const deleteReport = useDeleteReport();
  const reorderReports = useReorderReports();

  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Report | null>(null);
  const [deleting, setDeleting] = useState<Report | null>(null);

  const onRowReorder = (fromRowId: string, toRowId: string) => {
    if (!data) return;
    const ids = data.map((r) => r.id);
    const next = moveReport(ids, Number(fromRowId), Number(toRowId));
    if (next !== ids) reorderReports.mutate(next);
  };

  const yesNo = (value: boolean) => (value ? 'Yes' : 'No');
  const columns: ColumnDef<Report>[] = [
    {
      id: 'actions',
      size: 140,
      header: '',
      enableSorting: false,
      enableColumnFilter: false,
      cell: ({ row }) => {
        const item = row.original;
        return (
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <Tooltip content="Drag to reorder" relationship="label">
              <span aria-label={`Drag ${item.displayName} to reorder`} style={{ display: 'flex', cursor: 'grab', padding: '0 4px' }}>
                <ReOrderDotsVerticalRegular />
              </span>
            </Tooltip>
            <Tooltip content={`Edit ${item.displayName}`} relationship="label">
              <Button appearance="subtle" icon={<EditRegular />} onClick={() => setEditing(item)} />
            </Tooltip>
            <Tooltip content={`Delete ${item.displayName}`} relationship="label">
              <Button appearance="subtle" icon={<DeleteRegular />} onClick={() => setDeleting(item)} />
            </Tooltip>
          </div>
        );
      },
    },
    { id: 'order', accessorFn: (item) => item.sortOrder, header: 'Order', size: 90 },
    {
      id: 'displayName',
      accessorFn: (item) => item.displayName,
      header: 'Display Name',
      cell: ({ row }) => {
        const Icon = getReportIcon(row.original.icon);
        return (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <Icon fontSize={18} />
            {row.original.displayName}
          </span>
        );
      },
    },
    {
      id: 'type',
      accessorFn: (item) => BUILT_IN_REPORTS.find((r) => r.key === item.builtInReport)?.label ?? 'Power BI embed',
      header: 'Type',
      size: 220,
    },
    { id: 'embedUrl', accessorFn: (item) => item.embedUrl, header: 'Power BI Embed URL', size: 320 },
    {
      id: 'showPowerBiButton',
      accessorFn: (item) => (item.builtInReport && item.embedUrl ? yesNo(item.showPowerBiButton !== false) : ''),
      header: 'Power BI Button',
      cell: ({ row }) => {
        const item = row.original;
        if (!item.builtInReport || !item.embedUrl) return null;
        const on = item.showPowerBiButton !== false;
        return <Pill color={on ? 'success' : 'subtle'}>{yesNo(on)}</Pill>;
      },
    },
    {
      id: 'adminOnly',
      accessorFn: (item) => yesNo(item.adminOnly),
      header: 'Admin Only',
      cell: ({ row }) => <Pill color={row.original.adminOnly ? 'warning' : 'subtle'}>{yesNo(row.original.adminOnly)}</Pill>,
    },
    {
      id: 'showOnHome',
      accessorFn: (item) => yesNo(item.showOnHome),
      header: 'Show on Home',
      cell: ({ row }) => <Pill color={row.original.showOnHome ? 'success' : 'subtle'}>{yesNo(row.original.showOnHome)}</Pill>,
    },
    {
      id: 'showInNav',
      accessorFn: (item) => yesNo(item.showInNav),
      header: 'Show in Menu',
      cell: ({ row }) => <Pill color={row.original.showInNav ? 'success' : 'subtle'}>{yesNo(row.original.showInNav)}</Pill>,
    },
  ];

  if (!isAdmin) {
    return (
      <MessageBar intent="warning">
        <MessageBarBody>Only administrators can manage reports.</MessageBarBody>
      </MessageBar>
    );
  }

  return (
    <div>
      <PageHeader
        title="Reports"
        icon={<DataBarVerticalRegular />}
        actions={
          <Button appearance="primary" icon={<AddRegular />} onClick={() => setCreating(true)}>
            New Report
          </Button>
        }
      />
      <MessageBar style={{ marginBottom: 16 }}>
        <MessageBarBody>
          Drag a row to change the order reports appear in on the Home page, in the Reports menu and on the all-reports page.
        </MessageBarBody>
      </MessageBar>

      {isLoading && <Spinner label="Loading reports..." />}
      {isError && (
        <MessageBar intent="error">
          <MessageBarBody>Couldn't load reports. Is the API running?</MessageBarBody>
        </MessageBar>
      )}
      {reorderReports.isError && (
        <MessageBar intent="error" style={{ marginBottom: 12 }}>
          <MessageBarBody>Couldn't save the new order: {getErrorMessage(reorderReports.error)}</MessageBarBody>
        </MessageBar>
      )}

      {data && (
        <DataTable
          data={data}
          columns={columns}
          getRowId={(item) => String(item.id)}
          initialSorting={[{ id: 'order', desc: false }]}
          gridId="reports-admin" exportFileName="reports.csv"
          columnOrder={['actions', 'order', 'displayName', 'type', 'embedUrl', 'showPowerBiButton', 'adminOnly', 'showOnHome', 'showInNav']}
          onRowReorder={onRowReorder}
        />
      )}

      {creating && (
        <ReportFormDialog
          editing={null}
          open
          onOpenChange={(open) => !open && setCreating(false)}
          isSubmitting={createReport.isPending}
          errorMessage={createReport.isError ? getErrorMessage(createReport.error) : null}
          onSubmit={(dto) => createReport.mutate(dto, { onSuccess: () => setCreating(false) })}
        />
      )}
      {editing && (
        <ReportFormDialog
          editing={editing}
          open
          onOpenChange={(open) => !open && setEditing(null)}
          isSubmitting={updateReport.isPending}
          errorMessage={updateReport.isError ? getErrorMessage(updateReport.error) : null}
          onSubmit={(dto) => updateReport.mutate({ id: editing.id, dto }, { onSuccess: () => setEditing(null) })}
        />
      )}
      {deleting && (
        <Dialog open onOpenChange={(_, d) => !d.open && setDeleting(null)}>
          <DialogSurface>
            <DialogBody>
              <ThemedDialogTitle>Delete report</ThemedDialogTitle>
              <DialogContent>
                Delete “{deleting.displayName}”? It is removed from Home and the Reports menu. This can't be undone.
              </DialogContent>
              <DialogActions>
                <DialogTrigger disableButtonEnhancement>
                  <Button appearance="secondary">Cancel</Button>
                </DialogTrigger>
                <Button appearance="primary" disabled={deleteReport.isPending} onClick={() => deleteReport.mutate(deleting.id, { onSuccess: () => setDeleting(null) })}>
                  Delete
                </Button>
              </DialogActions>
            </DialogBody>
          </DialogSurface>
        </Dialog>
      )}
    </div>
  );
}
