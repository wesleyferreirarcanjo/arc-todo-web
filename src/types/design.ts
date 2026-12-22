import type { FindingGroup } from '../lib/design/diagnostics';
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

/** Optional text styling, on a whole layer or on part of it. Null clears a field through the API. */
export interface DesignRunStyle {
  italic?: boolean | null;
  decoration?: {
    line: 'underline' | 'line-through' | 'overline';
    color?: string;
    style?: 'solid' | 'double' | 'dotted' | 'dashed' | 'wavy';
    thickness?: number;
    offset?: number;
  } | null;
  shadow?: string | null;
  outline?: { color: string; width: number } | null;
  /** OpenType features, such as `"ss01" 1`. */
  features?: string | null;
  /** Variable font axes, such as `"SOFT" 50`. */
  variation?: string | null;
}

export interface DesignTextRun extends DesignRunStyle {
  text: string;
  color?: string;
  background?: string;
  gradient?: string;
  fontFamily?: string;
  fontSize?: number;
  fontWeight?: number;
  letterSpacing?: number;
  script?: 'sub' | 'super';
}

/** A font file of the project, usable in text by its family name. */
export interface DesignFont {
  id: string;
  mime: string;
  family: string;
  weight: string;
  style: 'normal' | 'italic';
  unicode_range?: string;
}

export interface DesignText extends DesignRunStyle {
  content: string;
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  lineHeight: number;
  letterSpacing: number;
  align: 'left' | 'center' | 'right' | 'justify';
  color: string;
  autoSize: 'width' | 'height' | 'fixed';
  tabular?: boolean;
  /** Restyles parts of `content`; together they hold the same characters. */
  runs?: DesignTextRun[] | null;
}

export interface DesignImage {
  assetId: string;
  fit: 'fill' | 'contain' | 'cover';
  /** Which part a cropped picture shows, such as `50% 20%`. */
  position?: string;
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
  /** How `pageId` navigation animates; absent means instant. */
  transition?: 'dissolve' | 'slide' | 'push' | 'smart';
  /** Smart Animate manual pairs: layer id on this board → layer id on the target board. */
  matches?: Record<string, string>;
}

export type MotionCurve =
  | 'linear' | 'ease' | 'ease-in' | 'ease-out' | 'ease-in-out'
  | { type: 'cubic'; x1: number; y1: number; x2: number; y2: number }
  | { type: 'spring'; stiffness: number; damping: number; mass: number };

/** One CSS property per track: opacity 0..1, translate [x, y] px, scale, rotate deg, fill #RRGGBB, visible. */
export type MotionProperty = 'opacity' | 'translate' | 'scale' | 'rotate' | 'fill' | 'visible';
export type MotionValue = number | string | boolean | [number, number];

export interface MotionKeyframe {
  /** 0..1 of the motion duration, ascending. */
  offset: number;
  value: MotionValue;
  /** Curve of the segment that starts at this key (CSS semantics); falls back to the motion curve. */
  easing?: MotionCurve;
}

export interface MotionTrack {
  id: string;
  /** Layer id inside the board that owns the motion. */
  targetId: string;
  property: MotionProperty;
  keyframes: MotionKeyframe[];
}

export type MotionTriggerKind = 'load' | 'click' | 'hover' | 'focus' | 'press' | 'after';

export interface MotionTrigger {
  kind: MotionTriggerKind;
  /** Layer that receives the event (click, hover, focus, press). */
  sourceId?: string;
  /** `after`: starts when this motion finishes. */
  motionId?: string;
}

export interface MotionTiming {
  duration: number;
  delay: number;
  /** Extra delay per target, in first-track order. */
  stagger: number;
  /** 1..100; loops are bounded. */
  iterations: number;
  direction: 'normal' | 'reverse' | 'alternate';
  easing: MotionCurve;
}

/** Saved on a board (`node.motion`). Playback progress is never saved. */
export interface DesignMotion extends Partial<MotionTiming> {
  id: string;
  name: string;
  trigger: MotionTrigger;
  /** Named preset on the Components page; explicit timing fields here override it. */
  presetId?: string;
  tracks: MotionTrack[];
}

