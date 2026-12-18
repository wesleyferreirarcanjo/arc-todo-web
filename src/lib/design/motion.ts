import type {
  DesignDoc, DesignMotion, DesignMotionPreset, DesignNode, MotionCurve, MotionKeyframe, MotionProperty,
  MotionTiming, MotionTrack, MotionTriggerKind, MotionValue,
} from '../../types/design';

/**
 * Native motion: one deterministic evaluator shared by Preview, the timeline, frame inspection and export.
 * Pure functions of (document, trigger, time); playback progress lives in callers and is never saved.
 */

export const MOTION_DEFAULTS: MotionTiming = {
  duration: 300, delay: 0, stagger: 0, iterations: 1, direction: 'normal', easing: 'linear',
};
export const MOTION_MAX_ITERATIONS = 100;
export const MOTION_MAX_MS = 60_000;
export const MOTION_PROPERTIES: MotionProperty[] = ['opacity', 'translate', 'scale', 'rotate', 'fill', 'visible'];
/** Properties that move things; reduced motion jumps them to their final value. */
export const SPATIAL: ReadonlySet<MotionProperty> = new Set(['translate', 'scale', 'rotate']);
const NAMED: Record<string, [number, number, number, number]> = {
  ease: [0.25, 0.1, 0.25, 1], 'ease-in': [0.42, 0, 1, 1], 'ease-out': [0, 0, 0.58, 1], 'ease-in-out': [0.42, 0, 0.58, 1],
};
const HEX_RE = /^#[0-9a-fA-F]{6}$/;

export type MotionDiagnosticCode =
  | 'missing-target' | 'missing-source' | 'missing-motion' | 'missing-preset' | 'cycle'
  | 'invalid-timing' | 'invalid-keyframes' | 'invalid-curve' | 'invalid-value' | 'duplicate';

export interface MotionDiagnostic {
  code: MotionDiagnosticCode;
  message: string;
  motionId: string;
  trackId?: string;
}

export type LayerMotionState = {
  opacity?: number; translate?: [number, number]; scale?: number; rotate?: number; fill?: string; visible?: boolean;
};

export interface MotionFrame {
  /** Evaluated values by layer id, in track order. */
  layers: Record<string, LayerMotionState>;
  diagnostics: MotionDiagnostic[];
  /** End of the last included motion, ms after the trigger. */
  durationMs: number;
}

export type MotionTriggerRef = { motionId: string } | { kind: MotionTriggerKind; sourceId?: string };

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

// ---------- curves ----------

function cubic(x1: number, y1: number, x2: number, y2: number) {
  const at = (a: number, b: number, t: number) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
  const slope = (a: number, b: number, t: number) => 3 * a * (1 - t) ** 2 + 6 * (b - a) * t * (1 - t) + 3 * (1 - b) * t * t;
  return (x: number) => {
    if (x <= 0 || x >= 1) return x <= 0 ? 0 : 1;
    let t = x;
    for (let i = 0; i < 8; i += 1) {
      const d = slope(x1, x2, t);
      if (Math.abs(d) < 1e-6) break;
      t -= (at(x1, x2, t) - x) / d;
    }
    if (!(t >= 0 && t <= 1) || Math.abs(at(x1, x2, t) - x) > 1e-5) {
      let lo = 0, hi = 1;
      for (let i = 0; i < 40; i += 1) {
        t = (lo + hi) / 2;
        if (at(x1, x2, t) < x) lo = t; else hi = t;
      }
    }
    return at(y1, y2, t);
  };
}

/** Closed-form damped spring from 0 to 1; independent of frame rate. `ms` is time since the segment start. */
export function springAt(stiffness: number, damping: number, mass: number, ms: number): number {
  const t = ms / 1000;
  const w0 = Math.sqrt(stiffness / mass);
  const z = damping / (2 * Math.sqrt(stiffness * mass));
  if (z < 1) {
    const wd = w0 * Math.sqrt(1 - z * z);
    return 1 - Math.exp(-z * w0 * t) * (Math.cos(wd * t) + ((z * w0) / wd) * Math.sin(wd * t));
  }
  if (z === 1) return 1 - Math.exp(-w0 * t) * (1 + w0 * t);
  const s = Math.sqrt(z * z - 1);
  const r1 = -w0 * (z - s), r2 = -w0 * (z + s);
  return 1 - (r2 * Math.exp(r1 * t) - r1 * Math.exp(r2 * t)) / (r2 - r1);
}

