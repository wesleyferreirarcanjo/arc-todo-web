import type { DesignDoc, DesignNode, DesignNodeType } from '../../types/design';
import { indexDoc } from './editorReducer';
import { createNode, newId } from './nodeDefaults';

/**
 * Review layer for Arc Design (#arc-1025). Proposals from the clipboard (Live Paste) or a paired agent
 * live here as ordered change groups per branch. Projection never touches `editor.doc`; only Accept
 * hands a doc to the editor, which then saves through the normal version-checked autosave.
 */

/** Same op shapes as `POST design/pages/:pageId/ops` (BR-DESIGN-10). */
export type DesignOp =
  | { op: 'add'; parent_id: string | null; index?: number; node: Partial<DesignNode> & { type: DesignNodeType } }
  | { op: 'update'; id: string; patch: Partial<DesignNode> }
  | { op: 'move'; id: string; parent_id: string | null; index: number }
  | { op: 'delete'; id: string };

export type EditScope = 'instance' | 'main' | 'all';

export interface ReviewChange {
  id: string;
  label: string;
  source: 'paste' | 'markup' | 'agent';
  ops: DesignOp[];
  enabled: boolean;
  /** Page version the proposal was made against; Accept refuses when the page moved on. */
  baseVersion: number;
  scope: EditScope;
  requestId?: string;
  agent?: string;
}

export interface ReviewBranch {
  id: string;
  name: string;
  parentId: string | null;
  changes: ReviewChange[];
  past: ReviewChange[][];
  future: ReviewChange[][];
}

export interface ReviewPin {
  n: number;
  nodeId: string;
  note: string;
}

export interface ReviewState {
  schema: 1;
  request: string;
  pins: ReviewPin[];
  branches: ReviewBranch[];
  activeId: string;
  view: 'draft' | 'original';
  /** Highest agent inbox sequence already imported. */
  lastSeq: number;
  continuous: boolean;
}

export const REVIEW_MAX_OPS = 500;
const MAX_NODES = 5000;
const OVERRIDE_FIELDS = new Set(['fill', 'stroke', 'opacity', 'visible', 'image', 'text']);
const LOCKED_UPDATE = ['id', 'type', 'children', 'view'];
const NODE_TYPES = new Set<DesignNodeType>(['board', 'rect', 'ellipse', 'text', 'image', 'group', 'path', 'bool', 'instance']);
const UNSAFE_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const HISTORY = 50;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

export function newBranch(name: string, parentId: string | null = null, changes: ReviewChange[] = []): ReviewBranch {
  return { id: newId(), name, parentId, changes, past: [], future: [] };
}

export function initialReview(): ReviewState {
  const main = newBranch('Proposal A');
  return { schema: 1, request: '', pins: [], branches: [main], activeId: main.id, view: 'draft', lastSeq: 0, continuous: false };
}

/** Restores a stored review, falling back to a fresh one when the shape is unknown. */
export function reviveReview(raw: unknown): ReviewState {
  if (!isObj(raw) || raw.schema !== 1 || !Array.isArray(raw.branches) || raw.branches.length === 0) return initialReview();
  const state = raw as unknown as ReviewState;
  const activeId = state.branches.some((b) => b.id === state.activeId) ? state.activeId : state.branches[0].id;
  return { ...initialReview(), ...state, activeId };
}

// ---------------------------------------------------------------------------------------------
// Validation and application

