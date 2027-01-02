/** Which model and effort the AI agents use: once for the person, and a project can differ (#arc-1395). */
import { apiRequest } from './client';

export type AgentTool = 'claude_code' | 'codex';
/** The tool's own key is the model of its helpers; `_lead` is the model of its goal leads (#arc-1450). */
export type AgentModelKey = AgentTool | `${AgentTool}_lead`;
export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';

export interface AgentModel {
  model: string;
  effort: Effort;
}

export interface AgentModelSettings {
  /** What was chosen at this level. */
  own: Partial<Record<AgentModelKey, AgentModel | null>>;
  /** What is in force: project, then person, then default. */
  effective: Record<AgentTool, AgentModel> & Partial<Record<AgentModelKey, AgentModel>>;
}

/** `null` returns to the level above. A key left out does not change. */
export type AgentModelsPatch = Partial<Record<AgentModelKey, AgentModel | null>>;

export const AGENT_TOOLS: { tool: AgentTool; name: string; models: { value: string; label: string }[] }[] = [
  {
    tool: 'claude_code',
    name: 'Claude',
    models: [
      { value: 'sonnet', label: 'Sonnet 5.6' },
      { value: 'opus', label: 'Opus 5.6' },
      { value: 'haiku', label: 'Haiku 5.5' },
      { value: 'fable', label: 'Fable 5.2' },
    ],
  },
  {
    tool: 'codex',
    name: 'Codex',
    models: [
      { value: 'gpt-6.3-astra', label: '6.3 Astra' },
      { value: 'gpt-6.2-sol', label: '6.2 Sol' },
      { value: 'gpt-6.1-terra', label: '6.1 Terra' },
      { value: 'gpt-6-luna', label: '6 Luna' },
    ],
  },
];

export const EFFORTS: { value: Effort; label: string }[] = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
  { value: 'xhigh', label: 'Extra high' },
  { value: 'max', label: 'Max' },
];

/** The API's rule for a model name: it ends up in text an AI reads. */
export const MODEL_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;

export interface ProjectRef {
  organizationId: string;
  projectId: string;
}

const path = (project?: ProjectRef) =>
  project
    ? `/organizations/${encodeURIComponent(project.organizationId)}/projects/${encodeURIComponent(project.projectId)}/agent-models`
    : '/agent-models';

export function fetchAgentModels(project?: ProjectRef): Promise<AgentModelSettings> {
  return apiRequest(path(project));
}

export function saveAgentModels(patch: AgentModelsPatch, project?: ProjectRef): Promise<AgentModelSettings> {
  return apiRequest(path(project), { method: 'PUT', body: patch });
}
