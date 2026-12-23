import { type ComponentProps, useState } from 'react';
import { Field, IconButton } from 'arc-frontend/react';

type PasswordInputProps = Omit<ComponentProps<'input'>, 'type' | 'size'> & {
  label: string;
  error?: string;
};

export function PasswordInput(props: PasswordInputProps) {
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
          onClick={() => setVisible((v) => !v)}
        />
      }
    />
  );
}