/** Plain-sentence problem with an op list, or null. Shared by Live Paste and agent proposals. */
export function checkOps(ops: unknown): string | null {
  if (!Array.isArray(ops) || ops.length === 0) return 'The proposal has no changes.';
  if (ops.length > REVIEW_MAX_OPS) return `A proposal can hold up to ${REVIEW_MAX_OPS} changes.`;
  for (let i = 0; i < ops.length; i += 1) {
    const op = ops[i];
    const at = `Change ${i + 1}`;
    if (!isObj(op)) return `${at} must be an object.`;
    const unsafe = findUnsafeKey(op);
    if (unsafe) return `${at} uses the reserved key "${unsafe}".`;
    const bad = findNonFinite(op);
    if (bad) return `${at} has an invalid number in "${bad}".`;
    if (op.op === 'add') {
      if (op.parent_id !== null && op.parent_id !== undefined && typeof op.parent_id !== 'string') return `${at}: parent_id must be a layer id or null.`;
      if (!isObj(op.node) || !NODE_TYPES.has(op.node.type as DesignNodeType)) return `${at}: the new layer needs a known type.`;
      if (op.node.type === 'instance') return `${at}: copies can't be added from a proposal. Place them from Assets.`;
      if ('view' in op.node) return `${at}: "view" is not a layer field.`;
    } else if (op.op === 'update') {
      if (typeof op.id !== 'string' || !op.id) return `${at}: update needs a layer id.`;
      if (!isObj(op.patch)) return `${at}: patch must be an object.`;
      const locked = LOCKED_UPDATE.find((k) => k in (op.patch as Obj));
      if (locked) return `${at}: "${locked}" can't be changed with update.`;
    } else if (op.op === 'move') {
      if (typeof op.id !== 'string' || !op.id) return `${at}: move needs a layer id.`;
      if (typeof op.index !== 'number') return `${at}: move needs an index.`;
    } else if (op.op === 'delete') {
      if (typeof op.id !== 'string' || !op.id) return `${at}: delete needs a layer id.`;
    } else {
      return `${at}: unknown change. Use add, update, move or delete.`;
    }
  }
  return null;
}

function findUnsafeKey(v: unknown): string | null {
  if (Array.isArray(v)) {
    for (const x of v) {
      const hit = findUnsafeKey(x);
      if (hit) return hit;
    }
    return null;
  }
  if (!isObj(v)) return null;
  for (const k of Object.keys(v)) {
    if (UNSAFE_KEYS.has(k)) return k;
    const hit = findUnsafeKey(v[k]);
    if (hit) return hit;
  }
  return null;
}

function findNonFinite(v: unknown, path = ''): string | null {
  if (typeof v === 'number') return Number.isFinite(v) ? null : path || 'value';
  if (Array.isArray(v)) {
    for (let i = 0; i < v.length; i += 1) {
      const hit = findNonFinite(v[i], `${path}[${i}]`);
      if (hit) return hit;
    }
    return null;
  }
  if (!isObj(v)) return null;
  for (const [k, x] of Object.entries(v)) {
    const hit = findNonFinite(x, path ? `${path}.${k}` : k);
    if (hit) return hit;
  }
  return null;
}

/** Gives every added layer (and its children) a stable id, so projection and dependencies are deterministic. */
export function withIds(ops: DesignOp[]): DesignOp[] {
  const stamp = (n: Obj): Obj => ({
    ...n,
    id: typeof n.id === 'string' && n.id ? n.id : newId(),
    ...(Array.isArray(n.children) ? { children: (n.children as Obj[]).map(stamp) } : {}),
  });
  return ops.map((op) => (op.op === 'add' ? { ...op, node: stamp(op.node as Obj) as typeof op.node } : op));
}

function locate(list: DesignNode[], id: string): { list: DesignNode[]; index: number; node: DesignNode } | null {
  for (let i = 0; i < list.length; i += 1) {
    if (list[i].id === id) return { list, index: i, node: list[i] };
    const kids = list[i].children;
    if (kids) {
      const hit = locate(kids, id);
      if (hit) return hit;
    }
  }
  return null;
}

function collectIds(n: DesignNode, into: Set<string>): void {
  into.add(n.id);
  for (const c of n.children ?? []) collectIds(c, into);
}

function merge(target: Obj, patch: Obj): void {
  for (const [k, v] of Object.entries(patch)) {
    if (UNSAFE_KEYS.has(k)) continue;
    if (isObj(v) && isObj(target[k])) merge(target[k] as Obj, v);
    else target[k] = structuredClone(v);
  }
}

