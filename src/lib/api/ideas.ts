/** Ideas (#arc-1424): what a person and their AI talk about before it becomes a goal or is deleted. */
import { apiRequest } from './client';
import type { Answer, DiscussionBlock, DiscussionPlace } from './discussions';
import type { StartTool } from './goals';

export type IdeaState = 'open' | 'combined' | 'deleted' | 'goal';
export type IdeaRole = 'builds' | 'doubts';

export interface IdeaPoints {
  for: string[];
  against: string[];
  open: string[];
}

export interface IdeaCard {
  id: string;
  organization_id: string;
  project_id: string;
  project_name: string;
  title: string;
  summary: string;
  state: IdeaState;
  revision: number;
  counts: { for: number; against: number; open: number; sources: number; questions: number };
  /** In a list, only the blocks the card draws. */
  page: { id: string; blocks: DiscussionBlock[]; answers: Record<string, Answer> };
  /** A person wrote last: no AI has answered yet. */
  comment_waits: boolean;
  working_agent: string | null;
  /** The last write of an AI. */
  working_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface IdeaFinding {
  id: string;
  text: string;
  source_label: string | null;
  source_url: string | null;
  /** The AI that wrote it. */
  agent: string | null;
  /** No source: the AI's own guess. */
  guess: boolean;
}

export interface IdeaTurn {
  id: string;
  author_kind: 'person' | 'ai';
  author_name: string;
  role: IdeaRole | null;
  text: string;
  created_at: string;
}

export interface IdeaLink {
  kind: 'discussion' | 'wireframe' | 'design';
  ref_id: string;
  title: string;
  url: string;
}

/** The answers of the page in words. */
export interface IdeaSummary {
  answers: { block_id: string; question: string; answer: string; comment?: string }[];
  open: { block_id: string; question: string; options: string[]; comment?: string }[];
  stale: { block_id: string; question: string; earlier: string; comment?: string }[];
  unclear: { block_id: string; kind: string; question: string; comment?: string }[];
  improve?: string;
}

export interface Idea extends IdeaCard {
  points: IdeaPoints;
  findings: IdeaFinding[];
  turns: IdeaTurn[];
  links: IdeaLink[];
  originals: { id: string; title: string; summary: string }[];
  combined_into_id: string | null;
  goal: { id: string; display_id: string } | null;
  page: IdeaCard['page'] & { revision: number; state: 'open' | 'answered' | 'closed'; summary: IdeaSummary };
}

export interface NewIdea {
  title: string;
  summary?: string;
  points?: Partial<IdeaPoints>;
  findings?: { text: string; source_label?: string; source_url?: string }[];
  blocks?: DiscussionBlock[];
  /** The first turn of the talk. */
  text?: string;
}

const base = ({ orgId, projectId }: DiscussionPlace) => `/organizations/${orgId}/projects/${projectId}/ideas`;
const one = (place: DiscussionPlace, id: string) => `${base(place)}/${encodeURIComponent(id)}`;

/** Open ideas of every project the person can read, or of one, newest first. */
export const fetchIdeas = (projectId?: string): Promise<{ items: IdeaCard[] }> =>
  apiRequest(projectId ? `/ideas?${new URLSearchParams({ project: projectId })}` : '/ideas');

export const fetchIdea = (id: string): Promise<Idea> => apiRequest(`/ideas/${encodeURIComponent(id)}`);

export const createIdea = (place: DiscussionPlace, idea: NewIdea): Promise<Idea> =>
  apiRequest(base(place), { method: 'POST', body: idea });

/** What a person writes on the idea. */
export const addIdeaTurn = (place: DiscussionPlace, id: string, text: string): Promise<Idea> =>
  apiRequest(`${one(place, id)}/turns`, { method: 'POST', body: { text } });

export const makeIdeaGoal = (
  place: DiscussionPlace,
  id: string,
): Promise<{ goal: { id: string; display_id: string }; idea: Idea }> =>
  apiRequest(`${one(place, id)}/goal`, { method: 'POST' });

/** On an idea that is already deleted, only the reason changes. */
export const deleteIdea = (place: DiscussionPlace, id: string, reason?: string): Promise<void> =>
  apiRequest(one(place, id), { method: 'DELETE', body: reason ? { reason } : {} });

export const restoreIdea = (place: DiscussionPlace, id: string): Promise<Idea> =>
  apiRequest(`${one(place, id)}/restore`, { method: 'POST' });

export const combineIdeas = (place: DiscussionPlace, ids: string[], title: string): Promise<Idea> =>
  apiRequest(`${base(place)}/combine`, { method: 'POST', body: { idea_ids: ids, title } });

/** The text to paste into an AI tool, written by the API. With `idea_id`, for a second AI that doubts it, or with `go_on` for the AI that answers the person. */
export const fetchTalkText = (
  place: DiscussionPlace,
  body: { tool: StartTool; theme?: string; idea_id?: string; go_on?: boolean },
): Promise<{ text: string }> => apiRequest(`${base(place)}/talk-text`, { method: 'POST', body });
