import type { ReactNode } from 'react';
import { Segmented } from 'arc-frontend/react';

export type BoardViewMode = 'board' | 'list';

const VIEW_OPTIONS = [
  { value: 'board', label: 'Board' },
  { value: 'list', label: 'List' },
];

interface BoardViewToggleProps {
  viewMode: BoardViewMode;
  onChange: (mode: BoardViewMode) => void;
}

export function BoardViewToggle({ viewMode, onChange }: BoardViewToggleProps) {
  return (
    <Segmented
      label="Task visualization"
      options={VIEW_OPTIONS}
      value={viewMode}
      onSelect={(mode) => onChange(mode as BoardViewMode)}
    />
  );
}

interface BoardViewModePanelProps {
  viewMode: BoardViewMode;
  onViewModeChange: (mode: BoardViewMode) => void;
  board: ReactNode;
  list: ReactNode;
}

export function BoardViewModePanel({
  viewMode,
  onViewModeChange,
  board,
  list,
}: BoardViewModePanelProps) {
  return (
    <>
      <BoardViewToggle viewMode={viewMode} onChange={onViewModeChange} />
      {viewMode === 'board' ? board : list}
    </>
  );
}
