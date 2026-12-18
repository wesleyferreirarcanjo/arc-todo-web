import { Button } from './Button';
import { Modal } from './Modal';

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

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Cancel',
  variant = 'default',
  loading = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  return (
    <Modal
      open={open}
      onClose={loading ? () => undefined : onCancel}
      title={title}
      titleId="confirm-dialog-title"
      className="confirm-dialog"
    >
      <p className="confirm-dialog-description">{description}</p>
      {/* Cancel first, the action at the end (New · Delete task); a destructive
          confirm starts focus on Cancel. */}
      <div className="confirm-dialog-actions">
        <Button
          variant="secondary"
          disabled={loading}
          autoFocus={variant === 'danger'}
          onClick={onCancel}
        >
          {cancelLabel}
        </Button>
        <Button
          variant={variant === 'danger' ? 'danger' : 'primary'}
          disabled={loading}
          aria-busy={loading}
          autoFocus={variant !== 'danger'}
          onClick={onConfirm}
        >
          {loading ? 'Working…' : confirmLabel}
        </Button>
      </div>
    </Modal>
  );
}