function build(raw: Obj, taken: Set<string>): DesignNode | string {
  const type = raw.type as DesignNodeType;
  const { children, ...rest } = raw;
  const node = createNode(type, rest as Partial<DesignNode>);
  if (isObj(raw.text) && type === 'text') node.text = { ...createNode('text').text!, ...(raw.text as object) };
  if (taken.has(node.id)) return `Layer id "${node.id}" is already used on this page.`;
  taken.add(node.id);
  if (Array.isArray(children)) {
    if (!node.children) return `Layer "${node.name}" can't hold children.`;
    const built: DesignNode[] = [];
    for (const c of children) {
      if (!isObj(c) || !NODE_TYPES.has(c.type as DesignNodeType)) return `Layer "${node.name}" has an invalid child.`;
      const child = build(c, taken);
      if (typeof child === 'string') return child;
      built.push(child);
    }
    node.children = built;
  }
  return node;
}

const canHold = (n: DesignNode) => n.type === 'board' || n.type === 'group';

/**
 * Applies ops in order on a copy. All-or-nothing; the input is never mutated. An update on
 * `copyId/innerKey` becomes an override on that copy (BR-DESIGN-09), limited to override fields.
 */
export function applyOps(input: DesignDoc, ops: DesignOp[]): { doc: DesignDoc } | { error: string } {
  const problem = checkOps(ops);
  if (problem) return { error: problem };
  const doc = structuredClone(input);
  const taken = new Set<string>();
  for (const n of doc.nodes) collectIds(n, taken);
  for (let i = 0; i < ops.length; i += 1) {
    const op = ops[i];
    const at = `Change ${i + 1}`;
    if (op.op === 'add') {
      let list = doc.nodes;
      if (op.parent_id) {
        const parent = locate(doc.nodes, op.parent_id);
        if (!parent) return { error: `${at}: layer "${op.parent_id}" no longer exists.` };
        if (!canHold(parent.node)) return { error: `${at}: layer "${parent.node.name}" can't hold children.` };
        parent.node.children ??= [];
        list = parent.node.children;
      }
      const node = build(op.node as Obj, taken);
      if (typeof node === 'string') return { error: `${at}: ${node}` };
      const idx = op.index === undefined || op.index > list.length ? list.length : Math.max(0, op.index);
      list.splice(idx, 0, node);
    } else if (op.op === 'update') {
      const hit = locate(doc.nodes, op.id);
      if (hit) {
        merge(hit.node as unknown as Obj, op.patch as Obj);
        continue;
      }
      const slash = op.id.indexOf('/');
      const copy = slash > 0 ? locate(doc.nodes, op.id.slice(0, slash)) : null;
      if (!copy || copy.node.type !== 'instance') return { error: `${at}: layer "${op.id}" no longer exists.` };
      const extra = Object.keys(op.patch).find((k) => !OVERRIDE_FIELDS.has(k));
      if (extra) return { error: `${at}: a copy can't change "${extra}". Edit the main component instead.` };
      const key = op.id.slice(slash + 1);
      const overrides = { ...(copy.node.overrides ?? {}) } as Record<string, Obj>;
      const next = structuredClone(overrides[key] ?? {});
      merge(next, op.patch as Obj);
      copy.node.overrides = { ...overrides, [key]: next };
    } else if (op.op === 'move') {
      const hit = locate(doc.nodes, op.id);
      if (!hit) return { error: `${at}: layer "${op.id}" no longer exists.` };
      let list = doc.nodes;
      if (op.parent_id) {
        const inside = new Set<string>();
        collectIds(hit.node, inside);
        if (inside.has(op.parent_id)) return { error: `${at}: a layer can't move into itself.` };
        const parent = locate(doc.nodes, op.parent_id);
        if (!parent || !canHold(parent.node)) return { error: `${at}: layer "${op.parent_id}" can't hold children.` };
        parent.node.children ??= [];
        list = parent.node.children;
      }
      hit.list.splice(hit.index, 1);
      list.splice(Math.max(0, Math.min(op.index, list.length)), 0, hit.node);
    } else {
      const hit = locate(doc.nodes, op.id);
      if (!hit) return { error: `${at}: layer "${op.id}" no longer exists.` };
      hit.list.splice(hit.index, 1);
    }
  }
  if (indexDoc(doc).size > MAX_NODES) return { error: `A page can hold up to ${MAX_NODES} layers.` };
  return { doc };
}

