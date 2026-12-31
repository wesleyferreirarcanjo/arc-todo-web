import { apiRequest } from './client';

export type LibraryAgent = 'codex' | 'claude' | 'antigravity';
export type LibraryMode = 'auto' | 'manual' | 'agent-only' | 'off' | 'missing' | 'unverified';
export type LibraryScope = { scope: 'mine' | 'project'; projectId?: string };

export interface LibraryEntry {
  id: string;
  scope: LibraryScope['scope'];
  projectId: string | null;
  kind: 'skill' | 'server' | 'tool';
  name: string;
  provider: string;
  repository?: string;
  summary: string;
  tags: string[];
  agentModes?: Record<LibraryAgent, LibraryMode>;
  publisherId: string;
  publisherName: string;
  revision: string;
}

export interface LibraryDetail extends LibraryEntry {
  usage?: string;
  instructions?: string;
  filePath?: string;
  excerpt?: boolean;
  links: Pick<LibraryEntry, 'id' | 'name' | 'kind'>[];
}

export interface LibraryResults {
  items: LibraryEntry[];
  total: number;
  nextCursor: string | null;
  lastSuccessfulAt: string | null;
  partial: boolean;
  unavailableSources: string[];
  facets: { tags: Record<string, number>; sources: Record<string, number>; kinds: Record<string, number> };
}

export type LibraryFilters = LibraryScope & {
  kind?: LibraryEntry['kind'];
  q?: string;
  source?: string;
  tags?: string[];
  agent?: LibraryAgent;
  cursor?: string;
};

function query(filters: LibraryFilters) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (key === 'projectId' && filters.scope !== 'project') continue;
    if (value?.length) params.set(key, Array.isArray(value) ? value.join(',') : value);
  }
  return params;
}

export function listEntries(filters: LibraryFilters, signal?: AbortSignal) {
  return apiRequest<LibraryResults>(`/skill-library/entries?${query(filters)}`, { signal });
}

export function getEntry(id: string, scope: LibraryScope, signal?: AbortSignal) {
  return apiRequest<LibraryDetail>(`/skill-library/entries/${encodeURIComponent(id)}?${query(scope)}`, { signal });
}

export function shareEntry(id: string, projectId: string) {
  return apiRequest<LibraryEntry>(`/skill-library/entries/${encodeURIComponent(id)}/share`, {
    method: 'POST',
    body: { projectId },
  });
}
