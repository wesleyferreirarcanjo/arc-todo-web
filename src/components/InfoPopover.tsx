import { type ReactNode, useRef, useState } from 'react';
import { IconButton, Popover } from 'arc-frontend/react';

export function InfoPopover({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  return (
    <>
      <IconButton
        ref={triggerRef}
        icon="info"
        label={`About ${label}`}
        variant="quiet"
        size="xs"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      />
      {open ? (
        <Popover label={`About ${label}`} anchor={triggerRef} onClose={() => setOpen(false)} width="260px">
          {children}
        </Popover>
      ) : null}
    </>
  );
}