// ---------------------------------------------------------------------------------------------
// Scope

const instanceOf = (doc: DesignDoc, id: string) => {
  const node = indexDoc(doc).get(id)?.node;
  return node?.type === 'instance' ? node : null;
};

/**
 * Rewrites updates on copy content (`copyId/innerKey`) for the chosen scope: one copy (default),
 * the shared main (when it is on this page) or every copy of the same component on this page.
 */
export function scopeOps(doc: DesignDoc, ops: DesignOp[], scope: EditScope): { ops: DesignOp[] } | { error: string } {
  if (scope === 'instance') return { ops };
  const index = indexDoc(doc);
  const out: DesignOp[] = [];
  for (const op of ops) {
    const slash = op.op === 'update' ? op.id.indexOf('/') : -1;
    if (op.op !== 'update' || slash < 0) {
      out.push(op);
      continue;
    }
    const copy = instanceOf(doc, op.id.slice(0, slash));
    const key = op.id.slice(slash + 1);
    if (!copy?.componentId) return { error: `Layer "${op.id}" is not inside a copy.` };
    if (scope === 'main') {
      const main = [...index.values()].find((i) => i.node.mainComponentId === copy.componentId)?.node;
      const target = main && (key === main.id ? main : index.get(key.split('/').pop()!)?.node);
      if (!target) return { error: "The main component isn't on this page. Open its page to change it." };
      out.push({ op: 'update', id: target.id, patch: op.patch });
    } else {
      for (const info of index.values()) {
        if (info.node.type === 'instance' && info.node.componentId === copy.componentId) {
          out.push({ op: 'update', id: `${info.node.id}/${key}`, patch: op.patch });
        }
      }
    }
  }
  return { ops: out };
}

/** Distinct layers a change touches under a scope; main scope also counts the copies that follow it. */
export function impactOf(doc: DesignDoc, change: Pick<ReviewChange, 'ops' | 'scope'>): { count: number; copies: number } {
  const scoped = scopeOps(doc, change.ops, change.scope);
  if ('error' in scoped) return { count: 0, copies: 0 };
  const ids = new Set(scoped.ops.map((op) => (op.op === 'add' ? (op.node.id as string) : op.id)));
  let copies = 0;
  if (change.scope === 'main') {
    const index = indexDoc(doc);
    const comps = new Set<string>();
    for (const id of ids) {
      const main = index.get(id);
      let cur: typeof main = main;
      while (cur) {
        if (cur.node.mainComponentId) comps.add(cur.node.mainComponentId);
        cur = cur.parentId ? index.get(cur.parentId) : undefined;
      }
    }
    for (const info of index.values()) if (info.node.type === 'instance' && comps.has(info.node.componentId ?? '')) copies += 1;
  }
  return { count: ids.size, copies };
}

// ---------------------------------------------------------------------------------------------
// Projection, conflicts and dependencies

export interface ProjectionIssue {
  changeId: string;
  message: string;
}

/** Replays a branch's enabled changes over the base. A change that no longer applies is skipped and reported. */
export function projectReview(base: DesignDoc, branch: ReviewBranch): { doc: DesignDoc; issues: ProjectionIssue[] } {
  let doc = base;
  const issues: ProjectionIssue[] = [];
  for (const change of branch.changes) {
    if (!change.enabled) continue;
    const scoped = scopeOps(doc, change.ops, change.scope);
    const result = 'error' in scoped ? scoped : applyOps(doc, scoped.ops);
    if ('error' in result) issues.push({ changeId: change.id, message: result.error });
    else doc = result.doc;
  }
  return { doc, issues };
}

function leafWrites(prefix: string, v: unknown, into: Map<string, string>): void {
  if (isObj(v)) for (const [k, x] of Object.entries(v)) leafWrites(`${prefix}.${k}`, x, into);
  else into.set(prefix, JSON.stringify(v));
}

