import {
  createContext,
  memo,
  useContext,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import type { DesignLayout, DesignNode, DesignRadius } from '../../types/design';
import { isInFlow, layoutItemToCss, layoutToCss } from '../../lib/design/layout';
import { fetchDesignAssetUrl } from '../../lib/api/design';
import { fontStack } from '../../lib/design/nodeDefaults';
import { safePaint } from '../../lib/design/inspect';
import { backdropCss, effectCss, richTextCss, runCss, runsOf, transformCss } from '../../lib/design/effects';
import { PreviewControl, PreviewContext } from './PreviewControl';

export interface DesignViewContextValue {
  orgId: string;
  projectId: string;
  editingId: string | null;
  /** Commits the edited text content; the editor decides what empty means. */
  onTextCommit: (id: string, content: string) => void;
  /** Image data by asset id, supplied by the headless renderer; nothing is fetched when set. */
  assets?: Record<string, string>;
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
  // arc-frontend-allow: draws user content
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
    transform: transformCss(node),
    ...effectCss(node),
  };
}

/** In-flow children are placed by CSS; the canvas measures them back into x/y/w/h. */
function flowStyle(node: DesignNode, parent: DesignLayout): CSSProperties {
  const item = node.layoutItem ?? { sizingH: 'fixed' as const, sizingV: 'fixed' as const, absolute: false };
  const t = node.type === 'text' ? node.text : undefined;
  // Auto-sized text keeps its natural size on an axis that is Fixed.
  const size =
    t?.autoSize === 'width' ? {} : t?.autoSize === 'height' ? { w: node.w } : { w: node.w, h: node.h };
  return {
    position: 'relative',
    opacity: node.opacity,
    transform: transformCss(node),
    ...effectCss(node),
    ...layoutItemToCss(item, parent, size),
  };
}

function hugAxes(node: DesignNode, parent: DesignLayout | null): { h: boolean; v: boolean } {
  if (node.type !== 'board' || !node.layout) return { h: false, v: false };
  const flow = isInFlow(node, parent) ? node.layoutItem : undefined;
  const h = flow ? flow.sizingH : node.sizing?.h;
  const v = flow ? flow.sizingV : node.sizing?.v;
  return { h: h === 'hug', v: v === 'hug' };
}

function paintStyle(node: DesignNode): CSSProperties {
  return {
    backgroundColor: node.fill ? hexToRgba(node.fill.color, node.fill.opacity) : undefined,
    backgroundImage: safePaint(node.gradient),
    boxShadow: safePaint(node.boxShadow),
    ...backdropCss(node),
    border: node.stroke
      ? `${node.stroke.width}px ${node.stroke.style} ${node.stroke.color}`
      : undefined,
    borderRadius: node.type === 'ellipse' ? '50%' : radiusCss(node.radius),
  };
}

function useAssetUrl(assetId: string | undefined): string | null {
  const { orgId, projectId, assets } = useContext(DesignViewContext);
  const [url, setUrl] = useState<string | null>(null);
  const inline = assets && assetId ? assets[assetId] ?? null : undefined;
  useEffect(() => {
    if (inline !== undefined || !assetId || !orgId) return undefined;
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
  }, [orgId, projectId, assetId, inline]);
  return inline !== undefined ? inline : url;
}

