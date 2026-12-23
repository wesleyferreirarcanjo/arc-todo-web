import { Select as ArcSelect, type SelectOption } from 'arc-frontend/react';

export type { SelectOption };

interface SelectProps {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  id?: string;
  'aria-label'?: string;
}

export function Select({ onChange, className, ...rest }: SelectProps) {
  return (
    <span
      className={`select-field${className ? ` ${className}` : ''}`}
      onClick={(event) => {
        // Most fields wrap this in a <label>, and the list is inside it: without this,
        // the label would press the trigger again and reopen the list after a choice.
        if (!(event.target as HTMLElement).closest('button')) event.preventDefault();
      }}
    >
      <ArcSelect {...rest} onSelect={onChange} />
    </span>
  );
}
