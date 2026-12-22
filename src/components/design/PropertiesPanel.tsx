import { useId, useState, type KeyboardEvent } from 'react';
import type { NodePatch } from '../../lib/design/editorReducer';
import { BOARD_PRESETS } from '../../lib/design/nodeDefaults';
import { withTextStyle } from '../../lib/design/effects';
import type {
  DesignBoolOp,
  DesignConstraints,
  DesignFont,
  DesignLayout,
  DesignLayoutItem,
  DesignNode,
  DesignRadius,
  DesignText,
} from '../../types/design';
import { Button } from '../Button';
import { ChoiceGroup } from '../ChoiceGroup';
import { Select, type SelectOption } from '../Select';
import { isInFlow } from '../../lib/design/layout';
import { ConstraintsSection, LayoutItemSection, LayoutSection } from './LayoutPanels';
import { InspectTab, type InspectItem } from './InspectTab';
import { InteractionFields } from './DesignPreview';
import { AddFont, EffectFields, fontOptions, TextStyleFields } from './StyleFields';

const MIXED = Symbol('mixed');
type Maybe<T> = T | typeof MIXED;

function shared<T>(nodes: DesignNode[], get: (n: DesignNode) => T): Maybe<T> {
  const first = JSON.stringify(get(nodes[0]));
  return nodes.every((n) => JSON.stringify(get(n)) === first) ? get(nodes[0]) : MIXED;
}

const round = (n: number) => Math.round(n * 100) / 100;

export function NumField({
  label,
  value,
  onCommit,
  min,
  max,
  suffix,
  disabled,
}: {
  label: string;
  value: Maybe<number>;
  onCommit: (value: number) => void;
  min?: number;
  max?: number;
  suffix?: string;
  disabled?: boolean;
}) {
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? (value === MIXED ? '' : String(round(value)));

  function commit(raw: string) {
    setDraft(null);
    const parsed = Number.parseFloat(raw);
    if (!Number.isFinite(parsed)) return;
    const clamped = Math.min(max ?? Infinity, Math.max(min ?? -Infinity, parsed));
    if (value === MIXED || clamped !== value) onCommit(clamped);
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') {
      commit(e.currentTarget.value);
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      const base = Number.parseFloat(e.currentTarget.value) || (value === MIXED ? 0 : value);
      const step = (e.shiftKey ? 10 : 1) * (e.key === 'ArrowUp' ? 1 : -1);
      commit(String(base + step));
    } else if (e.key === 'Escape') {
      setDraft(null);
    }
  }

  return (
    <div className="design-field">
      <label htmlFor={id}>{label}</label>
      <div className="design-field-input">
        <input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          value={shown}
          placeholder={value === MIXED ? 'Mixed' : undefined}
          disabled={disabled}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={(e) => {
            if (draft !== null) commit(e.target.value);
          }}
          onKeyDown={onKeyDown}
        />
        {suffix && <span aria-hidden="true">{suffix}</span>}
      </div>
    </div>
  );
}

function ColorField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: Maybe<string>;
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <div className="design-field">
      <label htmlFor={id}>{label}</label>
      <div className="design-field-input">
        <input
          id={id}
          type="color"
          className="design-color"
          value={value === MIXED ? '#000000' : value.slice(0, 7)}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
        />
        <span className="design-color-hex">{value === MIXED ? 'Mixed' : value.toUpperCase()}</span>
      </div>
    </div>
  );
}

export interface ComponentPanelProps {
  canCreate: boolean;
  onCreate: () => void;
  swapOptions: SelectOption[];
  onShowMain: (componentId: string) => void;
  onSwap: (id: string, componentId: string) => void;
  /** A copy root resets all its overrides; an inner layer id resets that layer only. */
  onReset: (id: string) => void;
  onDetach: (id: string) => void;
  onRestore: (componentId: string) => void;
}

