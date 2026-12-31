export type McpToolGroup =
  | 'system'
  | 'context'
  | 'tasks'
  | 'diagrams'
  | 'wireframes'
  | 'names'
  | 'qa'
  | 'seo'
  | 'activity'
  | 'cloud'
  | 'observer'
  | 'metrics'
  | 'hub'
  | 'design'
  | 'product'
  | 'goals';

export interface McpToolSetting {
  key: string;
  group: McpToolGroup;
  displayName: string;
  description: string;
  enabled: boolean;
  defaultEnabled: boolean;
  sortOrder: number;
  startupTokens: number;
  executionTokens: number;
}

export interface McpToolGroupTokenTotals {
  enabledStartupTokens: number;
  totalStartupTokens: number;
  enabledExecutionTokens: number;
  totalExecutionTokens: number;
}

export interface McpToolGroupResponse extends McpToolGroupTokenTotals {
  group: McpToolGroup;
  tools: McpToolSetting[];
}

export interface McpTokenSummary extends McpToolGroupTokenTotals {
  startupEstimateMethod: string;
  executionEstimateMethod: string;
  enabledToolCount: number;
  totalToolCount: number;
}

export interface McpToolsSettingsResponse {
  groups: McpToolGroupResponse[];
  tokenSummary: McpTokenSummary;
}

export interface UpdateMcpToolSettingInput {
  enabled: boolean;
}

export interface BulkUpdateMcpToolSettingsInput {
  tools: Array<{
    key: string;
    enabled: boolean;
  }>;
}

export const MCP_TOOL_GROUP_LABELS: Record<McpToolGroup, string> = {
  system: 'System',
  context: 'Context',
  tasks: 'Tasks',
  diagrams: 'Diagrams',
  wireframes: 'Wireframes',
  names: 'Names',
  qa: 'QA',
  seo: 'SEO',
  activity: 'Activity',
  cloud: 'Cloud',
  observer: 'Logs',
  metrics: 'Metrics',
  hub: 'Hub',
  design: 'Design',
  product: 'Product',
  goals: 'Goals',
};
