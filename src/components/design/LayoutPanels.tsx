import { useState } from 'react';
import type {
  DesignConstraints,
  DesignLayout,
  DesignLayoutItem,
  DesignNode,
  FlexLayout,
  GridLayout,
  GridTrack,
  Sizing,
} from '../../types/design';
import type { NodePatch } from '../../lib/design/editorReducer';
import { defaultFlex, defaultGrid, defaultLayoutItem } from '../../lib/design/layout';
import { Button } from '../Button';
import { ChoiceGroup } from '../ChoiceGroup';
import { Select } from '../Select';
import { NumField } from './PropertiesPanel';

const opts = (values: string[]) => values.map((v) => ({ value: v, label: v.replace('-', ' ') }));
const ALIGN = opts(['start', 'center', 'end', 'stretch']);
const TRACK_KINDS = [
  { value: 'fixed', label: 'px' },
  { value: 'fr', label: 'fr' },
  { value: 'auto', label: 'auto' },
  { value: 'percent', label: '%' },
];

type Padding = [number, number, number, number];

function PaddingFields({ value, onChange }: { value: Padding; onChange: (p: Padding) => void }) {
  const [per, setPer] = useState(false);
  const perSide = per || value.some((v) => v !== value[0]);
  return (
    <>
      <label className="design-check">
        <input
          type="checkbox"
          checked={perSide}
          disabled={value.some((v) => v !== value[0])}
          onChange={(e) => setPer(e.target.checked)}
        />
        Padding per side
      </label>
      <div className="design-grid-2">
        {perSide ? (
          (['Top', 'Right', 'Bottom', 'Left'] as const).map((label, i) => (
            <NumField
              key={label}
              label={label}
              value={value[i]}
              min={0}
              onCommit={(v) => onChange(value.map((p, j) => (j === i ? v : p)) as Padding)}
            />
          ))
        ) : (
          <NumField label="Padding" value={value[0]} min={0} onCommit={(v) => onChange([v, v, v, v])} />
        )}
      </div>
    </>
  );
}

function TrackList({
  label,
  tracks,
  onChange,
}: {
  label: string;
  tracks: GridTrack[];
  onChange: (t: GridTrack[]) => void;
}) {
  const set = (i: number, patch: Partial<GridTrack>) =>
    onChange(tracks.map((t, j) => (j === i ? { ...t, ...patch } : t)));
  return (
    <div className="design-field">
      <div className="design-section-head">
        <span>{label}</span>
        <Button size="sm" variant="secondary" onClick={() => onChange([...tracks, { kind: 'fr', value: 1 }])}>
          Add
        </Button>
      </div>
      {tracks.map((t, i) => (
        <div key={i} className="design-grid-2">
          <Select
            aria-label={`${label} ${i + 1} unit`}
            value={t.kind}
            options={TRACK_KINDS}
            onChange={(v) => set(i, { kind: v as GridTrack['kind'] })}
          />
          <NumField
            label={`${label} ${i + 1}`}
            value={t.value}
            min={0}
            disabled={t.kind === 'auto'}
            onCommit={(v) => set(i, { value: v })}
          />
          <Button
            size="sm"
            variant="secondary"
            disabled={tracks.length <= 1}
            onClick={() => onChange(tracks.filter((_, j) => j !== i))}
          >
            Remove
          </Button>
        </div>
      ))}
    </div>
  );
}

function FlexFields({ layout, onChange }: { layout: FlexLayout; onChange: (l: DesignLayout) => void }) {
  const set = (patch: Partial<FlexLayout>) => onChange({ ...layout, ...patch });
  return (
    <>
      <div className="design-field">
        <span>Direction</span>
        <Select
          aria-label="Layout direction"
          value={layout.direction}
          options={opts(['row', 'row-reverse', 'column', 'column-reverse'])}
          onChange={(v) => set({ direction: v as FlexLayout['direction'] })}
        />
      </div>
      <label className="design-check">
        <input type="checkbox" checked={layout.wrap} onChange={(e) => set({ wrap: e.target.checked })} />
        Wrap
      </label>
      <div className="design-grid-2">
        <NumField label="Row gap" value={layout.gap.row} min={0} onCommit={(v) => set({ gap: { ...layout.gap, row: v } })} />
        <NumField
          label="Column gap"
          value={layout.gap.column}
          min={0}
          onCommit={(v) => set({ gap: { ...layout.gap, column: v } })}
        />
      </div>
      <PaddingFields value={layout.padding} onChange={(padding) => set({ padding })} />
      <ChoiceGroup
        name="design-flex-align"
        label="Align items"
        value={layout.alignItems}
        options={ALIGN}
        onChange={(v) => set({ alignItems: v as FlexLayout['alignItems'] })}
      />
      <div className="design-field">
        <span>Justify content</span>
        <Select
          aria-label="Justify content"
          value={layout.justifyContent}
          options={opts(['start', 'center', 'end', 'space-between', 'space-around', 'space-evenly'])}
          onChange={(v) => set({ justifyContent: v as FlexLayout['justifyContent'] })}
        />
      </div>
      {layout.wrap && (
        <div className="design-field">
          <span>Align content</span>
          <Select
            aria-label="Align content"
            value={layout.alignContent}
            options={opts(['start', 'center', 'end', 'space-between', 'stretch'])}
            onChange={(v) => set({ alignContent: v as FlexLayout['alignContent'] })}
          />
        </div>
      )}
    </>
  );
}

