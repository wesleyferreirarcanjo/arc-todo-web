import { useEffect, useLayoutEffect, useRef, useState, type SyntheticEvent } from 'react';
import { fetchDesignPage } from '../../lib/api/design';
import type { ComponentMap, LiveMains } from '../../lib/design/components';
import { boardsWithMotion, type MotionTriggerRef } from '../../lib/design/motion';
import { resolveMatches } from '../../lib/design/motionMatches';
import { previewRoot } from '../../lib/design/preview';
import { DesignPageBrowser } from './DesignPageBrowser';
import type { DesignFolder, DesignPageSummary, DesignTag, DesignDoc, DesignInteraction, DesignMotionPreset, DesignNode } from '../../types/design';
import { Button } from '../Button';
import { Modal } from '../Modal';
import { Select } from '../Select';
import { DesignViewContext, NodeView } from './NodeView';
import { PreviewContext } from './PreviewControl';
import { NumField } from './PropertiesPanel';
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
  pageId?: string;
  pages?: DesignPageSummary[];
  folders?: DesignFolder[];
  tags?: DesignTag[];
  tasks?: { id: string; title: string; displayId?: string }[];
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

const playable = (n: DesignNode) => n.visible && (n.type === 'board' || n.type === 'instance');

function Stage({ orgId, projectId, doc, selectedId, components, liveMains, motionPresets,
  pageId, pages = [], folders = [], tags = [], tasks }: Props) {
  const [page, setPage] = useState(doc);
  const boards = page.nodes.filter(playable);
  const [openingBoard] = useState(() => boards.find(n => selectedId && includesNode(n, selectedId.split('/')[0]))?.id);
  const [boardId, setBoardId] = useState(openingBoard);
  const [currentId, setCurrentId] = useState(pageId);
  const [browsing, setBrowsing] = useState(false);
  const [retry, setRetry] = useState<{ id: string; action?: DesignInteraction }>();
  const panel = useRef<HTMLElement>(null);

  function hidePages() {
    setBrowsing(false);
    document.getElementById('preview-pages-toggle')?.focus();
  }
  useEffect(() => {
    if (!browsing) return;
    panel.current?.focus();
    function dismiss(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      hidePages();
    }
    document.addEventListener('keydown', dismiss, true);
    return () => document.removeEventListener('keydown', dismiss, true);
  }, [browsing]);
  const [variant, setVariant] = useState<string>();
  const [width, setWidth] = useState<number>();
  const [values, setValues] = useState(new Map<string, string | boolean>());
  const [resetKey, setResetKey] = useState(0);
  const [status, setStatus] = useState('');
  const request = useRef(0);
  useEffect(() => () => { request.current++; }, []);
  const stageRef = useRef<HTMLDivElement>(null);
  const pending = useRef<Pending | null>(null);
  const hovered = useRef<string | null>(null);
  const board = boards.find((n) => n.id === boardId) ?? boards[0];
  const root = board && previewRoot({ board, components, liveMains, variant, width, values });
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
    hovered.current = null;
    setRetry(undefined);
    setVariant(undefined);
    setWidth(undefined);
    setBoardId(id);
  }
  async function navigate(id: string, action?: DesignInteraction) {
    const from = root && stageRef.current && action?.transition
      ? { from: root, rects: measure(stageRef.current), action } : null;
    setRetry(undefined);
    const current = ++request.current;
    setStatus('Loading preview…');
    try {
      const next = id === pageId ? doc : (await fetchDesignPage(orgId, projectId, id)).doc;
      if (current !== request.current) return;
      const targets = next.nodes.filter(playable);
      if (!targets.length) { setStatus('No board available. Choose another page.'); return; }
      setPage(next);
      setCurrentId(id);
      const match = action && targets.find(n => n.w === board?.w);
      reset((match ?? targets[0]).id);
      pending.current = from;
    } catch {
      if (current !== request.current) return;
      setStatus('Could not load the page.');
      setRetry({ id, action });
    }
  }
  return <>
    <div className="design-play-actions">
      {!!pages.length && <Button id="preview-pages-toggle" size="sm" variant="secondary" aria-expanded={browsing}
        aria-controls="preview-pages" onClick={() => setBrowsing(!browsing)}>Pages</Button>}
      {board && root && <>
        <Select aria-label="Preview board" value={board.id} options={boards.map((n) => ({ value: n.id, label: n.name }))}
        onChange={reset} />
        {root.variants?.length ? <Select aria-label="Preview variant" value={variant ?? root.variant ?? ''}
        options={variantOptions(root)} onChange={(v) => { setValues(new Map()); setVariant(v); }} /> : null}
        <NumField label="Width" value={root.w} min={1} max={4096} suffix="px" onCommit={setWidth} />
      </>}
      <Button size="sm" variant="secondary" onClick={() => { setPage(doc); setCurrentId(pageId); reset(openingBoard); }}>Reset</Button>
      {hasMotion && <>
        <Button size="sm" variant="secondary" disabled={player.state === 'idle'}
          onClick={player.state === 'paused' ? player.resume : player.pause}>
          {player.state === 'paused' ? 'Play' : 'Pause'}
        </Button>
        <Button size="sm" variant="secondary" onClick={() => player.hasRuns() ? player.replay() : fire({ kind: 'load' })}>Replay</Button>
      </>}
    </div>
    <div role="status">{status}
      {retry && <Button size="sm" variant="quiet" onClick={() => navigate(retry.id, retry.action)}>Retry</Button>}
    </div>
    <div className="design-play-workspace">
      {!!pages.length && <aside id="preview-pages" className="design-play-pages" ref={panel} aria-label="Preview pages"
        tabIndex={-1} inert={!browsing}>
        <DesignPageBrowser pages={pages} folders={folders} tags={tags} tasks={tasks}
          currentId={currentId ?? null} onSelect={id => {
            if (window.matchMedia?.('(max-width: 40em)').matches) hidePages();
            void navigate(id);
          }} />
      </aside>}
      {root ? <div className="design-play-scroll" key={currentId}>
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
      </div> : <p>No board to preview.</p>}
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
