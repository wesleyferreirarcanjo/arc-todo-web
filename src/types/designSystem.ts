export type DesignBoardKind = 'component' | 'page';
export type DesignBoardStatus = 'live' | 'planned';
export type DesignCommentStatus = 'open' | 'resolved';

export interface DesignSystem {
  id: string;
  project_id: string;
  title: string;
  breakpoints: number[];
  tokens_css: string;
  base_css: string;
  created_at: string;
  updated_at: string;
}

export interface DesignBoardSummary {
  id: string;
  kind: DesignBoardKind;
  name: string;
  slug: string;
  sort_order: number;
  status: DesignBoardStatus | null;
  task_id: string | null;
  /** Friendly id such as #arc-12 when the API resolves it; falls back to task_id. */
  task_display_id?: string | null;
  updated_at: string;
}

export interface DesignBoard extends DesignBoardSummary {
  html: string;
}

export interface DesignRevisionSummary {
  id: string;
  author_id: string | null;
  author_name?: string | null;
  created_at: string;
}

export interface DesignRevision extends DesignRevisionSummary {
  html: string;
}

export interface DesignComment {
  id: string;
  board_id: string;
  breakpoint: number;
  x_pct: number;
  y_pct: number;
  body: string;
  author_id: string | null;
  author_name?: string | null;
  status: DesignCommentStatus;
  resolution_note: string | null;
  resolved_by: string | null;
  resolved_at: string | null;
  created_at: string;
}

export interface UpsertDesignSystemInput {
  title?: string;
  breakpoints?: number[];
  tokens_css?: string;
  base_css?: string;
}

export interface CreateDesignCommentInput {
  breakpoint: number;
  x_pct: number;
  y_pct: number;
  body: string;
}

export interface UpdateDesignCommentInput {
  status: DesignCommentStatus;
  resolution_note?: string;
}
