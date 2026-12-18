import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  BoardMobileShellProvider,
  useBoardMobileShell,
  useRegisterBoardMobileStatusTabs,
} from './BoardMobileShellContext';

function Board() {
  // A fresh tabs object every render, as UnifiedTaskBoard passes.
  useRegisterBoardMobileStatusTabs({
    columns: [{ status: 'todo', label: 'To Do' }],
    activeStatus: 'todo',
    counts: { todo: 2 },
    onChange: () => undefined,
  });
  const { statusTabs } = useBoardMobileShell();
  return <p>{statusTabs ? statusTabs.activeStatus : 'none'}</p>;
}

describe('useRegisterBoardMobileStatusTabs', () => {
  it('registers once without a render loop when the tabs object is new each render', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(
      <BoardMobileShellProvider>
        <Board />
      </BoardMobileShellProvider>,
    );

    expect(screen.getByText('todo')).toBeInTheDocument();
    expect(consoleError).not.toHaveBeenCalledWith(
      expect.stringContaining('Maximum update depth'),
      expect.anything(),
    );
    expect(consoleError).not.toHaveBeenCalledWith(
      expect.stringContaining('Maximum update depth'),
    );
    consoleError.mockRestore();
  });
});
