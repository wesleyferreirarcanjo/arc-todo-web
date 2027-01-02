/** Shared goal types of the web and the goal calls (#arc-1305, #arc-1313). */
import type { AgentModelSettings } from './agentModels';
import { apiRequest, streamSse } from './client';

export type GoalStage = 'backlog' | 'discuss' | 'ready' | 'running' | 'done';
/** `goal` means no kind yet. An older API sends only `goal` or `bug`. */
export type GoalKind = 'goal' | 'bug' | 'module' | 'feature' | 'improvement' | 'design' | 'rewrite' | 'upkeep';
export type GoalPlace = 'new' | 'next' | 'later' | 'dropped';
export type GoalSize = 'small' | 'medium' | 'large';
export type NeedKind = 'decide' | 'approve';

export interface GoalCard {
  id: string;
  displayId: string;
  title: string;
  kind: GoalKind;
  foundBy?: 'person' | 'ai';
  projectId: string;
  systemId: string | null;
  featureId: string | null;
  stage: GoalStage;
  place: GoalPlace | null;
  size: GoalSize | null;
  position: number | null;
  addedBy: 'person' | 'ai';
  suggestion: { place: GoalPlace; size: GoalSize; systemId?: string; why: string } | null;
  stopped: boolean;
  need: { id: string; kind: NeedKind; question: string } | null;
  jobs: { done: number; total: number };
  /** Only while it runs: the steps of the job at work, and when its agent was last heard. */
  work?: { steps: { done: number; total: number } | null; heardAt: string | null };
  /** Why a running goal is not done, when the agents cannot show it. */
  reason?: string;
  lines: { done: number; total: number };
  /** Display ids not done yet. */
  waitsFor: string[];
  canStart: boolean;
  /** Its discussion page, while that is open. */
  discussionId?: string;
  /** Questions of that page still open: 0 when all are answered, absent when it asks nothing. */
  toAnswer?: number;
  /** The design page to open for it: one that waits for a review, else the newest. */
  design?: { url: string; toReview: boolean };
}

export interface Job {
  id: string;
  displayId: string;
  title: string;
  state: 'waiting' | 'working' | 'done';
  steps: string[];
  stepAt: number | null;
  /** The run that holds the job now. */
  runId?: string | null;
  /** The parts of the app it changes. */
  touches?: string[];
  /** Display ids of the jobs it waits for that are not done. */
  waitsFor?: string[];
  /** Only while it waits for a written rule another goal is changing. */
  ruleWait?: { rule: string; goal: string };
  /** The texts of the card that was grouped into the module as this job. */
  card?: {
    objective: string;
    limits: string[];
    overview: string | null;
    plan: string | null;
    testSteps: string | null;
    hasComments: boolean;
    hasEvidence: boolean;
  };
}

export interface Line {
  id: string;
  position: number;
  text: string;
  done: boolean;
  proof: { text: string; url?: string; evidenceId?: string; by: string } | null;
  source: 'goal' | 'import';
}

export interface DecideBody {
  question: string;
  why: string;
  options: { id: string; label: string; good: string; bad: string }[];
  recommended: string;
  rule: string;
}

export interface ApproveBody {
  ask: string;
  url: string;
  loginLabel?: string;
  steps?: string[];
  checked: string[];
  build: string;
}

export type Need = {
  id: string;
  state: 'open' | 'answered' | 'withdrawn';
  answer: { optionId: string } | { ok: true } | { ok: false; note: string; evidenceId?: string } | null;
  askedBy: string;
  answeredById: string | null;
  createdAt: string;
  answeredAt: string | null;
} & ({ kind: 'decide'; body: DecideBody } | { kind: 'approve'; body: ApproveBody });

export interface HandoffNote {
  done: string;
  next: string;
  decided?: string;
  avoid?: string;
  code?: string;
}

export type Note = { id: string; agent: string; createdAt: string } & (
  | { kind: 'handoff'; body: HandoffNote }
  | { kind: 'step' | 'reply'; body: Record<string, unknown> }
);

export interface Rule {
  id: string;
  projectId: string;
  systemId: string | null;
  text: string;
  needId: string | null;
  active: boolean;
  createdAt: string;
}

/** A change to the project's written rules that an agent of the goal found. */
export interface Learned {
  id: string;
  op: 'add' | 'change' | 'remove';
  rule: string | null;
  /** The old text, for change and remove. */
  before: string | null;
  /** The new text; for remove, why it goes. */
  text: string;
  state: 'unchecked' | 'checked' | 'refused';
}

export type LinkKind = 'workflow' | 'wireframe' | 'diagram' | 'video' | 'document' | 'discussion' | 'design';

/** Something made for a goal (#arc-1337). */
export interface GoalLink {
  kind: LinkKind;
  refId: string;
  label: string;
  /** Path inside the app. */
  url: string;
  /** Workflows only, once one has run. */
  result?: 'running' | 'failed' | 'passed' | 'blocked';
  /** Design pages only. `waiting`: no person decided on the page as it is now. */
  review?: 'waiting' | 'approved' | 'changes';
}

export type Goal = GoalCard & {
  /** How many agents the AI planned when it made the goal. */
  agents?: number | null;
  agentModels?: AgentModelSettings['effective'];
  links: GoalLink[];
  objective: string;
  limits: string[];
  lines: Line[];
  jobs: Job[];
  needs: Need[];
  notes: Note[];
  rules: Rule[];
  /** `owner` is `person`, `lead` or the number of a step. An older API sends none of these two. */
  agreement?: { text: string; owner: string }[];
  learned?: Learned[];
  old: {
    overview: string | null;
    plan: string | null;
    testSteps: string | null;
    hasComments: boolean;
    hasEvidence: boolean;
    cameFromCard: boolean;
  };
};