/** Named motion token kept in the Components page doc (`doc.motionPresets`). */
export interface DesignMotionPreset extends Partial<MotionTiming> {
  id: string;
  name: string;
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
  /** On text this paints the letters. */
  gradient?: string;
  boxShadow?: string;
  blend?: 'multiply' | 'screen' | 'overlay' | 'darken' | 'lighten' | 'color-dodge' | 'color-burn' | 'hard-light' | 'soft-light'
    | 'difference' | 'exclusion' | 'hue' | 'saturation' | 'color' | 'luminosity' | 'plus-lighter' | null;
  filter?: string | null;
  backdropFilter?: string | null;
  clipPath?: string | null;
  /** 2D transform a, b, c, d around the centre; replaces `rotation`. */
  matrix?: [number, number, number, number] | null;
  /** Layers inside blend only with each other. */
  isolate?: boolean | null;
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
  /** Boards only: native motion for this board's layers. */
  motion?: DesignMotion[];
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
  /** Components page only. */
  motionPresets?: DesignMotionPreset[];
}

export interface Design {
  id: string;
  project_id: string;
  title: string;
  fonts?: DesignFont[];
  created_at: string;
  updated_at: string;
}

export interface DesignFolder {
  id: string;
  name: string;
  parent_id: string | null;
  sort_order: number;
}

export interface DesignTag {
  id: string;
  name: string;
  color: string;
}

export interface DesignOrganization {
  folders: DesignFolder[];
  tags: DesignTag[];
}

export type DesignOrganizationAction =
  | { action: 'create_folder'; name: string; parent_id: string | null }
  | { action: 'rename_folder'; folder_id: string; name: string }
  | { action: 'move_folder'; folder_id: string; parent_id: string | null; before_folder_id?: string }
  | { action: 'delete_folder'; folder_id: string }
  | { action: 'create_tag'; name: string; color: string }
  | { action: 'update_tag'; tag_id: string; name: string; color: string }
  | { action: 'delete_tag'; tag_id: string }
  | { action: 'organize_pages'; page_ids: string[]; folder_id?: string | null; before_page_id?: string;
      add_tag_ids?: string[]; remove_tag_ids?: string[]; add_task_ids?: string[]; remove_task_ids?: string[] };

export interface DesignPageSummary {
  design_id: string;
  created_at: string;
  folder_id: string | null;
  tag_ids: string[];
  task_ids: string[];
  open_comment_count: number;
  id: string;
  name: string;
  kind: 'components' | 'screen';
  sort_order: number;
  version: number;
  updated_at: string;
  /** Agent that made the last change through MCP ops; cleared by a person's save. */
  updated_by_agent?: string | null;
  updated_task_ref?: string | null;
  /** Person who made the last change, when the API sends it. */
  updated_by_name?: string | null;
  /** The caller's own last seen version (BR-DESIGN-18); null when never seen. */
  seen_version?: number | null;
  /** Reviewer sign-off (BR-DESIGN-19); optional so older payloads and fixtures still type-check. */
  review_status?: DesignReviewStatus;
  review_note?: string | null;
  reviewed_version?: number | null;
  reviewed_by_name?: string | null;
  reviewed_at?: string | null;
}

export type DesignReviewStatus = 'none' | 'approved' | 'changes_requested';

/** `POST pages/:pageId/inspect` with `image: false`: geometry-free findings for one saved board. */
export interface DesignInspectResult {
  board_id: string;
  revision: string;
  findings?: FindingGroup[];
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
  agent_name?: string | null;
  task_ref?: string | null;
  created_at: string;
}

export interface DesignVersion extends DesignVersionSummary {
  doc: DesignDoc;
}

/** Design presentation (#arc-1067): an ordered deck of boards, frozen on build. */
export interface DesignPresentationSummary {
  id: string;
  title: string;
  slide_count: number;
  built_at: string | null;
  stale: boolean;
}

export interface DesignPresentationSlide {
  page_id: string;
  board_id: string;
  caption: string;
}

export interface DesignPresentation {
  id: string;
  title: string;
  slides: DesignPresentationSlide[];
  built_at: string | null;
  built_slide_count: number;
  stale: boolean;
  warnings: string[];
}

export interface DesignPresentationBuild {
  built_at: string;
  slide_count: number;
  warnings: string[];
}

export type DesignPresentationLinkState = 'active' | 'expired' | 'revoked' | 'locked';

export interface DesignPresentationLink {
  id: string;
  state: DesignPresentationLinkState;
  expires_at: string;
  allow_pdf: boolean;
  view_count: number;
  last_viewed_at: string | null;
  created_at: string;
}

/** Create response: `token` and `password` are never returned again. */
export interface DesignPresentationLinkSecret {
  id: string;
  token: string;
  password: string;
  expires_at: string;
}