export function curveError(c: unknown): string | null {
  if (typeof c === 'string') return c === 'linear' || c in NAMED ? null : `Unknown curve "${c}".`;
  if (typeof c !== 'object' || c === null) return 'Curve must be a name, cubic or spring.';
  const o = c as Record<string, unknown>;
  if (o.type === 'cubic') {
    if (![o.x1, o.y1, o.x2, o.y2].every(num)) return 'Cubic curve needs four numbers.';
    if ((o.x1 as number) < 0 || (o.x1 as number) > 1 || (o.x2 as number) < 0 || (o.x2 as number) > 1) {
      return 'Cubic curve x values must be from 0 to 1.';
    }
    return null;
  }
  if (o.type === 'spring') {
    if (!num(o.stiffness) || o.stiffness <= 0 || !num(o.mass) || o.mass <= 0 || !num(o.damping) || o.damping < 0) {
      return 'Spring needs stiffness and mass above 0 and damping of 0 or more.';
    }
    return null;
  }
  return 'Curve must be a name, cubic or spring.';
}

/** Maps segment progress 0..1 to eased progress. `segmentMs` drives springs. Assumes a valid curve. */
export function ease(c: MotionCurve, s: number, segmentMs: number): number {
  if (s <= 0) return 0;
  if (s >= 1) return 1;
  if (c === 'linear') return s;
  if (typeof c === 'string') return cubic(...NAMED[c])(s);
  if (c.type === 'cubic') return cubic(c.x1, c.y1, c.x2, c.y2)(s);
  return springAt(c.stiffness, c.damping, c.mass, s * segmentMs);
}

// ---------- values ----------

export function valueError(property: MotionProperty, v: unknown): string | null {
  switch (property) {
    case 'opacity': return num(v) && v >= 0 && v <= 1 ? null : 'Opacity keys use 0 to 1.';
    case 'scale': return num(v) && v >= 0 ? null : 'Scale keys use 0 or more.';
    case 'rotate': return num(v) ? null : 'Rotate keys use degrees.';
    case 'translate': return Array.isArray(v) && v.length === 2 && v.every(num) ? null : 'Move keys use [x, y] in px.';
    case 'fill': return typeof v === 'string' && HEX_RE.test(v) ? null : 'Color keys use #RRGGBB.';
    case 'visible': return typeof v === 'boolean' ? null : 'Visibility keys use true or false.';
    default: return 'Unknown property.';
  }
}

function hex(n: number) {
  return Math.round(Math.max(0, Math.min(255, n))).toString(16).padStart(2, '0');
}

export function interpolate(property: MotionProperty, a: MotionValue, b: MotionValue, e: number): MotionValue {
  if (property === 'visible') return e >= 1 ? b : a;
  if (property === 'fill') {
    const ch = (v: string, i: number) => parseInt(v.slice(1 + i * 2, 3 + i * 2), 16);
    return '#' + [0, 1, 2].map((i) => hex(ch(a as string, i) + (ch(b as string, i) - ch(a as string, i)) * e)).join('');
  }
  if (property === 'translate') {
    const [ax, ay] = a as [number, number], [bx, by] = b as [number, number];
    return [ax + (bx - ax) * e, ay + (by - ay) * e];
  }
  return (a as number) + ((b as number) - (a as number)) * e;
}

/** Value of a track at directed progress q (0..1 of one iteration). */
export function sampleKeys(property: MotionProperty, keys: MotionKeyframe[], q: number, timing: MotionTiming): MotionValue {
  if (q <= keys[0].offset) return keys[0].value;
  const last = keys[keys.length - 1];
  if (q >= last.offset) return last.value;
  let i = 0;
  while (keys[i + 1].offset < q) i += 1;
  const a = keys[i], b = keys[i + 1];
  const span = b.offset - a.offset;
  return interpolate(property, a.value, b.value, ease(a.easing ?? timing.easing, (q - a.offset) / span, span * timing.duration));
}

// ---------- timing ----------

const TIMING_KEYS = ['duration', 'delay', 'stagger', 'iterations', 'direction', 'easing'] as const;

/** Defaults, then the named preset, then the motion's own fields (explicit overrides win). */
export function resolveTiming(m: Partial<MotionTiming> & { presetId?: string }, presets: DesignMotionPreset[] = []): MotionTiming {
  const preset = m.presetId ? presets.find((p) => p.id === m.presetId) : undefined;
  const out = { ...MOTION_DEFAULTS } as Record<string, unknown>;
  for (const src of [preset, m]) {
    if (!src) continue;
    for (const k of TIMING_KEYS) if (src[k] !== undefined) out[k] = src[k];
  }
  return out as unknown as MotionTiming;
}

/** Target order for stagger: first appearance in the track list. */
export function staggerIndex(tracks: MotionTrack[]): Map<string, number> {
  const order = new Map<string, number>();
  for (const t of tracks) if (!order.has(t.targetId)) order.set(t.targetId, order.size);
  return order;
}

