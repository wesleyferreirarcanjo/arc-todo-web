import { useRef, useState } from 'react';
import { fetchDesignPage } from '../../lib/api/design';
import { resolveDoc, variantTree, type ComponentMap, type LiveMains } from '../../lib/design/components';
import type { DesignDoc, DesignInteraction, DesignNode } from '../../types/design';
import { Button } from '../Button';
import { Modal } from '../Modal';
import { Select } from '../Select';
import { DesignViewContext, NodeView } from './NodeView';
import { PreviewContext } from './PreviewControl';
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
};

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

function Stage({ orgId, projectId, doc, selectedId, components, liveMains }: Props) {
  const [page, setPage] = useState(doc);
  const boards = page.nodes.filter((n) => n.visible && (n.type === 'board' || n.type === 'instance'));
  const [boardId, setBoardId] = useState(() => boards.find((n) => selectedId && includesNode(n, selectedId.split('/')[0]))?.id);
  const [variant, setVariant] = useState<string>();
  const [values, setValues] = useState(new Map<string, string | boolean>());
  const [resetKey, setResetKey] = useState(0);
  const [status, setStatus] = useState('');
  const request = useRef(0);
  const board = boards.find((n) => n.id === boardId) ?? boards[0];
  function reset(id?: string) {
    request.current++;
    setResetKey(k => k + 1);
    setValues(new Map());
    setStatus('');
    setVariant(undefined);
    setBoardId(id);
  }
  async function navigate(id: string) {
    const current = ++request.current;
    setStatus('Loading preview…');
    try {
      const next = await fetchDesignPage(orgId, projectId, id);
      if (current !== request.current) return;
      const targets = next.doc.nodes.filter((n) => n.visible && n.type === 'board');
      if (!targets.length) { setStatus('No board available. Choose another tab.'); return; }
      setPage(next.doc);
      reset((targets.find((n) => n.w === board.w) ?? targets[0]).id);
    } catch {
      if (current === request.current) setStatus('Could not load the board. Try the tab again.');
    }
  }
  if (!board) return <p>No board to preview.</p>;
  const source = board.type === 'instance' ? { ...board, variant: variant ?? board.variant } : variantTree(board, variant);
  const resolved = resolveDoc({ schema: 1, nodes: [source] }, components, liveMains).nodes[0];
  const root = project({ ...resolved, x: 0, y: 0 }, values);
  return <>
    <div className="design-play-actions">
      <Select aria-label="Preview board" value={board.id} options={boards.map((n) => ({ value: n.id, label: n.name }))}
        onChange={reset} />
      {resolved.variants?.length ? <Select aria-label="Preview variant" value={variant ?? resolved.variant ?? ''}
        options={variantOptions(resolved)} onChange={(v) => { setValues(new Map()); setVariant(v); }} /> : null}
      <Button size="sm" variant="secondary" onClick={() => { setPage(doc); reset(page === doc ? board.id : undefined); }}>Reset</Button>
    </div>
    <div role="status">{status}</div>
    <div className="design-play-scroll">
      <div className="design-play-stage" style={{ width: root.w, height: root.h }}>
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
