import { apiDownload, apiRequest, apiUpload, ApiError, triggerBrowserDownload } from './client';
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
  DesignOrganization,
  DesignOrganizationAction,
  DesignPageSummary,
  DesignInspectResult,
  DesignReviewStatus,
  DesignPresentation,
  DesignPresentationBuild,
  DesignPresentationLink,
  DesignFont,
  DesignPresentationLinkSecret,
  DesignPresentationSlide,
  DesignPresentationSummary,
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

/** The colors and corners a design uses most. */
export interface DesignLook {
  background: string;
  surface: string | null;
  text: string | null;
  accent: string | null;
  radius: number | null;
  card_radius?: number | null;
  line?: string | null;
  title_font?: string | null;
  text_font?: string | null;
}

/** Null for a project without a design. */
export function fetchDesignLook(orgId: string, projectId: string): Promise<DesignLook | null> {
  return apiRequest<DesignLook | null>(`${basePath(orgId, projectId)}/look`);
}

export interface DesignBoardRef { id: string; name: string; width: number; height: number }

/** The boards of one page, without their layers. */
export async function fetchDesignBoards(orgId: string, projectId: string, pageId: string): Promise<DesignBoardRef[]> {
  const { nodes } = await apiRequest<{ nodes: { id: string; name: string; type: string; box: number[] }[] }>(
    `${basePath(orgId, projectId)}/pages/${encodeURIComponent(pageId)}/outline?depth=0`,
  );
  return nodes
    .filter((node) => node.type === 'board' || node.type === 'instance')
    .map((node) => ({ id: node.id, name: node.name, width: node.box[2], height: node.box[3] }));
}

export async function fetchDesignPageName(orgId: string, projectId: string, pageId: string): Promise<string> {
  const page = (await fetchDesignPages(orgId, projectId)).find((row) => row.id === pageId);
  if (!page) throw new Error('This design page no longer exists');
  return page.name;
}

