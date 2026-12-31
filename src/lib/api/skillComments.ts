import { apiRequest } from './client';

export interface SkillComment {
  id: string;
  authorName: string;
  body: string;
  createdAt: string;
}

const path = (id: string) => '/skill-library/entries/' + encodeURIComponent(id) + '/comments';

export function listComments(id: string, signal: AbortSignal) {
  return apiRequest<SkillComment[]>(path(id), { signal });
}

export function postComment(id: string, body: string, signal: AbortSignal) {
  return apiRequest<SkillComment>(path(id), { method: 'POST', body: { body }, signal });
}
