/** Turns the few colors a project's design shows into every color a discussion page uses. */
import type { DesignLook } from '../api/design';

const HEX = /^#[0-9a-f]{6}$/i;
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const hex = (parts: number[]) => `#${parts.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;

/** `share` of `b` in `a`, 0 to 1. */
const mix = (a: string, b: string, share: number) => {
  const other = rgb(b);
  return hex(rgb(a).map((v, i) => v + (other[i] - v) * share));
};

function luminance(color: string) {
  const [r, g, b] = rgb(color).map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const BLACK = '#000000';
const WHITE = '#ffffff';
const inkOn = (color: string) => (contrast(WHITE, color) >= contrast('#10141c', color) ? WHITE : '#10141c');

/** The color itself when it reads on every ground, or the nearest darker or lighter one that does. */
function readable(color: string, grounds: string[], least: number) {
  const end = contrast(WHITE, grounds[0]) > contrast(BLACK, grounds[0]) ? WHITE : BLACK;
  for (let share = 0; share < 1; share += 0.05) {
    const next = mix(color, end, share);
    if (grounds.every((ground) => contrast(next, ground) >= least)) return next;
  }
  return end;
}

const isGray = (color: string) => Math.max(...rgb(color)) - Math.min(...rgb(color)) < 64;

function accentTokens(accent: string, surface: string) {
  const selected = mix(surface, accent, 0.14);
  const link = readable(accent, [surface, selected], 4.5);
  return {
    '--accent': accent,
    '--accent-secondary': accent,
    '--accent-contrast': inkOn(accent),
    '--gradient-accent': accent,
    '--link': link,
    '--link-strong': link,
    '--bg-selected': selected,
    '--ring': link,
  };
}

export interface PageLook {
  /** The side the design is on. Left out without a design: the person's own theme stays. */
  theme?: 'light' | 'dark';
  tokens: Record<string, string>;
}

/** Without a design only the project's color is used, and only when it is more than a gray. */
export function pageLook(look: DesignLook | null, color: string | undefined, theme: 'light' | 'dark'): PageLook {
  const own = color && HEX.test(color) && !isGray(color) ? color : undefined;
  if (!look || !HEX.test(look.background)) {
    return { tokens: own ? accentTokens(own, theme === 'light' ? '#fbfcfe' : '#141a2b') : {} };
  }
  const page = look.background;
  const light = luminance(page) > 0.18;
  const surface = look.surface ?? mix(page, light ? WHITE : '#8ea0bc', light ? 0.6 : 0.08);
  const end = light ? '#10141c' : '#f5f7fa';
  const grounds = [page, surface];
  const text = look.text && grounds.every((ground) => contrast(look.text!, ground) >= 7) ? look.text : readable(end, grounds, 7);
  const control = mix(surface, text, 0.08);
  const line = look.line && HEX.test(look.line) ? look.line : mix(page, text, 0.16);
  const accent = look.accent ?? own ?? text;
  const faint = [page, surface, control];
  const tokens: Record<string, string> = {
    ...accentTokens(accent, surface),
    '--bg-page': page,
    '--bg-work': page,
    '--bg-shell': page,
    '--bg-surface': surface,
    '--bg-panel': surface,
    '--bg-elevated': surface,
    '--bg-control': control,
    '--bg-field': mix(surface, text, 0.04),
    '--text-primary': text,
    '--text': text,
    '--text-soft': readable(mix(text, page, 0.2), faint, 7),
    '--text-muted': readable(mix(text, page, 0.38), faint, 4.5),
    '--divider': line,
    '--border': line,
    '--border-subtle': line,
    '--border-strong': mix(page, text, 0.32),
    '--frame-bg': surface,
    '--frame-divider': line,
    '--frame-hover': control,
  };
  Object.assign(tokens, {
    '--frame-text-strong': text,
    '--frame-text': tokens['--text-soft'],
    '--frame-icon': tokens['--text-muted'],
    '--frame-label': tokens['--text-muted'],
    '--frame-selected': tokens['--bg-selected'],
    '--frame-focus': tokens['--link'],
  });
  if (look.radius !== null) {
    const corner = Math.min(look.radius, 24);
    tokens['--radius-control'] = tokens['--radius-control-alt'] = `${corner}px`;
    tokens['--radius-md'] = `${Math.min(look.card_radius ?? corner + 4, 28)}px`;
  }
  return { theme: light ? 'light' : 'dark', tokens };
}
