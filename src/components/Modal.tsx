import type { CSSProperties, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Dialog } from 'arc-frontend/react';
import { useExitContent } from '../lib/ui/useExitContent';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  /** Goes on the dialog: its width, or styles for what is inside. */
  className?: string;
  /** Project/org hex, for content that reads --entity-accent. */
  accentColor?: string;
  eyebrow?: ReactNode;
  children: ReactNode;
}

/**
 * The library Dialog, with content that exists only while the dialog shows, so a
 * form starts empty each time. Mark the first control to focus with `data-autofocus`.
 */
export function Modal({ open, onClose, title, className, accentColor, eyebrow, children }: ModalProps) {
  const shown = useExitContent(open, { title, eyebrow, children });
  if (!shown) return null;

  return createPortal(
    <Dialog
      open={open}
      onClose={onClose}
      title={shown.title}
      className={className}
      style={accentColor ? ({ '--entity-accent': accentColor } as CSSProperties) : undefined}
      // React events cross the portal: a click here must not open the card behind it.
      onClick={(event) => event.stopPropagation()}
    >
      {shown.eyebrow}
      {shown.children}
    </Dialog>,
    document.body,
  );
}
