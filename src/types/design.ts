export type DesignNodeType =
  | 'board'
  | 'rect'
  | 'ellipse'
  | 'text'
  | 'image'
  | 'group'
  | 'path'
  | 'bool';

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
  path?: DesignPath;
  bool?: DesignBool;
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
