import { apiRequest } from './client';

export type NewsKind = 'change' | 'notice';

export interface NewsEntry {
  id: string;
  projectId: string;
  projectName: string;
  projectColor: string;
  kind: NewsKind;
  title: string;
  body: string;
  important: boolean;
  authorName: string | null;
  /** The goal behind a change. */
  goalUrl: string | null;
  publishedAt: string;
  editedAt: string | null;
  isNew: boolean;
  canEdit: boolean;
}

export interface NewsPageAnswer {
  /** Send it back for the rest of the visit: the New marks stay while the person reads. */
  since: string;
  more: boolean;
  entries: NewsEntry[];
}

export interface NewsQuery {
  projectId?: string;
  kind?: NewsKind;
  /** The last entry already shown. */
  before?: string;
  since?: string;
}

export function fetchNews(query: NewsQuery = {}): Promise<NewsPageAnswer> {
  const given = Object.entries(query).filter((pair): pair is [string, string] => Boolean(pair[1]));
  return apiRequest(given.length ? `/news?${new URLSearchParams(given)}` : '/news');
}

export const fetchNewsCount = (): Promise<{ count: number }> => apiRequest('/news/count');

export const markNewsSeen = (until: string): Promise<{ count: number }> =>
  apiRequest('/news/seen', { method: 'POST', body: { until } });

/** The same `id` again makes no second notice. */
export const createNotice = (notice: {
  id: string;
  projectId: string;
  title: string;
  body: string;
  important: boolean;
}): Promise<NewsEntry> => apiRequest('/news', { method: 'POST', body: notice });

export const updateNews = (id: string, text: { title: string; body: string }): Promise<NewsEntry> =>
  apiRequest(`/news/${id}`, { method: 'PATCH', body: text });

export const takeDownNews = (id: string): Promise<NewsEntry> => apiRequest(`/news/${id}/take-down`, { method: 'POST' });

export const putBackNews = (id: string): Promise<NewsEntry> => apiRequest(`/news/${id}/put-back`, { method: 'POST' });
