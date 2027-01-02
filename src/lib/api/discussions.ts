import { apiRequest } from './client';

/** Option of a `choice` or `compare` block, and of the shared QuestionBlock. */
export interface DiscussionOption {
  id: string;
  label: string;
  what?: string;
  recommended?: boolean;
  good?: string[];
  bad?: string[];
  /** What the option looks like: a page of the design, or a small drawing. */
  design_page_id?: string;
  design_board_id?: string;
  html?: string;
}

export interface DiscussionStep {
  id: string;
  title: string;
  what?: string;
  /** What gets built. */
  gets?: string;
  built?: boolean;
}

/**
 * Every `choice`, `compare` or `several` block named here has one of these options. On a block or a result it needs a
 * real answer; a part of a drawing also follows the recommendation while the question is open.
 */
export type When = Record<string, string[]>;

export interface FlowNode { id: string; label: string; when?: When }
export interface FlowEdge { from: string; to: string; label?: string; when?: When }
export interface LaneItem { id: string; label: string; state?: 'working' | 'waits' | 'needs_you' | 'done'; when?: When }
export interface Lane { id: string; label: string; items: LaneItem[]; when?: When }
export interface SummaryLine { text: string; when?: When }

/** One line worked out from an amount: amount * per + plus. */
export interface AmountResult { id: string; label: string; per: number; plus?: number; unit?: string; when?: When }

type Base<K extends string> = { id: string; kind: K; title?: string; when?: When };

export type DiscussionBlock =
  | (Base<'text'> & { text: string })
  | (Base<'steps'> & { steps: DiscussionStep[] })
  | (Base<'choice'> & { question: string; why?: string; options: DiscussionOption[] })
  | (Base<'compare'> & { question?: string; options: DiscussionOption[] })
  | (Base<'several'> & { question: string; why?: string; options: DiscussionOption[] })
  | (Base<'amount'> & {
    question: string; why?: string; min: number; max: number; step: number;
    suggested?: number; unit?: string; results?: AmountResult[];
  })
  | (Base<'flow'> & { nodes: FlowNode[]; edges: FlowEdge[] })
  | (Base<'lanes'> & { lanes: Lane[]; summary?: SummaryLine[] })
  | (Base<'table'> & { columns: string[]; rows: string[][] })
  | (Base<'picture'> & { evidence_id?: string; design_page_id?: string; design_board_id?: string })
  | (Base<'sketch'> & { html: string })
  | Base<'note'>;

export interface StepsValue {
  order: string[];
  reactions: Record<string, 'good' | 'change' | 'later'>;
  comments: Record<string, string>;
}

/** `value`: option id (choice, compare), option ids (several), number (amount), StepsValue (steps) or text (note). */
export interface AnswerInput {
  value?: string | string[] | number | StepsValue;
  comment?: string;
  /** The person does not understand this part. */
  unclear?: boolean;
}

/** Key of the wish for the whole page, kept as a comment next to the answers. */
export const PAGE_KEY = '$page';

export interface Answer extends AnswerInput {
  /** When the choice was last changed. Older answers have none. */
  at?: string;
  revision?: number;
  stale?: boolean;
}

export type AnswerPatch = Record<string, AnswerInput | null>;

/** One page of a discussion that goes on over several. */
export interface DiscussionPageRef {
  id: string;
  title: string;
}

export interface Discussion {
  id: string;
  organization_id: string;
  project_id: string;
  title: string;
  blocks: DiscussionBlock[];
  revision: number;
  answers: Record<string, Answer>;
  state: 'open' | 'answered' | 'closed';
  /** The text to paste into any AI, written by the API. */
  copy_text: string;
  task_ids?: string[];
  /** Every page of the discussion, first to last, this one included. */
  pages?: DiscussionPageRef[];
}

export interface DiscussionPlace {
  orgId: string;
  projectId: string;
}

const base = ({ orgId, projectId }: DiscussionPlace) =>
  `/organizations/${orgId}/projects/${projectId}/discussions`;

export function fetchDiscussion(place: DiscussionPlace, id: string) {
  return apiRequest<Discussion>(`${base(place)}/${id}`);
}

export function saveDiscussionAnswers(place: DiscussionPlace, id: string, patch: AnswerPatch, keepalive = false) {
  return apiRequest<unknown>(`${base(place)}/${id}/answers`, { method: 'PATCH', body: patch, keepalive });
}

/** By id alone, for a page address without `?org=&project=`: the answer names both. */
export function fetchDiscussionById(id: string) {
  return apiRequest<Discussion>(`/discussions/${encodeURIComponent(id)}`);
}
