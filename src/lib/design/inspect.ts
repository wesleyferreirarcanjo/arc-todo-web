import type { DesignNode } from '../../types/design';

/** Layout fields added by the layout card; read loosely so older docs still inspect. */
interface LayoutLike {
  type: 'flex' | 'grid';
  direction?: string;
  wrap?: boolean;
  gap?: { row: number; column: number };
  padding?: number[];
  alignItems?: string;
  justifyContent?: string;
  columns?: { kind: string; value: number }[];
  rows?: { kind: string; value: number }[];
}

type Inspectable = DesignNode & {
  layout?: LayoutLike;
  layoutItem?: { sizingH?: string; sizingV?: string; absolute?: boolean };
  path?: { d: string; fillRule?: string };
  bool?: { d: string };
};

const FLEX_KEYWORD: Record<string, string> = { start: 'flex-start', end: 'flex-end' };
const px = (n: number) => `${Math.round(n * 100) / 100}px`;

function rgba(hex: string, opacity: number): string {
  if (opacity >= 1) return hex;
  const n = Number.parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${Math.round(opacity * 100) / 100})`;
}

function track(t: { kind: string; value: number }): string {
  if (t.kind === 'fr') return `${t.value}fr`;
  if (t.kind === 'percent') return `${t.value}%`;
  if (t.kind === 'auto') return 'auto';
  return px(t.value);
}

function layoutLines(layout: LayoutLike): string[] {
  const out: string[] = [];
  if (layout.type === 'grid') {
    out.push('display: grid;');
    if (layout.columns?.length) out.push(`grid-template-columns: ${layout.columns.map(track).join(' ')};`);
    if (layout.rows?.length) out.push(`grid-template-rows: ${layout.rows.map(track).join(' ')};`);
  } else {
    out.push('display: flex;');
    if (layout.direction) out.push(`flex-direction: ${layout.direction};`);
    if (layout.wrap) out.push('flex-wrap: wrap;');
  }
  const { row = 0, column = 0 } = layout.gap ?? {};
  if (row || column) out.push(`gap: ${row === column ? px(row) : `${px(row)} ${px(column)}`};`);
  const pad = layout.padding;
  if (pad && pad.some((v) => v)) {
    const same = pad.every((v) => v === pad[0]);
    out.push(`padding: ${same ? px(pad[0]) : pad.map(px).join(' ')};`);
  }
  if (layout.alignItems) out.push(`align-items: ${FLEX_KEYWORD[layout.alignItems] ?? layout.alignItems};`);
  if (layout.justifyContent) out.push(`justify-content: ${FLEX_KEYWORD[layout.justifyContent] ?? layout.justifyContent};`);
  return out;
}

/** One `property: value;` per line, only non-default values. */
export function nodeToCss(node: DesignNode, parent: DesignNode | null): string {
  const n = node as Inspectable;
  const p = parent as Inspectable | null;
  const lines: string[] = [];
  const flexParent = p?.layout?.type === 'flex' && !n.layoutItem?.absolute ? p.layout : null;
  const inFlow = Boolean(p?.layout) && !n.layoutItem?.absolute;

  if (p && !inFlow) lines.push('position: absolute;', `left: ${px(n.x)};`, `top: ${px(n.y)};`);

  const rowMain = flexParent ? !flexParent.direction?.startsWith('column') : false;
  const sizing = { w: n.layoutItem?.sizingH, h: n.layoutItem?.sizingV };
  let flexGrow = false;
  let stretch = false;
  const dims: [string, number, 'w' | 'h'][] = [['width', n.w, 'w'], ['height', n.h, 'h']];
  for (const [prop, value, axis] of dims) {
    const mode = inFlow ? sizing[axis] : undefined;
    if (mode === 'hug') continue;
    if (mode === 'fill') {
      if (flexParent && rowMain === (axis === 'w')) flexGrow = true;
      else stretch = true;
      continue;
    }
    lines.push(`${prop}: ${px(value)};`);
  }
  if (flexGrow) lines.push('flex: 1 1 0;');
  if (stretch) lines.push('align-self: stretch;');

  if (n.type === 'text' && n.text) {
    const t = n.text;
    const family = /[\s,]/.test(t.fontFamily) ? `"${t.fontFamily}"` : t.fontFamily;
    lines.push(
      `font-family: ${family};`,
      `font-size: ${px(t.fontSize)};`,
      `font-weight: ${t.fontWeight};`,
      `line-height: ${t.lineHeight};`,
    );
    if (t.letterSpacing) lines.push(`letter-spacing: ${px(t.letterSpacing)};`);
    lines.push(`color: ${t.color};`, `text-align: ${t.align};`);
  } else if (n.fill && n.type !== 'image') {
    lines.push(`background: ${rgba(n.fill.color, n.fill.opacity)};`);
  }
  if (n.type === 'image' && n.image) lines.push(`object-fit: ${n.image.fit === 'fill' ? 'fill' : n.image.fit};`);

  if (n.stroke && n.stroke.width > 0) {
    lines.push(`border: ${px(n.stroke.width)} ${n.stroke.style} ${n.stroke.color};`);
  }
  if (n.type === 'ellipse') lines.push('border-radius: 50%;');
  else if (Array.isArray(n.radius)) lines.push(`border-radius: ${n.radius.map(px).join(' ')};`);
  else if (n.radius > 0) lines.push(`border-radius: ${px(n.radius)};`);

  if (n.opacity !== 1) lines.push(`opacity: ${Math.round(n.opacity * 100) / 100};`);
  if (n.rotation) lines.push(`transform: rotate(${Math.round(n.rotation * 100) / 100}deg);`);
  if (n.type === 'board' && n.clip) lines.push('overflow: hidden;');
  if (n.layout) lines.push(...layoutLines(n.layout));
  return lines.join('\n');
}

/** Paths and boolean shapes only; null for everything else. */
export function nodeToSvg(node: DesignNode): string | null {
  const n = node as Inspectable;
  const d = (n.type as string) === 'path' ? n.path?.d : (n.type as string) === 'bool' ? n.bool?.d : undefined;
  if (!d) return null;
  const w = Math.round(n.w * 100) / 100;
  const h = Math.round(n.h * 100) / 100;
  const attrs = [`d="${d}"`];
  attrs.push(n.fill ? `fill="${n.fill.color}"` : 'fill="none"');
  if (n.fill && n.fill.opacity < 1) attrs.push(`fill-opacity="${n.fill.opacity}"`);
  if (n.path?.fillRule === 'evenodd') attrs.push('fill-rule="evenodd"');
  if (n.stroke && n.stroke.width > 0) {
    attrs.push(`stroke="${n.stroke.color}"`, `stroke-width="${n.stroke.width}"`);
    if (n.stroke.style === 'dashed') attrs.push('stroke-dasharray="4 4"');
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><path ${attrs.join(' ')}/></svg>`;
}
