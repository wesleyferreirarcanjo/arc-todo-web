import { InputHTMLAttributes, useState } from 'react';
import { Icon } from 'arc-frontend/react';

type PasswordInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>;

export function PasswordInput({ className, ...props }: PasswordInputProps) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="password-field">
      <input
        {...props}
        type={visible ? 'text' : 'password'}
        className={['password-field-input', className].filter(Boolean).join(' ')}
      />
      <button
        type="button"
        className="password-field-toggle"
        aria-label={visible ? 'Hide password' : 'Show password'}
        aria-pressed={visible}
        onClick={() => setVisible((v) => !v)}
      >
        <Icon name={visible ? 'eye' : 'eye-off'} />
      </button>
    </div>
  );
}
