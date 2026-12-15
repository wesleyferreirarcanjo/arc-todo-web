import { apiDownload, apiRequest, apiUpload, ApiError } from './client';
import type {
  Design,
  DesignComponent,
  DesignAsset,
  DesignComment,
  DesignCommentStatus,
  DesignCommentThread,
  DesignConflict,
  DesignDoc,
  DesignPage,
  DesignPageSummary,
  DesignSaveResult,
  DesignVersion,
  DesignVersionSummary,
} from '../../types/design';

function basePath(orgId: string, projectId: string): string {
  return `/organizations/${orgId}/projects/${projectId}/design`;
}

export class DesignConflictError extends Error {
  conflict: DesignConflict;

  constructor(conflict: DesignConflict) {
    super('This page changed somewhere else.');
    this.conflict = conflict;
  }
}

export function fetchDesign(
  orgId: string,
  projectId: string,
): Promise<Design | null> {
  return apiRequest<Design | null>(basePath(orgId, projectId));
}

export function upsertDesign(
  orgId: string,
  projectId: string,
  input: { title?: string } = {},
): Promise<Design> {
  return apiRequest<Design>(basePath(orgId, projectId), {
    method: 'PUT',
    body: input,
  });
}

export function fetchDesignPages(
  orgId: string,
  projectId: string,
): Promise<DesignPageSummary[]> {
  return apiRequest<DesignPageSummary[]>(`${basePath(orgId, projectId)}/pages`);
}

export function createDesignPage(
  orgId: string,
  projectId: string,
  name: string,
): Promise<DesignPage> {
  return apiRequest<DesignPage>(`${basePath(orgId, projectId)}/pages`, {
    method: 'POST',
    body: { name },
  });
}

export function fetchDesignPage(
  orgId: string,
  projectId: string,
  pageId: string,
): Promise<DesignPage> {
  return apiRequest<DesignPage>(`${basePath(orgId, projectId)}/pages/${pageId}`);
}

export function updateDesignPage(
  orgId: string,
  projectId: string,
  pageId: string,
  input: { name?: string; sort_order?: number },
): Promise<DesignPageSummary> {
  return apiRequest<DesignPageSummary>(
    `${basePath(orgId, projectId)}/pages/${pageId}`,
    { method: 'PATCH', body: input },
  );
}

export function deleteDesignPage(
  orgId: string,
  projectId: string,
  pageId: string,
): Promise<void> {
  return apiRequest<void>(`${basePath(orgId, projectId)}/pages/${pageId}`, {
    method: 'DELETE',
  });
}

/** Rejects with `DesignConflictError` when another save won (409). */
export async function saveDesignDoc(
  orgId: string,
  projectId: string,
  pageId: string,
  doc: DesignDoc,
  baseVersion: number,
): Promise<DesignSaveResult> {
  try {
    return await apiRequest<DesignSaveResult>(
      `${basePath(orgId, projectId)}/pages/${pageId}/doc`,
      { method: 'PUT', body: { doc, base_version: baseVersion } },
    );
  } catch (err) {
    throw asConflict(err, baseVersion);
  }
}

/** Turns a 409 into `DesignConflictError`; anything else passes through. */
function asConflict(err: unknown, baseVersion: number): unknown {
  if (err instanceof ApiError && err.status === 409 && err.details) {
    const d = err.details as Partial<DesignConflict>;
    return new DesignConflictError({
      current_version: Number(d.current_version ?? baseVersion),
      updated_by_name: d.updated_by_name ?? null,
      updated_at: String(d.updated_at ?? ''),
    });
  }
  return err;
}

export function fetchDesignComments(
  orgId: string,
  projectId: string,
): Promise<DesignCommentThread[]> {
  return apiRequest<DesignCommentThread[]>(`${basePath(orgId, projectId)}/comments`);
}

