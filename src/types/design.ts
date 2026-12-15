export type DesignNodeType =
  | 'board'
  | 'rect'
  | 'ellipse'
  | 'text'
  | 'image'
  | 'group';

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