/** Trigger to end of the last iteration of the last target, ms. */
export function motionLength(m: DesignMotion, t: MotionTiming): number {
  return t.delay + Math.max(0, staggerIndex(m.tracks).size - 1) * t.stagger + t.duration * t.iterations;
}

/** Directed progress of one target at `local` ms after its own start (delay and stagger already removed). */
export function directedProgress(local: number, t: MotionTiming): number {
  const end = t.duration * t.iterations;
  let iter: number, p: number;
  if (local <= 0) { iter = 0; p = 0; }
  else if (local >= end) { iter = t.iterations - 1; p = 1; }
  else { iter = Math.floor(local / t.duration); p = (local - iter * t.duration) / t.duration; }
  const reversed = t.direction === 'reverse' || (t.direction === 'alternate' && iter % 2 === 1);
  return reversed ? 1 - p : p;
}

// ---------- validation ----------

function ids(n: DesignNode, into: Set<string>) {
  into.add(n.id);
  for (const c of n.children ?? []) ids(c, into);
}

/** Problems in a board's motion list. Empty means every motion can play. */
export function checkBoardMotion(board: DesignNode, presets: DesignMotionPreset[] = [], presetsKnown = false): MotionDiagnostic[] {
  const out: MotionDiagnostic[] = [];
  const list = Array.isArray(board.motion) ? board.motion : [];
  const layers = new Set<string>();
  ids(board, layers);
  const seen = new Set<string>();
  const byId = new Map(list.map((m) => [m.id, m]));
  for (const m of list) {
    const add = (code: MotionDiagnosticCode, message: string, trackId?: string) => out.push({ code, message, motionId: m.id, trackId });
    if (seen.has(m.id)) add('duplicate', `Motion id "${m.id}" is used twice.`);
    seen.add(m.id);
    const trig = m.trigger;
    if (!trig || !['load', 'click', 'hover', 'focus', 'press', 'after'].includes(trig.kind)) add('invalid-timing', `"${m.name}" has an unknown trigger.`);
    else if (trig.kind === 'after') {
      if (!trig.motionId || !byId.has(trig.motionId)) add('missing-motion', `"${m.name}" waits for a motion that no longer exists.`);
    } else if (trig.kind !== 'load' && (!trig.sourceId || !layers.has(trig.sourceId))) {
      add('missing-source', `"${m.name}" starts from a layer that no longer exists.`);
    }
    if (m.presetId && presetsKnown && !presets.some((p) => p.id === m.presetId)) {
      add('missing-preset', `"${m.name}" uses a deleted preset; its own timing is used.`);
    }
    const t = resolveTiming(m, presets);
    if (!num(t.duration) || t.duration <= 0 || t.duration > MOTION_MAX_MS) add('invalid-timing', `"${m.name}" needs a duration from 1 to ${MOTION_MAX_MS} ms.`);
    if (!num(t.delay) || t.delay < 0 || t.delay > MOTION_MAX_MS || !num(t.stagger) || t.stagger < 0 || t.stagger > MOTION_MAX_MS) {
      add('invalid-timing', `"${m.name}" needs delay and stagger from 0 to ${MOTION_MAX_MS} ms.`);
    }
    if (!Number.isInteger(t.iterations) || t.iterations < 1 || t.iterations > MOTION_MAX_ITERATIONS) {
      add('invalid-timing', `"${m.name}" can repeat 1 to ${MOTION_MAX_ITERATIONS} times.`);
    }
    if (!['normal', 'reverse', 'alternate'].includes(t.direction)) add('invalid-timing', `"${m.name}" has an unknown direction.`);
    const curve = curveError(t.easing);
    if (curve) add('invalid-curve', `"${m.name}": ${curve}`);
    const pairs = new Set<string>();
    for (const tr of Array.isArray(m.tracks) ? m.tracks : []) {
      if (!layers.has(tr.targetId)) { add('missing-target', `"${m.name}" animates a layer that no longer exists.`, tr.id); continue; }
      if (!MOTION_PROPERTIES.includes(tr.property)) { add('invalid-value', `"${m.name}" animates an unknown property.`, tr.id); continue; }
      const pair = tr.targetId + '|' + tr.property;
      if (pairs.has(pair)) add('duplicate', `"${m.name}" animates ${tr.property} of one layer twice.`, tr.id);
      pairs.add(pair);
      const keys = Array.isArray(tr.keyframes) ? tr.keyframes : [];
      if (!keys.length) add('invalid-keyframes', `"${m.name}" has a track without keys.`, tr.id);
      keys.forEach((k, i) => {
        if (!num(k.offset) || k.offset < 0 || k.offset > 1 || (i > 0 && k.offset <= keys[i - 1].offset)) {
          add('invalid-keyframes', `"${m.name}" keys must be in time order between start and end.`, tr.id);
        }
        const v = valueError(tr.property, k.value);
        if (v) add('invalid-value', `"${m.name}": ${v}`, tr.id);
        const c = k.easing === undefined ? null : curveError(k.easing);
        if (c) add('invalid-curve', `"${m.name}": ${c}`, tr.id);
      });
    }
  }
  // `after` chains must not loop back on themselves.
  for (const m of list) {
    const path = new Set<string>();
    let cur: DesignMotion | undefined = m;
    while (cur?.trigger?.kind === 'after') {
      if (path.has(cur.id)) { out.push({ code: 'cycle', message: `"${m.name}" is part of a loop of motions that start each other.`, motionId: m.id }); break; }
      path.add(cur.id);
      cur = byId.get(cur.trigger.motionId ?? '');
    }
  }
  return out;
}

