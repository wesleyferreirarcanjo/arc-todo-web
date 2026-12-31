import { apiRequest } from './client';
import { fetchOrganizations } from './organizations';
import { fetchProjects } from './projects';

/** Option of a `choice` or `compare` block, and of the shared QuestionBlock. */
export interface DiscussionOption {
  id: string;
  label: string;
  what?: string;
  recommended?: boolean;
  good?: string[];
  bad?: string[];
}

export interface DiscussionStep {
  id: string;
  title: string;
  what?: string;
  /** What gets built. */
  gets?: string;
  built?: boolean;
}

/** Shows while every `choice` or `compare` block named here has one of its options chosen (or recommended, while open). */
export type When = Record<string, string[]>;

export interface FlowNode { id: string; label: string; when?: When }
export interface FlowEdge { from: string; to: string; label?: string; when?: When }
export interface LaneItem { id: string; label: string; state?: 'working' | 'waits' | 'needs_you' | 'done'; when?: When }
export interface Lane { id: string; label: string; items: LaneItem[]; when?: When }
export interface SummaryLine { text: string; when?: When }

type Base<K extends string> = { id: string; kind: K; title?: string };

export type DiscussionBlock =
  | (Base<'text'> & { text: string })
  | (Base<'steps'> & { steps: DiscussionStep[] })
  | (Base<'choice'> & { question: string; why?: string; options: DiscussionOption[] })
  | (Base<'compare'> & { question?: string; options: DiscussionOption[] })
  | (Base<'flow'> & { nodes: FlowNode[]; edges: FlowEdge[] })
  | (Base<'lanes'> & { lanes: Lane[]; summary?: SummaryLine[] })
  | (Base<'table'> & { columns: string[]; rows: string[][] })
  | (Base<'picture'> & { evidence_id?: string; design_page_id?: string })
  | (Base<'sketch'> & { html: string })
  | Base<'note'>;

export interface StepsValue {
  order: string[];
  reactions: Record<string, 'good' | 'change' | 'later'>;
  comments: Record<string, string>;
}

/** `value`: option id (choice, compare), StepsValue (steps) or text (note). */
export interface AnswerInput {
  value?: string | StepsValue;
  comment?: string;
}

export interface Answer extends AnswerInput {
  revision?: number;
  stale?: boolean;
}

export type AnswerPatch = Record<string, AnswerInput | null>;

export interface Discussion {
  id: string;
  project_id: string;
  title: string;
  blocks: DiscussionBlock[];
  revision: number;
  answers: Record<string, Answer>;
  state: 'open' | 'answered' | 'closed';
  /** The text to paste into any AI, written by the API. */
  copy_text: string;
  task_ids?: string[];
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

/**
 * The page address is `/discuss/:id`, and the routes are per project, so without `?org=&project=`
 * the project is found by its list.
 * ponytail: asks every project once; a route by id alone would replace this.
 */
export async function findDiscussionPlace(id: string): Promise<DiscussionPlace | null> {
  for (const org of await fetchOrganizations()) {
    const places = (await fetchProjects(org.id)).map((p) => ({ orgId: org.id, projectId: p.id }));
    const found = await Promise.all(places.map((place) =>
      apiRequest<{ id: string }[]>(base(place)).then(
        (list) => (list.some((d) => d.id === id) ? place : null),
        () => null,
      )));
    const place = found.find(Boolean);
    if (place) return place;
  }
  return null;
}