function ImageNode({
  node,
  className,
  style,
  measure,
}: {
  node: DesignNode;
  className: string;
  style: CSSProperties;
  measure?: string;
}) {
  const url = useAssetUrl(node.image?.assetId);
  return (
    <div className={`${className} design-image`} style={style} data-node-id={node.id} data-measure={measure}>
      {url ? (
        <img
          src={url}
          alt={node.name}
          draggable={false}
          style={{
            objectFit: node.image?.fit ?? 'fill',
            objectPosition: /^[-\d.]+(px|%)? [-\d.]+(px|%)?$/.test(node.image?.position ?? '') ? node.image!.position : undefined,
            borderRadius: 'inherit',
          }}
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
  const flow = style.position === 'relative';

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
    fontVariantNumeric: t.tabular ? 'tabular-nums' : undefined,
    lineHeight: t.lineHeight,
    letterSpacing: t.letterSpacing,
    textAlign: t.align,
    whiteSpace: t.autoSize === 'width' ? 'pre' : 'pre-wrap',
    width: flow ? (style.width ?? 'max-content') : t.autoSize === 'width' ? 'max-content' : node.w,
    height: flow ? (style.height ?? (t.autoSize === 'fixed' ? node.h : 'auto')) : t.autoSize === 'fixed' ? node.h : 'auto',
    overflow: t.autoSize === 'fixed' ? 'hidden' : undefined,
    minWidth: editing ? '1ch' : undefined,
    border: undefined,
    ...richTextCss(t, node.gradient),
  };
  const runs = editing ? null : runsOf(t);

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
      data-measure={flow ? 'flow' : undefined}
    >
      {runs ? runs.map((r, i) => <span key={i} style={runCss(r)}>{r.text}</span>) : t.content}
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
          strokeLinecap={node.stroke?.cap}
          strokeLinejoin={node.stroke?.join}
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
  /** Layout of the parent board, when it has one. */
  parentLayout?: DesignLayout | null;
}

function NodeViewBase({ node, parentLocked = false, parentLayout = null }: NodeViewProps) {
  const preview = useContext(PreviewContext);
  if (!node.visible) return null;
  const locked = node.locked || parentLocked;
  const className = `design-node design-node-${node.type}${locked ? ' is-locked' : ''}`;
  const flow = parentLayout && isInFlow(node, parentLayout) ? parentLayout : null;
  const hug = hugAxes(node, parentLayout);
  const base = flow ? flowStyle(node, flow) : frameStyle(node);
  const frame: CSSProperties = {
    ...base,
    ...(hug.h ? { width: 'fit-content' } : {}),
    ...(hug.v ? { height: 'auto' } : {}),
    pointerEvents: locked ? ('none' as const) : undefined,
  };
  const measure = flow ? 'flow' : hug.h || hug.v ? 'size' : undefined;

  switch (node.type) {
    case 'board':
      return (
        <div className={`${className} design-board`} style={frame} data-node-id={node.id} data-measure={measure}>
          <div className="design-board-label" data-board-label={node.id}>
            {node.name} — {Math.round(node.w)} × {Math.round(node.h)}
          </div>
          <div
            className="design-board-body"
            style={{
              ...paintStyle(node),
              overflow: node.clip === false ? 'visible' : 'hidden',
              ...(node.layout
                ? {
                    ...layoutToCss(node.layout),
                    position: 'relative' as const,
                    inset: 'auto',
                    width: hug.h ? 'auto' : '100%',
                    height: hug.v ? 'auto' : '100%',
                  }
                : {}),
            }}
          >
            {node.disclosure && (
              <span aria-hidden="true" style={{
                display: 'list-item', position: 'absolute', left: 0, top: node.disclosure.y,
                listStyleType: node.disclosure.open ? 'disclosure-open' : 'disclosure-closed',
                listStylePosition: 'inside', color: node.disclosure.color,
                fontSize: node.disclosure.size, lineHeight: node.disclosure.lineHeight,
              }} />
            )}
            {node.children?.map((c) => (
              <NodeView key={c.id} node={c} parentLocked={locked} parentLayout={node.layout ?? null} />
            ))}
          </div>
          {preview && node.interaction && <PreviewControl node={node} preview={preview} />}
        </div>
      );
    case 'group':
      return (
        <div
          className={`${className} design-group`}
          style={{ opacity: node.opacity, ...effectCss(node), pointerEvents: locked ? 'none' : undefined }}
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
      return (
        <ImageNode
          node={node}
          className={className}
          style={{ ...frame, ...paintStyle(node) }}
          measure={measure}
        />
      );
    default:
      if (node.control && (node.control.type === 'checkbox' || node.control.type === 'radio')) {
        const { type, checked, accent, scheme } = node.control;
        return (
          <div className={className} style={frame} data-node-id={node.id} data-measure={measure}>
            {/* arc-frontend-allow: draws user content */}
            <input inert={!preview} aria-hidden={!preview} aria-label={preview ? node.name : undefined}
              type={type} checked={preview?.values.get(node.id) === undefined ? checked : !!preview.values.get(node.id)}
              onChange={preview ? (e) => preview.set(node.id, e.target.checked) : undefined} readOnly={!preview}
              style={{ display: 'block', margin: 0, width: '100%', height: '100%', accentColor: accent, colorScheme: scheme }} />
          </div>
        );
      }
      return (
        <div
          className={className}
          style={{ ...frame, ...paintStyle(node) }}
          data-node-id={node.id}
          data-measure={measure}
        />
      );
  }
}

export const NodeView = memo(NodeViewBase);
