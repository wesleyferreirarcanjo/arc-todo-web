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
import { Button, Checkbox, GroupLabel, Segmented, Select } from 'arc-frontend/react';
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
      <Checkbox label="Padding per side"
          checked={perSide}
          disabled={value.some((v) => v !== value[0])}
          onChange={(e) => setPer(e.target.checked)} />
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
    <div className="design-stack">
      <GroupLabel level={4} inset="none" text={label} actions={
        <Button size="sm" variant="quiet" onClick={() => onChange([...tracks, { kind: 'fr', value: 1 }])}>
          Add
        </Button>} />
      {tracks.map((t, i) => (
        <div key={i} className="design-grid-2">
          <Select
            size="sm"
            label="Unit"
            aria-label={`${label} ${i + 1} unit`}
            value={t.kind}
            options={TRACK_KINDS}
            onSelect={(v) => set(i, { kind: v as GridTrack['kind'] })}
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
            variant="quiet"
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
      <Select size="sm" label="Direction"
          aria-label="Layout direction"
          value={layout.direction}
          options={opts(['row', 'row-reverse', 'column', 'column-reverse'])}
          onSelect={(v) => set({ direction: v as FlexLayout['direction'] })} />
      <Checkbox label="Wrap" checked={layout.wrap} onChange={(e) => set({ wrap: e.target.checked })} />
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
      <Segmented
        label="Align items"
        value={layout.alignItems}
        options={ALIGN}
        onSelect={(v) => set({ alignItems: v as FlexLayout['alignItems'] })}
      />
      <Select size="sm" label="Justify content"
          value={layout.justifyContent}
          options={opts(['start', 'center', 'end', 'space-between', 'space-around', 'space-evenly'])}
          onSelect={(v) => set({ justifyContent: v as FlexLayout['justifyContent'] })} />
      {layout.wrap && (
        <Select size="sm" label="Align content"
            value={layout.alignContent}
            options={opts(['start', 'center', 'end', 'space-between', 'stretch'])}
            onSelect={(v) => set({ alignContent: v as FlexLayout['alignContent'] })} />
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
      <Segmented
        label="Justify items"
        value={layout.justifyItems}
        options={ALIGN}
        onSelect={(v) => set({ justifyItems: v as GridLayout['justifyItems'] })}
      />
      <Segmented
        label="Align items"
        value={layout.alignItems}
        options={ALIGN}
        onSelect={(v) => set({ alignItems: v as GridLayout['alignItems'] })}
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
      <GroupLabel level={3} inset="none" text="Layout" actions={layout && (
          <Button size="sm" variant="quiet" onClick={() => onSetLayout(board.id, null)}>
            Remove layout
          </Button>
        )} />
      {!layout ? (
        <div className="design-chips">
          <Button size="sm" onClick={onAddFlex}>
            Add flex layout
          </Button>
          <Button size="sm" onClick={() => onSetLayout(board.id, defaultGrid())}>
            Add grid layout
          </Button>
        </div>
      ) : (
        <>
          <Segmented
            label="Layout type"
            value={layout.type}
            options={[
              { value: 'flex', label: 'Flex' },
              { value: 'grid', label: 'Grid' },
            ]}
            onSelect={(v) => {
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
              <Segmented
                label="Width"
                value={board.sizing?.h ?? 'fixed'}
                options={[
                  { value: 'fixed', label: 'Fixed' },
                  { value: 'hug', label: 'Hug' },
                ]}
                onSelect={(h) =>
                  onUpdate([board.id], { sizing: { v: board.sizing?.v ?? 'fixed', h: h as 'fixed' | 'hug' } })
                }
              />
                </div>
              <div className="design-field">
                <span>Height</span>              <Segmented
                label="Height"
                value={board.sizing?.v ?? 'fixed'}
                options={[
                  { value: 'fixed', label: 'Fixed' },
                  { value: 'hug', label: 'Hug' },
                ]}
                onSelect={(v) =>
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
      <GroupLabel level={3} inset="none" text="Layout element" />
      <div className="design-field">
        <span>Width</span>
      <Segmented
        label="Width"
        value={item.sizingH}
        options={SIZING_OPTIONS(canHug)}
        onSelect={(v) => set({ sizingH: v as Sizing })}
      />
        </div>
      <div className="design-field">
        <span>Height</span>      <Segmented
        label="Height"
        value={item.sizingV}
        options={SIZING_OPTIONS(canHug)}
        onSelect={(v) => set({ sizingV: v as Sizing })}
      />
        </div>
      <div className="design-grid-2">
        {optional('minW', 'Min W')}
        {optional('maxW', 'Max W')}
        {optional('minH', 'Min H')}
        {optional('maxH', 'Max H')}
      </div>
      <Select size="sm" label="Align self"
          value={item.alignSelf ?? 'auto'}
          options={opts(['auto', 'start', 'center', 'end', 'stretch'])}
          onSelect={(v) => set({ alignSelf: v as DesignLayoutItem['alignSelf'] })} />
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
      <Checkbox label="Absolute position" checked={item.absolute} onChange={(e) => set({ absolute: e.target.checked })} />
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
      <GroupLabel level={3} inset="none" text="Constraints" />
      <Select size="sm" label="Horizontal"
          aria-label="Horizontal constraint"
          value={c.h}
          options={H_OPTIONS}
          onSelect={(h) => onSetConstraints(node.id, { ...c, h: h as DesignConstraints['h'] })} />
      <Select size="sm" label="Vertical"
          aria-label="Vertical constraint"
          value={c.v}
          options={V_OPTIONS}
          onSelect={(v) => onSetConstraints(node.id, { ...c, v: v as DesignConstraints['v'] })} />
    </section>
  );
}
