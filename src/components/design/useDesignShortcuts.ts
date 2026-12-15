import { useEffect, useRef } from 'react';
import type { DesignTool } from './Canvas';

export interface ShortcutHandlers {
  enabled: boolean;
  hasSelection: boolean;
  setTool: (tool: DesignTool) => void;
  pickImage: () => void;
  group: () => void;
  ungroup: () => void;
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
  zoom100: () => void;
  zoomFit: () => void;
  toggleComments: () => void;
  /** Comments or history is open: only C and Escape work. */
  locked: boolean;
}

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

function inTextField(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
  );
}

/** Penpot/Figma shortcut set; ignored while typing. Cmd on macOS, Ctrl elsewhere. */
export function useDesignShortcuts(handlers: ShortcutHandlers): void {
  const ref = useRef(handlers);
  ref.current = handlers;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const h = ref.current;
      if (!h.enabled || inTextField(e.target) || e.isComposing) return;
      if (document.querySelector('[role="dialog"]')) return;
      const mod = isMac ? e.metaKey : e.ctrlKey;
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

      if (mod) {
        if (key === 'z') return run(e.shiftKey ? h.redo : h.undo);
        if (key === 'y') return run(h.redo);
        if (key === 'g') return run(e.shiftKey ? h.ungroup : h.group);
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
      if ((e.key === 'Delete' || e.key === 'Backspace') && h.hasSelection) return run(h.remove);
      if (h.hasSelection && e.key.startsWith('Arrow') && !(e.target instanceof HTMLButtonElement && e.target.closest('[data-layer-row]'))) {
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        return run(() => h.nudge(dx, dy));
      }
      if (e.shiftKey) return;
      const tools: Record<string, DesignTool> = { v: 'select', b: 'board', r: 'rect', e: 'ellipse', t: 'text' };
      if (tools[key]) return run(() => h.setTool(tools[key]));
      if (key === 'k') run(h.pickImage);
      if (key === 'c') run(h.toggleComments);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