interface PropertiesPanelProps {
  nodes: DesignNode[];
  pageName: string;
  /** Selection with parents, for the Inspect tab. */
  inspectItems: InspectItem[];
  onUpdate: (ids: string[], patch: NodePatch) => void;
  onDuplicateAtSize: (boardId: string, width: number) => void;
  onBooleanOp: (id: string, op: DesignBoolOp) => void;
  onFlatten: (id: string) => void;
  /** Direct parent when it is a board. */
  parentOf: (id: string) => DesignNode | null;
  onAddFlex: () => void;
  onSetLayout: (boardId: string, layout: DesignLayout | null) => void;
  onSetLayoutItem: (id: string, patch: Partial<DesignLayoutItem>) => void;
  onSetConstraints: (id: string, constraints: DesignConstraints) => void;
  component?: ComponentPanelProps;
  fonts?: DesignFont[];
  onAddFont?: (file: File) => Promise<string>;
}

const OVERRIDE_LABEL: Record<string, string> = {
  fill: 'Fill',
  stroke: 'Stroke',
  opacity: 'Opacity',
  visible: 'Visibility',
  image: 'Image',
  'text.content': 'Text',
};

function overrideLabels(fields: string[]): string {
  const labels = fields.map((f) => OVERRIDE_LABEL[f] ?? 'Text style');
  return [...new Set(labels)].join(', ');
}

function ComponentSection({ node, c }: { node: DesignNode; c: ComponentPanelProps }) {
  const view = node.view;
  const copyId = view?.instanceOf;
  const inner = Boolean(view?.inner);
  const overridden = view?.overridden ?? [];
  if (!copyId && !node.mainComponentId) return null;
  return (
    <section className="design-section design-component" aria-label="Component">
      <div className="design-section-head">
        <h3>{node.mainComponentId ? 'Main component' : inner ? 'Inside a copy' : 'Copy'}</h3>
      </div>
      {view?.deleted && copyId && (
        <p className="design-component-badge" role="status">
          Main component deleted
        </p>
      )}
      {inner && <p className="design-hint">Edit the main component to change this.</p>}
      {overridden.length > 0 && <p className="design-hint">Overridden: {overrideLabels(overridden)}</p>}
      {copyId && (
        <div className="design-chips" role="group" aria-label="Component actions">
          {!view?.deleted && (
            <Button size="sm" variant="secondary" onClick={() => c.onShowMain(copyId)}>
              Show main component
            </Button>
          )}
          {view?.deleted && (
            <Button size="sm" variant="primary" onClick={() => c.onRestore(copyId)}>
              Restore main
            </Button>
          )}
          {!inner && (
            <>
              <Button size="sm" variant="secondary" onClick={() => c.onReset(node.id)}>
                Reset overrides
              </Button>
              <Button size="sm" variant="secondary" onClick={() => c.onDetach(node.id)} title="Detach (Ctrl+Shift+K)">
                Detach
              </Button>
            </>
          )}
          {inner && overridden.length > 0 && (
            <Button size="sm" variant="secondary" onClick={() => c.onReset(node.id)}>
              Reset overrides
            </Button>
          )}
        </div>
      )}
      {copyId && !inner && (
        <div className="design-field">
          <span>Swap component</span>
          <Select
            aria-label="Swap component"
            value=""
            placeholder="Choose component"
            onChange={(v) => v && c.onSwap(node.id, v)}
            options={c.swapOptions.filter((o) => o.value !== copyId)}
          />
        </div>
      )}
    </section>
  );
}

const FILLABLE = new Set(['rect', 'ellipse', 'board', 'image', 'path', 'bool']);
const FLATTENABLE = new Set(['rect', 'ellipse', 'path', 'bool']);
const BOOL_OPS: { op: DesignBoolOp; label: string }[] = [
  { op: 'union', label: 'Union' },
  { op: 'difference', label: 'Difference' },
  { op: 'intersection', label: 'Intersection' },
  { op: 'exclude', label: 'Exclude' },
];
const ROUNDABLE = new Set(['rect', 'board', 'image']);

