import { apiDownload, apiRequest, triggerBrowserDownload } from './client';

export interface Chapter {
  id: string;
  title: string;
  topic?: string;
  audience: string;
  locale: string;
  status: string;
  gaps: string[];
}

export interface Prose {
  title: string;
  text: string;
  example: string;
}

interface Detail extends Chapter {
  body: Prose & {
    verifiedAt: string;
    sources: string[];
    figures: { ref: string; image?: string; caption: string; version?: string; labels?: string[] }[];
    steps: { image?: string; action: string; result: string; x?: number; y?: number }[];
  };
  original?: Prose;
}

function post<T>(project: string, operation: string, body: object) {
  return apiRequest<T>(`/projects/${project}/documentation/${operation}`, { method: 'POST', body });
}

export async function contents(project: string, editionId: string) {
  let cursor: string | null = null;
  let revision: number | undefined;
  const chapters: Chapter[] = [];
  do {
    const page: { revision: number; items: Chapter[]; next: string | null } = await post(project, 'get',
      { editionId, cursor: cursor ?? undefined, revision });
    revision = page.revision;
    chapters.push(...page.items);
    cursor = page.next;
  } while (cursor);
  return { chapters, revision };
}

export async function readChapter(project: string, editionId: string, revision: number, id: string) {
  const data = await post<{ items: Detail[] }>(project, 'get',
    { editionId, revision, ids: [id], fields: ['body', 'original', 'images'] });
  return data.items[0];
}

export async function updateChapter(project: string, editionId: string, revision: number, id: string,
  change: Prose | 'approve' | 'reject') {
  const base = { editionId, revision, requestId: crypto.randomUUID() };
  return typeof change === 'string'
    ? post(project, 'review', { ...base, ids: [id], decision: change })
    : post(project, 'edit', { ...base, id, ...change });
}

export async function exportPdf(project: string, editionId: string, revision: number, locale: string, audiences: string[]) {
  const file = await post<{ ref: string; jobId: string }>(project, 'export',
    { editionId, revision, locale, audiences, requestId: crypto.randomUUID() });
  const { transferPath } = await apiRequest<{ transferPath: string }>(`/projects/${project}/generation/asset`,
    { method: 'POST', body: { ...file, operation: 'fetch' } });
  const { blob } = await apiDownload(transferPath);
  triggerBrowserDownload(blob, `${editionId}-${locale}-${audiences.join('-')}.pdf`);
}
