import type { DesignFill, DesignNode, DesignStroke, FlexLayout } from '../../types/design';
import { defaultFlex } from './layout';
import { createNode, DEFAULT_TEXT } from './nodeDefaults';
import { checkOps, withIds, type DesignOp } from './review';

/**
 * Live Paste (#arc-1033): turns clipboard text into proposal ops without running anything.
 * Native proposals are validated as-is. Markup is read with an inert DOMParser document (no scripts,
 * no network, never mounted) and only simple containers, text and buttons with local styles map to layers.
 */

export const LIVE_PASTE_MAX = 500_000;
const MAX_MARKUP_NODES = 400;

export type LivePasteResult =
  | { ok: true; source: 'paste' | 'markup'; label: string; ops: DesignOp[]; baseVersion: number; warnings: string[] }
  | { ok: false; error: string };

export interface PasteTarget {
  baseVersion: number;
  /** Board that receives converted markup; null puts it on the page. */
  parentId: string | null;
  at: { x: number; y: number };
}

export function parseLivePaste(input: string, target: PasteTarget): LivePasteResult {
  const text = input.trim();
  if (!text) return { ok: false, error: 'Paste a proposal or some HTML first.' };
  if (text.length > LIVE_PASTE_MAX) return { ok: false, error: 'This paste is too large. Paste up to 500 KB.' };
  if (text.startsWith('{') || text.startsWith('[')) return parseNative(text, target);
  if (text.startsWith('<')) return parseMarkup(text, target);
  return { ok: false, error: 'Paste a JSON proposal from your agent, or HTML and CSS.' };
}

function parseNative(text: string, target: PasteTarget): LivePasteResult {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: "This isn't valid JSON. Copy the agent's whole reply block." };
  }
  const envelope = Array.isArray(data) ? { ops: data } : (data as Record<string, unknown>);
  if (!Array.isArray(data) && envelope.arcDesignProposal !== 1) {
    return { ok: false, error: 'Unknown proposal format. Expected "arcDesignProposal": 1.' };
  }
  const problem = checkOps(envelope.ops);
  if (problem) return { ok: false, error: problem };
  const base = envelope.baseVersion;
  if (base !== undefined && (typeof base !== 'number' || !Number.isInteger(base) || base < 1)) {
    return { ok: false, error: 'baseVersion must be the page version number.' };
  }
  const label = typeof envelope.label === 'string' && envelope.label.trim() ? envelope.label.trim().slice(0, 80) : 'Pasted proposal';
  return {
    ok: true,
    source: 'paste',
    label,
    ops: withIds(envelope.ops as DesignOp[]),
    baseVersion: (base as number | undefined) ?? target.baseVersion,
    warnings: base !== undefined && base !== target.baseVersion ? ['Made for an older version of this page.'] : [],
  };
}

// ---------------------------------------------------------------------------------------------
// Markup

const BLOCKED = new Set([
  'script', 'iframe', 'object', 'embed', 'frame', 'frameset', 'link', 'meta', 'base', 'noscript',
  'form', 'input', 'textarea', 'select', 'video', 'audio', 'canvas', 'svg', 'math', 'template', 'img', 'picture', 'source',
]);
const TEXT_TAGS = new Set(['p', 'span', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'label', 'strong', 'em', 'b', 'i', 'small', 'a', 'li', 'code']);
const CONTAINER_TAGS = new Set(['div', 'section', 'header', 'footer', 'main', 'nav', 'article', 'aside', 'ul', 'ol', 'li', 'body']);
const HEADING_SIZE: Record<string, number> = { h1: 32, h2: 24, h3: 20, h4: 18, h5: 16, h6: 14 };
const NAMED: Record<string, string> = { white: '#FFFFFF', black: '#000000', red: '#FF0000', blue: '#0000FF', green: '#008000', gray: '#808080', grey: '#808080' };

type Styles = Record<string, string>;