function PanelTabs({ tab, onTab }: { tab: 'design' | 'inspect'; onTab: (t: 'design' | 'inspect') => void }) {
  return (
    <div className="design-tabs" role="group" aria-label="Panel">
      {(['design', 'inspect'] as const).map((t) => (
        <button
          key={t}
          type="button"
          className="design-tab"
          aria-pressed={tab === t}
          onClick={() => onTab(t)}
        >
          {t === 'design' ? 'Design' : 'Inspect'}
        </button>
      ))}
    </div>
  );
}

export function PropertiesPanel({
  nodes,
  pageName,
  inspectItems,
  onUpdate,
  onDuplicateAtSize,
  onBooleanOp,
  onFlatten,
  parentOf,
  onAddFlex,
  onSetLayout,
  onSetLayoutItem,
  onSetConstraints,
  component,
  fonts,
  onAddFont,
}: PropertiesPanelProps) {
  const [tab, setTab] = useState<'design' | 'inspect'>('design');
  const [cloneWidth, setCloneWidth] = useState('375');
  const [perCorner, setPerCorner] = useState(false);

  if (nodes.length === 0) {
    return (
      <aside className="design-panel design-props" aria-label="Properties">
        <header className="design-panel-head">
          <h2>{pageName}</h2>
          <PanelTabs tab={tab} onTab={setTab} />
        </header>
        {tab === 'inspect' ? (
          <InspectTab items={inspectItems} />
        ) : (
          <p className="design-panel-empty">Select an element to edit it.</p>
        )}
      </aside>
    );
  }

  const ids = nodes.map((n) => n.id);
  const set = (patch: NodePatch) => onUpdate(ids, patch);
  const allSame = (type: string) => nodes.every((n) => n.type === type);
  const only = nodes.length === 1 ? nodes[0] : null;
  const locked = nodes.every((n) => n.locked);
  const noRotate = nodes.some((n) => n.type === 'group' || n.type === 'bool');
  const parent = only ? parentOf(only.id) : null;
  const flowed = nodes.every((n) => isInFlow(n, parentOf(n.id)?.layout));

  const fill = shared(nodes, (n) => n.fill);
  const stroke = shared(nodes, (n) => n.stroke);
  const radius = shared(nodes, (n) => n.radius);
  const text = nodes.every((n) => n.type === 'text');
  const textOf = <K extends keyof DesignText>(key: K): Maybe<DesignText[K]> =>
    shared(nodes, (n) => n.text![key]);
  const setText = (patch: Partial<DesignText>) =>
    set((n) => (n.text ? { text: withTextStyle(n.text, patch) } : {}));
  const setSize = (key: 'w' | 'h', v: number) =>
    set((n) =>
      n.type === 'text' && n.text
        ? { [key]: Math.max(1, v), text: { ...n.text, autoSize: 'fixed' as const } }
        : { [key]: Math.max(1, v) },
    );

  const inner = nodes.some((n) => n.view?.inner);
  const viaMain = nodes.some((n) => n.view);
  const showFill = nodes.every((n) => FILLABLE.has(n.type));
  const showStroke = nodes.every((n) => n.type !== 'group');
  const showRadius = nodes.every((n) => ROUNDABLE.has(n.type)) && !viaMain;
  const corners = Array.isArray(radius) || perCorner;

  const title = only ? only.name : `${nodes.length} selected`;

  return (
    <aside className="design-panel design-props" aria-label="Properties">
      <header className="design-panel-head">
        <h2>{title}</h2>
        <PanelTabs tab={tab} onTab={setTab} />
      </header>
      {tab === 'inspect' ? (
        <InspectTab items={inspectItems} />
      ) : (
      <div className="design-props-body">
        {component && only && <ComponentSection node={only} c={component} />}
        {only?.type === 'board' && !inner && !locked && <InteractionFields node={only} update={set} />}
        {component && !viaMain && !nodes.some((n) => n.mainComponentId) && component.canCreate && (
          <section className="design-section" aria-label="Component">
            <Button size="sm" variant="secondary" onClick={component.onCreate} title="Create component (Ctrl+K)">
              Create component
            </Button>
          </section>
        )}
        <fieldset className="design-section" disabled={locked || inner}>
          <legend className="sr-only">Position and size</legend>
          <div className="design-grid-2">
            <NumField label="X" value={shared(nodes, (n) => n.x)} disabled={flowed} onCommit={(v) => set({ x: v })} />
            <NumField label="Y" value={shared(nodes, (n) => n.y)} disabled={flowed} onCommit={(v) => set({ y: v })} />
            <NumField label="W" value={shared(nodes, (n) => n.w)} min={1} onCommit={(v) => setSize('w', v)} />
            <NumField label="H" value={shared(nodes, (n) => n.h)} min={1} onCommit={(v) => setSize('h', v)} />
            <NumField
              label="Rotation"
              value={shared(nodes, (n) => n.rotation)}
              suffix="°"
              disabled={noRotate}
              onCommit={(v) => set({ rotation: ((v % 360) + 360) % 360 })}
            />
            <NumField
              label="Opacity"
              value={shared(nodes, (n) => Math.round(n.opacity * 100))}
              min={0}
              max={100}
              suffix="%"
              onCommit={(v) => set({ opacity: v / 100 })}
            />
          </div>
        </fieldset>

        {only?.type === 'bool' && only.bool && (
          <section className="design-section" aria-label="Boolean">
            <h3>Boolean</h3>
            <fieldset className="design-section" disabled={locked}>
              <legend className="sr-only">Boolean operation</legend>
              <ChoiceGroup
                name="design-bool-op"
                label="Boolean operation"
                value={only.bool.op}
                options={BOOL_OPS.map(({ op, label }) => ({ value: op, label }))}
                onChange={(v) => onBooleanOp(only.id, v as DesignBoolOp)}
              />
            </fieldset>
          </section>
        )}

        {only && FLATTENABLE.has(only.type) && (
          <section className="design-section" aria-label="Flatten">
            <Button size="sm" variant="secondary" disabled={locked} onClick={() => onFlatten(only.id)}>
              Flatten
            </Button>
          </section>
        )}

        {allSame('board') && !viaMain && (
          <section className="design-section" aria-label="Board">
            <h3>Board width</h3>
            <div className="design-chips" role="group" aria-label="Size presets">
              {BOARD_PRESETS.map((w) => (
                <Button key={w} size="sm" variant="secondary" onClick={() => setSize('w', w)}>
                  {w}
                </Button>
              ))}
            </div>
            <label className="design-check">
              <input
                type="checkbox"
                checked={shared(nodes, (n) => n.clip !== false) === true}
                onChange={(e) => set({ clip: e.target.checked })}
              />
              Clip content
            </label>
            {only && (
              <div className="design-clone">
                <NumField
                  label="Duplicate at width"
                  value={Number(cloneWidth) || 0}
                  min={1}
                  onCommit={(v) => setCloneWidth(String(v))}
                />
                <div className="design-chips" role="group" aria-label="Duplicate width presets">
                  {BOARD_PRESETS.map((w) => (
                    <Button
                      key={w}
                      size="sm"
                      variant={Number(cloneWidth) === w ? 'primary' : 'secondary'}
                      aria-pressed={Number(cloneWidth) === w}
                      onClick={() => setCloneWidth(String(w))}
                    >
                      {w}
                    </Button>
                  ))}
                </div>
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => onDuplicateAtSize(only.id, Math.max(1, Number(cloneWidth) || only.w))}
                >
                  Duplicate at size
                </Button>
              </div>
            )}
          </section>
        )}

        {only?.type === 'board' && (
          <LayoutSection
            board={only}
            onSetLayout={onSetLayout}
            onAddFlex={onAddFlex}
            onUpdate={onUpdate}
            inLayout={isInFlow(only, parent?.layout)}
          />
        )}
        {only && parent?.layout && only.type !== 'group' && (
          <LayoutItemSection node={only} parentLayout={parent.layout} onSetLayoutItem={onSetLayoutItem} />
        )}
        {only && parent && !parent.layout && (
          <ConstraintsSection node={only} onSetConstraints={onSetConstraints} />
        )}
        {only && only.type !== 'board' && !parent?.layout && (
          <section className="design-section" aria-label="Add layout">
            <Button size="sm" variant="secondary" onClick={onAddFlex}>
              Add flex layout
            </Button>
          </section>
        )}

        {text && (
          <section className="design-section" aria-label="Text">
            <h3>Text</h3>
            <div className="design-field">
              <span>Font</span>
              <Select
                aria-label="Font family"
                value={textOf('fontFamily') === MIXED ? '' : (textOf('fontFamily') as string)}
                placeholder="Mixed"
                onChange={(v) => setText({ fontFamily: v })}
                options={fontOptions(fonts, nodes)}
              />
            </div>
            {onAddFont && <AddFont onAdd={async (file) => setText({ fontFamily: await onAddFont(file) })} />}
            <div className="design-grid-2">
              <NumField label="Size" value={textOf('fontSize')} min={1} onCommit={(v) => setText({ fontSize: v })} />
              <div className="design-field">
                <span>Weight</span>
                <Select
                  aria-label="Font weight"
                  value={textOf('fontWeight') === MIXED ? '' : String(textOf('fontWeight'))}
                  placeholder="Mixed"
                  onChange={(v) => setText({ fontWeight: Number(v) })}
                  options={[100, 200, 300, 400, 500, 600, 700, 800, 900].map((w) => ({ value: String(w), label: String(w) }))}
                />
              </div>
              <NumField label="Line" value={textOf('lineHeight')} min={0.1} onCommit={(v) => setText({ lineHeight: v })} />
              <NumField
                label="Spacing"
                value={textOf('letterSpacing')}
                onCommit={(v) => setText({ letterSpacing: v })}
              />
            </div>
            <ChoiceGroup
              name="design-text-align"
              label="Alignment"
              value={textOf('align') === MIXED ? '' : (textOf('align') as string)}
              options={[
                { value: 'left', label: 'Left' },
                { value: 'center', label: 'Center' },
                { value: 'right', label: 'Right' },
                { value: 'justify', label: 'Justify' },
              ]}
              onChange={(v) => setText({ align: v as DesignText['align'] })}
            />
            <ColorField label="Color" value={textOf('color')} onChange={(v) => setText({ color: v })} />
            <TextStyleFields nodes={nodes} onChange={setText} />
            <ChoiceGroup
              name="design-text-size"
              label="Text size mode"
              value={textOf('autoSize') === MIXED ? '' : (textOf('autoSize') as string)}
              options={[
                { value: 'width', label: 'Auto width' },
                { value: 'height', label: 'Auto height' },
                { value: 'fixed', label: 'Fixed' },
              ]}
              onChange={(v) => setText({ autoSize: v as DesignText['autoSize'] })}
            />
          </section>
        )}

        {!viaMain && <EffectFields nodes={nodes} onChange={set} />}

        {allSame('image') && (
          <section className="design-section" aria-label="Image">
            <h3>Image</h3>
            <ChoiceGroup
              name="design-image-fit"
              label="Fit"
              value={shared(nodes, (n) => n.image!.fit) === MIXED ? '' : (shared(nodes, (n) => n.image!.fit) as string)}
              options={[
                { value: 'fill', label: 'Fill' },
                { value: 'contain', label: 'Contain' },
                { value: 'cover', label: 'Cover' },
              ]}
              onChange={(v) =>
                set((n) => (n.image ? { image: { ...n.image, fit: v as 'fill' | 'contain' | 'cover' } } : {}))
              }
            />
          </section>
        )}

        {showFill && (
          <section className="design-section" aria-label="Fill">
            <div className="design-section-head">
              <h3>Fill</h3>
              {fill === MIXED || fill ? (
                <Button size="sm" variant="secondary" onClick={() => set({ fill: null })}>
                  Remove
                </Button>
              ) : (
                <Button size="sm" variant="secondary" onClick={() => set({ fill: { color: '#B7BECC', opacity: 1 } })}>
                  Add
                </Button>
              )}
            </div>
            {(fill === MIXED || fill) && (
              <div className="design-grid-2">
                <ColorField
                  label="Color"
                  value={shared(nodes, (n) => n.fill?.color ?? '#B7BECC')}
                  onChange={(color) => set((n) => ({ fill: { color, opacity: n.fill?.opacity ?? 1 } }))}
                />
                <NumField
                  label="Opacity"
                  value={shared(nodes, (n) => Math.round((n.fill?.opacity ?? 1) * 100))}
                  min={0}
                  max={100}
                  suffix="%"
                  onCommit={(v) => set((n) => ({ fill: { color: n.fill?.color ?? '#B7BECC', opacity: v / 100 } }))}
                />
              </div>
            )}
          </section>
        )}

        {showStroke && (
          <section className="design-section" aria-label="Stroke">
            <div className="design-section-head">
              <h3>Stroke</h3>
              {stroke === MIXED || stroke ? (
                <Button size="sm" variant="secondary" onClick={() => set({ stroke: null })}>
                  Remove
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => set({ stroke: { color: '#1B2230', width: 1, style: 'solid' } })}
                >
                  Add
                </Button>
              )}
            </div>
            {(stroke === MIXED || stroke) && (
              <>
                <div className="design-grid-2">
                  <ColorField
                    label="Color"
                    value={shared(nodes, (n) => n.stroke?.color ?? '#1B2230')}
                    onChange={(color) =>
                      set((n) => ({ stroke: { width: 1, style: 'solid', ...n.stroke, color } }))
                    }
                  />
                  <NumField
                    label="Width"
                    value={shared(nodes, (n) => n.stroke?.width ?? 1)}
                    min={0}
                    onCommit={(width) =>
                      set((n) => ({ stroke: { color: '#1B2230', style: 'solid', ...n.stroke, width } }))
                    }
                  />
                </div>
                <ChoiceGroup
                  name="design-stroke-style"
                  label="Stroke style"
                  value={shared(nodes, (n) => n.stroke?.style ?? 'solid') === MIXED ? '' : (shared(nodes, (n) => n.stroke?.style ?? 'solid') as string)}
                  options={[
                    { value: 'solid', label: 'Solid' },
                    { value: 'dashed', label: 'Dashed' },
                  ]}
                  onChange={(style) =>
                    set((n) => ({
                      stroke: { color: '#1B2230', width: 1, ...n.stroke, style: style as 'solid' | 'dashed' },
                    }))
                  }
                />
              </>
            )}
          </section>
        )}

        {showRadius && (
          <section className="design-section" aria-label="Radius">
            <div className="design-section-head">
              <h3>Radius</h3>
              <label className="design-check">
                <input
                  type="checkbox"
                  checked={corners}
                  onChange={(e) => {
                    setPerCorner(e.target.checked);
                    set((n) => {
                      const r = n.radius;
                      if (e.target.checked) {
                        return { radius: (Array.isArray(r) ? r : [r, r, r, r]) as DesignRadius };
                      }
                      return { radius: Array.isArray(r) ? r[0] : r };
                    });
                  }}
                />
                Per corner
              </label>
            </div>
            {corners && radius !== MIXED && Array.isArray(radius) ? (
              <div className="design-grid-2">
                {(['TL', 'TR', 'BR', 'BL'] as const).map((label, i) => (
                  <NumField
                    key={label}
                    label={label}
                    value={radius[i]}
                    min={0}
                    onCommit={(v) =>
                      set((n) => {
                        const r = Array.isArray(n.radius) ? [...n.radius] : [n.radius, n.radius, n.radius, n.radius];
                        r[i] = v;
                        return { radius: r as [number, number, number, number] };
                      })
                    }
                  />
                ))}
              </div>
            ) : (
              <NumField
                label="Radius"
                value={
                  radius === MIXED
                    ? MIXED
                    : typeof radius === 'number'
                      ? radius
                      : MIXED
                }
                min={0}
                onCommit={(v) => set({ radius: v })}
              />
            )}
          </section>
        )}
      </div>
      )}
    </aside>
  );
}
