import { createPortal } from 'react-dom';
import { Toast } from 'arc-frontend/react';

interface UndoToastProps {
  open: boolean;
  message: string;
  undoLabel?: string;
  durationMs?: number;
  onUndo: () => void;
  onDismiss: () => void;
}

export function UndoToast({ undoLabel = 'Undo', durationMs, onUndo, open, message, onDismiss }: UndoToastProps) {
  if (!open) return null;

  return createPortal(
    <Toast
      open
      message={message}
      actionLabel={undoLabel}
      duration={durationMs}
      onAction={onUndo}
      onDismiss={onDismiss}
    />,
    document.body,
  );
}
