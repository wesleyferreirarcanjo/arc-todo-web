import { useEffect, useMemo, useRef, useState } from 'react';
import { collectMains } from '../../lib/design/components';
import { diagnose, groupFindings, type Box, type FindingGroup } from '../../lib/design/diagnostics';
import { findNode, previewRoot, projectState, type PreviewStateRequest } from '../../lib/design/preview';
import { addDesignFonts } from '../../lib/design/fonts';
import type { DesignComponent, DesignDoc, DesignFont, DesignNode } from '../../types/design';
import { DesignViewContext, NodeView } from './NodeView';
import { PreviewContext } from './PreviewControl';
import '../../styles/design-preview.css';

/** One render request, injected by the API's headless browser. Nothing here is fetched. */
export interface RenderJob {
  doc: DesignDoc;
  components: DesignComponent[];
  boardId: string;
  width?: number;
  variant?: string;
  state?: PreviewStateRequest;
  /** Image data URLs by asset id; ids absent here render as missing images. */
  assets: Record<string, string>;
  /** Project fonts the board uses, as data URLs. */
  fonts?: (Omit<DesignFont, 'id' | 'mime'> & { src: string })[];
  /** Layers whose resolved properties are returned. */
  nodeIds?: string[];
}

export interface RenderResult {
  width: number;
  height: number;
  nodes: (Box & { id: string; sig: string })[];
  findings: FindingGroup[];
  /** Pointer state the caller applies with real input before capturing (hover and press). */
  pointer?: { kind: 'hover' | 'press'; selector: string };
  resolved?: Record<string, Record<string, unknown> | null>;
  unsupported: string[];
}

declare global {
  interface Window {
    arcDesignRender?: (job: RenderJob) => Promise<RenderResult>;
  }
}

/** FNV-1a of the layer's own properties: equal signatures paint the same pixels. */
function signature(node: DesignNode): string {
  const own = JSON.stringify({ ...node, children: node.children?.length });
  let h = 0x811c9dc5;
  for (let i = 0; i < own.length; i++) h = Math.imul(h ^ own.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16);
}

function walk(node: DesignNode, visit: (n: DesignNode) => void) {
  if (!node.visible) return;
  visit(node);
  node.children?.forEach((c) => walk(c, visit));
}

const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));

function buildView(job: RenderJob) {
  const board = job.doc.nodes.find((n) => n.id === job.boardId);
  if (!board) throw new Error('Board not found on this page.');
  const components = new Map(job.components.map((c) => [c.id, c]));
  const input = { board, components, liveMains: collectMains(job.doc.nodes), variant: job.variant, width: job.width };
  const state = projectState(previewRoot(input), job.state);
  return { root: previewRoot({ ...input, values: state.values }), state };
}

async function settle(stage: HTMLElement, job: RenderJob, view: ReturnType<typeof buildView>): Promise<RenderResult> {
  const { root, state } = view;
  await document.fonts.ready;
  const broken = new Set<string>();
  walk(root, (n) => { if (n.type === 'image' && (!n.image?.assetId || !job.assets[n.image.assetId])) broken.add(n.id); });
  await Promise.all([...stage.querySelectorAll('img')].map((img) => img.decode().catch(() => {
    const id = img.closest('[data-node-id]')?.getAttribute('data-node-id');
    if (id) broken.add(id);
  })));
  document.getAnimations().forEach((a) => a.finish());
  await frame();
  await frame();

  const origin = stage.getBoundingClientRect();
  const boxes = new Map<string, Box>();
  const truncated = new Set<string>();
  stage.querySelectorAll<HTMLElement | SVGElement>('[data-node-id]').forEach((el) => {
    const r = el.getBoundingClientRect();
    const id = el.getAttribute('data-node-id')!;
    boxes.set(id, { x: r.left - origin.left, y: r.top - origin.top, w: r.width, h: r.height });
    if (el instanceof HTMLElement && el.classList.contains('design-text') && getComputedStyle(el).overflow === 'hidden' &&
        (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1)) truncated.add(id);
  });

  const nodes: RenderResult['nodes'] = [];
  walk(root, (n) => { const b = boxes.get(n.id); if (b) nodes.push({ id: n.id, ...b, sig: signature(n) }); });
  const unsupported = state.unsupported ? [state.unsupported] : [];
  let pointer: RenderResult['pointer'];
  if (state.pointer) {
    const selector = `[data-node-id="${CSS.escape(job.state!.nodeId!)}"] > :is(.design-play-control, .design-play-select)`;
    if (state.pointer === 'focus') {
      const target = stage.querySelector<HTMLElement>(selector);
      if (target) target.focus({ focusVisible: true } as FocusOptions);
      else unsupported.push('This layer has no Preview control to focus.');
    } else pointer = { kind: state.pointer, selector };
  }
  const resolved = job.nodeIds && Object.fromEntries(job.nodeIds.map((id) => {
    const n = findNode(root, id);
    return [id, n ? { ...n, children: undefined, childCount: n.children?.length, box: boxes.get(id) } : null];
  }));
  return {
    width: Math.ceil(root.w),
    height: Math.ceil(boxes.get(root.id)?.h ?? root.h),
    nodes,
    findings: groupFindings(diagnose(root, { boxes, truncated, brokenImages: broken })),
    pointer,
    resolved,
    unsupported,
  };
}

type Pending = { job: RenderJob; done: (r: RenderResult) => void; fail: (e: unknown) => void };

/** Chrome-free Preview of one board for the API's headless renderer (route /design-render). */
export function DesignRenderSurface() {
  const [pending, setPending] = useState<Pending | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let faces: FontFace[] = [];
    window.arcDesignRender = async (job) => {
      faces.forEach((f) => document.fonts.delete(f));
      faces = await addDesignFonts(job.fonts ?? []);
      return new Promise((done, fail) => setPending({ job, done, fail }));
    };
    return () => { delete window.arcDesignRender; };
  }, []);
  const view = useMemo(() => {
    if (!pending) return null;
    try { return buildView(pending.job); } catch (error) { return { error }; }
  }, [pending]);
  useEffect(() => {
    if (!pending || !view) return;
    if ('error' in view) pending.fail(view.error);
    else if (stage.current) settle(stage.current, pending.job, view).then(pending.done, pending.fail);
  }, [pending, view]);

  if (!pending || !view || 'error' in view) return null;
  const { root, state } = view;
  return (
    <main style={{ position: 'absolute', top: 0, left: 0 }}>
      <div ref={stage} className="design-play-stage" style={{ width: root.w, height: root.h }}>
        <DesignViewContext.Provider value={{ orgId: '', projectId: '', editingId: null, onTextCommit: () => undefined, assets: pending.job.assets }}>
          <PreviewContext.Provider value={{ values: state.values, set: () => undefined, navigate: () => undefined }}>
            <NodeView node={root} />
          </PreviewContext.Provider>
        </DesignViewContext.Provider>
      </div>
    </main>
  );
}