/** One board as a picture, drawn by the API. */
export async function fetchDesignBoardImage(orgId: string, projectId: string, pageId: string, boardId: string): Promise<string> {
  const { image_base64 } = await apiRequest<{ image_base64?: string }>(
    `${basePath(orgId, projectId)}/pages/${encodeURIComponent(pageId)}/inspect`,
    { method: 'POST', body: { board_id: boardId } },
  );
  if (!image_base64) throw new Error('The board has no picture');
  return `data:image/png;base64,${image_base64}`;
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

export function fetchDesignOrganization(orgId: string, projectId: string) {
  return apiRequest<DesignOrganization>(`${basePath(orgId, projectId)}/organization`);
}

export function organizeDesign(orgId: string, projectId: string, input: DesignOrganizationAction) {
  return apiRequest<DesignOrganization & { pages: DesignPageSummary[] }>(
    `${basePath(orgId, projectId)}/organization`, { method: 'POST', body: input },
  );
}

export function createDesignPage(
  orgId: string,
  projectId: string,
  name: string,
  options: Partial<Pick<DesignPageSummary, 'folder_id' | 'tag_ids' | 'task_ids'>> = {},
): Promise<DesignPage> {
  return apiRequest<DesignPage>(`${basePath(orgId, projectId)}/pages`, {
    method: 'POST',
    body: { name, ...options },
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

export function setDesignPageReviewStatus(
  orgId: string,
  projectId: string,
  pageId: string,
  input: { status: DesignReviewStatus; note?: string },
): Promise<DesignPageSummary> {
  return apiRequest<DesignPageSummary>(`${basePath(orgId, projectId)}/pages/${pageId}/review-status`, {
    method: 'PATCH',
    body: input,
  });
}

/** Layout findings for one saved board; `image: false` skips the screenshot. */
export function inspectDesignBoard(
  orgId: string,
  projectId: string,
  pageId: string,
  input: { board_id: string; image: false },
): Promise<DesignInspectResult> {
  return apiRequest<DesignInspectResult>(`${basePath(orgId, projectId)}/pages/${pageId}/inspect`, {
    method: 'POST',
    body: input,
  });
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

/** Records that the caller has seen the page up to `version`; the server keeps the highest (BR-DESIGN-18). */
export function markDesignPageSeen(
  orgId: string,
  projectId: string,
  pageId: string,
  version: number,
): Promise<{ seen_version: number }> {
  return apiRequest<{ seen_version: number }>(
    `${basePath(orgId, projectId)}/pages/${pageId}/seen`,
    { method: 'POST', body: { version } },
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

export async function uploadDesignFont(
  orgId: string,
  projectId: string,
  file: File,
  face: Pick<DesignFont, 'family' | 'weight' | 'style'>,
): Promise<DesignFont> {
  const url = await new Promise<string>((done, fail) => {
    const reader = new FileReader();
    reader.onload = () => done(reader.result as string);
    reader.onerror = () => fail(reader.error);
    reader.readAsDataURL(file);
  });
  return apiRequest<DesignFont>(`${basePath(orgId, projectId)}/fonts`, {
    method: 'POST',
    body: { ...face, data_base64: url.slice(url.indexOf(',') + 1) },
  });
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

/**
 * Private review session for one page (#arc-1025): only its owner reads or writes it. The agent
 * connection is design-wide (#arc-1061): one pairing serves every page.
 */
export interface DesignReviewInboxItem {
  seq: number;
  proposal_id: string;
  request_id: string | null;
  label: string;
  agent: string | null;
  base_version: number;
  ops: unknown[];
  created_at: string;
}

export interface DesignReviewPairing {
  status: 'none' | 'invited' | 'paired';
  agent_name: string | null;
  expires_at: string | null;
  /** Requests the agent has not pulled yet, on any page of the design. */
  pending: number;
  /** The agent's own status line (#arc-1061); null until it reports one. */
  agent_state: 'working' | 'idle' | null;
  agent_message: string | null;
  agent_message_at: string | null;
}

export interface DesignReview {
  revision: number;
  state: unknown;
  pairing: DesignReviewPairing;
  proposals: DesignReviewInboxItem[];
}

const reviewPath = (orgId: string, projectId: string, pageId: string) =>
  `${basePath(orgId, projectId)}/pages/${pageId}/review`;

export function fetchDesignReview(orgId: string, projectId: string, pageId: string): Promise<DesignReview> {
  return apiRequest<DesignReview>(reviewPath(orgId, projectId, pageId));
}

/** 409 when another tab saved the review first. */
export function saveDesignReview(
  orgId: string,
  projectId: string,
  pageId: string,
  state: unknown,
  baseRevision: number,
): Promise<{ revision: number }> {
  return apiRequest<{ revision: number }>(reviewPath(orgId, projectId, pageId), {
    method: 'PUT',
    body: { state, base_revision: baseRevision },
  });
}

export function inviteDesignReviewAgent(orgId: string, projectId: string): Promise<{ code: string; expires_at: string }> {
  return apiRequest(`${basePath(orgId, projectId)}/review/invite`, { method: 'POST' });
}

export function sendDesignReviewRequest(
  orgId: string,
  projectId: string,
  pageId: string,
  requestId: string,
  context: unknown,
): Promise<{ seq: number; duplicate: boolean }> {
  return apiRequest(`${reviewPath(orgId, projectId, pageId)}/requests`, {
    method: 'POST',
    body: { request_id: requestId, context },
  });
}

export function disconnectDesignReviewAgent(orgId: string, projectId: string): Promise<void> {
  return apiRequest<void>(`${basePath(orgId, projectId)}/review/pair`, { method: 'DELETE' });
}

/** Tells the agent its proposal was accepted or rejected; a repeat is stored once. */
export function sendDesignReviewOutcome(
  orgId: string,
  projectId: string,
  pageId: string,
  proposalId: string,
  kind: 'accepted' | 'rejected',
): Promise<{ seq: number; duplicate: boolean }> {
  return apiRequest(`${reviewPath(orgId, projectId, pageId)}/outcomes`, {
    method: 'POST',
    body: { proposal_id: proposalId, kind },
  });
}

const presentationsPath = (orgId: string, projectId: string) => `${basePath(orgId, projectId)}/presentations`;

export function fetchPresentations(orgId: string, projectId: string): Promise<DesignPresentationSummary[]> {
  return apiRequest(presentationsPath(orgId, projectId));
}

export function createPresentation(orgId: string, projectId: string, title: string): Promise<DesignPresentation> {
  return apiRequest(presentationsPath(orgId, projectId), { method: 'POST', body: { title } });
}

export function fetchPresentation(orgId: string, projectId: string, id: string): Promise<DesignPresentation> {
  return apiRequest(`${presentationsPath(orgId, projectId)}/${id}`);
}

export function updatePresentation(
  orgId: string,
  projectId: string,
  id: string,
  patch: { title?: string; slides?: DesignPresentationSlide[] },
): Promise<DesignPresentation> {
  return apiRequest(`${presentationsPath(orgId, projectId)}/${id}`, { method: 'PATCH', body: patch });
}

/** Also revokes the presentation's links and deletes its files. */
export function deletePresentation(orgId: string, projectId: string, id: string): Promise<void> {
  return apiRequest(`${presentationsPath(orgId, projectId)}/${id}`, { method: 'DELETE' });
}

/** 503 when the slide renderer is not available. */
export function buildPresentation(orgId: string, projectId: string, id: string): Promise<DesignPresentationBuild> {
  return apiRequest(`${presentationsPath(orgId, projectId)}/${id}/build`, { method: 'POST' });
}

/** Object URL of built slide `n` (1-based). The caller revokes it. */
export async function fetchPresentationSlideUrl(orgId: string, projectId: string, id: string, n: number): Promise<string> {
  const { blob } = await apiDownload(`${presentationsPath(orgId, projectId)}/${id}/slides/${n}`);
  return URL.createObjectURL(blob);
}

export async function downloadPresentationPdf(orgId: string, projectId: string, id: string, title: string): Promise<void> {
  const { blob, filename } = await apiDownload(`${presentationsPath(orgId, projectId)}/${id}/pdf`);
  triggerBrowserDownload(blob, filename === 'download' ? `${title || 'Presentation'}.pdf` : filename);
}

export function fetchPresentationLinks(orgId: string, projectId: string, id: string): Promise<DesignPresentationLink[]> {
  return apiRequest(`${presentationsPath(orgId, projectId)}/${id}/links`);
}

export function createPresentationLink(
  orgId: string,
  projectId: string,
  id: string,
  input: { expires_in_days: number; allow_pdf: boolean },
): Promise<DesignPresentationLinkSecret> {
  return apiRequest(`${presentationsPath(orgId, projectId)}/${id}/links`, { method: 'POST', body: input });
}

export function revokePresentationLink(orgId: string, projectId: string, id: string, linkId: string): Promise<void> {
  return apiRequest(`${presentationsPath(orgId, projectId)}/${id}/links/${linkId}`, { method: 'DELETE' });
}