function GridFields({ layout, onChange }: { layout: GridLayout; onChange: (l: DesignLayout) => void }) {
  const set = (patch: Partial<GridLayout>) => onChange({ ...layout, ...patch });
  return (
    <>
      <TrackList label="Column" tracks={layout.columns} onChange={(columns) => set({ columns })} />
      <TrackList label="Row" tracks={layout.rows} onChange={(rows) => set({ rows })} />
      <div className="design-grid-2">
        <NumField label="Row gap" value={layout.gap.row} min={0} onCommit={(v) => set({ gap: { ...layout.gap, row: v } })} />
        <NumField
          label="Column gap"
          value={layout.gap.column}
          min={0}
          onCommit={(v) => set({ gap: { ...layout.gap, column: v } })}
        />
      </div>
      <PaddingFields value={layout.padding} onChange={(padding) => set({ padding })} />
      <ChoiceGroup
        name="design-grid-justify"
        label="Justify items"
        value={layout.justifyItems}
        options={ALIGN}
        onChange={(v) => set({ justifyItems: v as GridLayout['justifyItems'] })}
      />
      <ChoiceGroup
        name="design-grid-align"
        label="Align items"
        value={layout.alignItems}
        options={ALIGN}
        onChange={(v) => set({ alignItems: v as GridLayout['alignItems'] })}
      />
    </>
  );
}

const SIZING_OPTIONS = (hug: boolean) => [
  { value: 'fixed', label: 'Fixed' },
  { value: 'fill', label: 'Fill' },
  ...(hug ? [{ value: 'hug', label: 'Hug' }] : []),
];

export function LayoutSection({
  board,
  onSetLayout,
  onAddFlex,
  onUpdate,
  inLayout,
}: {
  board: DesignNode;
  onSetLayout: (boardId: string, layout: DesignLayout | null) => void;
  onAddFlex: () => void;
  onUpdate: (ids: string[], patch: NodePatch) => void;
  inLayout: boolean;
}) {
  const layout = board.layout;
  return (
    <section className="design-section" aria-label="Layout">
      <div className="design-section-head">
        <h3>Layout</h3>
        {layout && (
          <Button size="sm" variant="secondary" onClick={() => onSetLayout(board.id, null)}>
            Remove layout
          </Button>
        )}
      </div>
      {!layout ? (
        <div className="design-chips">
          <Button size="sm" variant="secondary" onClick={onAddFlex}>
            Add flex layout
          </Button>
          <Button size="sm" variant="secondary" onClick={() => onSetLayout(board.id, defaultGrid())}>
            Add grid layout
          </Button>
        </div>
      ) : (
        <>
          <ChoiceGroup
            name="design-layout-type"
            label="Layout type"
            value={layout.type}
            options={[
              { value: 'flex', label: 'Flex' },
              { value: 'grid', label: 'Grid' },
            ]}
            onChange={(v) => {
              if (v !== layout.type) onSetLayout(board.id, v === 'grid' ? defaultGrid() : defaultFlex());
            }}
          />
          {layout.type === 'flex' ? (
            <FlexFields layout={layout} onChange={(l) => onSetLayout(board.id, l)} />
          ) : (
            <GridFields layout={layout} onChange={(l) => onSetLayout(board.id, l)} />
          )}
          {!inLayout && (
            <>
              <div className="design-field">
                <span>Width</span>
              <ChoiceGroup
                name="design-board-hug-h"
                label="Width"
                value={board.sizing?.h ?? 'fixed'}
                options={[
                  { value: 'fixed', label: 'Fixed' },
                  { value: 'hug', label: 'Hug' },
                ]}
                onChange={(h) =>
                  onUpdate([board.id], { sizing: { v: board.sizing?.v ?? 'fixed', h: h as 'fixed' | 'hug' } })
                }
              />
                </div>
              <div className="design-field">
                <span>Height</span>              <ChoiceGroup
                name="design-board-hug-v"
                label="Height"
                value={board.sizing?.v ?? 'fixed'}
                options={[
                  { value: 'fixed', label: 'Fixed' },
                  { value: 'hug', label: 'Hug' },
                ]}
                onChange={(v) =>
                  onUpdate([board.id], { sizing: { h: board.sizing?.h ?? 'fixed', v: v as 'fixed' | 'hug' } })
                }
              />
                </div>
            </>
          )}
        </>
      )}
    </section>
  );
}

