import type { ReactNode } from 'react';
import { Dialog } from 'arc-frontend/react';

interface MobileBoardFiltersOverlayProps {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  title?: string;
}

export function MobileBoardFiltersOverlay({
  open,
  onClose,
  children,
  title = 'Filters',
}: MobileBoardFiltersOverlayProps) {
  return (
    <Dialog open={open} onClose={onClose} title={title} className="mobile-filters-overlay">
      <div className="board-filters">{children}</div>
    </Dialog>
  );
}
