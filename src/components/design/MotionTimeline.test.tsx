import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { evaluateMotion } from '../../lib/design/motion';
import { createNode } from '../../lib/design/nodeDefaults';
import type { DesignNode } from '../../types/design';
import { MotionTimeline } from './MotionTimeline';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const start = () => createNode('board', { id: 'b', name: 'Screen', children: ['a', 'c', 'd'].map((id) => createNode('rect', { id, name: id.toUpperCase() })) });

/** Editor stand-in: every onChange is one history entry, like the editor's `update` commit. */
function Harness({ onBoard, history }: { onBoard: (b: DesignNode) => void; history: DesignNode[] }) {
  const [board, setBoard] = useState(start);
  onBoard(board);
  return <>
    <div className="design-canvas">{board.children!.map((c) => <div key={c.id} data-node-id={c.id} />)}</div>
    <button type="button" onClick={() => setBoard(history.pop()!)}>Undo</button>
    <MotionTimeline board={board} selection={['a', 'c', 'd']} onSelect={() => undefined}
      onChange={(motion) => { history.push(board); setBoard({ ...board, motion }); }} />
  </>;
}

it('builds three staggered layers, moves a key by keyboard, undoes, replays and scrubs without editing the document', () => {
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
  let board = start();
  const history: DesignNode[] = [];
  const { container } = render(<Harness onBoard={(b) => { board = b; }} history={history} />);
  fireEvent.click(screen.getByRole('combobox', { name: 'Add motion' }));
  fireEvent.click(screen.getByRole('option', { name: 'Fade' }));
  const motion = board.motion![0];
  expect(motion.tracks.map((t) => t.targetId)).toEqual(['a', 'c', 'd']);
  expect(motion.stagger).toBe(80);
  const doc = { schema: 1 as const, nodes: [board] };
  const timing = (b: DesignNode) => evaluateMotion({ schema: 1, nodes: [b] }, { kind: 'load' }, 240, false).layers;
  expect(timing(board)).toEqual({ a: { opacity: 0.8 }, c: { opacity: 0.5333333333333333 }, d: { opacity: 0.26666666666666666 } });

  const endKey = screen.getAllByRole('button', { name: 'Opacity key at 300 ms' })[0];
  fireEvent.keyDown(endKey, { key: 'ArrowLeft', shiftKey: true });
  expect(board.motion![0].tracks[0].keyframes[1].offset).toBeCloseTo(200 / 300, 6);
  expect(history).toHaveLength(2);
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  expect(board.motion![0].tracks[0].keyframes[1].offset).toBe(1);

  const saved = JSON.stringify(board);
  fireEvent.change(screen.getByRole('slider'), { target: { value: '240' } });
  expect(container.querySelector<HTMLElement>('[data-node-id="c"]')!.style.opacity).toBe(String(evaluateMotion(doc, { motionId: motion.id }, 240, false).layers.c.opacity));
  act(() => { fireEvent.click(screen.getByRole('button', { name: 'Replay' })); });
  expect(JSON.stringify(board)).toBe(saved);
  expect(timing(board)).toEqual(timing(JSON.parse(saved)));
});

it('cancels a key drag with Escape without writing', () => {
  const board = createNode('board', { id: 'b', children: [createNode('rect', { id: 'a' })], motion: [{
    id: 'm', name: 'Fade', trigger: { kind: 'load' }, duration: 400,
    tracks: [{ id: 't', targetId: 'a', property: 'opacity', keyframes: [{ offset: 0, value: 0 }, { offset: 1, value: 1 }] }],
  }] });
  const onChange = vi.fn();
  render(<MotionTimeline board={board} selection={[]} onSelect={() => undefined} onChange={onChange} />);
  const key = screen.getByRole('button', { name: 'Opacity key at 400 ms' });
  fireEvent.pointerDown(key, { clientX: 100 });
  fireEvent.keyDown(key, { key: 'Escape' });
  fireEvent.pointerUp(key);
  expect(onChange).not.toHaveBeenCalled();
});
