import type { DesignMotion, DesignMotionPreset, DesignNode, MotionCurve, MotionProperty, MotionValue } from '../../types/design';
import { SPATIAL, motionLength, resolveTiming, springAt, staggerIndex } from './motion';

export type MotionExportFormat = 'css' | 'waapi';

export interface ExportedTrack {
  targetId: string;
  property: string;
  keyframes: { offset: number; value: string; easing: string }[];
  delay: number;
  duration: number;
  iterations: number;
  direction: string;
  /** Jumps to its final state under reduced motion. */
  snap: boolean;
}

export interface MotionExport {
  code: string;
  tracks: ExportedTrack[];
  notes: string[];
  warnings: string[];
}

const CSS_PROP: Record<MotionProperty, string> = {
  opacity: 'opacity', translate: 'translate', scale: 'scale', rotate: 'rotate', fill: 'background-color', visible: 'visibility',
};
const JS_PROP: Record<MotionProperty, string> = {
  opacity: 'opacity', translate: 'translate', scale: 'scale', rotate: 'rotate', fill: 'backgroundColor', visible: 'visibility',
};
const SPRING_SAMPLES = 20;

/** Only [A-Za-z0-9_-] survives into generated names and selectors. */
const slug = (s: string) => s.replace(/[^A-Za-z0-9_-]/g, '_');
const round = (n: number) => Math.round(n * 10000) / 10000;

export function cssValue(property: MotionProperty, v: MotionValue): string {
  if (property === 'translate') return `${round((v as number[])[0])}px ${round((v as number[])[1])}px`;
  if (property === 'rotate') return `${round(v as number)}deg`;
  if (property === 'visible') return v ? 'visible' : 'hidden';
  return typeof v === 'number' ? String(round(v)) : String(v);
}

/** CSS easing for a segment; springs become a sampled `linear()` and report it. */
export function cssEasing(c: MotionCurve, segmentMs: number, warn: (w: string) => void): string {
  if (typeof c === 'string') return c;
  if (c.type === 'cubic') return `cubic-bezier(${[c.x1, c.y1, c.x2, c.y2].map(round).join(', ')})`;
  warn(`Springs export as linear() with ${SPRING_SAMPLES + 1} samples; values between samples are approximate.`);
  const pts = Array.from({ length: SPRING_SAMPLES + 1 }, (_, i) =>
    i === SPRING_SAMPLES ? 1 : round(springAt(c.stiffness, c.damping, c.mass, (i / SPRING_SAMPLES) * segmentMs)));
  return `linear(${pts.join(', ')})`;
}

/** Start of each motion after the trigger, following `after` chains from `rootId`. */
function chainStarts(list: DesignMotion[], rootId: string, presets: DesignMotionPreset[]): Map<string, number> {
  const starts = new Map([[rootId, 0]]);
  const queue = list.filter((m) => m.id === rootId);
  for (let i = 0; i < queue.length; i += 1) {
    const end = starts.get(queue[i].id)! + motionLength(queue[i], resolveTiming(queue[i], presets));
    for (const n of list) {
      if (n.trigger.kind === 'after' && n.trigger.motionId === queue[i].id && !starts.has(n.id)) {
        starts.set(n.id, end);
        queue.push(n);
      }
    }
  }
  return starts;
}

/**
 * Developer handoff for one motion and everything chained after it. Uses the evaluator's timing definitions:
 * offsets, delays, stagger, iterations and direction match what Preview plays at the same time.
 */
