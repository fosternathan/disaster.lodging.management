import { Button, Field, Option } from '@fluentui/react-components';
import { Dropdown } from '../../components/Dropdown';

export interface MultiFilterProps {
  label: string;
  options: { value: string; label: string }[];
  selected: Set<string>;
  onChange: (next: Set<string>) => void;
  width?: number;
}

/** A multi-select that reads "All" when nothing is picked, with Select all / Clear all, like a Power BI slicer. */
export function MultiFilter({ label, options, selected, onChange, width = 240 }: MultiFilterProps) {
  const summary = selected.size === 0 ? 'All' : options.filter((o) => selected.has(o.value)).map((o) => o.label).join(', ');
  return (
    <Field label={label}>
      <Dropdown
        multiselect
        aria-label={label}
        value={summary}
        selectedOptions={[...selected]}
        onOptionSelect={(_, d) => {
          if (!d.optionValue) return;
          const next = new Set(selected);
          if (next.has(d.optionValue)) next.delete(d.optionValue);
          else next.add(d.optionValue);
          onChange(next);
        }}
        style={{ minWidth: width }}
      >
        <div style={{ display: 'flex', gap: 4, padding: 4 }}>
          <Button appearance="transparent" size="small" onClick={() => onChange(new Set(options.map((o) => o.value)))}>Select all</Button>
          <Button appearance="transparent" size="small" onClick={() => onChange(new Set())}>Clear all</Button>
        </div>
        {options.map((o) => (
          <Option key={o.value} value={o.value} text={o.label}>{o.label}</Option>
        ))}
      </Dropdown>
    </Field>
  );
}