export function LayoutItemSection({
  node,
  parentLayout,
  onSetLayoutItem,
}: {
  node: DesignNode;
  parentLayout: DesignLayout;
  onSetLayoutItem: (id: string, patch: Partial<DesignLayoutItem>) => void;
}) {
  const item = { ...defaultLayoutItem(), ...node.layoutItem };
  const set = (patch: Partial<DesignLayoutItem>) => onSetLayoutItem(node.id, patch);
  const canHug = node.type === 'text' || (node.type === 'board' && Boolean(node.layout));
  const optional = (key: 'minW' | 'maxW' | 'minH' | 'maxH', label: string) => (
    <NumField
      label={label}
      value={item[key] ?? 0}
      min={0}
      onCommit={(v) => set({ [key]: v > 0 ? v : undefined })}
    />
  );
  return (
    <section className="design-section" aria-label="Layout element">
      <h3>Layout element</h3>
      <div className="design-field">
        <span>Width</span>
      <ChoiceGroup
        name="design-item-h"
        label="Width"
        value={item.sizingH}
        options={SIZING_OPTIONS(canHug)}
        onChange={(v) => set({ sizingH: v as Sizing })}
      />
        </div>
      <div className="design-field">
        <span>Height</span>      <ChoiceGroup
        name="design-item-v"
        label="Height"
        value={item.sizingV}
        options={SIZING_OPTIONS(canHug)}
        onChange={(v) => set({ sizingV: v as Sizing })}
      />
        </div>
      <div className="design-grid-2">
        {optional('minW', 'Min W')}
        {optional('maxW', 'Max W')}
        {optional('minH', 'Min H')}
        {optional('maxH', 'Max H')}
      </div>
      <div className="design-field">
        <span>Align self</span>
        <Select
          aria-label="Align self"
          value={item.alignSelf ?? 'auto'}
          options={opts(['auto', 'start', 'center', 'end', 'stretch'])}
          onChange={(v) => set({ alignSelf: v as DesignLayoutItem['alignSelf'] })}
        />
      </div>
      {parentLayout.type === 'grid' && (
        <div className="design-grid-2">
          {(
            [
              ['column', 'Column'],
              ['row', 'Row'],
              ['columnSpan', 'Col span'],
              ['rowSpan', 'Row span'],
            ] as const
          ).map(([key, label]) => (
            <NumField
              key={key}
              label={label}
              value={item.grid?.[key] ?? 1}
              min={1}
              onCommit={(v) =>
                set({ grid: { column: 1, row: 1, columnSpan: 1, rowSpan: 1, ...item.grid, [key]: v } })
              }
            />
          ))}
        </div>
      )}
      <label className="design-check">
        <input type="checkbox" checked={item.absolute} onChange={(e) => set({ absolute: e.target.checked })} />
        Absolute position
      </label>
    </section>
  );
}

const H_OPTIONS = opts(['left', 'right', 'left-right', 'center', 'scale']).map((o) =>
  o.value === 'left-right' ? { ...o, label: 'left & right' } : o,
);
const V_OPTIONS = opts(['top', 'bottom', 'top-bottom', 'center', 'scale']).map((o) =>
  o.value === 'top-bottom' ? { ...o, label: 'top & bottom' } : o,
);

export function ConstraintsSection({
  node,
  onSetConstraints,
}: {
  node: DesignNode;
  onSetConstraints: (id: string, c: DesignConstraints) => void;
}) {
  const c: DesignConstraints = node.constraints ?? { h: 'left', v: 'top' };
  return (
    <section className="design-section" aria-label="Constraints">
      <h3>Constraints</h3>
      <div className="design-field">
        <span>Horizontal</span>
        <Select
          aria-label="Horizontal constraint"
          value={c.h}
          options={H_OPTIONS}
          onChange={(h) => onSetConstraints(node.id, { ...c, h: h as DesignConstraints['h'] })}
        />
      </div>
      <div className="design-field">
        <span>Vertical</span>
        <Select
          aria-label="Vertical constraint"
          value={c.v}
          options={V_OPTIONS}
          onChange={(v) => onSetConstraints(node.id, { ...c, v: v as DesignConstraints['v'] })}
        />
      </div>
    </section>
  );
}