// ---------- evaluation ----------

export function boardsWithMotion(doc: DesignDoc): DesignNode[] {
  const out: DesignNode[] = [];
  const walk = (n: DesignNode) => {
    if (n.motion?.length) out.push(n);
    n.children?.forEach(walk);
  };
  doc.nodes.forEach(walk);
  return out;
}

function matches(m: DesignMotion, trigger: MotionTriggerRef) {
  if ('motionId' in trigger) return m.id === trigger.motionId;
  return m.trigger?.kind === trigger.kind && (trigger.kind === 'load' || m.trigger.sourceId === trigger.sourceId);
}

/**
 * Values of every layer animated by `trigger` at `timeMs` after it fired. Motions that start `after` a matched
 * motion are chained in. Invalid motions are skipped and reported; they never break the others.
 * Reduced motion: spatial tracks and autoplay (`load`) motions show their final state; fades still play.
 */
export function evaluateMotion(
  doc: DesignDoc, trigger: MotionTriggerRef, timeMs: number, reducedMotion: boolean, presets: DesignMotionPreset[] = [],
): MotionFrame {
  const frame: MotionFrame = { layers: {}, diagnostics: [], durationMs: 0 };
  for (const board of boardsWithMotion(doc)) {
    const problems = checkBoardMotion(board, presets);
    frame.diagnostics.push(...problems);
    const broken = new Set(problems.filter((p) => p.code !== 'missing-target' && p.code !== 'missing-preset' && !p.trackId).map((p) => p.motionId));
    const badTracks = new Set(problems.filter((p) => p.trackId).map((p) => p.trackId));
    const list = board.motion!.filter((m) => !broken.has(m.id));
    const starts = new Map<string, number>();
    const queue = list.filter((m) => matches(m, trigger));
    queue.forEach((m) => starts.set(m.id, 0));
    for (let i = 0; i < queue.length; i += 1) {
      const m = queue[i];
      const end = starts.get(m.id)! + motionLength(m, resolveTiming(m, presets));
      for (const next of list) {
        if (next.trigger.kind === 'after' && next.trigger.motionId === m.id && !starts.has(next.id)) {
          starts.set(next.id, end);
          queue.push(next);
        }
      }
    }
    for (const m of queue) {
      const t = resolveTiming(m, presets);
      const start = starts.get(m.id)!;
      frame.durationMs = Math.max(frame.durationMs, start + motionLength(m, t));
      const order = staggerIndex(m.tracks);
      const endQ = directedProgress(Infinity, t);
      for (const tr of m.tracks) {
        if (badTracks.has(tr.id)) continue;
        const snap = reducedMotion && (SPATIAL.has(tr.property) || m.trigger.kind === 'load');
        const local = timeMs - start - t.delay - order.get(tr.targetId)! * t.stagger;
        const q = snap ? endQ : directedProgress(local, t);
        const state = (frame.layers[tr.targetId] ??= {});
        (state as Record<string, MotionValue>)[tr.property] = sampleKeys(tr.property, tr.keyframes, q, t);
      }
    }
  }
  return frame;
}

/** Inline style for an evaluated layer; used by Preview and the editor scrubber. */
export function motionStyle(s: LayerMotionState): Record<string, string> {
  const style: Record<string, string> = {};
  if (s.opacity !== undefined) style.opacity = String(s.opacity);
  if (s.translate) style.translate = `${s.translate[0]}px ${s.translate[1]}px`;
  if (s.scale !== undefined) style.scale = String(s.scale);
  if (s.rotate !== undefined) style.rotate = `${s.rotate}deg`;
  if (s.fill !== undefined) style.backgroundColor = s.fill;
  if (s.visible !== undefined) style.visibility = s.visible ? 'visible' : 'hidden';
  return style;
}