/** Field writes (`layer:field.path` → value) and deleted layers of a change. */
export function writesOf(change: Pick<ReviewChange, 'ops'>): { writes: Map<string, string>; deleted: Set<string>; created: Set<string> } {
  const writes = new Map<string, string>();
  const deleted = new Set<string>();
  const created = new Set<string>();
  for (const op of change.ops) {
    if (op.op === 'update') leafWrites(op.id, op.patch, writes);
    else if (op.op === 'move') writes.set(`${op.id}.@parent`, JSON.stringify([op.parent_id, op.index]));
    else if (op.op === 'delete') deleted.add(op.id);
    else if (typeof op.node.id === 'string') created.add(op.node.id);
  }
  return { writes, deleted, created };
}

const layerOf = (key: string) => key.slice(0, key.indexOf('.'));
const touches = (id: string, layer: string) => layer === id || layer.startsWith(`${id}/`);

/** Why two changes cannot both apply, or null. */
export function conflictBetween(a: Pick<ReviewChange, 'ops'>, b: Pick<ReviewChange, 'ops'>): string | null {
  const wa = writesOf(a);
  const wb = writesOf(b);
  for (const [key, value] of wa.writes) {
    const other = wb.writes.get(key);
    if (other !== undefined && other !== value) return `Both change ${key.replace('.', ' → ')}.`;
  }
  for (const [x, y] of [[wa, wb], [wb, wa]] as const) {
    for (const id of x.deleted) {
      for (const key of y.writes.keys()) if (touches(id, layerOf(key))) return `One deletes layer ${id} that the other edits.`;
    }
  }
  return null;
}

/** Ids a change reads (targets and parents) that another change creates. */
function needs(change: ReviewChange): Set<string> {
  const ids = new Set<string>();
  for (const op of change.ops) {
    if (op.op === 'add') {
      if (op.parent_id) ids.add(op.parent_id);
    } else {
      ids.add(op.id.split('/')[0]);
      if (op.op === 'move' && op.parent_id) ids.add(op.parent_id);
    }
  }
  return ids;
}

/** Blocks accepting a change without the change that creates a layer it edits. */
export function missingDependency(changes: ReviewChange[], chosen: Set<string>): string | null {
  for (const change of changes) {
    if (!chosen.has(change.id)) continue;
    const wanted = needs(change);
    for (const other of changes) {
      if (other.id === change.id || chosen.has(other.id)) continue;
      const made = writesOf(other).created;
      if ([...wanted].some((id) => made.has(id))) return `"${change.label}" needs "${other.label}". Select both or neither.`;
    }
  }
  return null;
}

/** Builds the doc to commit from the chosen changes, refusing stale, failing or incomplete sets. */
export function acceptChanges(
  base: DesignDoc,
  currentVersion: number,
  branch: ReviewBranch,
  chosen: Set<string>,
): { doc: DesignDoc } | { error: string; stale?: boolean } {
  const picked = branch.changes.filter((c) => chosen.has(c.id));
  if (picked.length === 0) return { error: 'Select at least one change to accept.' };
  const stale = picked.find((c) => c.baseVersion !== currentVersion);
  if (stale) return { error: `"${stale.label}" was made for an older version of this page. Review the draft, then mark it current.`, stale: true };
  const dep = missingDependency(branch.changes, chosen);
  if (dep) return { error: dep };
  let doc = base;
  for (const change of picked) {
    const scoped = scopeOps(doc, change.ops, change.scope);
    const result = 'error' in scoped ? scoped : applyOps(doc, scoped.ops);
    if ('error' in result) return { error: `"${change.label}": ${result.error}` };
    doc = result.doc;
  }
  return { doc };
}

// ---------------------------------------------------------------------------------------------
// Branch reducer

