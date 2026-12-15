import {
  createContext,
  memo,
  useContext,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import type { DesignNode, DesignRadius } from '../../types/design';
import { fetchDesignAssetUrl } from '../../lib/api/design';
import { fontStack } from '../../lib/design/nodeDefaults';

export interface DesignViewContextValue {
  orgId: string;
  projectId: string;
  editingId: string | null;
  /** Commits the edited text content; the editor decides what empty means. */
  onTextCommit: (id: string, content: string) => void;
}

export const DesignViewContext = createContext<DesignViewContextValue>({
  orgId: '',
  projectId: '',
  editingId: null,
  onTextCommit: () => undefined,
});

function hexToRgba(hex: string, alpha: number): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) return hex;
  return `rgba(${parseInt(m[1], 16)}, ${parseInt(m[2], 16)}, ${parseInt(m[3], 16)}, ${alpha})`;
}

function radiusCss(r: DesignRadius): string {
  return Array.isArray(r) ? r.map((v) => `${v}px`).join(' ') : `${r}px`;
}

function frameStyle(node: DesignNode): CSSProperties {
  return {
    left: node.x,
    top: node.y,
    width: node.w,
    height: node.h,
    opacity: node.opacity,
    transform: node.rotation ? `rotate(${node.rotation}deg)` : undefined,
  };
}

function paintStyle(node: DesignNode): CSSProperties {
  return {
    background: node.fill ? hexToRgba(node.fill.color, node.fill.opacity) : undefined,
    border: node.stroke
      ? `${node.stroke.width}px ${node.stroke.style} ${node.stroke.color}`
      : undefined,
    borderRadius: node.type === 'ellipse' ? '50%' : radiusCss(node.radius),
  };
}

function useAssetUrl(assetId: string | undefined): string | null {
  const { orgId, projectId } = useContext(DesignViewContext);
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!assetId || !orgId) return undefined;
    let cancelled = false;
    fetchDesignAssetUrl(orgId, projectId, assetId)
      .then((value) => {
        if (!cancelled) setUrl(value);
      })
      .catch(() => {
        if (!cancelled) setUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [orgId, projectId, assetId]);
  return url;
}

function ImageNode({ node, className, style }: { node: DesignNode; className: string; style: CSSProperties }) {
  const url = useAssetUrl(node.image?.assetId);
  return (
    <div className={`${className} design-image`} style={style} data-node-id={node.id}>
      {url ? (
        <img
          src={url}
          alt={node.name}
          draggable={false}
          style={{ objectFit: node.image?.fit ?? 'fill', borderRadius: 'inherit' }}
        />
      ) : null}
    </div>
  );
}

function TextNode({ node, className, style }: { node: DesignNode; className: string; style: CSSProperties }) {
  const { editingId, onTextCommit } = useContext(DesignViewContext);
  const ref = useRef<HTMLDivElement>(null);
  const t = node.text!;
  const editing = editingId === node.id;

  useEffect(() => {
    const el = ref.current;
    if (!editing || !el) return;
    el.textContent = t.content;
    el.focus();
    const range = document.createRange();
    range.selectNodeContents(el);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
    // Only on entering edit mode; later content edits come from the element itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing]);

  const textStyle: CSSProperties = {
    ...style,
    color: t.color,
    fontFamily: fontStack(t.fontFamily),
    fontSize: t.fontSize,
    fontWeight: t.fontWeight,
    lineHeight: t.lineHeight,
    letterSpacing: t.letterSpacing,
    textAlign: t.align,
    whiteSpace: t.autoSize === 'width' ? 'pre' : 'pre-wrap',
    width: t.autoSize === 'width' ? 'max-content' : node.w,
    height: t.autoSize === 'fixed' ? node.h : 'auto',
    overflow: t.autoSize === 'fixed' ? 'hidden' : undefined,
    minWidth: editing ? '1ch' : undefined,
    background: undefined,
    border: undefined,
  };

  if (editing) {
    return (
      <div
        ref={ref}
        className={`${className} design-text is-editing`}
        style={textStyle}
        data-node-id={node.id}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-label={`Edit ${node.name}`}
        aria-multiline="true"
        spellCheck={false}
        onPointerDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Escape') e.currentTarget.blur();
        }}
        onBlur={(e) => onTextCommit(node.id, e.currentTarget.innerText.replace(/\n$/, ''))}
      />
    );
  }

  return (
    <div
      className={`${className} design-text`}
      style={textStyle}
      data-node-id={node.id}
      data-autosize={t.autoSize !== 'fixed' ? t.autoSize : undefined}
    >
      {t.content}
    </div>
  );
}

function VectorNode({ node, className, style }: { node: DesignNode; className: string; style: CSSProperties }) {
  const isBool = node.type === 'bool';
  const d = isBool ? node.bool?.d : node.path?.d;
  const open = node.type === 'path' && node.path?.closed === false;
  const w = Math.max(1, node.w);
  const h = Math.max(1, node.h);
  return (
    <svg
      className={className}
      style={{ ...style, overflow: 'visible' }}
      width={w}
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      data-node-id={node.id}
    >
      {d ? (
        <path
          d={d}
          fill={open || !node.fill ? 'none' : node.fill.color}
          fillOpacity={node.fill?.opacity}
          fillRule={isBool ? 'evenodd' : node.path?.fillRule}
          stroke={node.stroke ? node.stroke.color : 'none'}
          strokeWidth={node.stroke?.width}
          strokeDasharray={node.stroke?.style === 'dashed' ? `${node.stroke.width * 3} ${node.stroke.width * 2}` : undefined}
        />
      ) : null}
    </svg>
  );
}

interface NodeViewProps {
  node: DesignNode;
  /** An ancestor is locked, so the whole subtree ignores the pointer. */
  parentLocked?: boolean;
}

function NodeViewBase({ node, parentLocked = false }: NodeViewProps) {
  if (!node.visible) return null;
  const locked = node.locked || parentLocked;
  const className = `design-node design-node-${node.type}${locked ? ' is-locked' : ''}`;
  const frame = { ...frameStyle(node), pointerEvents: locked ? ('none' as const) : undefined };

  switch (node.type) {
    case 'board':
      return (
        <div className={`${className} design-board`} style={frame} data-node-id={node.id}>
          <div className="design-board-label" data-board-label={node.id}>
            {node.name} — {Math.round(node.w)} × {Math.round(node.h)}
          </div>
          <div
            className="design-board-body"
            style={{
              ...paintStyle(node),
              overflow: node.clip === false ? 'visible' : 'hidden',
            }}
          >
            {node.children?.map((c) => <NodeView key={c.id} node={c} parentLocked={locked} />)}
          </div>
        </div>
      );
    case 'group':
      return (
        <div
          className={`${className} design-group`}
          style={{ opacity: node.opacity, pointerEvents: locked ? 'none' : undefined }}
          data-node-id={node.id}
        >
          {node.children?.map((c) => <NodeView key={c.id} node={c} parentLocked={locked} />)}
        </div>
      );
    case 'path':
    case 'bool':
      // Boolean sources stay in the tree (Layers) but only the combined result is drawn.
      return <VectorNode node={node} className={className} style={frame} />;
    case 'text':
      return <TextNode node={node} className={className} style={frame} />;
    case 'image':
      return <ImageNode node={node} className={className} style={{ ...frame, ...paintStyle(node) }} />;
    default:
      return (
        <div className={className} style={{ ...frame, ...paintStyle(node) }} data-node-id={node.id} />
      );
  }
}

export const NodeView = memo(NodeViewBase);
