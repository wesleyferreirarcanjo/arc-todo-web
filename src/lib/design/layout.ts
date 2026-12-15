import type { CSSProperties } from 'react';
import type {
  DesignConstraints,
  DesignLayout,
  DesignLayoutItem,
  FlexLayout,
  GridLayout,
  GridTrack,
} from '../../types/design';
import type { Rect } from './geometry';

export interface Size {
  w: number;
  h: number;
}

const px = (n: number) => `${n}px`;
const ALIGN: Record<string, string> = {
  start: 'flex-start',
  end: 'flex-end',
  center: 'center',
  stretch: 'stretch',
  'space-between': 'space-between',
  'space-around': 'space-around',
  'space-evenly': 'space-evenly',
};

export const defaultFlex = (): FlexLayout => ({
  type: 'flex',
  direction: 'row',
  wrap: false,
  gap: { row: 10, column: 10 },
  padding: [0, 0, 0, 0],
  alignItems: 'start',
  justifyContent: 'start',
  alignContent: 'start',
});

export const defaultGrid = (): GridLayout => ({
  type: 'grid',
  columns: [
    { kind: 'fr', value: 1 },
    { kind: 'fr', value: 1 },
  ],
  rows: [
    { kind: 'auto', value: 1 },
    { kind: 'auto', value: 1 },
  ],
  gap: { row: 10, column: 10 },
  padding: [0, 0, 0, 0],
  justifyItems: 'stretch',
  alignItems: 'stretch',
});

export const defaultLayoutItem = (): DesignLayoutItem => ({
  sizingH: 'fixed',
  sizingV: 'fixed',
  absolute: false,
});

export function trackToCss(t: GridTrack): string {
  switch (t.kind) {
    case 'fixed':
      return px(t.value);
    case 'fr':
      return `${t.value}fr`;
    case 'percent':
      return `${t.value}%`;
    default:
      return 'auto';
  }
}

export function layoutToCss(layout: DesignLayout): CSSProperties {
  const common = {
    rowGap: px(layout.gap.row),
    columnGap: px(layout.gap.column),
    padding: layout.padding.map(px).join(' '),
  };
  if (layout.type === 'flex') {
    return {
      display: 'flex',
      flexDirection: layout.direction,
      flexWrap: layout.wrap ? 'wrap' : 'nowrap',
      ...common,
      alignItems: ALIGN[layout.alignItems],
      justifyContent: ALIGN[layout.justifyContent],
      alignContent: ALIGN[layout.alignContent],
    };
  }
  return {
    display: 'grid',
    gridTemplateColumns: layout.columns.map(trackToCss).join(' '),
    gridTemplateRows: layout.rows.map(trackToCss).join(' '),
    ...common,
    justifyItems: ALIGN[layout.justifyItems],
    alignItems: ALIGN[layout.alignItems],
  };
}

/** Children of a layout board flow unless they opt out; groups never flow. */
export function isInFlow(
  node: { type: string; layoutItem?: DesignLayoutItem },
  parentLayout: DesignLayout | null | undefined,
): boolean {
  return Boolean(parentLayout) && node.type !== 'group' && !node.layoutItem?.absolute;
}

/** `size` supplies the px used for Fixed axes; an axis without it keeps its natural size. */
export function layoutItemToCss(
  item: DesignLayoutItem,
  parent: DesignLayout,
  size?: Partial<Size>,
): CSSProperties {
  const css: CSSProperties = {};
  const flex = parent.type === 'flex';
  const rowMain = flex && parent.direction.startsWith('row');
  const axis = (sizing: DesignLayoutItem['sizingH'], dim: 'width' | 'height', main: boolean) => {
    const px0 = size?.[dim === 'width' ? 'w' : 'h'];
    if (sizing === 'hug') css[dim] = 'fit-content';
    else if (sizing === 'fixed') {
      if (px0 !== undefined) css[dim] = px(px0);
      if (flex && main) css.flexShrink = 0;
    } else if (!flex) {
      css[dim] = '100%';
    } else if (main) {
      css.flex = '1 1 0px';
      if (dim === 'width') css.minWidth = 0;
      else css.minHeight = 0;
    } else {
      css.alignSelf = 'stretch';
    }
  };
  axis(item.sizingH, 'width', rowMain);
  axis(item.sizingV, 'height', flex && !rowMain);
  if (item.minW !== undefined) css.minWidth = px(item.minW);
  if (item.maxW !== undefined) css.maxWidth = px(item.maxW);
  if (item.minH !== undefined) css.minHeight = px(item.minH);
  if (item.maxH !== undefined) css.maxHeight = px(item.maxH);
  if (item.alignSelf && item.alignSelf !== 'auto') css.alignSelf = ALIGN[item.alignSelf];
  if (!flex && item.grid) {
    css.gridColumn = `${item.grid.column} / span ${item.grid.columnSpan}`;
    css.gridRow = `${item.grid.row} / span ${item.grid.rowSpan}`;
  }
  return css;
}

function axisConstraint(
  mode: string,
  pos: number,
  len: number,
  oldLen: number,
  newLen: number,
  end: string,
  both: string,
): { pos: number; len: number } {
  if (mode === end) return { pos: newLen - (oldLen - (pos + len)) - len, len };
  if (mode === both) return { pos, len: Math.max(1, newLen - pos - (oldLen - (pos + len))) };
  if (mode === 'center') return { pos: newLen / 2 + (pos + len / 2 - oldLen / 2) - len / 2, len };
  if (mode === 'scale') {
    const k = oldLen > 0 ? newLen / oldLen : 1;
    return { pos: pos * k, len: Math.max(1, len * k) };
  }
  return { pos, len };
}

/** New rect of a child when its parent board changes size (Penpot constraint semantics). */
export function applyConstraints(
  child: Rect,
  c: DesignConstraints | undefined,
  oldParent: Size,
  newParent: Size,
): Rect {
  const h = axisConstraint(c?.h ?? 'left', child.x, child.w, oldParent.w, newParent.w, 'right', 'left-right');
  const v = axisConstraint(c?.v ?? 'top', child.y, child.h, oldParent.h, newParent.h, 'bottom', 'top-bottom');
  return { x: h.pos, y: v.pos, w: h.len, h: v.len };
}