/** One row of `GET /goals/summary`: a project the person can read. */
export interface GoalProjectSummary {
  projectId: string;
  organizationId: string;
  name: string;
  acronym: string;
  color: string | null;
  blocks: { id: string; stage: GoalStage; need: NeedKind | null; kind: GoalKind }[];
  needs: GoalCard[];
  ready: number;
}

export function fetchGoalsSummary(): Promise<GoalProjectSummary[]> {
  return apiRequest('/goals/summary');
}

export function fetchGoals(params: Record<string, string>): Promise<{ items: GoalCard[]; next: string | null }> {
  return apiRequest(`/goals?${new URLSearchParams(params)}`);
}

export function fetchGoal(orgId: string, projectId: string, goalId: string): Promise<Goal> {
  return apiRequest(
    `/organizations/${encodeURIComponent(orgId)}/projects/${encodeURIComponent(projectId)}/goals/${encodeURIComponent(goalId)}`,
  );
}

/** The `idea` event of the stream: an idea changed. It carries no text. */
export interface IdeaStreamEvent {
  type: 'idea';
  projectId: string;
  ideaId: string;
}

/** `GET /goals/stream`: every change of every project the person can read. Returns a close function. */
export function streamGoals(
  onEvent: (event: string, data: unknown) => void,
  onEnd: () => void,
): () => void {
  return streamSse(
    '/goals/stream',
    (event, data) => {
      let parsed: unknown = null;
      try {
        if (event !== 'heartbeat') parsed = JSON.parse(data.join('\n'));
      } catch (error) {
        console.error('Goal event could not be read', error);
        return;
      }
      onEvent(event, parsed);
    },
    () => onEnd(),
  );
}

/** A row of `GET …/systems`: a system, or with `parentId` a feature of one. */
export interface GoalSystem {
  id: string;
  name: string;
  parentId?: string | null;
  shared?: boolean;
}

const projectPath = (orgId: string, projectId: string) =>
  `/organizations/${encodeURIComponent(orgId)}/projects/${encodeURIComponent(projectId)}`;

export function fetchGoalSystems(orgId: string, projectId: string): Promise<GoalSystem[]> {
  return apiRequest(`${projectPath(orgId, projectId)}/systems`);
}

/** What `PATCH` and `POST` take (#arc-1305). `lines` only adds. */
export interface SaveGoal {
  title?: string;
  kind?: GoalKind;
  systemId?: string;
  place?: GoalPlace;
  size?: GoalSize;
  stage?: GoalStage;
  /** False lets a stopped goal carry on. */
  stopped?: boolean;
  lines?: string[];
  featureId?: string;
  after?: string[];
}

export function patchGoal(orgId: string, projectId: string, goalId: string, patch: SaveGoal): Promise<Goal> {
  return apiRequest(`${projectPath(orgId, projectId)}/goals/${encodeURIComponent(goalId)}`, { method: 'PATCH', body: patch });
}

/** What a person answers to a need (#arc-1331). No tool can send it. */
/** An approval names the build the person saw; a newer one is refused with 409. */
export type NeedAnswer =
  | { optionId: string }
  | { ok: true; build: string }
  | { ok: false; note: string; evidenceId?: string; build: string };

const needPath = (orgId: string, projectId: string, goalId: string, needId: string) =>
  `/organizations/${encodeURIComponent(orgId)}/projects/${encodeURIComponent(projectId)}/goals/${encodeURIComponent(goalId)}/needs/${encodeURIComponent(needId)}`;

export function answerNeed(
  orgId: string, projectId: string, goalId: string, needId: string, answer: NeedAnswer,
): Promise<unknown> {
  return apiRequest(`${needPath(orgId, projectId, goalId, needId)}/answer`, { method: 'POST', body: answer });
}

/** Refused once an agent read the answer. */
export function undoNeed(orgId: string, projectId: string, goalId: string, needId: string): Promise<unknown> {
  return apiRequest(`${needPath(orgId, projectId, goalId, needId)}/undo`, { method: 'POST' });
}

/** The AI the start text is written for (#arc-1329). */
export type StartTool = 'claude_code' | 'codex' | 'other';

export interface GoalBatch {
  id: string;
  /** Built by the API only: the web shows and copies it as it is. */
  text: string;
  waiting: { displayId: string; for: string[] }[];
}

export function createGoalBatch(
  orgId: string,
  projectId: string,
  body: { goal_ids: string[]; tool: StartTool },
): Promise<GoalBatch> {
  return apiRequest(`${projectPath(orgId, projectId)}/goals/batches`, { method: 'POST', body });
}

const linksPath = (orgId: string, projectId: string, goalId: string) =>
  `${projectPath(orgId, projectId)}/goals/${encodeURIComponent(goalId)}/links`;

export function addGoalLink(
  orgId: string, projectId: string, goalId: string, kind: LinkKind, refId: string,
): Promise<unknown> {
  return apiRequest(linksPath(orgId, projectId, goalId), { method: 'POST', body: { kind, refId } });
}

export function removeGoalLink(
  orgId: string, projectId: string, goalId: string, kind: LinkKind, refId: string,
): Promise<unknown> {
  return apiRequest(`${linksPath(orgId, projectId, goalId)}?${new URLSearchParams({ kind, ref_id: refId })}`, {
    method: 'DELETE',
  });
}

/** The goals one drawing, page or video works for. */
export async function fetchGoalsOf(
  orgId: string, projectId: string, kind: GoalLink['kind'], refId: string,
): Promise<{ id: string; displayId: string; title: string }[]> {
  const found = await apiRequest<{ items: { id: string; displayId: string; title: string }[] }>(
    `${projectPath(orgId, projectId)}/links?${new URLSearchParams({ kind, ref_id: refId })}`,
  );
  return found.items;
}
