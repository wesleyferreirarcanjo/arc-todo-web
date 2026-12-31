import { apiRequest } from './client';
import type { ProjectQaInfo, UpdateProjectQaInfoInput } from '../../types/qaInfo';

function qaInfoPath(orgId: string, projectId: string): string {
  return `/organizations/${orgId}/projects/${projectId}/qa-info`;
}

export function fetchProjectQaInfo(
  orgId: string,
  projectId: string,
): Promise<ProjectQaInfo> {
  return apiRequest<ProjectQaInfo>(qaInfoPath(orgId, projectId));
}

export function updateProjectQaInfo(
  orgId: string,
  projectId: string,
  input: UpdateProjectQaInfoInput,
): Promise<ProjectQaInfo> {
  return apiRequest<ProjectQaInfo>(qaInfoPath(orgId, projectId), {
    method: 'PUT',
    body: input,
  });
}

export function saveTestLogin(
  orgId: string,
  projectId: string,
  input: { environment: string; label: string; username: string; password: string },
): Promise<unknown> {
  return apiRequest(`${qaInfoPath(orgId, projectId)}/logins`, {
    method: 'PUT',
    body: input,
  });
}

export function deleteTestLogin(
  orgId: string,
  projectId: string,
  loginId: string,
): Promise<unknown> {
  return apiRequest(`${qaInfoPath(orgId, projectId)}/logins/${loginId}`, {
    method: 'DELETE',
  });
}

/** Every call is recorded by the API, so ask only when someone wants to see it. */
export function readTestLogin(
  orgId: string,
  projectId: string,
  loginId: string,
): Promise<{ username: string; password: string; url: string }> {
  return apiRequest(`${qaInfoPath(orgId, projectId)}/logins/${loginId}/read`, {
    method: 'POST',
    body: { reason: 'Shown on the QA info page' },
  });
}
