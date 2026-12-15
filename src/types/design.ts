export type DesignNodeType =
  | 'board'
  | 'rect'
  | 'ellipse'
  | 'text'
  | 'image'
  | 'group'
  | 'instance';

export interface DesignFill {
  color: string;
  opacity: number;
}

export interface DesignStroke {
  color: string;
  width: number;
  style: 'solid' | 'dashed';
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
}

export interface DesignImage {
  assetId: string;
  fit: 'fill' | 'contain' | 'cover';
}

/** x/y are relative to the nearest board ancestor, else the page. */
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
  stroke: DesignStroke | null;
  radius: DesignRadius;
  children?: DesignNode[];
  clip?: boolean;
  text?: DesignText;
  image?: DesignImage;
  /** Set on the root of a main component (uuid of its component row). */
  mainComponentId?: string;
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
