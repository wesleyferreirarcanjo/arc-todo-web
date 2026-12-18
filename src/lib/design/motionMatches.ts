import type { DesignNode } from '../../types/design';

export interface MotionMatches {
  /** [layer on the source board, layer on the target board]; each id appears once. */
  pairs: [string, string][];
  /** Fade out / fade in with no shared geometry. */
  unmatchedFrom: string[];
  unmatchedTo: string[];
  warnings: string[];
}

/** Layer id → name path from below the board ("Card/Title"). */
function paths(board: DesignNode): Map<string, string> {
  const out = new Map<string, string>();
  const walk = (n: DesignNode, prefix: string) => {
    for (const c of n.children ?? []) {
      const p = prefix ? `${prefix}/${c.name}` : c.name;
      out.set(c.id, p);
      walk(c, p);
    }
  };
  walk(board, '');
  return out;
}

/**
 * Smart Animate matching between two boards (screens or variants): manual pairs first, then equal stable ids,
 * then name paths that are unique on both sides. Ambiguous or unmatched layers fade, with the reason in `warnings`.
 */
export function resolveMatches(from: DesignNode, to: DesignNode, manualPairs: Record<string, string> = {}): MotionMatches {
  const a = paths(from), b = paths(to);
  const usedA = new Set<string>(), usedB = new Set<string>();
  const pairs: [string, string][] = [];
  const warnings: string[] = [];
  const pair = (x: string, y: string) => { pairs.push([x, y]); usedA.add(x); usedB.add(y); };

  for (const [x, y] of Object.entries(manualPairs)) {
    if (!a.has(x) || !b.has(y)) { warnings.push(`Manual pair ${a.get(x) ?? x} → ${b.get(y) ?? y} points at a deleted layer.`); continue; }
    if (usedB.has(y)) { warnings.push(`${b.get(y)} is already paired; ${a.get(x)} fades instead.`); continue; }
    pair(x, y);
  }
  for (const x of a.keys()) if (!usedA.has(x) && b.has(x) && !usedB.has(x)) pair(x, x);

  const count = (m: Map<string, string>, used: Set<string>) => {
    const c = new Map<string, string[]>();
    for (const [id, p] of m) if (!used.has(id)) c.set(p, [...(c.get(p) ?? []), id]);
    return c;
  };
  const ca = count(a, usedA), cb = count(b, usedB);
  for (const [p, xs] of ca) {
    const ys = cb.get(p);
    if (!ys) continue;
    if (xs.length === 1 && ys.length === 1) pair(xs[0], ys[0]);
    else warnings.push(`${xs.length + ys.length} layers are named ${p}; pair them by hand or they fade.`);
  }
  return {
    pairs,
    unmatchedFrom: [...a.keys()].filter((x) => !usedA.has(x)),
    unmatchedTo: [...b.keys()].filter((y) => !usedB.has(y)),
    warnings,
  };
}
