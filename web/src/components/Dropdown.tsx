import { Children, cloneElement, isValidElement, useState } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { Combobox, Option, OptionGroup } from '@fluentui/react-components';
import type { ComboboxProps } from '@fluentui/react-components';

/**
 * The app's drop-down: a Fluent Combobox that filters its options as the user types. It takes the same props as
 * Fluent's Dropdown (value, selectedOptions, onOptionSelect, multiselect, ...), so screens import this instead.
 * Options may be inside an OptionGroup; typing a group's name keeps all of it. Non-Option children (e.g. Select all / Clear all buttons) are always shown.
 */
export type DropdownProps = ComboboxProps;

function optionText(option: ReactElement<Text>): string {
  if (typeof option.props.text === 'string') return option.props.text;
  const parts: string[] = [];
  const walk = (node: ReactNode) => {
    Children.forEach(node, (child) => {
      if (typeof child === 'string' || typeof child === 'number') parts.push(String(child));
      else if (isValidElement<{ children?: ReactNode }>(child)) walk(child.props.children);
    });
  };
  walk(option.props.children);
  return parts.join('');
}

type Text = { text?: string; children?: ReactNode };
const isOption = (child: ReactNode): child is ReactElement<Text> => isValidElement(child) && child.type === Option;
const isGroup = (child: ReactNode): child is ReactElement<{ label?: ReactNode; children?: ReactNode }> => isValidElement(child) && child.type === OptionGroup;

function filterOptions(children: ReactNode, needle: string): ReactNode[] {
  return Children.toArray(children).flatMap((child) => {
    if (isOption(child)) return optionText(child).toLowerCase().includes(needle) ? [child] : [];
    if (!isGroup(child)) return [child];
    if (typeof child.props.label === 'string' && child.props.label.toLowerCase().includes(needle)) return [child];
    const kept = filterOptions(child.props.children, needle);
    return kept.length > 0 ? [cloneElement(child, undefined, kept)] : [];
  });
}

export function Dropdown({ children, value, onChange, onOpenChange, onOptionSelect, input, ...rest }: DropdownProps) {
  // null = the user has not typed; show the selected value. Otherwise show what they typed and filter by it.
  const [query, setQuery] = useState<string | null>(null);
  const needle = query?.trim().toLowerCase() ?? '';

  const shown = needle ? filterOptions(children, needle) : children;
  const hasOptions = Children.toArray(shown).some((child) => isOption(child) || isGroup(child));

  const inputSlot = typeof input === 'object' && input !== null ? input : {};

  return (
    <Combobox
      {...rest}
      value={query ?? value}
      input={{
        ...inputSlot,
        onFocus: (e) => {
          // Select the current text so typing replaces it.
          e.currentTarget.select();
          inputSlot.onFocus?.(e);
        },
      }}
      onChange={(e) => {
        setQuery(e.target.value);
        onChange?.(e);
      }}
      onOpenChange={(e, data) => {
        if (!data.open) setQuery(null);
        onOpenChange?.(e, data);
      }}
      onOptionSelect={(e, data) => {
        // Fluent clears the selection when the typed text starts no option. The user is still searching, so keep both the text and the
        // selection; only emptying the box counts as clearing it.
        const typing = e.type === 'change' && data.optionValue === undefined;
        if (typing && (e.target as HTMLInputElement).value !== '') return;
        if (!typing) setQuery(null);
        onOptionSelect?.(e, data);
      }}
    >
      {shown}
      {needle && !hasOptions ? <Option value="" text="" disabled>No matches</Option> : null}
    </Combobox>
  );
}