function parseDeclarations(css: string, warnings: Set<string>): Styles {
  const out: Styles = {};
  for (const part of css.split(';')) {
    const colon = part.indexOf(':');
    if (colon < 0) continue;
    const prop = part.slice(0, colon).trim().toLowerCase();
    const value = part.slice(colon + 1).trim();
    if (!prop || !value) continue;
    if (/url\s*\(|expression\s*\(|@import|javascript:/i.test(value)) {
      warnings.add(`Removed "${prop}" because it loads an external resource.`);
      continue;
    }
    out[prop] = value;
  }
  return out;
}

/** `.class` and `tag` rules from <style>; anything fancier is reported and skipped. */
function parseStyleSheets(doc: Document, warnings: Set<string>): Map<string, Styles> {
  const rules = new Map<string, Styles>();
  for (const el of Array.from(doc.querySelectorAll('style'))) {
    const css = (el.textContent ?? '').replace(/\/\*[\s\S]*?\*\//g, '');
    if (/@import/i.test(css)) warnings.add('Removed @import; pasted CSS never loads other files.');
    for (const m of css.matchAll(/([^{}@]+)\{([^{}]*)\}/g)) {
      for (const sel of m[1].split(',').map((s) => s.trim())) {
        if (!/^(\.[\w-]+|[a-z][a-z0-9]*)$/i.test(sel)) {
          warnings.add(`Skipped the CSS rule "${sel}". Only .class and tag rules convert.`);
          continue;
        }
        rules.set(sel.toLowerCase(), { ...rules.get(sel.toLowerCase()), ...parseDeclarations(m[2], warnings) });
      }
    }
  }
  return rules;
}

function hex2(n: number) {
  return Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0').toUpperCase();
}

/** Solid colors only: #rgb, #rrggbb, #rrggbbaa, rgb(), rgba() and a few names. */
export function parseColor(value: string): DesignFill | null {
  const v = value.trim().toLowerCase();
  if (v === 'transparent') return { color: '#000000', opacity: 0 };
  if (NAMED[v]) return { color: NAMED[v], opacity: 1 };
  let m = /^#([0-9a-f]{3})$/.exec(v);
  if (m) return { color: `#${m[1].split('').map((c) => c + c).join('').toUpperCase()}`, opacity: 1 };
  m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/.exec(v);
  if (m) return { color: `#${m[1].toUpperCase()}`, opacity: m[2] ? parseInt(m[2], 16) / 255 : 1 };
  m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)$/.exec(v);
  if (m) {
    const a = m[4] === undefined ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
    return { color: `#${hex2(+m[1])}${hex2(+m[2])}${hex2(+m[3])}`, opacity: Math.max(0, Math.min(1, a)) };
  }
  return null;
}

const px = (v: string | undefined): number | null => {
  if (!v) return null;
  const m = /^(-?[\d.]+)(px)?$/.exec(v.trim());
  return m ? parseFloat(m[1]) : null;
};

function box4(v: string | undefined): [number, number, number, number] | null {
  if (!v) return null;
  const parts = v.trim().split(/\s+/).map(px);
  if (parts.some((p) => p === null)) return null;
  const [a, b = a, c = a, d = b] = parts as number[];
  return [a, b, c, d];
}

const ALIGN: Record<string, FlexLayout['alignItems']> = { 'flex-start': 'start', start: 'start', center: 'center', 'flex-end': 'end', end: 'end', stretch: 'stretch' };
const JUSTIFY: Record<string, FlexLayout['justifyContent']> = {
  'flex-start': 'start', start: 'start', center: 'center', 'flex-end': 'end', end: 'end',
  'space-between': 'space-between', 'space-around': 'space-around', 'space-evenly': 'space-evenly',
};

interface Ctx {
  sheet: Map<string, Styles>;
  warnings: Set<string>;
  count: number;
}

function stylesOf(el: Element, ctx: Ctx): Styles {
  const out: Styles = { ...ctx.sheet.get(el.tagName.toLowerCase()) };
  for (const cls of Array.from(el.classList)) Object.assign(out, ctx.sheet.get(`.${cls.toLowerCase()}`));
  Object.assign(out, parseDeclarations(el.getAttribute('style') ?? '', ctx.warnings));
  return out;
}

function checkAttributes(el: Element, ctx: Ctx) {
  for (const attr of Array.from(el.attributes)) {
    if (/^on/i.test(attr.name)) ctx.warnings.add(`Removed the ${attr.name} handler; pasted code never runs.`);
    else if ((attr.name === 'href' || attr.name === 'src') && /^\s*(javascript|data|vbscript):/i.test(attr.value)) {
      ctx.warnings.add(`Removed an unsafe ${attr.name} link.`);
    }
  }
}

function paint(s: Styles, ctx: Ctx): { fill: DesignFill | null; stroke: DesignStroke | null; radius: number } {
  const bg = s['background-color'] ?? s.background;
  const fill = bg ? parseColor(bg) : null;
  if (bg && !fill) ctx.warnings.add(`Background "${bg}" isn't a solid color, so it was left out.`);
  let stroke: DesignStroke | null = null;
  const border = s.border;
  if (border && border !== 'none' && border !== '0') {
    const m = /^([\d.]+)px\s+(solid|dashed)\s+(.+)$/.exec(border.trim());
    const color = m ? parseColor(m[3]) : null;
    if (m && color) stroke = { color: color.color, width: parseFloat(m[1]), style: m[2] as 'solid' | 'dashed' };
    else ctx.warnings.add(`Border "${border}" was left out. Use "1px solid #hex".`);
  }
  return { fill, stroke, radius: px(s['border-radius']) ?? 0 };
}

function textNode(el: Element, s: Styles, inherited: Styles): DesignNode {
  const tag = el.tagName.toLowerCase();
  const content = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
  const fontSize = px(s['font-size'] ?? inherited['font-size']) ?? HEADING_SIZE[tag] ?? DEFAULT_TEXT.fontSize;
  const weightRaw = s['font-weight'] ?? inherited['font-weight'] ?? (HEADING_SIZE[tag] || tag === 'strong' || tag === 'b' ? '700' : '400');
  const fontWeight = weightRaw === 'bold' ? 700 : weightRaw === 'normal' ? 400 : Number(weightRaw) || 400;
  const color = parseColor(s.color ?? inherited.color ?? '')?.color ?? DEFAULT_TEXT.color;
  const align = (s['text-align'] ?? inherited['text-align']) as 'left' | 'center' | 'right' | undefined;
  return createNode('text', {
    name: content.slice(0, 40) || 'Text',
    w: Math.min(800, Math.max(10, Math.round(content.length * fontSize * 0.55))),
    h: Math.round(fontSize * DEFAULT_TEXT.lineHeight),
    text: {
      ...DEFAULT_TEXT,
      content,
      fontSize,
      fontWeight,
      color,
      align: align === 'center' || align === 'right' ? align : 'left',
    },
  });
}

const INHERITED = ['color', 'font-size', 'font-weight', 'text-align'];

function convert(el: Element, inherited: Styles, inLayout: boolean, ctx: Ctx): DesignNode | null {
  const tag = el.tagName.toLowerCase();
  if (tag === 'style') return null;
  if (BLOCKED.has(tag)) {
    ctx.warnings.add(
      tag === 'script' ? 'Removed a script; pasted code never runs.'
        : tag === 'img' || tag === 'picture' ? "Images in markup aren't imported. Add them with the Image tool."
          : `Removed <${tag}>; it isn't supported.`,
    );
    return null;
  }
  if (!CONTAINER_TAGS.has(tag) && !TEXT_TAGS.has(tag) && tag !== 'button') {
    ctx.warnings.add(`<${tag}> isn't supported, so it was left out.`);
    return null;
  }
  ctx.count += 1;
  if (ctx.count > MAX_MARKUP_NODES) return null;
  checkAttributes(el, ctx);
  const s = stylesOf(el, ctx);
  const nextInherited = { ...inherited };
  for (const k of INHERITED) if (s[k]) nextInherited[k] = s[k];
  const elements = Array.from(el.children).filter((c) => c.tagName.toLowerCase() !== 'style');
  const isText = tag !== 'button' && elements.length === 0;
  const item = inLayout ? { layoutItem: { sizingH: 'hug' as const, sizingV: 'hug' as const, absolute: false } } : {};

  if (isText) {
    if (!(el.textContent ?? '').trim()) return null;
    return { ...textNode(el, s, nextInherited), ...item };
  }

  const { fill, stroke, radius } = paint(s, ctx);
  const layout = defaultFlex();
  layout.direction = tag === 'button' || s['flex-direction'] === 'row' || (s.display === 'flex' && !s['flex-direction']) ? 'row' : 'column';
  if (s['flex-direction'] === 'column') layout.direction = 'column';
  const gap = px(s.gap);
  if (gap !== null) layout.gap = { row: gap, column: gap };
  else layout.gap = { row: 0, column: 0 };
  layout.padding = box4(s.padding) ?? (tag === 'button' ? [8, 16, 8, 16] : [0, 0, 0, 0]);
  layout.alignItems = ALIGN[s['align-items'] ?? ''] ?? (tag === 'button' ? 'center' : 'start');
  layout.justifyContent = JUSTIFY[s['justify-content'] ?? ''] ?? (tag === 'button' ? 'center' : 'start');

  const children: DesignNode[] = [];
  if (tag === 'button' && elements.length === 0) {
    const label = textNode(el, {}, nextInherited);
    if (label.text?.content) children.push({ ...label, layoutItem: { sizingH: 'hug', sizingV: 'hug', absolute: false } });
  } else {
    for (const child of elements) {
      const node = convert(child, nextInherited, true, ctx);
      if (node) children.push(node);
    }
  }
  const w = px(s.width);
  const h = px(s.height);
  const board = createNode('board', {
    name: el.getAttribute('aria-label') ?? (tag === 'button' ? 'Button' : tag.charAt(0).toUpperCase() + tag.slice(1)),
    w: w ?? 320,
    h: h ?? 48,
    fill: fill ?? (tag === 'button' ? { color: '#1B2230', opacity: 1 } : null),
    stroke,
    radius,
    clip: false,
    layout,
    children,
    ...(tag === 'button' ? { interaction: { kind: 'button' as const, label: (el.textContent ?? '').trim().slice(0, 80) } } : {}),
  });
  if (inLayout) {
    board.layoutItem = { sizingH: w === null ? 'hug' : 'fixed', sizingV: h === null ? 'hug' : 'fixed', absolute: false };
  } else {
    board.sizing = { h: w === null ? 'hug' : 'fixed', v: h === null ? 'hug' : 'fixed' };
  }
  return board;
}

function parseMarkup(text: string, target: PasteTarget): LivePasteResult {
  if (typeof DOMParser === 'undefined') return { ok: false, error: 'Markup paste needs a browser.' };
  // DOMParser builds an inert document: scripts never run and nothing is fetched.
  const doc = new DOMParser().parseFromString(text, 'text/html');
  const ctx: Ctx = { sheet: new Map(), warnings: new Set(), count: 0 };
  ctx.sheet = parseStyleSheets(doc, ctx.warnings);
  const roots = Array.from(doc.body.children).filter((el) => el.tagName.toLowerCase() !== 'style');
  // Head-level blocked elements (e.g. <script> before <body>) are reported too.
  for (const el of Array.from(doc.head.children)) {
    const tag = el.tagName.toLowerCase();
    if (BLOCKED.has(tag)) ctx.warnings.add(tag === 'script' ? 'Removed a script; pasted code never runs.' : `Removed <${tag}>; it isn't supported.`);
  }
  const nodes = roots.map((el) => convert(el, {}, false, ctx)).filter((n): n is DesignNode => n !== null);
  if (ctx.count > MAX_MARKUP_NODES) return { ok: false, error: `Markup can convert up to ${MAX_MARKUP_NODES} elements at a time.` };
  if (nodes.length === 0) return { ok: false, error: 'Nothing in this markup converts to layers.' };
  let x = target.at.x;
  const ops: DesignOp[] = nodes.map((node) => {
    const placed = target.parentId ? node : { ...node, x, y: target.at.y };
    x += node.w + 40;
    return { op: 'add', parent_id: target.parentId, node: placed };
  });
  const first = nodes[0];
  return {
    ok: true,
    source: 'markup',
    label: `Imported ${first.name}${nodes.length > 1 ? ` and ${nodes.length - 1} more` : ''}`,
    ops: withIds(ops),
    baseVersion: target.baseVersion,
    warnings: [...ctx.warnings],
  };
}
