import { useEffect, useLayoutEffect, useRef, useState, type SyntheticEvent } from 'react';
import { fetchDesignPage } from '../../lib/api/design';
import { resolveDoc, variantTree, type ComponentMap, type LiveMains } from '../../lib/design/components';
import { boardsWithMotion, type MotionTriggerRef } from '../../lib/design/motion';
import { resolveMatches } from '../../lib/design/motionMatches';
import type { DesignDoc, DesignInteraction, DesignMotionPreset, DesignNode } from '../../types/design';
import { Button } from '../Button';
import { Modal } from '../Modal';
import { Select } from '../Select';
import { DesignViewContext, NodeView } from './NodeView';
import { PreviewContext } from './PreviewControl';
import { useMotionPlayer } from './useMotionPlayer';
import '../../styles/design-preview.css';

const kinds = ['button', 'toggle', 'tab', 'disclosure', 'dropdown'] as const;

function variantOptions(n: DesignNode) {
  return [{ value: '', label: 'Default' }, ...(Array.isArray(n.variants) ? n.variants : [])
    .filter((v) => typeof v?.name === 'string').map((v) => ({ value: v.name, label: v.name }))];
}

export function InteractionFields({ node, update }: { node: DesignNode; update: (patch: Partial<DesignNode>) => void }) {
  const action = node.interaction;
  const copy = !!node.view?.instanceOf;
  if (copy && !node.variants?.length) return null;
  return (
    <section className="design-section" aria-label="Variants and preview">
      {node.variants?.length && copy ? (
        <div className="design-field">
          <span>Variant</span>
          <Select aria-label="Variant" value={node.variant ?? ''} options={variantOptions(node)}
            onChange={(variant) => {
              const change = node.variants?.find((v) => v.name === variant)?.changes[node.view!.rootKey!];
              update({ variant, opacity: change?.opacity ?? 1 });
            }} />
        </div>
      ) : null}
      {!copy && <>
        <div className="design-field">
          <span>Preview action</span>
          <Select aria-label="Preview action" value={action?.kind ?? ''}
            options={[{ value: '', label: 'None' }, ...kinds.map((value) => ({ value, label: value[0].toUpperCase() + value.slice(1) }))]}
            onChange={(kind) => update({ interaction: kind ? { kind: kind as DesignInteraction['kind'] } : undefined })} />
        </div>
        {(action?.kind === 'dropdown' || action?.kind === 'disclosure') &&
          <label className="design-field">Items, one per line
            <textarea key={node.id} defaultValue={action.options?.join('\n')} onBlur={(e) => {
              if (e.target.value !== (action.options ?? []).join('\n')) {
                update({ interaction: { ...action, options: e.target.value.split('\n').map((s) => s.trim()).filter(Boolean) } });
              }
            }} />
          </label>}
        {action?.pageId && <div className="design-field">
          <span>Screen transition</span>
          <Select aria-label="Screen transition" value={action.transition ?? ''}
            options={[{ value: '', label: 'Instant' }, { value: 'dissolve', label: 'Dissolve' }, { value: 'slide', label: 'Slide' },
              { value: 'push', label: 'Push' }, { value: 'smart', label: 'Smart Animate' }]}
            onChange={(t) => update({ interaction: { ...action, transition: (t || undefined) as DesignInteraction['transition'] } })} />
        </div>}
        {node.variants?.length ? <p className="design-hint">Open Preview to try {node.variants.length + 1} variants.</p> : null}
      </>}
    </section>
  );
}

type Props = {
  open: boolean;
  onClose: () => void;
  orgId: string;
  projectId: string;
  doc: DesignDoc;
  selectedId?: string;
  components: ComponentMap;
  liveMains: LiveMains;
  /** Named motion presets from the Components page. */
  motionPresets?: DesignMotionPreset[];
};

type Pending = { from: DesignNode; rects: Map<string, DOMRect>; action: DesignInteraction };

const reducedMotion = () => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Rendered box of every layer, relative to the stage, including any running transform (retargeting). */
function measure(stage: HTMLElement): Map<string, DOMRect> {
  const origin = stage.getBoundingClientRect();
  const out = new Map<string, DOMRect>();
  stage.querySelectorAll<HTMLElement>('[data-node-id]').forEach((el) => {
    const r = el.getBoundingClientRect();
    out.set(el.dataset.nodeId!, new DOMRect(r.x - origin.x, r.y - origin.y, r.width, r.height));
  });
  return out;
}

