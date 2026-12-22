import type {
  DesignComponent,
  DesignDoc,
  DesignNode,
  DesignOverrides,
} from '../../types/design';
import { newId } from './nodeDefaults';

export type ComponentMap = Map<string, DesignComponent>;
export type LiveMains = Map<string, DesignNode>;

const MAX_DEPTH = 8;
const PAINT_KEYS = ['fill', 'stroke', 'opacity', 'visible', 'image'] as const;
/** Fields of an instance that are its own box, edited directly and never overridden. */
export const INSTANCE_OWN_KEYS = ['x', 'y', 'w', 'h', 'rotation', 'name', 'locked'] as const;

export const CYCLE_MESSAGE = "A component can't contain a copy of itself.";

/** Mains found in a doc, by component id. */
export function collectMains(nodes: DesignNode[], into: LiveMains = new Map()): LiveMains {
  for (const n of nodes) {
    if (n.mainComponentId) into.set(n.mainComponentId, n);
    if (n.children) collectMains(n.children, into);
  }
  return into;
}

/** Server components with the open page's mains on top (they may not be saved yet). */
export function mergeComponents(
  server: DesignComponent[],
  liveMains: LiveMains,
  pageId: string | null,
): ComponentMap {
  const map: ComponentMap = new Map(server.map((c) => [c.id, c]));
  for (const [id, node] of liveMains) {
    const { path, name } = splitName(node.name);
    const prev = map.get(id);
    map.set(id, {
      id,
      name,
      path,
      main_page_id: pageId,
      main_node_id: node.id,
      tree: node,
      deleted_at: null,
      updated_at: prev?.updated_at ?? '',
    });
  }
  return map;
}

/** `Buttons / Primary` becomes path `Buttons` and name `Primary`. */
export function splitName(full: string): { path: string; name: string } {
  const parts = full.split(' / ').map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) return { path: '', name: full.trim() || 'Component' };
  const name = parts.pop() as string;
  return { path: parts.join(' / '), name };
}

export const fullName = (c: Pick<DesignComponent, 'name' | 'path'>): string =>
  c.path ? `${c.path} / ${c.name}` : c.name;

function targets(node: DesignNode, into: Set<string>): void {
  if (node.type === 'instance' && node.componentId) into.add(node.componentId);
  node.children?.forEach((c) => targets(c, into));
}

/** Name of a component that contains a copy of itself (directly or through others), else null. */
export function findCycle(components: { id: string; name: string; tree: DesignNode }[]): string | null {
  const edges = new Map<string, Set<string>>();
  for (const c of components) {
    const t = new Set<string>();
    targets(c.tree, t);
    edges.set(c.id, t);
  }
  const names = new Map(components.map((c) => [c.id, c.name]));
  const state = new Map<string, 1 | 2>();
  const visit = (id: string): string | null => {
    if (state.get(id) === 2) return null;
    if (state.get(id) === 1) return names.get(id) ?? id;
    state.set(id, 1);
    for (const t of edges.get(id) ?? []) {
      if (!edges.has(t)) continue;
      const hit = visit(t);
      if (hit) return hit;
    }
    state.set(id, 2);
    return null;
  };
  for (const id of edges.keys()) {
    const hit = visit(id);
    if (hit) return hit;
  }
  return null;
}

/** True when making `tree` the main of `componentId` would put a copy of a component inside itself. */
export function wouldCreateCycle(componentId: string, tree: DesignNode, components: ComponentMap): boolean {
  const list = [...components.values()]
    .filter((c) => c.id !== componentId)
    .map((c) => ({ id: c.id, name: c.name, tree: c.tree }));
  list.push({ id: componentId, name: tree.name, tree });
  return findCycle(list) !== null;
}

/** Whether any main in `doc` closes a cycle with the known components. */
export function docHasCycle(doc: DesignDoc, components: ComponentMap): boolean {
  const mains = collectMains(doc.nodes);
  if (mains.size === 0) return false;
  const list = [...components.values()]
    .filter((c) => !mains.has(c.id))
    .map((c) => ({ id: c.id, name: c.name, tree: c.tree }));
  for (const [id, node] of mains) list.push({ id, name: node.name, tree: node });
  return findCycle(list) !== null;
}

