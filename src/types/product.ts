export type ProductKind =
  | 'concept'
  | 'module'
  | 'feature'
  | 'technical_concept'
  | 'implementation'
  | 'rule'
  | 'okf'
  | 'glossary'
  | 'image';

export type ProductLinkType =
  | 'depends_on'
  | 'uses'
  | 'explains'
  | 'implements'
  | 'rule'
  | 'okf'
  | 'glossary'
  | 'image'
  | 'related';

export type EvidenceStatus = 'verified' | 'illustrative' | 'stale' | 'unknown';

export interface ProductLink {
  to: string;
  type: ProductLinkType;
  reason: string;
}

/** Index row: never carries body. */
export interface ProductIndexItem {
  id: string;
  kind: ProductKind;
  parentId: string | null;
  title: string;
  summary: string;
  links: ProductLink[];
  hash: string;
}

export interface ProductCase {
  id: string;
  label: string;
  normal?: boolean;
  conditions: Record<string, string>;
  decision: string;
  outcome: string;
  limit?: string;
  rule_id?: string;
}

export interface ProductSource {
  path: string;
  start_line: number;
  lines: string[];
  highlight?: number[];
  explanation?: string;
  symbol?: string;
}

export interface ProductBody {
  why?: string;
  how?: string;
  purpose?: string;
  explanation?: string;
  behavior?: string;
  evidence?: EvidenceStatus;
  source_revision?: string;
  limitations?: string[];
  cases?: ProductCase[];
  source?: ProductSource;
  text?: string;
  ref?: string;
  term?: string;
  definition?: string;
  image_id?: string;
  mime?: string;
  data_base64?: string;
  alt?: string;
}

export interface ProductIndexPage {
  revision: number;
  /** Map display name; null while the map does not exist yet. */
  name: string | null;
  items: ProductIndexItem[];
  next: string | null;
}

/** One Product map of a project, as the map list returns it. */
export interface ProductMapSummary {
  id: string;
  name: string;
  revision: number;
  updatedAt: string;
}
