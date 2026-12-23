import { userMessage, WEB_ERROR } from '../lib/errors/messages';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Button,
  Checkbox,
  EmptyState,
  Notice,
  StatTile,
  Switch,
} from 'arc-frontend/react';
import { ChatbotSettingsNav } from '../components/ChatbotSettingsNav';
import { SettingsPageShell } from '../components/SettingsPageShell';
import {
  bulkUpdateMcpToolSettings,
  fetchMcpToolSettings,
  updateMcpToolSetting,
} from '../lib/api/mcpTools';
import type {
  McpTokenSummary,
  McpToolGroup,
  McpToolGroupResponse,
  McpToolGroupTokenTotals,
} from '../types/mcpTools';
import { MCP_TOOL_GROUP_LABELS } from '../types/mcpTools';

function formatTokenCount(value: number): string {
  return value.toLocaleString();
}

function sumToolTokens(
  tools: McpToolGroupResponse['tools'],
  field: 'startupTokens' | 'executionTokens',
  enabledOnly = false,
): number {
  return tools
    .filter((tool) => !enabledOnly || tool.enabled)
    .reduce((sum, tool) => sum + tool[field], 0);
}

function buildGroupTokenTotals(
  tools: McpToolGroupResponse['tools'],
): McpToolGroupTokenTotals {
  return {
    enabledStartupTokens: sumToolTokens(tools, 'startupTokens', true),
    totalStartupTokens: sumToolTokens(tools, 'startupTokens'),
    enabledExecutionTokens: sumToolTokens(tools, 'executionTokens', true),
    totalExecutionTokens: sumToolTokens(tools, 'executionTokens'),
  };
}

function buildTokenSummary(
  groups: McpToolGroupResponse[],
  existing?: McpTokenSummary | null,
): McpTokenSummary {
  const tools = groups.flatMap((group) => group.tools);

  return {
    startupEstimateMethod:
      existing?.startupEstimateMethod ??
      'chars/4 on compact JSON of name + description (typical IDE session start)',
    executionEstimateMethod:
      existing?.executionEstimateMethod ??
      'chars/4 on compact JSON of full list_tools payload (name, description, inputSchema)',
    enabledToolCount: tools.filter((tool) => tool.enabled).length,
    totalToolCount: tools.length,
    enabledStartupTokens: sumToolTokens(tools, 'startupTokens', true),
    totalStartupTokens: sumToolTokens(tools, 'startupTokens'),
    enabledExecutionTokens: sumToolTokens(tools, 'executionTokens', true),
    totalExecutionTokens: sumToolTokens(tools, 'executionTokens'),
  };
}

function withGroupTokenTotals(group: McpToolGroupResponse): McpToolGroupResponse {
  return {
    ...group,
    ...buildGroupTokenTotals(group.tools),
  };
}