/** Applies the allowed override keys of `patch` onto `node`. */
function applyOverride(node: DesignNode, patch: Partial<DesignNode> | undefined): DesignNode {
  if (!patch) return node;
  const next: DesignNode = { ...node };
  for (const k of PAINT_KEYS) {
    if (k in patch) (next as unknown as Record<string, unknown>)[k] = patch[k] ?? (k === 'visible' ? true : null);
  }
  if (patch.text && node.text) next.text = { ...node.text, ...patch.text };
  return next;
}

export function overriddenFields(patch: Partial<DesignNode> | undefined): string[] {
  if (!patch) return [];
  const out: string[] = PAINT_KEYS.filter((k) => k in patch);
  if (patch.text) {
    for (const k of Object.keys(patch.text)) out.push(`text.${k}`);
  }
  return out;
}

const subOverrides = (ovr: DesignOverrides, key: string): DesignOverrides => {
  const out: DesignOverrides = {};
  const prefix = `${key}/`;
  for (const [k, v] of Object.entries(ovr)) if (k.startsWith(prefix)) out[k.slice(prefix.length)] = v;
  return out;
};

interface Ctx {
  components: ComponentMap;
  liveMains: LiveMains;
}

function sourceTree(componentId: string, ctx: Ctx): { tree: DesignNode; deleted: boolean } | null {
  const live = ctx.liveMains.get(componentId);
  if (live) return { tree: live, deleted: false };
  const c = ctx.components.get(componentId);
  return c ? { tree: c.tree, deleted: Boolean(c.deleted_at) } : null;
}

function buildInner(node: DesignNode, scopeId: string, ovr: DesignOverrides, ctx: Ctx, depth: number): DesignNode {
  const id = `${scopeId}/${node.id}`;
  if (node.type === 'instance') {
    const merged: DesignOverrides = { ...(node.overrides ?? {}), ...subOverrides(ovr, node.id) };
    const own = ovr[node.id];
    const box = own ? applyOverride({ ...node }, own) : node;
    const expanded = expandInstance({ ...box, id }, ctx, merged, depth + 1);
    return { ...expanded, view: { ...expanded.view, inner: true } };
  }
  const patched = applyOverride(node, ovr[node.id]);
  const out: DesignNode = { ...patched, id, view: { inner: true, overridden: overriddenFields(ovr[node.id]) } };
  delete out.mainComponentId;
  if (node.children) out.children = node.children.map((c) => buildInner(c, scopeId, ovr, ctx, depth));
  return out;
}

/** Scales a copy's layers to its box. A fixed-size layer inside an auto layout keeps its own size, like in the editor. */
function scaleTree(
  node: DesignNode, ox: number, oy: number, bx: number, by: number, boxSx: number, boxSy: number, inLayout: boolean,
): DesignNode {
  const item = node.layoutItem;
  const flows = inLayout && !item?.absolute;
  const sx = flows && (item?.sizingH ?? 'fixed') === 'fixed' ? 1 : boxSx;
  const sy = flows && (item?.sizingV ?? 'fixed') === 'fixed' ? 1 : boxSy;
  const scaled: DesignNode = {
    ...node,
    x: bx + (node.x - ox) * sx,
    y: by + (node.y - oy) * sy,
    ...(node.type === 'text' ? {} : { w: node.w * sx, h: node.h * sy }),
  };
  if (node.children) {
    // Boards open their own frame; groups share the frame of the nearest board.
    scaled.children = node.children.map((c) =>
      node.type === 'board'
        ? scaleTree(c, 0, 0, 0, 0, sx, sy, Boolean(node.layout))
        : scaleTree(c, ox, oy, bx, by, sx, sy, false),
    );
  }
  return scaled;
}

const placeholder = (inst: DesignNode): DesignNode => ({
  id: inst.id,
  type: 'rect',
  name: inst.name,
  x: inst.x,
  y: inst.y,
  w: inst.w,
  h: inst.h,
  rotation: inst.rotation,
  opacity: inst.opacity,
  visible: inst.visible,
  locked: inst.locked,
  fill: { color: '#E5E8EE', opacity: 1 },
  stroke: { color: '#8A93A5', width: 1, style: 'dashed' },
  radius: 4,
  view: { instanceOf: inst.componentId, deleted: true, overridden: [] },
});

