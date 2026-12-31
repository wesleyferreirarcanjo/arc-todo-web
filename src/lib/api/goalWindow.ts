/** The calls of the goal window and of "New" (#arc-1319), beside `goals.ts`. */
import { apiRequest } from './client';
import type { GoalCard, GoalKind, GoalPlace, GoalSize, GoalStage } from './goals';

/** What `PATCH` and `POST` take (#arc-1305). `lines` only adds. */
export interface SaveGoal {
  title?: string;
  kind?: GoalKind;
  systemId?: string;
  place?: GoalPlace;
  size?: GoalSize;
  stage?: GoalStage;
  lines?: string[];
  featureId?: string;
  after?: string[];
}

/** A row of `GET …/systems`: a system, or with `parentId` a feature of one. */
export interface GoalSystem {
  id: string;
  name: string;
  parentId?: string | null;
  /** Built before the other features of its system. */
  shared?: boolean;
}

const projectPath = (orgId: string, projectId: string) =>
  `/organizations/${encodeURIComponent(orgId)}/projects/${encodeURIComponent(projectId)}`;
const goalPath = (orgId: string, projectId: string, goalId: string) =>
  `${projectPath(orgId, projectId)}/goals/${encodeURIComponent(goalId)}`;
const linePath = (orgId: string, projectId: string, goalId: string, lineId: string) =>
  `${goalPath(orgId, projectId, goalId)}/lines/${encodeURIComponent(lineId)}`;

export function patchGoal(orgId: string, projectId: string, goalId: string, patch: SaveGoal): Promise<unknown> {
  return apiRequest(goalPath(orgId, projectId, goalId), { method: 'PATCH', body: patch });
}

/** All or nothing. */
export function saveGoals(
  orgId: string,
  projectId: string,
  items: (SaveGoal & { title: string })[],
): Promise<{ items: GoalCard[] }> {
  return apiRequest(`${projectPath(orgId, projectId)}/goals`, { method: 'POST', body: { items } });
}

export function updateGoalLine(
  orgId: string, projectId: string, goalId: string, lineId: string, text: string,
): Promise<unknown> {
  return apiRequest(linePath(orgId, projectId, goalId, lineId), { method: 'PATCH', body: { text } });
}

export function removeGoalLine(orgId: string, projectId: string, goalId: string, lineId: string): Promise<unknown> {
  return apiRequest(linePath(orgId, projectId, goalId, lineId), { method: 'DELETE' });
}

export function fetchSystems(orgId: string, projectId: string): Promise<GoalSystem[]> {
  return apiRequest(`${projectPath(orgId, projectId)}/systems`);
}

/** What the window needs of a discussion page (#arc-1334). */
export interface GoalDiscussion {
  id: string;
  blocks: { id: string; kind: string; question?: string; title?: string }[];
  answers: Record<string, { stale?: boolean }>;
  copy_text: string;
}

/** The newest open discussion that names this goal, or null. */
export async function fetchGoalDiscussion(
  orgId: string, projectId: string, goalId: string,
): Promise<GoalDiscussion | null> {
  const base = `${projectPath(orgId, projectId)}/discussions`;
  const list = await apiRequest<{ id: string; task_ids?: string[]; state?: string }[]>(base);
  const found = list.find((d) => d.state !== 'closed' && d.task_ids?.includes(goalId));
  return found ? apiRequest(`${base}/${encodeURIComponent(found.id)}`) : null;
}
