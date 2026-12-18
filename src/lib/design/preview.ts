import type { DesignNode } from '../../types/design';
import { resolveDoc, variantTree, type ComponentMap, type LiveMains } from './components';
import { applyConstraints, isInFlow } from './layout';

/** Preview values: control group → selected node id, toggle/disclosure state or dropdown choice. */
export type PreviewValues = Map<string, string | boolean>;

export type PreviewStateKind = 'default' | 'hover' | 'focus' | 'press' | 'selected' | 'expanded' | 'menu';

export interface PreviewStateRequest {
  kind: PreviewStateKind;
  nodeId?: string;
}

/** Key under which a control keeps its Preview value; tabs share one per group. */
export function controlGroup(node: DesignNode): string {
  const action = node.interaction!;
  return action.kind === 'tab' ? 'tabs:' + (action.group || node.id.split('/').slice(0, -1).join('/')) : node.id;
}

export function findNode(root: DesignNode, id: string): DesignNode | undefined {
  if (root.id === id) return root;
  for (const child of root.children ?? []) {
    const hit = findNode(child, id);
    if (hit) return hit;
  }
}

/** Applies Preview values (dropdown choice, collapsed disclosure) to a copy of the tree. */
export function projectValues(node: DesignNode, values: PreviewValues): DesignNode {
  const value = values.get(node.id);
  let children = node.children?.map((n) => projectValues(n, values));
  if (node.interaction?.kind === 'dropdown' && typeof value === 'string') {
    children = children?.map((n) => n.text ? { ...n, text: { ...n.text, content: value } } : n);
  }
  if (node.interaction?.kind === 'disclosure' && !node.interaction.options?.length && children?.length &&
      !(value ?? node.interaction.selected ?? true)) {
    const first = children[0];
    return { ...node, children: [first], clip: true, h: first.y * 2 + first.h, sizing: undefined };
  }
  return { ...node, children };
}

/** Board at another width: free children follow their constraints, layout children reflow in CSS. */
export function resizeBoard(board: DesignNode, width: number): DesignNode {
  if (!(width > 0) || width === board.w) return board;
  const old = { w: board.w, h: board.h };
  const next = { w: width, h: board.h };
  const children = board.children?.map((c) => {
    if (board.layout && isInFlow(c, board.layout)) return c;
    return { ...c, ...applyConstraints({ x: c.x, y: c.y, w: c.w, h: c.h }, c.constraints, old, next) };
  });
  return { ...board, w: width, children };
}

export interface PreviewRootInput {
  board: DesignNode;
  components: ComponentMap;
  liveMains: LiveMains;
  variant?: string;
  width?: number;
  values?: PreviewValues;
}

/** The tree Preview renders for a board: variant, resolved copies, width, then values. Never mutates input. */
export function previewRoot({ board, components, liveMains, variant, width, values }: PreviewRootInput): DesignNode {
  // Boards resize before copies resolve: resolved copies no longer carry their own constraints.
  const source = board.type === 'instance'
    ? { ...board, variant: variant ?? board.variant }
    : resizeBoard(variantTree(board, variant), width ?? 0);
  const resolved = resolveDoc({ schema: 1, nodes: [source] }, components, liveMains).nodes[0];
  const sized = board.type === 'instance' ? resizeBoard(resolved, width ?? 0) : resolved;
  return projectValues({ ...sized, x: 0, y: 0 }, values ?? new Map());
}

export interface ProjectedState {
  values: PreviewValues;
  /** Pointer or keyboard state the renderer applies to the node's Preview control. */
  pointer?: 'hover' | 'focus' | 'press';
  /** Plain reason when the state cannot be shown; nothing is applied then. */
  unsupported?: string;
}

/**
 * Preview values that show `state` on an isolated copy. The real Preview or editor selection is
 * never read or written here.
 */
export function projectState(root: DesignNode, state: PreviewStateRequest | undefined): ProjectedState {
  const values: PreviewValues = new Map();
  if (!state || state.kind === 'default') return { values };
  const node = state.nodeId ? findNode(root, state.nodeId) : undefined;
  if (!node) return { values, unsupported: `No layer ${state.nodeId ?? '(missing node id)'} on this board.` };
  const action = node.interaction;
  if (!action) return { values, unsupported: `${node.name} has no Preview action, so it has no ${state.kind} state.` };
  if (action.disabled) return { values, unsupported: `${node.name} is disabled in Preview.` };
  switch (state.kind) {
    case 'hover':
    case 'focus':
    case 'press':
      if (action.kind === 'dropdown' && state.kind !== 'focus') {
        return { values, unsupported: `Dropdowns only show focus in Preview.` };
      }
      return { values, pointer: state.kind };
    case 'selected':
      if (action.kind === 'tab') return { values: values.set(controlGroup(node), node.id) };
      if (action.kind === 'toggle') return { values: values.set(node.id, true) };
      return { values, unsupported: `${node.name} is a ${action.kind}; only tabs and toggles can be selected.` };
    case 'expanded':
    case 'menu':
      if (action.kind === 'disclosure') return { values: values.set(node.id, true) };
      return { values, unsupported: action.kind === 'dropdown'
        ? 'A dropdown menu opens as a system list that is not part of the board image.'
        : `${node.name} is a ${action.kind}; only disclosures expand.` };
  }
  return { values, unsupported: `Unknown state ${String(state.kind)}.` };
}
