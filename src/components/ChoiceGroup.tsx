import { Segmented } from 'arc-frontend/react';

export type ChoiceOption = {
  value: string;
  label: string;
};

export function ChoiceGroup({
  name,
  value,
  options,
  onChange,
  label,
}: {
  name: string;
  value: string;
  options: ChoiceOption[];
  onChange: (value: string) => void;
  label?: string;
}) {
  return (
    <Segmented
      role="radiogroup"
      label={label ?? name}
      aria-label={label ?? name}
      options={options}
      value={value}
      onSelect={onChange}
    />
  );
}
