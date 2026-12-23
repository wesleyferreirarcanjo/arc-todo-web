import { useState, type ReactNode } from 'react';
import { GroupLabel } from 'arc-frontend/react';

/** A part of a panel that starts folded. Its content stays mounted, so typed text survives a fold. */
export function Fold({ text, meta, onToggle, children }: {
  text: string; meta?: string; onToggle?: (open: boolean) => void; children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="design-stack">
      <GroupLabel level={3} inset="none" text={text} meta={meta} open={open} onToggle={(next) => { setOpen(next); onToggle?.(next); }} />
      <div className="design-stack design-fold" hidden={!open}>{children}</div>
    </div>
  );
}