export function variantTree(tree: DesignNode, name?: string): DesignNode {
  if (!name || !Array.isArray(tree.variants)) return tree;
  const variant = tree.variants.find((v) => v?.name === name);
  if (!variant?.changes || !(variant.w > 0 && variant.h > 0)) return tree;
  function visit(node: DesignNode): DesignNode {
    const patch = variant!.changes[node.id];
    const next = { ...node };
    if (patch && typeof patch === 'object') {
      for (const key of ['x', 'y', 'w', 'h', 'opacity', 'visible', 'radius', 'fill', 'stroke', 'gradient',
        'boxShadow', 'blend', 'filter', 'backdropFilter', 'clipPath', 'matrix', 'isolate', 'layout', 'layoutItem', 'sizing', 'clip', 'control', 'disclosure', 'variant', 'interaction'] as const) {
        if (Object.prototype.hasOwnProperty.call(patch, key)) Object.assign(next, { [key]: patch[key] ?? undefined });
      }
      if (patch.text && node.text) next.text = { ...node.text, ...patch.text, content: node.text.content };
    }
    if (node.children) next.children = node.children.map(visit);
    return next;
  }
  return { ...visit(tree), w: variant.w, h: variant.h, variant: name };
}

function expandInstance(inst: DesignNode, ctx: Ctx, ovr: DesignOverrides, depth: number): DesignNode {
  const componentId = inst.componentId ?? '';
  const src = depth <= MAX_DEPTH ? sourceTree(componentId, ctx) : null;
  if (!src) return placeholder(inst);
  const main = variantTree(src.tree, inst.variant);
  const root = applyOverride(main, ovr[main.id]);
  const sx = main.w > 0 ? inst.w / main.w : 1;
  const sy = main.h > 0 ? inst.h / main.h : 1;
  const kids = main.children?.map((c) => buildInner(c, inst.id, ovr, ctx, depth));
  // A full-width label wraps inside the resized button's padding, independent of the sample label.
  if (main.layout && kids?.length === 1 && kids[0].text?.autoSize === 'height') {
    const [, right, , left] = main.layout.padding;
    const inset = left + right + (main.stroke?.width ?? 0) * 2;
    if (Math.abs(kids[0].w + inset - main.w) < 0.1) kids[0].w = Math.max(0, inst.w - inset);
  }
  const frame = main.type === 'group' ? { ox: main.x, oy: main.y, bx: inst.x, by: inst.y } : { ox: 0, oy: 0, bx: 0, by: 0 };
  const children =
    kids && (sx !== 1 || sy !== 1 || main.type === 'group')
      ? kids.map((k) => scaleTree(k, frame.ox, frame.oy, frame.bx, frame.by, sx, sy, Boolean(main.layout)))
      : kids;
  const out: DesignNode = {
    ...root,
    id: inst.id,
    name: inst.name,
    x: inst.x,
    y: inst.y,
    w: inst.w,
    h: inst.h,
    rotation: inst.rotation,
    layoutItem: inst.layoutItem,
    interaction: inst.interaction ?? main.interaction,
    opacity: inst.opacity,
    visible: inst.visible,
    locked: inst.locked,
    view: {
      instanceOf: componentId,
      rootKey: main.id,
      deleted: src.deleted,
      overridden: Object.entries(ovr).flatMap(([k, v]) => (k === main.id ? overriddenFields(v) : [])),
    },
  };
  delete out.mainComponentId;
  delete out.componentId;
  delete out.overrides;
  if (children) out.children = children;
  return out;
}

/** Renderable subtree for a copy: the main (live or snapshot) sized to the copy, overrides applied. */
export function resolveInstance(instance: DesignNode, components: ComponentMap, liveMains: LiveMains): DesignNode {
  return expandInstance(instance, { components, liveMains }, instance.overrides ?? {}, 0);
}

/** Display doc: every copy replaced by its resolved subtree. Same object when there are no copies. */
export function resolveDoc(doc: DesignDoc, components: ComponentMap, liveMains: LiveMains): DesignDoc {
  const ctx: Ctx = { components, liveMains };
  const walk = (nodes: DesignNode[]): DesignNode[] => {
    let changed = false;
    const out = nodes.map((n) => {
      if (n.type === 'instance') {
        changed = true;
        return expandInstance(n, ctx, n.overrides ?? {}, 0);
      }
      if (!n.children) return n;
      const kids = walk(n.children);
      if (kids === n.children) return n;
      changed = true;
      return { ...n, children: kids };
    });
    return changed ? out : nodes;
  };
  const nodes = walk(doc.nodes);
  return nodes === doc.nodes ? doc : { ...doc, nodes };
}

