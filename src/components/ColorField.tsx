import { Field } from 'arc-frontend/react';

interface ColorFieldProps {
  label: string;
  /** The accessible name, when the label alone does not say whose color it is. */
  name: string;
  value: string;
  onChange: (value: string) => void;
}

/** A swatch that opens the color picker, with its value beside it. */
export function ColorField({ label, name, value, onChange }: ColorFieldProps) {
  return (
    <Field
      className="color-field"
      label={label}
      aria-label={name}
      type="color"
      value={value}
      onChange={(event) => onChange(event.target.value)}
      end={<span className="color-value">{value}</span>}
    />
  );
}