export type ReviewAction =
  | { type: 'replace'; state: ReviewState }
  | { type: 'addChange'; change: ReviewChange; branchId?: string }
  | { type: 'addBranch'; name: string; changes?: ReviewChange[]; select?: boolean }
  | { type: 'fork'; branchId: string }
  | { type: 'selectBranch'; branchId: string }
  | { type: 'removeBranch'; branchId: string }
  | { type: 'toggle'; changeId: string }
  | { type: 'setScope'; changeId: string; scope: EditScope }
  | { type: 'reject'; changeId: string }
  | { type: 'markCurrent'; changeIds: string[]; version: number }
  | { type: 'accepted'; changeIds: string[] }
  | { type: 'combine'; fromId: string; prefer: 'current' | 'incoming' }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'reset' }
  | { type: 'setView'; view: ReviewState['view'] }
  | { type: 'setRequest'; text: string }
  | { type: 'addPins'; nodeIds: string[] }
  | { type: 'setNote'; n: number; note: string }
  | { type: 'retarget'; n: number; nodeId: string }
  | { type: 'removePin'; n: number }
  | { type: 'setContinuous'; on: boolean }
  | { type: 'setLastSeq'; seq: number };

const nextLetter = (state: ReviewState) => String.fromCharCode(65 + (state.branches.length % 26));

function editBranch(state: ReviewState, branchId: string, fn: (changes: ReviewChange[]) => ReviewChange[], undoable = true): ReviewState {
  return {
    ...state,
    branches: state.branches.map((b) => {
      if (b.id !== branchId) return b;
      const changes = fn(b.changes);
      if (changes === b.changes) return b;
      return undoable ? { ...b, changes, past: [...b.past, b.changes].slice(-HISTORY), future: [] } : { ...b, changes };
    }),
  };
}

const active = (state: ReviewState) => state.branches.find((b) => b.id === state.activeId) ?? state.branches[0];

/** Incoming changes split into ones that combine cleanly and ones that clash with the target. */
export function planCombine(target: ReviewChange[], incoming: ReviewChange[]) {
  const clean: ReviewChange[] = [];
  const clashes: { incoming: ReviewChange; existing: ReviewChange[]; reason: string }[] = [];
  for (const inc of incoming) {
    if (target.some((c) => c.id === inc.id)) continue;
    const hits = target.filter((c) => c.enabled && conflictBetween(c, inc));
    if (hits.length === 0) clean.push(inc);
    else clashes.push({ incoming: inc, existing: hits, reason: conflictBetween(hits[0], inc)! });
  }
  return { clean, clashes };
}

