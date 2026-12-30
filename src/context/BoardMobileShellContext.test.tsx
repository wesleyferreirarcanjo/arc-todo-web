import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  BoardMobileShellProvider,
  useBoardMobileShell,
  useRegisterBoardMobileActions,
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
  it('refreshes the mobile labels when only the assisted view changes', () => {
    function View({ label }: { label: string }) {
      useRegisterBoardMobileStatusTabs({
        columns: [{ status: 'qa_test', label }], activeStatus: 'qa_test',
        counts: { qa_test: 1 }, onChange: () => undefined,
      });
      return <span>{useBoardMobileShell().statusTabs?.columns[0].label}</span>;
    }
    const view = (label: string) => <BoardMobileShellProvider><View label={label} /></BoardMobileShellProvider>;
    const { rerender } = render(view('QA Test'));
    rerender(view('Human Review'));
    expect(screen.getByText('Human Review')).toBeVisible();
    rerender(view('QA Test'));
    expect(screen.getByText('QA Test')).toBeVisible();
  });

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

describe('useRegisterBoardMobileActions', () => {
  it('settles with inline callbacks and calls the latest ones', () => {
    let renders = 0;
    const openFilters = vi.fn();

    function Hub({ label }: { label: string }) {
      renders += 1;
      // A passive effect loop never ends on its own, so stop it here.
      if (renders > 50) throw new Error('Render loop');
      // Fresh callbacks every render, as the Wireframes and SEO hubs pass.
      useRegisterBoardMobileActions({
        onCreated: async () => undefined,
        openFilters: () => openFilters(label),
      });
      const { actions } = useBoardMobileShell();
      return <button onClick={() => actions?.openFilters()}>Filters</button>;
    }

    const view = (label: string) => (
      <BoardMobileShellProvider>
        <Hub label={label} />
      </BoardMobileShellProvider>
    );
    const { rerender } = render(view('first'));
    rerender(view('second'));
    screen.getByRole('button', { name: 'Filters' }).click();

    expect(renders).toBeLessThan(10);
    expect(openFilters).toHaveBeenCalledExactlyOnceWith('second');
  });
});
