import type { CSSProperties } from 'react';
import type { DesignNode, DesignRunStyle, DesignText, DesignTextRun } from '../../types/design';
import { fontStack } from './nodeDefaults';
import { safePaint } from './inspect';

export const BLEND_MODES = [
  'multiply', 'screen', 'overlay', 'darken', 'lighten', 'color-dodge', 'color-burn', 'hard-light',
  'soft-light', 'difference', 'exclusion', 'hue', 'saturation', 'color', 'luminosity', 'plus-lighter',
] as const;

const FILTERS = /^(?:blur|brightness|contrast|saturate|grayscale|sepia|invert|opacity|hue-rotate|drop-shadow|rgba?)$/;
const CLIPS = /^(?:inset|circle|ellipse|polygon)$/;

/** The API validates these on save; drafts and proposals reach the screen before that. */
function safeCss(value: unknown, names: RegExp): string | undefined {
  if (typeof value !== 'string' || value.length > 4096 || !/^[a-z0-9#.,%() /-]+$/i.test(value) || value.includes('/*')) return undefined;
  const fns = [...value.matchAll(/([\w-]+) *\(/g)];
  return fns.length > 0 && fns.every((m) => names.test(m[1])) ? value : undefined;
}
const safeFilter = (v: unknown) => safeCss(v, FILTERS);
const safeSettings = (v: unknown) =>
  typeof v === 'string' && /^(?:"[^"\\]{4}" -?[\d.]+(?:, ?)?)+$/.test(v) ? v : undefined;

/** Rotation, or any other 2D transform, around the layer's own centre. */
export function transformCss(n: Pick<DesignNode, 'rotation' | 'matrix'>): string | undefined {
  const m = n.matrix;
  if (Array.isArray(m) && m.length === 4 && m.every(Number.isFinite)) return `matrix(${m.join(', ')}, 0, 0)`;
  return n.rotation ? `rotate(${n.rotation}deg)` : undefined;
}

/** How the whole layer is composited with what is under it. */
export function effectCss(n: DesignNode): CSSProperties {
  return {
    mixBlendMode: n.blend && (BLEND_MODES as readonly string[]).includes(n.blend) ? n.blend : undefined,
    filter: safeFilter(n.filter),
    clipPath: safeCss(n.clipPath, CLIPS),
    isolation: n.isolate ? 'isolate' : undefined,
  };
}

export const backdropCss = (n: DesignNode): CSSProperties => {
  const value = safeFilter(n.backdropFilter);
  return value ? { backdropFilter: value, WebkitBackdropFilter: value } : {};
};

const lettering = (gradient: unknown): CSSProperties => {
  const image = safePaint(gradient);
  return image
    ? { backgroundImage: image, WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent', WebkitTextFillColor: 'transparent' }
    : {};
};

function sharedTextCss(t: DesignRunStyle): CSSProperties {
  const d = t.decoration;
  return {
    fontStyle: t.italic ? 'italic' : undefined,
    textDecorationLine: d?.line,
    textDecorationColor: d?.color ?? undefined,
    textDecorationStyle: d?.style ?? undefined,
    textDecorationThickness: d?.thickness ? `${d.thickness}px` : undefined,
    textUnderlineOffset: d?.offset != null ? `${d.offset}px` : undefined,
    textShadow: safePaint(t.shadow),
    WebkitTextStroke: t.outline ? `${t.outline.width}px ${t.outline.color}` : undefined,
    fontFeatureSettings: safeSettings(t.features),
    fontVariationSettings: safeSettings(t.variation),
  };
}

/** Styling beyond the base text fields; `gradient` paints the letters. */
export const richTextCss = (t: DesignText, gradient?: string | null): CSSProperties => ({
  ...sharedTextCss(t),
  ...lettering(gradient),
});

export function runCss(r: DesignTextRun): CSSProperties {
  const style: CSSProperties = {
    ...sharedTextCss(r),
    color: r.color ?? undefined,
    WebkitTextFillColor: r.color ?? undefined,
    fontFamily: r.fontFamily ? fontStack(r.fontFamily) : undefined,
    fontSize: r.fontSize ?? undefined,
    fontWeight: r.fontWeight ?? undefined,
    letterSpacing: r.letterSpacing ?? undefined,
    backgroundColor: r.background ?? undefined,
    verticalAlign: r.script ?? undefined,
    ...(r.italic === false ? { fontStyle: 'normal' } : {}),
    ...lettering(r.gradient),
  };
  return style;
}

/** Runs that still spell the content. Content replaced without its runs, as in a copy's label, is drawn plain. */
export function runsOf(t: DesignText): DesignTextRun[] | null {
  if (!Array.isArray(t.runs) || !t.runs.length) return null;
  return t.runs.map((r) => r.text).join('') === t.content ? t.runs : null;
}

/** New content with the styling kept: the changed characters take the style of the run they were typed in. */
export function withContent(t: DesignText, content: string): DesignText {
  const runs = runsOf(t);
  if (!runs || content === t.content) return { ...t, content };
  const max = Math.min(t.content.length, content.length);
  let head = 0;
  while (head < max && t.content[head] === content[head]) head++;
  let tail = 0;
  while (tail < max - head && t.content[t.content.length - 1 - tail] === content[content.length - 1 - tail]) tail++;
  const added = content.slice(head, content.length - tail), end = t.content.length - tail;
  let at = 0, placed = false;
  const next: DesignTextRun[] = [];
  runs.forEach((r, i) => {
    const from = at, to = at + r.text.length;
    at = to;
    const before = r.text.slice(0, Math.max(0, Math.min(head, to) - from)), after = r.text.slice(Math.max(0, Math.max(end, from) - from));
    const mine = !placed && (head <= to || i === runs.length - 1);
    if (mine) placed = true;
    const text = before + (mine ? added : '') + after;
    if (text) next.push({ ...r, text });
  });
  return { ...t, content, runs: next };
}

/** A style set on the whole layer replaces that style in its parts. */
export function withTextStyle(t: DesignText, patch: Partial<DesignText>): DesignText {
  const runs = t.runs?.map((r) => {
    const next = { ...r } as Record<string, unknown>;
    for (const k of Object.keys(patch)) if (k !== 'content' && k !== 'runs') delete next[k];
    if ('color' in patch) delete next.gradient;
    return next as unknown as DesignTextRun;
  });
  const plain = runs?.every((r) => Object.keys(r).length === 1);
  return { ...t, ...patch, ...(t.runs ? { runs: plain ? undefined : runs } : {}) };
}
