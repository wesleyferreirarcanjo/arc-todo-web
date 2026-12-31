import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Badge, Button, Notice } from 'arc-frontend/react';
import { listEntries, type LibraryAgent, type LibraryEntry, type LibraryMode, type LibraryScope } from '../../lib/api/skillLibrary';
import { DirectoryRow } from './DirectoryRow';
import { userMessage, WEB_ERROR } from '../../lib/errors/messages';
import '../../styles/skill-details.css';

export const agents = { codex: 'Codex', antigravity: 'Antigravity', claude: 'Claude Code' };
const keys = Object.keys(agents) as LibraryAgent[];
export const labels = {
  auto: 'Auto', manual: 'Manual', 'agent-only': 'Agent only', off: 'Off', missing: 'Missing',
  unverified: 'Unverified', varies: 'Varies',
};
type Mode = LibraryMode | 'varies';

export function mode(entry: LibraryEntry, agent?: LibraryAgent): Mode {
  const values = keys.map(key => entry.agentModes?.[key] ?? 'unverified');
  if (agent) return entry.agentModes?.[agent] ?? 'unverified';
  if (new Set(values).size === 1) return values[0];
  const known = new Set(values.filter(v => v !== 'missing' && v !== 'unverified'));
  if (known.size <= 1) return values.includes('unverified') ? 'unverified' : 'missing';
  return 'varies';
}

function Status({ value }: { value: Mode }) {
  return <Badge tone={value === 'auto' ? 'success' : value === 'manual' || value === 'varies' ? 'warning' : 'neutral'}>
    {labels[value]}
  </Badge>;
}

export function Invocation({ entry }: { entry: LibraryEntry }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const compare = new URLSearchParams(params);
  compare.set('tab', 'agents');
  return <section className="skill-panel skill-row skill-invocation">
    <div>
      <div className="skill-inline"><h2>How it starts</h2><Status value={mode(entry)} /></div>
      <dl className="skill-policies">
        {(['codex', 'claude', 'antigravity'] as const).map(key => {
          const state = mode(entry, key);
          const trigger = (state === 'manual' || state === 'auto') ? (key === 'codex' ? '$' : '/') + entry.name : undefined;
          return <div key={key} title={trigger}>
            <dt>{agents[key]}</dt>
            <dd>{labels[state]}</dd>
          </div>;
        })}
      </dl>
      <p>Select Compare agents for all skill settings.</p>
    </div>
    <Button onClick={() => navigate('/skill-library?' + compare)}>Compare agents</Button>
  </section>;
}

