import { createContext, useEffect, useRef, type CSSProperties } from 'react';
import type { DesignInteraction, DesignNode } from '../../types/design';
import { controlGroup } from '../../lib/design/preview';

export interface PreviewState {
  values: Map<string, string | boolean>;
  set: (key: string, value: string | boolean) => void;
  /** `action` carries the transition and Smart Animate pairs. */
  navigate: (pageId: string, action?: DesignInteraction) => void;
}

export const PreviewContext = createContext<PreviewState | null>(null);

function firstLabel(n: DesignNode): string | undefined {
  if (n.text?.content) return n.text.content;
  for (const child of n.children ?? []) {
    const label = firstLabel(child);
    if (label) return label;
  }
}

export function PreviewControl({ node, preview }: { node: DesignNode; preview: PreviewState }) {
  const folding = useRef<Animation | null>(null);
  useEffect(() => () => {
    folding.current?.cancel();
    folding.current = null;
  }, []);
  const action = node.interaction!;
  const { kind, disabled } = action;
  const label = action.label || firstLabel(node) || node.name;
  const group = controlGroup(node);
  const value = preview.values.get(group);
  const on = value === undefined ? (action.selected ?? (kind === 'disclosure' && !action.options?.length)) : kind === 'tab' ? value === node.id : value === true;
  const options = Array.isArray(action.options) ? action.options.filter((s) => typeof s === 'string') : [];
  const duration = Number.isFinite(action.duration) ? Math.max(0, Math.min(500, action.duration!)) : 150;
  const style = {
    '--play-time': duration + 'ms',
    '--play-easing': action.easing,
  } as CSSProperties;
  if (kind === 'dropdown') {
    const selected = typeof value === 'string' ? value : firstLabel(node) ?? '';
    return (
      // arc-frontend-allow: draws user content
      <select className="design-play-select" aria-label={label} disabled={disabled} value={selected}
        onChange={(e) => preview.set(node.id, e.target.value)}>
        {[...new Set([selected, ...options])].map((option) => <option key={option}>{option}</option>)}
      </select>
    );
  }
  const disclosure = kind === 'disclosure';
  return (
    <>
      {/* arc-frontend-allow: draws user content */}
      <button type="button" aria-label={label} disabled={disabled}
        aria-pressed={kind === 'tab' || kind === 'toggle' ? on : undefined}
        aria-expanded={disclosure ? on : undefined}
        className="design-play-control" style={style}
        data-inline={disclosure && !options.length}
        data-changed={value !== undefined && on !== !!action.selected}
        data-kind={kind}
        onClick={(event) => {
          if (folding.current) {
            folding.current.cancel();
            folding.current = null;
            return;
          }
          const body = event.currentTarget.previousElementSibling;
          const first = node.children?.[0];
          if (disclosure && on && !options.length && !action.pageId && first && duration && body?.animate &&
              !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            const header = Math.max(0, first.y * 2 + first.h);
            const animation = body.animate([
              { clipPath: 'inset(0)' },
              { clipPath: `inset(0 0 max(0px, 100% - ${header}px) 0)` },
            ], { duration, easing: action.easing && ['linear', 'ease', 'ease-out', 'ease-in-out'].includes(action.easing)
              ? action.easing : 'ease-in' });
            folding.current = animation;
            animation.onfinish = () => {
              if (folding.current !== animation) return;
              folding.current = null;
              preview.set(group, false);
            };
            return;
          }
          if (kind === 'tab') preview.set(group, node.id);
          else if (kind !== 'button') preview.set(group, !on);
          if (action.pageId) preview.navigate(action.pageId, action);
        }}
      />
      {disclosure && options.length > 0 && (
        <div className="design-play-reveal" style={style} aria-hidden={!on}>
          {options.map((item, i) => <div key={i}>{item}</div>)}
        </div>
      )}
    </>
  );
}