export function reviewReducer(state: ReviewState, action: ReviewAction): ReviewState {
  const cur = active(state);
  switch (action.type) {
    case 'replace':
      return action.state;
    case 'addChange':
      return editBranch(state, action.branchId ?? cur.id, (cs) => [...cs, action.change]);
    case 'addBranch': {
      const b = newBranch(action.name || `Proposal ${nextLetter(state)}`, null, action.changes ?? []);
      return { ...state, branches: [...state.branches, b], activeId: action.select === false ? state.activeId : b.id };
    }
    case 'fork': {
      const from = state.branches.find((b) => b.id === action.branchId);
      if (!from) return state;
      const b = newBranch(`${from.name} (branch)`, from.id, from.changes.map((c) => ({ ...c })));
      return { ...state, branches: [...state.branches, b], activeId: b.id };
    }
    case 'selectBranch':
      return state.branches.some((b) => b.id === action.branchId) ? { ...state, activeId: action.branchId } : state;
    case 'removeBranch': {
      if (state.branches.length < 2) return state;
      const branches = state.branches.filter((b) => b.id !== action.branchId);
      return { ...state, branches, activeId: branches.some((b) => b.id === state.activeId) ? state.activeId : branches[0].id };
    }
    case 'toggle':
      return editBranch(state, cur.id, (cs) => cs.map((c) => (c.id === action.changeId ? { ...c, enabled: !c.enabled } : c)));
    case 'setScope':
      return editBranch(state, cur.id, (cs) => cs.map((c) => (c.id === action.changeId ? { ...c, scope: action.scope } : c)));
    case 'reject':
      return editBranch(state, cur.id, (cs) => cs.filter((c) => c.id !== action.changeId));
    case 'markCurrent':
      return editBranch(state, cur.id, (cs) =>
        cs.map((c) => (action.changeIds.includes(c.id) ? { ...c, baseVersion: action.version } : c)),
      );
    case 'accepted':
      // Accepted work now lives in the editor history; drop it from every branch so nothing applies twice.
      return {
        ...state,
        branches: state.branches.map((b) => ({ ...b, changes: b.changes.filter((c) => !action.changeIds.includes(c.id)), past: [], future: [] })),
      };
    case 'combine': {
      const from = state.branches.find((b) => b.id === action.fromId);
      if (!from || from.id === cur.id) return state;
      const plan = planCombine(cur.changes, from.changes);
      return editBranch(state, cur.id, (cs) => {
        const loser = new Set(action.prefer === 'incoming' ? plan.clashes.flatMap((x) => x.existing.map((e) => e.id)) : []);
        const kept = cs.map((c) => (loser.has(c.id) ? { ...c, enabled: false } : c));
        const extra = plan.clashes.map((x) => ({ ...x.incoming, enabled: action.prefer === 'incoming' }));
        return [...kept, ...plan.clean, ...extra];
      });
    }
    case 'undo': {
      const prev = cur.past[cur.past.length - 1];
      if (!prev) return state;
      return {
        ...state,
        branches: state.branches.map((b) => (b.id === cur.id ? { ...b, changes: prev, past: b.past.slice(0, -1), future: [b.changes, ...b.future] } : b)),
      };
    }
    case 'redo': {
      const next = cur.future[0];
      if (!next) return state;
      return {
        ...state,
        branches: state.branches.map((b) => (b.id === cur.id ? { ...b, changes: next, past: [...b.past, b.changes], future: b.future.slice(1) } : b)),
      };
    }
    case 'reset':
      return editBranch(state, cur.id, (cs) => (cs.length ? [] : cs));
    case 'setView':
      return { ...state, view: action.view };
    case 'setRequest':
      return { ...state, request: action.text };
    case 'addPins': {
      const have = new Set(state.pins.map((p) => p.nodeId));
      let n = state.pins.reduce((m, p) => Math.max(m, p.n), 0);
      const added = action.nodeIds.filter((id) => !have.has(id)).map((nodeId) => ({ n: (n += 1), nodeId, note: '' }));
      return added.length ? { ...state, pins: [...state.pins, ...added] } : state;
    }
    case 'setNote':
      return { ...state, pins: state.pins.map((p) => (p.n === action.n ? { ...p, note: action.note } : p)) };
    case 'retarget':
      return { ...state, pins: state.pins.map((p) => (p.n === action.n ? { ...p, nodeId: action.nodeId } : p)) };
    case 'removePin':
      return { ...state, pins: state.pins.filter((p) => p.n !== action.n) };
    case 'setContinuous':
      return { ...state, continuous: action.on };
    case 'setLastSeq':
      return action.seq > state.lastSeq ? { ...state, lastSeq: action.seq } : state;
  }
}

// ---------------------------------------------------------------------------------------------
// Focused request context (shared by Copy and paired agents)

const pick = (n: DesignNode) => ({
  id: n.id,
  type: n.type,
  name: n.name,
  box: { x: n.x, y: n.y, w: n.w, h: n.h },
  ...(n.fill ? { fill: n.fill } : {}),
  ...(n.stroke ? { stroke: n.stroke } : {}),
  ...(n.radius ? { radius: n.radius } : {}),
  ...(n.opacity !== 1 ? { opacity: n.opacity } : {}),
  ...(n.text ? { text: { content: n.text.content, fontSize: n.text.fontSize, fontWeight: n.text.fontWeight, color: n.text.color, fontFamily: n.text.fontFamily } } : {}),
  ...(n.layout ? { layout: n.layout } : {}),
  ...(n.layoutItem ? { layoutItem: n.layoutItem } : {}),
  ...(n.constraints ? { constraints: n.constraints } : {}),
  ...(n.interaction ? { interaction: n.interaction } : {}),
  ...(n.mainComponentId ? { mainComponentId: n.mainComponentId } : {}),
  ...(n.view?.instanceOf ? { copyOf: n.view.instanceOf } : {}),
  ...(n.view?.inner ? { insideCopy: true } : {}),
});

const MENTION = /@(\d+)/g;
const mentions = (text: string, known: Set<number>) =>
  [...new Set([...text.matchAll(MENTION)].map((m) => Number(m[1])))].filter((n) => known.has(n));