/** Plays a screen transition on the new stage. Returns warnings for layers that fade instead of moving. */
function transition(stage: HTMLElement, to: DesignNode, p: Pending): string[] {
  if (!stage.animate) return [];
  stage.getAnimations?.({ subtree: true }).forEach((a) => a.cancel());
  const timing = { duration: Math.max(0, Math.min(2000, p.action.duration ?? 300)), easing: p.action.easing ?? 'ease-out' };
  const kind = reducedMotion() ? 'dissolve' : p.action.transition;
  if (kind === 'dissolve') stage.animate([{ opacity: 0 }, { opacity: 1 }], timing);
  if (kind === 'slide' || kind === 'push') stage.animate([{ translate: '100% 0' }, { translate: '0 0' }], timing);
  if (kind !== 'smart') return [];
  const m = resolveMatches(p.from, to, p.action.matches);
  const now = measure(stage);
  const el = (id: string) => stage.querySelector<HTMLElement>(`[data-node-id="${CSS.escape(id)}"]`);
  for (const [a, b] of m.pairs) {
    const r0 = p.rects.get(a), r1 = now.get(b), target = el(b);
    if (!r0 || !r1 || !target || !r1.width || !r1.height) continue;
    target.animate([{
      transformOrigin: '0 0',
      transform: `translate(${r0.x - r1.x}px, ${r0.y - r1.y}px) scale(${r0.width / r1.width}, ${r0.height / r1.height})`,
    }, { transformOrigin: '0 0', transform: 'none' }], timing);
  }
  for (const id of m.unmatchedTo) el(id)?.animate([{ opacity: 0 }, { opacity: 1 }], timing);
  return m.warnings;
}

function includesNode(n: DesignNode, id: string): boolean {
  return n.id === id || !!n.children?.some((c) => includesNode(c, id));
}