export function exportMotion(board: DesignNode, motionId: string, format: MotionExportFormat, presets: DesignMotionPreset[] = []): MotionExport {
  const list = board.motion ?? [];
  const root = list.find((m) => m.id === motionId);
  const warnings = new Set<string>();
  const warn = (w: string) => warnings.add(w);
  if (!root) return { code: '', tracks: [], notes: [], warnings: ['This motion no longer exists.'] };
  const starts = chainStarts(list, motionId, presets);
  const tracks: ExportedTrack[] = [];
  for (const m of list.filter((x) => starts.has(x.id))) {
    const t = resolveTiming(m, presets);
    const order = staggerIndex(m.tracks);
    for (const tr of m.tracks) {
      const keys = tr.keyframes.map((k, i) => {
        const next = tr.keyframes[i + 1];
        const segment = next ? (next.offset - k.offset) * t.duration : 0;
        const easing = tr.property === 'visible' ? 'step-end' : cssEasing(k.easing ?? t.easing, segment, warn);
        return { offset: round(k.offset), value: cssValue(tr.property, k.value), easing };
      });
      if (keys[0].offset > 0) keys.unshift({ ...keys[0], offset: 0, easing: 'linear' });
      if (keys[keys.length - 1].offset < 1) keys.push({ ...keys[keys.length - 1], offset: 1, easing: 'linear' });
      tracks.push({
        targetId: tr.targetId, property: tr.property, keyframes: keys,
        delay: starts.get(m.id)! + t.delay + order.get(tr.targetId)! * t.stagger,
        duration: t.duration, iterations: t.iterations, direction: t.direction,
        snap: SPATIAL.has(tr.property) || m.trigger.kind === 'load',
      });
    }
  }
  if (root.trigger.kind !== 'load') {
    warn(`Starts on ${root.trigger.kind}. The export only describes the animation; start it from your own ${root.trigger.kind} handler.`);
  }
  const notes = [
    'Mark each animated element with data-motion="<layer id>" as listed in the selectors.',
    format === 'css'
      ? 'Add the is-playing class to the board root to start; remove and re-add it to replay.'
      : 'Call playMotion(root) to start; it returns the animations so you can pause(), reverse() or cancel() them.',
    'Cancel running animations before starting again and on unmount, so interrupted runs do not stack.',
    'Gestures such as drag or swipe need your own input code to drive currentTime.',
    'No runtime dependency: CSS animations and element.animate() are built into browsers.',
  ];
  const sel = (id: string) => `[data-motion="${slug(id)}"]`;
  let code: string;
  if (format === 'css') {
    const name = (i: number) => `arc-${slug(motionId)}-${i}`;
    const blocks = tracks.map((tr, i) => `@keyframes ${name(i)} {\n${tr.keyframes.map((k) =>
      `  ${round(k.offset * 100)}% { ${CSS_PROP[tr.property as MotionProperty]}: ${k.value}; animation-timing-function: ${k.easing}; }`).join('\n')}\n}`);
    const byTarget = new Map<string, number[]>();
    tracks.forEach((tr, i) => byTarget.set(tr.targetId, [...(byTarget.get(tr.targetId) ?? []), i]));
    const rule = (snap: boolean) => [...byTarget].map(([id, idx]) => `.is-playing ${sel(id)} {\n  animation: ${idx.map((i) => {
      const tr = tracks[i];
      const zero = snap && tr.snap;
      return `${name(i)} ${zero ? 0 : tr.duration}ms linear ${zero ? 0 : tr.delay}ms ${tr.iterations} ${tr.direction} both`;
    }).join(',\n    ')};\n}`).join('\n');
    code = `${blocks.join('\n')}\n${rule(false)}\n@media (prefers-reduced-motion: reduce) {\n${rule(true)}\n}\n`;
  } else {
    const calls = tracks.map((tr) => `    [${JSON.stringify(sel(tr.targetId))}, ${JSON.stringify(tr.keyframes.map((k) =>
      ({ offset: k.offset, [JS_PROP[tr.property as MotionProperty]]: k.value, easing: k.easing })))}, ${tr.duration}, ${tr.delay}, ${tr.iterations}, ${JSON.stringify(tr.direction)}, ${tr.snap}],`);
    code = `export function playMotion(root = document) {\n  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;\n  return [\n${calls.join('\n')}\n  ].flatMap(([selector, keyframes, duration, delay, iterations, direction, snap]) => {\n    const el = root.querySelector(selector);\n    if (!el) return [];\n    const zero = reduce && snap;\n    return [el.animate(keyframes, { duration: zero ? 0 : duration, delay: zero ? 0 : delay, iterations, direction, fill: 'both' })];\n  });\n}\n`;
  }
  return { code, tracks, notes, warnings: [...warnings] };
}