export function createInstanceNode(component: Pick<DesignComponent, 'id' | 'name' | 'path' | 'tree'>, at: { x: number; y: number }): DesignNode {
  const t = component.tree;
  return {
    id: newId(),
    type: 'instance',
    name: component.name,
    x: at.x,
    y: at.y,
    w: t.w,
    h: t.h,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    fill: null,
    stroke: null,
    radius: 0,
    componentId: component.id,
    overrides: {},
  };
}

/** Merges `patch` into the copy's override for `innerKey`; text fields merge field by field. */
export function setOverride(instance: DesignNode, innerKey: string, patch: Partial<DesignNode>): DesignNode {
  const prev = instance.overrides?.[innerKey] ?? {};
  const next: Partial<DesignNode> = { ...prev };
  for (const k of PAINT_KEYS) if (k in patch) (next as Record<string, unknown>)[k] = patch[k];
  if (patch.text) next.text = { ...prev.text, ...patch.text } as DesignNode['text'];
  return { ...instance, overrides: { ...instance.overrides, [innerKey]: next } };
}

/** Clears one inner key (and anything under it), or every override when no key is given. */
export function resetOverrides(instance: DesignNode, innerKey?: string): DesignNode {
  if (innerKey === undefined) return { ...instance, overrides: {} };
  const kept: DesignOverrides = {};
  for (const [k, v] of Object.entries(instance.overrides ?? {})) {
    if (k !== innerKey && !k.startsWith(`${innerKey}/`)) kept[k] = v;
  }
  return { ...instance, overrides: kept };
}

/**
 * Converts a panel patch computed on the resolved node into the override-able part only,
 * keeping just the fields that actually changed.
 */
export function overridePatch(before: DesignNode, patch: Partial<DesignNode>): Partial<DesignNode> {
  const out: Partial<DesignNode> = {};
  for (const k of PAINT_KEYS) {
    if (k in patch && JSON.stringify(patch[k]) !== JSON.stringify(before[k])) {
      (out as Record<string, unknown>)[k] = patch[k];
    }
  }
  if (patch.text && before.text) {
    const diff: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(patch.text)) {
      if (JSON.stringify(v) !== JSON.stringify((before.text as unknown as Record<string, unknown>)[k])) diff[k] = v;
    }
    if (Object.keys(diff).length > 0) out.text = diff as unknown as DesignNode['text'];
  }
  return out;
}

const stripView = (n: DesignNode, fresh: boolean): DesignNode => {
  const out: DesignNode = { ...n, id: fresh ? newId() : n.id };
  delete out.view;
  delete out.mainComponentId;
  delete out.componentId;
  delete out.overrides;
  if (n.children) out.children = n.children.map((c) => stripView(c, true));
  return out;
};

/** Normal layers with the copy's current look: fresh ids, no link to the component. */
export function detachInstance(instance: DesignNode, resolved: DesignNode): DesignNode {
  return { ...stripView(resolved, false), id: instance.id };
}

function treeKeys(node: DesignNode, prefix: string, into: Set<string>): void {
  into.add(prefix + node.id);
  if (node.type === 'instance') return;
  node.children?.forEach((c) => treeKeys(c, prefix, into));
}

/** Points the copy at another component, keeping its box and the overrides that still fit. */
export function swapInstance(instance: DesignNode, newComponentId: string, components?: ComponentMap): DesignNode {
  const tree = components?.get(newComponentId)?.tree;
  let overrides: DesignOverrides = {};
  if (tree) {
    const keys = new Set<string>();
    treeKeys(tree, '', keys);
    for (const [k, v] of Object.entries(instance.overrides ?? {})) {
      if (keys.has(k.split('/')[0])) overrides = { ...overrides, [k]: v };
    }
  }
  return { ...instance, componentId: newComponentId, variant: undefined, overrides };
}

/** Renames one node anywhere in a tree. */
export function renameInTree(nodes: DesignNode[], id: string, name: string): DesignNode[] {
  return nodes.map((n) => {
    if (n.id === id) return { ...n, name };
    return n.children ? { ...n, children: renameInTree(n.children, id, name) } : n;
  });
}