export interface RequestContext {
  kind: 'arc-design-request';
  version: 1;
  page: { id: string; name: string; version: number };
  request: string;
  references: number[];
  pins: Array<
    | { n: number; node_id: string; note: string; references: number[]; missing: true }
    | {
        n: number;
        node_id: string;
        note: string;
        references: number[];
        node: ReturnType<typeof pick>;
        board: { id: string; name: string; w: number; h: number } | null;
        parent: { id: string; type: string; name: string; layout?: unknown } | null;
        siblings: { id: string; type: string; name: string; box: { x: number; y: number; w: number; h: number } }[];
      }
  >;
  reply: string;
}

export const REPLY_FORMAT =
  'Reply with JSON {"arcDesignProposal":1,"baseVersion":<page.version>,"label":"<short name>","ops":[...]} using add/update/move/delete ops by layer id (same shape as apply_design_ops). Nothing is saved until the designer accepts it.';

/** Prompt the designer pastes into an agent; #arc-1060 (arc-todo-design skill) parses this exact line. */
export const CONNECT_PROMPT = (code: string, orgId: string, projectId: string): string =>
  `Use the arc-todo-design skill to answer my Arc Todo design review. Code: ${code}. Organization: ${orgId}. Project: ${projectId}.`;

/** Only the pinned layers, their parent layout and nearby siblings: never the whole page. */
export function buildSelectionContext(
  page: { id: string; name: string; version: number },
  resolved: DesignDoc,
  review: Pick<ReviewState, 'pins' | 'request'>,
): RequestContext {
  const index = indexDoc(resolved);
  const known = new Set(review.pins.map((p) => p.n));
  const pins = review.pins.map((pin) => {
    const info = index.get(pin.nodeId);
    const references = mentions(pin.note, known).filter((n) => n !== pin.n);
    if (!info) return { n: pin.n, node_id: pin.nodeId, note: pin.note, references, missing: true as const };
    const parent = info.parentId ? index.get(info.parentId)?.node ?? null : null;
    let boardInfo = info.parentId ? index.get(info.parentId) : undefined;
    while (boardInfo && boardInfo.node.type !== 'board') boardInfo = boardInfo.parentId ? index.get(boardInfo.parentId) : undefined;
    const list = parent?.children ?? resolved.nodes;
    const at = list.findIndex((n) => n.id === pin.nodeId);
    const siblings = list
      .filter((_, i) => i !== at && Math.abs(i - at) <= 3)
      .map((n) => ({ id: n.id, type: n.type, name: n.name, box: { x: n.x, y: n.y, w: n.w, h: n.h } }));
    return {
      n: pin.n,
      node_id: pin.nodeId,
      note: pin.note,
      references,
      node: pick(info.node),
      board: boardInfo ? { id: boardInfo.node.id, name: boardInfo.node.name, w: boardInfo.node.w, h: boardInfo.node.h } : null,
      parent: parent ? { id: parent.id, type: parent.type, name: parent.name, ...(parent.layout ? { layout: parent.layout } : {}) } : null,
      siblings,
    };
  });
  return { kind: 'arc-design-request', version: 1, page, request: review.request.trim(), references: mentions(review.request, known), pins, reply: REPLY_FORMAT };
}

/** Clipboard text: a readable header, then the context as JSON. */
export function formatRequest(ctx: RequestContext): string {
  const lines = [`Arc Design request: page "${ctx.page.name}" (version ${ctx.page.version})`];
  if (ctx.request) lines.push('', ctx.request);
  for (const p of ctx.pins) lines.push(`#${p.n} ${'missing' in p ? '(layer removed)' : p.node.name}${p.note ? `: ${p.note}` : ''}`);
  lines.push('', ctx.reply, '', '```json', JSON.stringify(ctx, null, 2), '```');
  return lines.join('\n');
}

/** Pins whose layer is gone stay listed (with their note) until reassigned. */
export function missingPins(pins: ReviewPin[], doc: DesignDoc): Set<number> {
  const index = indexDoc(doc);
  return new Set(pins.filter((p) => !index.has(p.nodeId)).map((p) => p.n));
}
