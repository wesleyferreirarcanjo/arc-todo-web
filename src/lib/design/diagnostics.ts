import type { DesignNode } from '../../types/design';
import { isInFlow } from './layout';

export interface Box { x: number; y: number; w: number; h: number }

/** What the renderer measured on the settled board; boxes are board-relative pixels. */
export interface Measured {
  boxes: Map<string, Box>;
  /** Text layers whose content does not fit their fixed box. */
  truncated: Set<string>;
  /** Image layers whose asset is missing or failed to decode. */
  brokenImages: Set<string>;
}

export type Severity = 'error' | 'warning' | 'review';

export interface Finding {
  code: 'text-truncated' | 'clipped' | 'outside' | 'overlap' | 'contrast' | 'missing-main' | 'deleted-main' | 'missing-asset';
  severity: Severity;
  nodeId: string;
  message: string;
  region: Box;
  evidence?: Record<string, number | string>;
}

export interface FindingGroup {
  code: Finding['code'];
  severity: Severity;
  count: number;
  nodeIds: string[];
  message: string;
  region: Box;
  evidence?: Finding['evidence'];
}

const EPS = 0.5;
// ponytail: sibling overlap is O(n²) per parent; parents with more children are skipped. Upgrade: sweep line.
const MAX_SIBLINGS = 200;

const contains = (a: Box, b: Box) =>
  b.x >= a.x - EPS && b.y >= a.y - EPS && b.x + b.w <= a.x + a.w + EPS && b.y + b.h <= a.y + a.h + EPS;
const intersection = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

export function unionBox(boxes: Box[]): Box {
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  const r = Math.max(...boxes.map((b) => b.x + b.w));
  const btm = Math.max(...boxes.map((b) => b.y + b.h));
  return { x, y, w: r - x, h: btm - y };
}

function luminance(hex: string): number | null {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) return null;
  const [r, g, b] = [m[1], m[2], m[3]].map((h) => {
    const c = parseInt(h, 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio of two #RRGGBB colors, or null when either is not a plain hex color. */
export function contrastRatio(a: string, b: string): number | null {
  const la = luminance(a);
  const lb = luminance(b);
  if (la === null || lb === null) return null;
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** A painted surface below later layers: a known solid color, or unknown (gradient, image, translucent). */
interface Paint { box: Box; color: string | null }

/**
 * Layout findings for a settled board. Declared intent is respected: a board with visible
 * overflow, an absolute layer inside a layout and a layer stacked fully inside another are not issues.
 */
export function diagnose(root: DesignNode, m: Measured): Finding[] {
  const out: Finding[] = [];
  const paints: Paint[] = [];
  const add = (f: Omit<Finding, 'region'>, box: Box | undefined) => { if (box) out.push({ ...f, region: box }); };

  function visit(node: DesignNode, parent: DesignNode | null, opacity: number) {
    if (!node.visible) return;
    const box = m.boxes.get(node.id);
    const alpha = opacity * (node.opacity ?? 1);
    if (node.view?.instanceOf && node.view.deleted) {
      add(node.type === 'rect' && !node.children
        ? { code: 'missing-main', severity: 'error', nodeId: node.id, message: `${node.name} has no main component; a placeholder is shown.` }
        : { code: 'deleted-main', severity: 'warning', nodeId: node.id, message: `${node.name} follows a deleted main component.` }, box);
    }
    if (node.type === 'image' && m.brokenImages.has(node.id)) {
      add({ code: 'missing-asset', severity: 'error', nodeId: node.id, message: `${node.name} has no image to show.` }, box);
    }
    if (node.type === 'text' && m.truncated.has(node.id)) {
      add({ code: 'text-truncated', severity: 'error', nodeId: node.id, message: `${node.name} is cut off; its text does not fit.` }, box);
    }
    if (node.type === 'text' && node.text && box && alpha >= 1) {
      const under = [...paints].reverse().find((p) => contains(p.box, box));
      const ratio = under?.color ? contrastRatio(node.text.color, under.color) : null;
      const large = node.text.fontSize >= 24 || (node.text.fontSize >= 18.66 && Number(node.text.fontWeight) >= 700);
      const min = large ? 3 : 4.5;
      if (ratio !== null && ratio < min) {
        add({ code: 'contrast', severity: 'error', nodeId: node.id,
          message: `${node.name} has contrast ${ratio.toFixed(2)}:1; it needs ${min}:1.`,
          evidence: { ratio: Math.round(ratio * 100) / 100, minimum: min, color: node.text.color, background: under!.color! } }, box);
      }
    }
    if (box && node.type !== 'text' && node.type !== 'group') {
      const solid = node.fill && node.fill.opacity >= 1 && alpha >= 1 && !node.gradient && node.type !== 'ellipse' && node.type !== 'image';
      const covers = solid || node.gradient || node.type === 'image' || (node.fill && node.fill.opacity > 0);
      if (covers) paints.push({ box, color: solid ? node.fill!.color : null });
    }

    const parentBox = parent ? m.boxes.get(parent.id) : undefined;
    if (parent?.type === 'board' && box && parentBox && !contains(parentBox, box) && parent.clip !== false) {
      if (intersection(parentBox, box) === 0) {
        add({ code: 'outside', severity: 'review', nodeId: node.id, message: `${node.name} sits outside ${parent.name} and is not visible.` }, box);
      } else {
        add({ code: 'clipped', severity: 'warning', nodeId: node.id, message: `${node.name} is partly cut off by ${parent.name}.` }, box);
      }
    }

    const kids = (node.children ?? []).filter((c) => c.visible && c.type !== 'group');
    if (node.type !== 'group' && kids.length <= MAX_SIBLINGS) {
      for (let i = 0; i < kids.length; i++) {
        for (let j = i + 1; j < kids.length; j++) {
          const a = kids[i], b = kids[j];
          const ba = m.boxes.get(a.id), bb = m.boxes.get(b.id);
          if (!ba || !bb || intersection(ba, bb) <= 1 || contains(ba, bb) || contains(bb, ba)) continue;
          const flowA = isInFlow(a, node.layout), flowB = isInFlow(b, node.layout);
          if (node.layout && (!flowA || !flowB)) continue;
          add({ code: 'overlap', severity: node.layout ? 'warning' : 'review', nodeId: b.id,
            message: `${b.name} overlaps ${a.name}.`, evidence: { other: a.id } }, unionBox([ba, bb]));
        }
      }
    }
    for (const child of node.children ?? []) visit(child, node.type === 'group' ? parent : node, alpha);
  }

  visit(root, null, 1);
  return out;
}

const RANK: Record<Severity, number> = { error: 0, warning: 1, review: 2 };

/** Repeated findings collapse to one entry per code and severity: counts and ids first, details on demand. */
export function groupFindings(findings: Finding[], maxIds = 20): FindingGroup[] {
  const groups = new Map<string, Finding[]>();
  for (const f of findings) {
    const key = `${f.severity}:${f.code}`;
    groups.set(key, [...(groups.get(key) ?? []), f]);
  }
  return [...groups.values()]
    .map((list) => ({
      code: list[0].code,
      severity: list[0].severity,
      count: list.length,
      nodeIds: list.slice(0, maxIds).map((f) => f.nodeId),
      message: list.length === 1 ? list[0].message : `${list[0].message} (+${list.length - 1} more)`,
      region: unionBox(list.map((f) => f.region)),
      evidence: list[0].evidence,
    }))
    .sort((a, b) => RANK[a.severity] - RANK[b.severity] || b.count - a.count);
}