function project(node: DesignNode, values: Map<string, string | boolean>): DesignNode {
  const value = values.get(node.id);
  let children = node.children?.map((n) => project(n, values));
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

function Stage({ orgId, projectId, doc, selectedId, components, liveMains, motionPresets }: Props) {
  const [page, setPage] = useState(doc);
  const boards = page.nodes.filter((n) => n.visible && (n.type === 'board' || n.type === 'instance'));
  const [boardId, setBoardId] = useState(() => boards.find((n) => selectedId && includesNode(n, selectedId.split('/')[0]))?.id);
  const [variant, setVariant] = useState<string>();
  const [values, setValues] = useState(new Map<string, string | boolean>());
  const [resetKey, setResetKey] = useState(0);
  const [status, setStatus] = useState('');
  const request = useRef(0);
  const stageRef = useRef<HTMLDivElement>(null);
  const pending = useRef<Pending | null>(null);
  const hovered = useRef<string | null>(null);
  const board = boards.find((n) => n.id === boardId) ?? boards[0];
  const source = board && (board.type === 'instance' ? { ...board, variant: variant ?? board.variant } : variantTree(board, variant));
  const resolved = source && resolveDoc({ schema: 1, nodes: [source] }, components, liveMains).nodes[0];
  const root = resolved && project({ ...resolved, x: 0, y: 0 }, values);
  const motionDoc: DesignDoc = { schema: 1, nodes: root ? [root] : [] };
  const hasMotion = boardsWithMotion(motionDoc).length > 0;
  const player = useMotionPlayer(stageRef, motionDoc, motionPresets);
  const { fire, stop } = player;
  useEffect(() => {
    stop();
    fire({ kind: 'load' });
  }, [resetKey, board?.id, fire, stop]);
  useLayoutEffect(() => {
    const p = pending.current;
    pending.current = null;
    if (p && root && stageRef.current) {
      const warnings = transition(stageRef.current, root, p);
      if (warnings.length) setStatus(warnings.join(' '));
    }
  });
  // Layers that start motion on click or press get a keyboard path in Preview only.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    for (const b of boardsWithMotion(motionDoc)) {
      for (const m of b.motion!) {
        if ((m.trigger.kind !== 'click' && m.trigger.kind !== 'press') || !m.trigger.sourceId) continue;
        const el = stage.querySelector<HTMLElement>(`[data-node-id="${CSS.escape(m.trigger.sourceId)}"]`);
        if (!el || el.matches('button, select, input, a') || el.hasAttribute('tabindex')) continue;
        el.tabIndex = 0;
        el.setAttribute('role', 'button');
        el.setAttribute('aria-label', m.name);
      }
    }
  });
  /** Fires the nearest layer under the event that listens to `kind`; one start per event. */
  function fireFrom(e: SyntheticEvent, kind: 'click' | 'hover' | 'focus' | 'press') {
    for (let el = (e.target as HTMLElement).closest<HTMLElement>('[data-node-id]'); el && stageRef.current?.contains(el);
      el = el.parentElement?.closest<HTMLElement>('[data-node-id]') ?? null) {
      const id = el.dataset.nodeId!;
      if (kind === 'hover') {
        if (hovered.current === id) return;
        hovered.current = id;
      }
      const trigger: MotionTriggerRef = { kind, sourceId: id };
      if (fire(trigger)) return;
    }
  }
  function reset(id?: string) {
    request.current++;
    setResetKey(k => k + 1);
    setValues(new Map());
    setStatus('');
    setVariant(undefined);
    setBoardId(id);
  }
  async function navigate(id: string, action?: DesignInteraction) {
    const from = root && stageRef.current && action?.transition
      ? { from: root, rects: measure(stageRef.current), action } : null;
    const current = ++request.current;
    setStatus('Loading preview…');
    try {
      const next = await fetchDesignPage(orgId, projectId, id);
      if (current !== request.current) return;
      const targets = next.doc.nodes.filter((n) => n.visible && n.type === 'board');
      if (!targets.length) { setStatus('No board available. Choose another tab.'); return; }
      setPage(next.doc);
      reset((targets.find((n) => n.w === board.w) ?? targets[0]).id);
      pending.current = from;
    } catch {
      if (current === request.current) setStatus('Could not load the board. Try the tab again.');
    }
  }
  if (!board || !root || !resolved) return <p>No board to preview.</p>;
  return <>
    <div className="design-play-actions">
      <Select aria-label="Preview board" value={board.id} options={boards.map((n) => ({ value: n.id, label: n.name }))}
        onChange={reset} />
      {resolved.variants?.length ? <Select aria-label="Preview variant" value={variant ?? resolved.variant ?? ''}
        options={variantOptions(resolved)} onChange={(v) => { setValues(new Map()); setVariant(v); }} /> : null}
      <Button size="sm" variant="secondary" onClick={() => { setPage(doc); reset(page === doc ? board.id : undefined); }}>Reset</Button>
      {hasMotion && <>
        <Button size="sm" variant="secondary" disabled={player.state === 'idle'}
          onClick={player.state === 'paused' ? player.resume : player.pause}>
          {player.state === 'paused' ? 'Play' : 'Pause'}
        </Button>
        <Button size="sm" variant="secondary" onClick={() => player.hasRuns() ? player.replay() : fire({ kind: 'load' })}>Replay</Button>
      </>}
    </div>
    <div role="status">{status}</div>
    <div className="design-play-scroll">
      <div ref={stageRef} className="design-play-stage" style={{ width: root.w, height: root.h }}
        onClick={(e) => fireFrom(e, 'click')} onPointerDown={(e) => fireFrom(e, 'press')} onFocus={(e) => fireFrom(e, 'focus')}
        onPointerOver={(e) => fireFrom(e, 'hover')} onPointerLeave={() => { hovered.current = null; }}
        onKeyDown={(e) => {
          if ((e.key === 'Enter' || e.key === ' ') && (e.target as HTMLElement).getAttribute('role') === 'button' &&
              !(e.target as HTMLElement).matches('button')) {
            e.preventDefault();
            fireFrom(e, 'click');
          }
        }}>
        <DesignViewContext.Provider value={{ orgId, projectId, editingId: null, onTextCommit: () => undefined }}>
          <PreviewContext.Provider value={{ values, set: (k, v) => setValues((old) => new Map(old).set(k, v)), navigate }}>
            <NodeView key={resetKey} node={root} />
          </PreviewContext.Provider>
        </DesignViewContext.Provider>
      </div>
    </div>
  </>;
}

export function DesignPreview(props: Props) {
  return (
    <Modal open={props.open} onClose={props.onClose} title="Preview" className="design-play-modal">
      {props.open && <Stage {...props} />}
    </Modal>
  );
}
