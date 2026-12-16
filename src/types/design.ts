export type DesignNodeType =
  | 'board'
  | 'rect'
  | 'ellipse'
  | 'text'
  | 'image'
  | 'group'
  | 'path'
  | 'bool'
  | 'instance';

export interface DesignFill {
  color: string;
  opacity: number;
}

export interface DesignStroke {
  color: string;
  width: number;
  style: 'solid' | 'dashed';
  cap?: 'butt' | 'round' | 'square';
  join?: 'miter' | 'round' | 'bevel';
}

export type DesignRadius = number | [number, number, number, number];

export interface DesignText {
  content: string;
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  lineHeight: number;
  letterSpacing: number;
  align: 'left' | 'center' | 'right';
  color: string;
  autoSize: 'width' | 'height' | 'fixed';
  tabular?: boolean;
}

export interface DesignImage {
  assetId: string;
  fit: 'fill' | 'contain' | 'cover';
}

export interface DesignPath {
  /** M L C Z commands only, relative to the node's own box. */
  d: string;
  closed: boolean;
  fillRule: 'nonzero' | 'evenodd';
}

export type DesignBoolOp = 'union' | 'difference' | 'intersection' | 'exclude';

export interface DesignBool {
  op: DesignBoolOp;
  /** Cached result outline relative to the node's box; empty when nothing is left. */
  d: string;
}

export type LayoutAlign = 'start' | 'center' | 'end' | 'stretch';
export type TrackKind = 'fixed' | 'fr' | 'auto' | 'percent';

export interface GridTrack {
  kind: TrackKind;
  value: number;
}

export interface FlexLayout {
  type: 'flex';
  direction: 'row' | 'row-reverse' | 'column' | 'column-reverse';
  wrap: boolean;
  gap: { row: number; column: number };
  /** top, right, bottom, left */
  padding: [number, number, number, number];
  alignItems: LayoutAlign;
  justifyContent: 'start' | 'center' | 'end' | 'space-between' | 'space-around' | 'space-evenly';
  alignContent: 'start' | 'center' | 'end' | 'space-between' | 'stretch';
}

export interface GridLayout {
  type: 'grid';
  columns: GridTrack[];
  rows: GridTrack[];
  gap: { row: number; column: number };
  padding: [number, number, number, number];
  justifyItems: LayoutAlign;
  alignItems: LayoutAlign;
}

export type DesignLayout = FlexLayout | GridLayout;

export type Sizing = 'fixed' | 'fill' | 'hug';

export interface GridCell {
  column: number;
  row: number;
  columnSpan: number;
  rowSpan: number;
}

/** Sizing and placement of a child inside a layout board. */
export interface DesignLayoutItem {
  sizingH: Sizing;
  sizingV: Sizing;
  minW?: number;
  maxW?: number;
  minH?: number;
  maxH?: number;
  alignSelf?: 'auto' | 'start' | 'center' | 'end' | 'stretch';
  /** Ignores the layout and keeps its own x/y. */
  absolute: boolean;
  grid?: GridCell;
}

export interface DesignConstraints {
  h: 'left' | 'right' | 'left-right' | 'center' | 'scale';
  v: 'top' | 'bottom' | 'top-bottom' | 'center' | 'scale';
}

/** x/y are relative to the nearest board ancestor, else the page. */
export interface DesignInteraction {
  kind: 'button' | 'toggle' | 'tab' | 'disclosure' | 'dropdown';
  label?: string;
  group?: string;
  selected?: boolean;
  disabled?: boolean;
  options?: string[];
  duration?: number;
  easing?: 'linear' | 'ease' | 'ease-out' | 'ease-in-out';
  pageId?: string;
}

/** Only style and layout deltas. A variant never changes the component graph. */
export interface DesignVariant {
  name: string;
  w: number;
  h: number;
  changes: Record<string, Partial<DesignNode>>;
}

export interface DesignNode {
  id: string;
  type: DesignNodeType;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
  opacity: number;
  visible: boolean;
  locked: boolean;
  fill: DesignFill | null;
  gradient?: string;
  boxShadow?: string;
  control?: { type: 'checkbox' | 'radio'; checked: boolean; accent: string; scheme: string };
  disclosure?: { open: boolean; color: string; size: number; lineHeight: number; y: number };
  stroke: DesignStroke | null;
  radius: DesignRadius;
  children?: DesignNode[];
  clip?: boolean;
  text?: DesignText;
  image?: DesignImage;
  path?: DesignPath;
  bool?: DesignBool;
  /** Boards only. In-flow children get their x/y/w/h from the measured layout. */
  layout?: DesignLayout;
  /** Child of a layout board. */
  layoutItem?: DesignLayoutItem;
  /** Board outside a layout; hug needs `layout`. */
  sizing?: { h: 'fixed' | 'hug'; v: 'fixed' | 'hug' };
  /** Child of a board without layout; absent means left/top. */
  constraints?: DesignConstraints;
  /** Set on the root of a main component (uuid of its component row). */
  mainComponentId?: string;
  variants?: DesignVariant[];
  variant?: string;
  interaction?: DesignInteraction;
  /** Copies (`type: 'instance'`): the component they follow and their overrides. */
  componentId?: string;
  overrides?: DesignOverrides;
  /** Render-only data added by `resolveDoc`; never saved. */
  view?: DesignNodeView;
}

/** Overrides by inner node key; keys are main node ids (`nested/inner` through nested copies). */
export type DesignOverrides = Record<string, Partial<DesignNode>>;

export interface DesignNodeView {
  /** Root of a copy: the component it follows. */
  instanceOf?: string;
  /** Key of the main root, used for overrides on the copy's own paint. */
  rootKey?: string;
  deleted?: boolean;
  /** Part of a copy's content: structure is read-only, only override keys change. */
  inner?: boolean;
  overridden?: string[];
}

export interface DesignComponent {
  id: string;
  name: string;
  path: string;
  main_page_id: string | null;
  main_node_id: string | null;
  tree: DesignNode;
  deleted_at: string | null;
  updated_at: string;
}

export interface DesignDoc {
  schema: 1;
  nodes: DesignNode[];
}

export interface Design {
  id: string;
  project_id: string;
  title: string;
  created_at: string;
  updated_at: string;
}

export interface DesignPageSummary {
  id: string;
  name: string;
  kind: 'components' | 'screen';
  sort_order: number;
  version: number;
  updated_at: string;
}

export interface DesignPage extends DesignPageSummary {
  doc: DesignDoc;
}

export interface DesignAsset {
  id: string;
  mime: string;
  width: number | null;
  height: number | null;
}

export interface DesignSaveResult {
  version: number;
  updated_at: string;
}

export interface DesignConflict {
  current_version: number;
  updated_by_name: string | null;
  updated_at: string;
}

export type DesignCommentStatus = 'open' | 'resolved';

export interface DesignComment {
  id: string;
  page_id: string;
  /** Node id of the board the pin sits on; null when pinned on the page itself. */
  board_id: string | null;
  /** Relative to the board, or to the page when `board_id` is null. */
  x: number;
  y: number;
  parent_id: string | null;
  body: string;
  author_id: string | null;
  author_name: string | null;
  status: DesignCommentStatus;
  resolved_by_name: string | null;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface DesignCommentThread extends DesignComment {
  replies: DesignComment[];
}

export interface DesignVersionSummary {
  id: string;
  page_id: string;
  name: string | null;
  auto: boolean;
  page_version: number;
  author_name: string | null;
  created_at: string;
}

export interface DesignVersion extends DesignVersionSummary {
  doc: DesignDoc;
}
