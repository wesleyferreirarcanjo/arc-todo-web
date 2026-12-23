import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Segmented, Select } from 'arc-frontend/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useDesignShortcuts, type ShortcutHandlers } from './useDesignShortcuts';

afterEach(cleanup);

function setup() {
  const setTool = vi.fn();
  const nudge = vi.fn();
  // Every other handler is a no-op: these cases only look at which keys reach the canvas.
  const handlers = new Proxy({ enabled: true, hasSelection: true, locked: false, boardsEnabled: true, setTool, nudge } as object, {
    get: (target, key) => (key in target ? target[key as keyof typeof target] : () => undefined),
  }) as ShortcutHandlers;
  function Harness() {
    useDesignShortcuts(handlers);
    return <>
      <button type="button">Tool</button>
      <input aria-label="Name" />
      <Select label="Blend" value="a" onSelect={() => undefined} options={[{ value: 'a', label: 'Normal' }, { value: 'b', label: 'Beta' }]} />
      <Segmented label="Mode" value="view" onSelect={() => undefined} options={[{ value: 'view', label: 'View' }, { value: 'edit', label: 'Edit' }]} />
    </>;
  }
  render(<Harness />);
  return { setTool, nudge };
}

it('leaves letters to text fields and dropdowns, and takes them from buttons and choices', () => {
  const { setTool } = setup();
  fireEvent.keyDown(screen.getByLabelText('Name'), { key: 'b' });
  fireEvent.keyDown(screen.getByRole('combobox', { name: 'Blend' }), { key: 'b' });
  expect(setTool).not.toHaveBeenCalled();
  fireEvent.keyDown(screen.getByRole('button', { name: 'Tool' }), { key: 'b' });
  fireEvent.keyDown(screen.getByRole('radio', { name: 'View' }), { key: 'v' });
  expect(setTool.mock.calls).toEqual([['board'], ['select']]);
});

it('leaves the arrows to a choice', () => {
  const { nudge } = setup();
  fireEvent.keyDown(screen.getByRole('radio', { name: 'View' }), { key: 'ArrowRight' });
  expect(nudge).not.toHaveBeenCalled();
  fireEvent.keyDown(document.body, { key: 'ArrowRight' });
  expect(nudge).toHaveBeenCalledWith(1, 0);
});
