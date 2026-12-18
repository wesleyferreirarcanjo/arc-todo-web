import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { evaluateMotion, motionStyle, type MotionTriggerRef } from '../../lib/design/motion';
import type { DesignDoc, DesignMotionPreset } from '../../types/design';

type Run = { trigger: MotionTriggerRef; start: number };

const reduced = () => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const key = (t: MotionTriggerRef) => JSON.stringify(t);

/**
 * Plays saved motion onto rendered layers (`[data-node-id]` inside `root`) by writing inline styles only.
 * Playback state stays here; the document is never changed.
 */
export function useMotionPlayer(root: RefObject<HTMLElement | null>, doc: DesignDoc, presets: DesignMotionPreset[] = []) {
  const docRef = useRef(doc);
  const presetsRef = useRef(presets);
  docRef.current = doc;
  presetsRef.current = presets;
  const runs = useRef<Run[]>([]);
  const frame = useRef(0);
  const pausedAt = useRef<number | null>(null);
  /** Inline styles as React rendered them, restored by `stop`. */
  const touched = useRef(new Map<HTMLElement, Record<string, string>>());
  const [state, setState] = useState<'idle' | 'playing' | 'paused'>('idle');

  /** Writes the frame at `now` and reports whether anything is still moving. */
  const paint = useCallback((now: number) => {
    const el = root.current;
    let moving = false;
    for (const run of runs.current) {
      const f = evaluateMotion(docRef.current, run.trigger, now - run.start, reduced(), presetsRef.current);
      if (now - run.start < f.durationMs) moving = true;
      for (const [id, s] of Object.entries(f.layers)) {
        const target = el?.querySelector<HTMLElement>(`[data-node-id="${CSS.escape(id)}"]`);
        if (!target) continue;
        const style = motionStyle(s);
        const saved = touched.current.get(target) ?? {};
        for (const k of Object.keys(style)) {
          if (!(k in saved)) saved[k] = target.style[k as 'opacity'];
        }
        touched.current.set(target, saved);
        Object.assign(target.style, style);
      }
    }
    return moving;
  }, [root]);

  const loop = useCallback(() => {
    cancelAnimationFrame(frame.current);
    const tick = (now: number) => {
      if (paint(now)) frame.current = requestAnimationFrame(tick);
      else setState('idle');
    };
    frame.current = requestAnimationFrame(tick);
    setState('playing');
  }, [paint]);

  /** Starts (or restarts) the motion for a trigger. Returns false when nothing listens to it. */
  const fire = useCallback((trigger: MotionTriggerRef) => {
    if (!evaluateMotion(docRef.current, trigger, 0, false, presetsRef.current).durationMs) return false;
    const now = pausedAt.current ?? performance.now();
    runs.current = [...runs.current.filter((r) => key(r.trigger) !== key(trigger)), { trigger, start: now }];
    if (pausedAt.current === null) loop();
    else paint(now);
    return true;
  }, [loop, paint]);

  const pause = useCallback(() => {
    if (pausedAt.current !== null) return;
    cancelAnimationFrame(frame.current);
    pausedAt.current = performance.now();
    setState('paused');
  }, []);

  const resume = useCallback(() => {
    if (pausedAt.current === null) return;
    const shift = performance.now() - pausedAt.current;
    runs.current = runs.current.map((r) => ({ ...r, start: r.start + shift }));
    pausedAt.current = null;
    loop();
  }, [loop]);

  const replay = useCallback(() => {
    const now = performance.now();
    pausedAt.current = null;
    runs.current = runs.current.map((r) => ({ ...r, start: now }));
    loop();
  }, [loop]);

  /** Shows one trigger at a fixed time (timeline scrubbing); stops any playback. */
  const seek = useCallback((trigger: MotionTriggerRef, ms: number) => {
    cancelAnimationFrame(frame.current);
    const now = performance.now();
    runs.current = [{ trigger, start: now - ms }];
    pausedAt.current = now;
    paint(now);
    setState('paused');
  }, [paint]);

  /** Drops every run and puts the rendered styles back. */
  const stop = useCallback(() => {
    cancelAnimationFrame(frame.current);
    for (const [el, saved] of touched.current) Object.assign(el.style, saved);
    touched.current.clear();
    runs.current = [];
    pausedAt.current = null;
    setState('idle');
  }, []);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  return { state, fire, pause, resume, replay, seek, stop, hasRuns: () => runs.current.length > 0 };
}
