import { createPortal } from 'react-dom';
import { ConfirmDialog as ArcConfirmDialog } from 'arc-frontend/react';
import { useExitContent } from '../lib/ui/useExitContent';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  variant?: 'danger' | 'default';
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({ variant = 'default', loading = false, open, onConfirm, onCancel, ...text }: ConfirmDialogProps) {
  const shown = useExitContent(open, text);
  if (!shown) return null;

  return createPortal(
    <ArcConfirmDialog
      {...shown}
      open={open}
      danger={variant === 'danger'}
      busy={loading}
      onConfirm={onConfirm}
      onCancel={onCancel}
      // React events cross the portal: a click here must not open the card behind it.
      onClick={(event) => event.stopPropagation()}
    />,
    document.body,
  );
}
