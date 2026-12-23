import { useEffect, useState } from 'react';
import { Field, IconButton } from 'arc-frontend/react';

/** Copies an id. `manual` holds the id when the browser refuses, so the person can copy it from a field. */
export function useCopyId() {
  const [copied, setCopied] = useState(false);
  const [manual, setManual] = useState<string>();
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1800);
    return () => clearTimeout(timer);
  }, [copied]);
  return {
    copied,
    manual,
    closeManual: () => setManual(undefined),
    copy: async (id: string) => {
      setManual(undefined);
      try {
        await navigator.clipboard.writeText(id);
        setCopied(true);
      } catch {
        setManual(id);
      }
    },
  };
}

export function CopyManually({ id, onDone }: { id: string; onDone: () => void }) {
  return <Field size="sm" label="Copy manually" readOnly autoFocus value={id}
    onFocus={(e) => e.target.select()} onBlur={onDone} />;
}

export function CopyIdButton({ id, label }: { id: string; label: string }) {
  const { copied, manual, copy, closeManual } = useCopyId();
  if (manual) return <CopyManually id={manual} onDone={closeManual} />;
  return <>
    <IconButton variant="quiet" icon={copied ? 'check' : 'copy'} tone={copied ? 'success' : undefined}
      label={copied ? 'Copied' : label} onClick={() => void copy(id)} />
    <span className="arc-visually-hidden" role="status">{copied && 'Copied'}</span>
  </>;
}
