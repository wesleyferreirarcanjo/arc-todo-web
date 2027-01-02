import { apiRequest, streamSse } from './client';

/** An MCP agent working in a project (BR-AGENT-01). */
export interface AgentRun {
  id: string;
  project_id?: string;
  agent_name: string;
  owner_name: string;
  /** The viewer's own account runs this agent: only then may they Stop or Redirect it. */
  is_mine: boolean;
  last_tool: string;
  task_id: string | null;
  design_page_id: string | null;
  last_seen_at: string;
  pending: number;
  last_delivered_at: string | null;
  /** What the run that holds a goal job last reported (#arc-1313). */
  state?: 'working' | 'waiting' | 'needs_you' | 'stuck' | 'done' | null;
  /** The goal job the run holds. */
  job_id?: string | null;
  step?: string | null;
  /** The helper's own name, and the title of the job it holds. An older API sends neither, nor what follows. */
  label?: string;
  job_title?: string | null;
  /** The computer of the agent sends signs of life, so silence means it is gone. */
  signal?: boolean;
  ended_at?: string | null;
  end_kind?: 'ended' | 'lost' | null;
  /** A Stop was sent and the agent has not heard it yet. */
  stopping?: boolean;
  /** It heard the Stop. An older API does not say. */
  stopped?: boolean;
}

export type AgentRunMessageKind = 'stop' | 'redirect';

const base = (orgId: string, projectId: string) =>
  `/organizations/${encodeURIComponent(orgId)}/projects/${encodeURIComponent(projectId)}/agent-runs`;

export function fetchAgentRuns(orgId: string, projectId: string): Promise<{ runs: AgentRun[] }> {
  return apiRequest(base(orgId, projectId));
}

/** Agents seen in the last ten minutes in every project the person can read, on a goal or not. */
export function fetchRecentRuns(): Promise<{ runs: AgentRun[] }> {
  return apiRequest('/agent-runs');
}

export function sendAgentRunMessage(
  orgId: string,
  projectId: string,
  runId: string,
  kind: AgentRunMessageKind,
  text?: string,
): Promise<{ id: string }> {
  return apiRequest(`${base(orgId, projectId)}/${encodeURIComponent(runId)}/messages`, {
    method: 'POST',
    body: kind === 'redirect' ? { kind, text } : { kind },
  });
}

/** Live run updates for one project. Returns a close function. */
export function streamAgentRuns(
  orgId: string,
  projectId: string,
  onRun: (run: AgentRun) => void,
  onEnd: () => void,
): () => void {
  return streamSse(
    `${base(orgId, projectId)}/stream`,
    (event, data) => {
      if (event !== 'run' || !data.length) return;
      try {
        onRun(JSON.parse(data.join('\n')) as AgentRun);
      } catch (error) {
        console.error('Agent run event could not be read', error);
      }
    },
    () => onEnd(),
  );
}
