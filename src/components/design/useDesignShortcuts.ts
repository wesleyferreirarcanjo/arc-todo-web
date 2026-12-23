import { useEffect, useRef } from 'react';
import type { DesignBoolOp } from '../../types/design';
import type { DesignTool } from './Canvas';

export interface ShortcutHandlers {
  enabled: boolean;
  hasSelection: boolean;
  setTool: (tool: DesignTool) => void;
  pickImage: () => void;
  group: () => void;
  ungroup: () => void;
  createComponent: () => void;
  detach: () => void;
  duplicate: () => void;
  copy: () => void;
  paste: () => void;
  remove: () => void;
  undo: () => void;
  redo: () => void;
  forward: () => void;
  backward: () => void;
  nudge: (dx: number, dy: number) => void;
  escape: () => void;
  /** Penpot: Ctrl+Alt+U / D / I / E combine the selected shapes. */
  boolean: (op: DesignBoolOp) => void;
  /** Enter edits the points of the selected path. */
  editPath: () => void;
  zoom100: () => void;
  zoomFit: () => void;
  addFlexLayout: () => void;
  toggleComments: () => void;
  /** Comments or history is open: only C and Escape work. */
  locked: boolean;
  /** `[` and `]` step through boards; also active in View, where the other shortcuts are off. */
  boardsEnabled: boolean;
  stepBoard: (dir: 1 | -1) => void;
  /** `/` opens Find a page, in View and Edit at every width. */
  findPage: () => void;
}

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

/** Fields, lists and menus use the keys themselves. A choice (radio) only uses the arrows. */
function takesKeys(e: KeyboardEvent): boolean {
  const target = e.target;
  if (!(target instanceof HTMLElement)) return false;
  if (target instanceof HTMLInputElement && target.type === 'radio') return e.key.startsWith('Arrow');
  return target.isContentEditable || Boolean(target.closest('input, textarea, select, [role="combobox"], [role="listbox"], [role="menu"]'));
}

/** Penpot/Figma shortcut set; ignored while typing. Cmd on macOS, Ctrl elsewhere. */
export function useDesignShortcuts(handlers: ShortcutHandlers): void {
  const ref = useRef(handlers);
  ref.current = handlers;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const h = ref.current;
      if (e.defaultPrevented || takesKeys(e) || e.isComposing) return;
      if (document.querySelector('[role="dialog"], .arc-dialog[open]')) return;
      const mod = isMac ? e.metaKey : e.ctrlKey;
      if (e.key === '/' && !mod && !e.altKey && !document.querySelector('dialog[open]')) {
        e.preventDefault();
        return h.findPage();
      }
      const bracket = e.code === 'BracketLeft' ? -1 : e.code === 'BracketRight' ? 1 : 0;
      // Mod+[ / Mod+] stay the reorder shortcuts below; bare brackets move between boards.
      if (bracket && h.boardsEnabled && !mod && !e.altKey && !e.shiftKey) {
        e.preventDefault();
        return h.stepBoard(bracket);
      }
      if (!h.enabled) return;
      const key = e.key.toLowerCase();
      const run = (fn: () => void) => {
        e.preventDefault();
        fn();
      };

      if (h.locked) {
        if (mod || e.altKey) return;
        if (e.key === 'Escape') return h.escape();
        if (key === 'c' && !e.shiftKey) run(h.toggleComments);
        return;
      }

      const boolOps: Record<string, DesignBoolOp> = {
        KeyU: 'union',
        KeyD: 'difference',
        KeyI: 'intersection',
        KeyE: 'exclude',
      };
      if (mod && e.altKey && !e.shiftKey && boolOps[e.code]) return run(() => h.boolean(boolOps[e.code]));
      if (mod) {
        if (key === 'z') return run(e.shiftKey ? h.redo : h.undo);
        if (key === 'y') return run(h.redo);
        if (key === 'a' && e.shiftKey) return run(h.addFlexLayout);
        if (key === 'g') return run(e.shiftKey ? h.ungroup : h.group);
        if (key === 'k') return run(e.shiftKey ? h.detach : h.createComponent);
        if (key === 'd') return run(h.duplicate);
        if (key === 'c' && h.hasSelection) return run(h.copy);
        if (key === 'v') return run(h.paste);
        if (e.code === 'BracketRight') return run(h.forward);
        if (e.code === 'BracketLeft') return run(h.backward);
        return;
      }
      if (e.altKey) return;
      if (e.shiftKey && e.code === 'Digit0') return run(h.zoom100);
      if (e.shiftKey && e.code === 'Digit1') return run(h.zoomFit);
      if (e.key === 'Escape') return h.escape();
      if (e.key === 'Enter' && h.hasSelection && !(e.target instanceof HTMLButtonElement)) return run(h.editPath);
      if ((e.key === 'Delete' || e.key === 'Backspace') && h.hasSelection) return run(h.remove);
      if (h.hasSelection && e.key.startsWith('Arrow') && !(e.target instanceof HTMLButtonElement && e.target.closest('[data-layer-row]'))) {
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        return run(() => h.nudge(dx, dy));
      }
      if (e.shiftKey) return;
      const tools: Record<string, DesignTool> = { v: 'select', b: 'board', r: 'rect', e: 'ellipse', t: 'text', p: 'pen' };
      if (tools[key]) return run(() => h.setTool(tools[key]));
      if (key === 'k') run(h.pickImage);
      if (key === 'c') run(h.toggleComments);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
