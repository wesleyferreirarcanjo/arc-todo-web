import { useRef, useState } from 'react';
import { BLEND_MODES } from '../../lib/design/effects';
import { FONT_FAMILIES } from '../../lib/design/nodeDefaults';
import type { DesignFont, DesignNode, DesignText } from '../../types/design';
import { userMessage, WEB_ERROR } from '../../lib/errors/messages';
import { Button } from '../Button';
import { Select, type SelectOption } from '../Select';
import { NumField } from './PropertiesPanel';

// The API reads JSON bodies up to 2 MB, and base64 adds a third.
const MAX_FONT_BYTES = 1.4 * 1024 * 1024;

const sameFor = <T,>(nodes: DesignNode[], get: (n: DesignNode) => T): T | undefined => {
  const first = get(nodes[0]);
  return nodes.every((n) => get(n) === first) ? first : undefined;
};

/** The project's own fonts first, then the built-in ones, then whatever the selection already uses. */
export function fontOptions(fonts: DesignFont[] | undefined, nodes: DesignNode[]): SelectOption[] {
  const known = [...new Set([
    ...(fonts ?? []).map((f) => f.family).sort(),
    ...FONT_FAMILIES.map((f) => f.value as string),
    ...nodes.flatMap((n) => (n.text ? [n.text.fontFamily] : [])),
  ])];
  return known.map((value) => ({ value, label: value }));
}

export function AddFont({ onAdd }: { onAdd: (file: File) => Promise<void> }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function add(file: File) {
    if (file.size > MAX_FONT_BYTES) {
      setError('This file is over 1.4 MB. Use its WOFF2 version.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onAdd(file);
    } catch (err) {
      setError(userMessage(err, WEB_ERROR.LOAD, { thing: 'this font' }));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="design-chips">
      <Button size="sm" variant="secondary" disabled={busy} aria-busy={busy} onClick={() => input.current?.click()}>
        {busy ? 'Adding font…' : 'Add font file'}
      </Button>
      <input
        ref={input}
        type="file"
        accept=".woff2,.woff,.ttf,.otf"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void add(file);
        }}
      />
      {error && <p className="design-hint" role="alert">{error}</p>}
    </div>
  );
}

export function TextStyleFields({ nodes, onChange }: { nodes: DesignNode[]; onChange: (patch: Partial<DesignText>) => void }) {
  const line = sameFor(nodes, (n) => n.text?.decoration?.line);
  const toggle = (value: 'underline' | 'line-through') => (on: boolean) => onChange({ decoration: on ? { line: value } : undefined });
  const checks: [string, boolean, (on: boolean) => void][] = [
    ['Italic', sameFor(nodes, (n) => Boolean(n.text?.italic)) === true, (on) => onChange({ italic: on || undefined })],
    ['Underline', line === 'underline', toggle('underline')],
    ['Strikethrough', line === 'line-through', toggle('line-through')],
  ];
  return (
    <div className="design-chips" role="group" aria-label="Text style">
      {checks.map(([label, checked, set]) => (
        <label key={label} className="design-check">
          <input type="checkbox" checked={checked} onChange={(e) => set(e.target.checked)} />
          {label}
        </label>
      ))}
    </div>
  );
}

const blurOf = (filter: string | null | undefined) => Number(/blur\(([\d.]+)px\)/.exec(filter ?? '')?.[1] ?? 0);

/** Changes the blur and leaves other filters, such as a captured saturation, alone. */
export function withBlur(filter: string | null | undefined, px: number): string | undefined {
  const rest = (filter ?? '').replace(/\s*blur\([^)]*\)/, '').trim();
  return [px > 0 ? `blur(${px}px)` : '', rest].filter(Boolean).join(' ') || undefined;
}

export function EffectFields({ nodes, onChange }: {
  nodes: DesignNode[];
  onChange: (patch: (n: DesignNode) => Partial<DesignNode>) => void;
}) {
  return (
    <section className="design-section" aria-label="Effects">
      <h3>Effects</h3>
      <div className="design-field">
        <span>Blend</span>
        <Select
          aria-label="Blend mode"
          value={sameFor(nodes, (n) => n.blend ?? 'normal') ?? ''}
          placeholder="Mixed"
          onChange={(v) => onChange(() => ({ blend: v === 'normal' ? undefined : (v as DesignNode['blend']) }))}
          options={['normal', ...BLEND_MODES].map((value) => ({
            value,
            label: value[0].toUpperCase() + value.slice(1).replace('-', ' '),
          }))}
        />
      </div>
      <div className="design-grid-2">
        <NumField
          label="Blur"
          value={blurOf(nodes[0].filter)}
          min={0}
          suffix="px"
          onCommit={(v) => onChange((n) => ({ filter: withBlur(n.filter, v) }))}
        />
        <NumField
          label="Background blur"
          value={blurOf(nodes[0].backdropFilter)}
          min={0}
          suffix="px"
          onCommit={(v) => onChange((n) => ({ backdropFilter: withBlur(n.backdropFilter, v) }))}
        />
      </div>
    </section>
  );
}
