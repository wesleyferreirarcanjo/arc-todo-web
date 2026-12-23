import { fireEvent, render, screen } from '@testing-library/react';
import { useReducer, useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { editorReducer, initialEditorState } from '../../lib/design/editorReducer';
import { createNode } from '../../lib/design/nodeDefaults';
import { listPoints } from '../../lib/design/pathOps';
import { Canvas } from './Canvas';

const text = createNode('text', { id: 't', name: 'Title' });
const path = createNode('path', {
  id: 'p',
  w: 100,
  h: 100,
  path: { d: 'M 0 0 L 100 0 L 100 100 Z', closed: true, fillRule: 'nonzero' },
});
let pathD = '';

function Editor() {
  const [editor, dispatch] = useReducer(editorReducer, initialEditorState({ schema: 1, nodes: [text, path] }));
  const [editingId, setEditingId] = useState<string | null>(null);
  pathD = editor.doc.nodes[1].path!.d;
  return (
    <Canvas
      editor={editor}
      dispatch={dispatch}
      tool="select"
      onToolChange={() => {}}
      readOnly={false}
      orgId="o"
      projectId="p"
      editingId={editingId}
      onEditText={setEditingId}
      onTextCommit={() => {}}
      fitKey="page"
      onZoomChange={() => {}}
      components={new Map()}
      liveMains={new Map()}
    />
  );
}

/** A browser double-click: both presses hit `el`, but the captured pointer sends `dblclick` to `captor`. */
function doubleClick(el: Element, captor: Element) {
  document.elementsFromPoint = () => [el, captor];
  for (let i = 0; i < 2; i += 1) {
    fireEvent.pointerDown(el, { button: 0, pointerId: 1 });
    fireEvent.pointerUp(captor, { button: 0, pointerId: 1 });
  }
  fireEvent.doubleClick(captor);
}

beforeEach(() => {
  // jsdom has neither pointer capture nor elementsFromPoint.
  Element.prototype.setPointerCapture = vi.fn();
  Element.prototype.releasePointerCapture = vi.fn();
  Element.prototype.hasPointerCapture = () => true;
});

afterEach(() => {
  for (const key of ['setPointerCapture', 'releasePointerCapture', 'hasPointerCapture']) {
    Reflect.deleteProperty(Element.prototype, key);
  }
  Reflect.deleteProperty(document, 'elementsFromPoint');
});

it('double-click edits text, a path and a path point while the pointer is captured', () => {
  const { container } = render(<Editor />);
  const canvas = screen.getByRole('application');

  doubleClick(container.querySelector('[data-node-id="p"] path')!, canvas);
  const overlay = container.querySelector('.design-path-edit')!;
  expect(overlay).toBeTruthy();

  const isCurve = () => listPoints(pathD).some((p) => p.ix || p.iy || p.ox || p.oy);
  expect(isCurve()).toBe(false);
  doubleClick(overlay.querySelector('.design-path-edit-point')!, overlay);
  expect(isCurve()).toBe(true);

  doubleClick(container.querySelector('[data-node-id="t"]')!, canvas);
  expect(screen.getByRole('textbox', { name: 'Edit Title' })).toBeTruthy();
});
