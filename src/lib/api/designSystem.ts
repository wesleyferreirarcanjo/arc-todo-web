import { apiRequest } from './client';
import type {
  CreateDesignCommentInput,
  DesignBoard,
  DesignBoardSummary,
  DesignComment,
  DesignCommentStatus,
  DesignRevision,
  DesignRevisionSummary,
  DesignSystem,
  UpdateDesignCommentInput,
  UpsertDesignSystemInput,
} from '../../types/designSystem';

function basePath(orgId: string, projectId: string): string {
  return `/organizations/${orgId}/projects/${projectId}/design-system`;
}

export function fetchDesignSystem(
  orgId: string,
  projectId: string,
): Promise<DesignSystem | null> {
  return apiRequest<DesignSystem | null>(basePath(orgId, projectId));
}

export function upsertDesignSystem(
  orgId: string,
  projectId: string,
  input: UpsertDesignSystemInput,
): Promise<DesignSystem> {
  return apiRequest<DesignSystem>(basePath(orgId, projectId), {
    method: 'PUT',
    body: input,
  });
}

export function fetchDesignBoards(
  orgId: string,
  projectId: string,
): Promise<DesignBoardSummary[]> {
  return apiRequest<DesignBoardSummary[]>(`${basePath(orgId, projectId)}/boards`);
}

export function fetchDesignBoard(
  orgId: string,
  projectId: string,
  boardId: string,
): Promise<DesignBoard> {
  return apiRequest<DesignBoard>(
    `${basePath(orgId, projectId)}/boards/${boardId}`,
  );
}

export function fetchDesignRevisions(
  orgId: string,
  projectId: string,
  boardId: string,
): Promise<DesignRevisionSummary[]> {
  return apiRequest<DesignRevisionSummary[]>(
    `${basePath(orgId, projectId)}/boards/${boardId}/revisions`,
  );
}

export function fetchDesignRevision(
  orgId: string,
  projectId: string,
  boardId: string,
  revisionId: string,
): Promise<DesignRevision> {
  return apiRequest<DesignRevision>(
    `${basePath(orgId, projectId)}/boards/${boardId}/revisions/${revisionId}`,
  );
}

export function restoreDesignRevision(
  orgId: string,
  projectId: string,
  boardId: string,
  revisionId: string,
): Promise<DesignBoard> {
  return apiRequest<DesignBoard>(
    `${basePath(orgId, projectId)}/boards/${boardId}/revisions/${revisionId}/restore`,
    { method: 'POST' },
  );
}

export function fetchDesignComments(
  orgId: string,
  projectId: string,
  filter: { boardId?: string; status?: DesignCommentStatus } = {},
): Promise<DesignComment[]> {
  const params = new URLSearchParams();
  if (filter.boardId) params.set('boardId', filter.boardId);
  if (filter.status) params.set('status', filter.status);
  const query = params.toString();
  return apiRequest<DesignComment[]>(
    `${basePath(orgId, projectId)}/comments${query ? `?${query}` : ''}`,
  );
}

export function createDesignComment(
  orgId: string,
  projectId: string,
  boardId: string,
  input: CreateDesignCommentInput,
): Promise<DesignComment> {
  return apiRequest<DesignComment>(
    `${basePath(orgId, projectId)}/boards/${boardId}/comments`,
    { method: 'POST', body: input },
  );
}

export function updateDesignComment(
  orgId: string,
  projectId: string,
  commentId: string,
  input: UpdateDesignCommentInput,
): Promise<DesignComment> {
  return apiRequest<DesignComment>(
    `${basePath(orgId, projectId)}/comments/${commentId}`,
    { method: 'PATCH', body: input },
  );
}