export function createDesignComment(
  orgId: string,
  projectId: string,
  input: { page_id: string; board_id: string | null; x: number; y: number; body: string },
): Promise<DesignCommentThread> {
  return apiRequest<DesignCommentThread>(`${basePath(orgId, projectId)}/comments`, {
    method: 'POST',
    body: input,
  });
}

export function replyDesignComment(
  orgId: string,
  projectId: string,
  commentId: string,
  body: string,
): Promise<DesignComment> {
  return apiRequest<DesignComment>(
    `${basePath(orgId, projectId)}/comments/${commentId}/replies`,
    { method: 'POST', body: { body } },
  );
}

export function patchDesignComment(
  orgId: string,
  projectId: string,
  commentId: string,
  input: { status?: DesignCommentStatus; body?: string },
): Promise<DesignComment> {
  return apiRequest<DesignComment>(`${basePath(orgId, projectId)}/comments/${commentId}`, {
    method: 'PATCH',
    body: input,
  });
}

export function fetchDesignVersions(
  orgId: string,
  projectId: string,
  pageId: string,
): Promise<DesignVersionSummary[]> {
  return apiRequest<DesignVersionSummary[]>(
    `${basePath(orgId, projectId)}/pages/${pageId}/versions`,
  );
}

export function createDesignVersion(
  orgId: string,
  projectId: string,
  pageId: string,
  input: { name?: string; auto: boolean },
): Promise<DesignVersionSummary> {
  return apiRequest<DesignVersionSummary>(
    `${basePath(orgId, projectId)}/pages/${pageId}/versions`,
    { method: 'POST', body: input },
  );
}

export function fetchDesignVersion(
  orgId: string,
  projectId: string,
  pageId: string,
  versionId: string,
): Promise<DesignVersion> {
  return apiRequest<DesignVersion>(
    `${basePath(orgId, projectId)}/pages/${pageId}/versions/${versionId}`,
  );
}

/** Rejects with `DesignConflictError` when the page moved on (409). */
export async function restoreDesignVersion(
  orgId: string,
  projectId: string,
  pageId: string,
  versionId: string,
  baseVersion: number,
): Promise<DesignSaveResult> {
  try {
    return await apiRequest<DesignSaveResult>(
      `${basePath(orgId, projectId)}/pages/${pageId}/versions/${versionId}/restore`,
      { method: 'POST', body: { base_version: baseVersion } },
    );
  } catch (err) {
    throw asConflict(err, baseVersion);
  }
}

export function uploadDesignAsset(
  orgId: string,
  projectId: string,
  file: File,
): Promise<DesignAsset> {
  const form = new FormData();
  form.append('file', file);
  return apiUpload<DesignAsset>(`${basePath(orgId, projectId)}/assets`, form);
}

const assetUrls = new Map<string, Promise<string>>();

/** Fetches with the auth header and returns an object URL, cached for the session. */
export function fetchDesignAssetUrl(
  orgId: string,
  projectId: string,
  assetId: string,
): Promise<string> {
  const key = `${projectId}/${assetId}`;
  let url = assetUrls.get(key);
  if (!url) {
    url = apiDownload(`${basePath(orgId, projectId)}/assets/${assetId}`)
      .then(({ blob }) => URL.createObjectURL(blob))
      .catch((err) => {
        assetUrls.delete(key);
        throw err;
      });
    assetUrls.set(key, url);
  }
  return url;
}

export function fetchDesignComponents(
  orgId: string,
  projectId: string,
): Promise<DesignComponent[]> {
  return apiRequest<DesignComponent[]>(`${basePath(orgId, projectId)}/components`);
}

export function updateDesignComponent(
  orgId: string,
  projectId: string,
  componentId: string,
  input: { name?: string; path?: string },
): Promise<DesignComponent> {
  return apiRequest<DesignComponent>(
    `${basePath(orgId, projectId)}/components/${componentId}`,
    { method: 'PATCH', body: input },
  );
}
