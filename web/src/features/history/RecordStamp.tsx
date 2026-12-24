import { Caption1 } from '@fluentui/react-components';

export interface Stamped {
  createdBy: string;
  createdAtUtc: string;
  modifiedBy: string;
  modifiedAtUtc: string;
}

const line = (label: string, by: string, at: string) => `${label}: ${by} ${new Date(at).toLocaleString()}`;

/** Who created and last changed a saved record. */
export function RecordStamp({ record }: { record: Stamped }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', marginRight: 'auto', textAlign: 'left' }}>
      <Caption1>{line('Created', record.createdBy, record.createdAtUtc)}</Caption1>
      <Caption1>{line('Modified', record.modifiedBy, record.modifiedAtUtc)}</Caption1>
    </div>
  );
}
