/** Asks first, or full mode. Shows what the PC says, never what was only asked for. */
import { useState } from 'react';
import { ConfirmDialog, Segmented } from 'arc-frontend/react';

interface ModeChoiceProps {
  mode: string;
  who: string;
  disabled: boolean;
  onMode: (mode: 'normal' | 'full') => void;
}

export function ModeChoice({ mode, who, disabled, onMode }: ModeChoiceProps) {
  const [asking, setAsking] = useState(false);
  const full = mode === 'full';
  if (asking && (disabled || full)) setAsking(false);

  return (
    <>
      <Segmented
        className="chat-mode"
        label="Mode"
        // Not `disabled`: that would drop the focus while a change runs.
        aria-disabled={disabled || undefined}
        options={[
          { value: 'normal', label: 'Asks first' },
          // The icon says it without colour.
          { value: 'full', label: 'Full mode', icon: full ? 'warning' : undefined },
        ]}
        value={full ? 'full' : 'normal'}
        onSelect={(value) => {
          if (disabled) return;
          if (value === 'full') setAsking(true);
          else onMode('normal');
        }}
      />
      <ConfirmDialog
        open={asking}
        title="Turn on full mode?"
        description={`${who} can then delete, send and publish without asking.`}
        confirmLabel="Turn on full mode"
        danger
        onCancel={() => setAsking(false)}
        onConfirm={() => {
          setAsking(false);
          onMode('full');
        }}
      />
    </>
  );
}