export function AgentAccess({ scope, projectId, backTo }: LibraryScope & { backTo: string }) {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const agent = keys.find(key => key === params.get('agent'));
  const [entries, setEntries] = useState<LibraryEntry[]>();
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const mine = scope === 'mine';
  const query = params.get('q') || undefined;
  const tags = params.get('tags');
  const source = params.get('source') || undefined;

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setEntries(undefined);
    setError('');
    async function load() {
      const all: LibraryEntry[] = [];
      let cursor: string | undefined;
      do {
        // The API agent filter matches active skills only. Comparison also needs disabled and missing skills.
        const data = await listEntries({ scope, projectId, kind: 'skill', q: query, source,
          tags: tags?.split(','), cursor }, signal);
        if (signal.aborted) return;
        all.push(...data.items);
        cursor = data.nextCursor ?? undefined;
      } while (cursor);
      setEntries(all);
    }
    load().catch(err => {
      if (!signal.aborted) setError(userMessage(err, WEB_ERROR.LOAD, { thing: 'agent settings' }));
    });
    return () => controller.abort();
  }, [scope, projectId, retry, query, tags, source]);

  function choose(key?: LibraryAgent) {
    const next = new URLSearchParams(params);
    if (key) next.set('agent', key);
    else next.delete('agent');
    setParams(next);
  }
  const servers = new URLSearchParams(params);
  servers.set('tab', 'directory');
  servers.delete('agent');

  const visible = entries?.filter(entry => !mine || (agent
    ? entry.provider === 'Mine' || mode(entry, agent) !== 'missing'
    : entry.provider === 'Mine')) ?? [];
  const primary = visible.filter(entry => mode(entry, agent) === 'auto');
  const secondary = visible.filter(entry => agent ? mode(entry, agent) === 'manual' : mode(entry) === 'varies');
  const other = visible.filter(entry => !['auto', agent ? 'manual' : 'varies'].includes(mode(entry, agent)));
  const name = agent === 'claude' ? 'Claude' : agent && agents[agent];
  const description = {
    codex: 'Codex uses its own automatic selection setting. Type $ and the skill name to start it yourself. Cached plugins are listed separately.',
    claude: 'Installed skill settings determine eligibility. Claude sign-in is needed to confirm selection in chat. Bundled skills use the ACP snapshot.',
    antigravity: 'These skills come from Antigravity and the shared skills folder. Type / and the skill name to start one yourself. Built-ins use the ACP snapshot.',
  };

  function group(rows: LibraryEntry[], status: 'auto' | 'manual' | 'varies' | 'other') {
    if (!rows.length) return null;
    const title = !mine ? 'Shared skills' : status === 'other' ? 'Other skills'
      : agent ? 'Skills' : status === 'auto' ? 'All three agents' : 'By agent';
    const notes = { auto: 'Eligible on a matching request', manual: 'Start by name',
      varies: 'Select a skill for the three settings', other: 'Select a skill for its source and status' };
    return <section className="skill-panel skill-group">
      {mine && (status === 'other' ? <Badge>Check status</Badge> : <Status value={status} />)}
      <h2>{title} · {rows.length}</h2>
      {mine && <p>{notes[status]}</p>}
      <ul>{rows.map(entry => <DirectoryRow key={entry.id} entry={entry} status={mine ?
        (agent ? labels[mode(entry, agent)] : keys.map(key => agents[key] + ' · ' + labels[mode(entry, key)]).join(' / '))
        : undefined} />)}</ul>
    </section>;
  }

  return <div className="skill-view skill-agents">
    <header className="page-header">
      <h1>Agent access</h1>
      <p className="page-subtitle">{mine ? entries && (agent ? name + ' · ' + (primary.length + secondary.length) + ' classified'
          : visible.length + ' personal skills · 3 agents') : 'Project skills'}</p>
    </header>
    <div className="skill-actions">
      <Button onClick={() => navigate(backTo)}>‹ Skills</Button>
      {mine && <div className="skill-agent-filter" role="group" aria-label="Filter by agent">
        <Button pressed={!agent} onClick={() => choose()}>Mine</Button>
        {keys.map(key => <Button key={key} pressed={agent === key} onClick={() => choose(key)}>
          {key === 'claude' ? 'Claude' : agents[key]}
        </Button>)}
      </div>}
    </div>
    <section className="skill-panel skill-row skill-explain">
      <div>
        <h2>{agent && mine ? name + ' · ' + primary.length + ' auto, ' + secondary.length + ' manual' : 'How skills start'}</h2>
        <p>{mine ? agent ? description[agent] : 'Select a skill to compare all three agents. Auto means the agent can choose it for a matching request. Actions still need permission.'
          : 'Installation settings are private. Open a shared skill to read its instructions.'}</p>
      </div>
      {agent && mine ? <Button onClick={() => choose()}>Compare my skills</Button>
        : <Button onClick={() => navigate('/skill-library?' + servers)}>Browse MCP servers</Button>}
    </section>
    {error ? <Notice tone="danger" title={error}><Button onClick={() => setRetry(retry + 1)}>Try again</Button></Notice>
      : !entries ? <p role="status">Loading skills...</p>
      : !visible.length && <p role="status">No matching skills. Return to Skills to change the filters.</p>}
    <div className="skill-groups">
      {group(primary, 'auto')}
      {(secondary.length > 0 || other.length > 0) && <div className="skill-stack">
        {group(secondary, agent ? 'manual' : 'varies')}
        {group(other, 'other')}
      </div>}
    </div>
  </div>;
}