export function McpToolsSettingsPage() {
  const [groups, setGroups] = useState<McpToolGroupResponse[]>([]);
  const [tokenSummary, setTokenSummary] = useState<McpTokenSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [savingGroup, setSavingGroup] = useState<McpToolGroup | null>(null);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchMcpToolSettings();
      const visibleGroups = data.groups.filter(
        (group): group is typeof group => group.group in MCP_TOOL_GROUP_LABELS,
      );
      setGroups(visibleGroups);
      setTokenSummary(buildTokenSummary(visibleGroups, data.tokenSummary));
    } catch (err) {
      setError(userMessage(err, WEB_ERROR.LOAD, { thing: 'MCP tools' }));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const localTokenSummary = useMemo(
    () => tokenSummary ?? buildTokenSummary(groups),
    [groups, tokenSummary],
  );

  async function handleToolToggle(key: string, enabled: boolean) {
    setSavingKey(key);
    setError(null);
    setSaved(null);
    try {
      const updated = await updateMcpToolSetting(key, { enabled });
      setGroups((current) => {
        const nextGroups = current.map((group) =>
          withGroupTokenTotals({
            ...group,
            tools: group.tools.map((tool) =>
              tool.key === updated.key ? updated : tool,
            ),
          }),
        );
        setTokenSummary(
          buildTokenSummary(nextGroups, tokenSummary ?? undefined),
        );
        return nextGroups;
      });
      setSaved(`Saved ${updated.displayName}.`);
    } catch (err) {
      setError(userMessage(err, WEB_ERROR.SAVE, { thing: 'this tool' }));
    } finally {
      setSavingKey(null);
    }
  }

  async function handleGroupToggle(groupName: McpToolGroup, enabled: boolean) {
    const group = groups.find((item) => item.group === groupName);
    if (!group) return;

    setSavingGroup(groupName);
    setError(null);
    setSaved(null);
    try {
      const updated = await bulkUpdateMcpToolSettings({
        tools: group.tools.map((tool) => ({ key: tool.key, enabled })),
      });
      const updatedByKey = new Map(updated.map((tool) => [tool.key, tool]));
      setGroups((current) => {
        const nextGroups = current.map((item) =>
          item.group === groupName
            ? withGroupTokenTotals({
                ...item,
                tools: item.tools.map(
                  (tool) => updatedByKey.get(tool.key) ?? tool,
                ),
              })
            : item,
        );
        setTokenSummary(
          buildTokenSummary(nextGroups, tokenSummary ?? undefined),
        );
        return nextGroups;
      });
      setSaved(`Saved ${MCP_TOOL_GROUP_LABELS[groupName]} group.`);
    } catch (err) {
      setError(userMessage(err, WEB_ERROR.SAVE, { thing: 'this tool group' }));
    } finally {
      setSavingGroup(null);
    }
  }

  function isGroupEnabled(group: McpToolGroupResponse): boolean {
    return group.tools.length > 0 && group.tools.every((tool) => tool.enabled);
  }

  function isGroupMixed(group: McpToolGroupResponse): boolean {
    const enabledCount = group.tools.filter((tool) => tool.enabled).length;
    return enabledCount > 0 && enabledCount < group.tools.length;
  }

  return (
    <SettingsPageShell
      title="MCP Tools"
      subtitle="Enable or disable individual MCP tools exposed by the Arc Todo MCP server."
    >
      <ChatbotSettingsNav />

      <p className="settings-note" role="status">
        Restart required. Changes are saved immediately, but the MCP service
        must restart before disabled tools disappear from MCP discovery.
      </p>

      <div className="settings-stat-grid">
        <StatTile
          label="Enabled tools"
          value={`${localTokenSummary.enabledToolCount} / ${localTokenSummary.totalToolCount}`}
        />
        <StatTile
          label="Startup cost"
          value={`${formatTokenCount(localTokenSummary.enabledStartupTokens)} tokens`}
        />
        <StatTile
          label="Execution cost"
          value={`${formatTokenCount(localTokenSummary.enabledExecutionTokens)} tokens`}
        />
      </div>
      <p className="settings-note">
        All tools enabled: {formatTokenCount(localTokenSummary.totalStartupTokens)} startup
        {' · '}
        {formatTokenCount(localTokenSummary.totalExecutionTokens)} execution.
        Estimates use chars/4 on compact JSON payloads.
      </p>

      {error ? <Notice tone="danger" title={error} /> : null}
      {!loading && error && groups.length === 0 ? (
        <Button
          onClick={() => void loadSettings()}
        >
          Try again
        </Button>
      ) : null}
      {saved ? (
        <p className="status-message" role="status">
          {saved}
        </p>
      ) : null}
      {loading ? (
        <p className="status-message" role="status">
          Loading MCP tools...
        </p>
      ) : null}

      {!loading && !error && groups.length === 0 ? (
        <EmptyState
          icon="mcp"
          title="No MCP tool groups yet. Groups appear here when the MCP catalog has tools."
        />
      ) : null}

      {!loading && groups.length > 0
        ? groups.map((group) => {
            const groupEnabled = isGroupEnabled(group);
            const groupMixed = isGroupMixed(group);
            return (
              <section key={group.group} className="settings-tool-group">
                <div className="group-label">
                  <h2>
                    {MCP_TOOL_GROUP_LABELS[group.group]}
                  </h2>
                  <p className="group-label-count">
                    {group.tools.filter((tool) => tool.enabled).length} of{' '}
                    {group.tools.length} enabled · startup{' '}
                    {formatTokenCount(group.enabledStartupTokens)} /{' '}
                    {formatTokenCount(group.totalStartupTokens)} · execution{' '}
                    {formatTokenCount(group.enabledExecutionTokens)} /{' '}
                    {formatTokenCount(group.totalExecutionTokens)}
                  </p>
                </div>
                {/* Group stays a plain checkbox (not a Switch) so the mixed state is announced. */}
                <Checkbox
                  label="Group"
                  aria-label={`Group ${MCP_TOOL_GROUP_LABELS[group.group]}`}
                  checked={groupEnabled}
                  mixed={groupMixed}
                  disabled={savingGroup === group.group}
                  onChange={(event) =>
                    void handleGroupToggle(group.group, event.target.checked)
                  }
                />

                <div>
                  {group.tools.map((tool) => (
                    <article key={tool.key} className="list-row">
                      <div className="list-row-text">
                        <strong className="list-row-title">
                          {tool.displayName}
                        </strong>
                        <span className="list-row-detail">{tool.description}</span>
                        <span className="list-row-detail settings-tool-cost">
                          <code>{tool.key}</code> · startup{' '}
                          {formatTokenCount(tool.startupTokens)} · execution{' '}
                          {formatTokenCount(tool.executionTokens)}
                          {tool.enabled ? null : ' · disabled'}
                        </span>
                      </div>
                      <Switch
                        className="settings-tool-switch"
                        label={tool.enabled ? 'On' : 'Off'}
                        aria-label={`${tool.enabled ? 'On' : 'Off'} ${tool.displayName}`}
                        checked={tool.enabled}
                        disabled={savingKey === tool.key}
                        onChange={(event) =>
                          void handleToolToggle(tool.key, event.target.checked)
                        }
                      />
                    </article>
                  ))}
                </div>
              </section>
            );
          })
        : null}
    </SettingsPageShell>
  );
}
