import { type ComponentProps, useState } from 'react';
import { Field, IconButton } from 'arc-frontend/react';

type PasswordInputProps = Omit<ComponentProps<'input'>, 'type' | 'size'> & {
  label: string;
  error?: string;
  hint?: string;
  /** Called when the person asks to see it, for a value that is loaded on demand. */
  onShow?: () => void;
};

export function PasswordInput({ onShow, ...props }: PasswordInputProps) {
  const [visible, setVisible] = useState(false);

  return (
    <Field
      {...props}
      type={visible ? 'text' : 'password'}
      end={
        <IconButton
          icon={visible ? 'eye' : 'eye-off'}
          label={visible ? 'Hide password' : 'Show password'}
          variant="quiet"
          pressed={visible}
          onClick={() => {
            if (!visible) onShow?.();
            setVisible((v) => !v);
          }}
        />
      }
    />
  );
}
