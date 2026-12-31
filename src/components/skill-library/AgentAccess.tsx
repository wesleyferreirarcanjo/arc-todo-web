import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Badge, Button, Notice } from 'arc-frontend/react';
import { listEntries, type LibraryAgent, type LibraryEntry, type LibraryMode, type LibraryScope } from '../../lib/api/skillLibrary';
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
        {keys.map(key => {
          const state = mode(entry, key);
          return <div key={key}>
            <dt>{agents[key]}</dt>
            <dd><Status value={state} />
              {(state === 'manual' || state === 'auto') &&
                <code>{key === 'codex' ? '$' : '/'}{entry.name}</code>}
            </dd>
          </div>;
        })}
      </dl>
      <p>Auto lets an agent select a matching skill. It grants no permissions.</p>
    </div>
    <Button onClick={() => navigate('/skill-library?' + compare)}>Compare agents</Button>
  </section>;
}

export function AgentAccess({ scope, projectId, backTo }: LibraryScope & { backTo: string }) {
  const [params, setParams] = useSearchParams();
  const { search } = useLocation();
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
  servers.set('tab', 'servers');
  servers.delete('agent');

  return <div className="skill-view skill-agents">
    <header className="page-header">
      <h1>Agent access</h1>
      <p className="page-subtitle">{mine ? entries && entries.length + ' skills · 3 agents' : 'Project skills'}</p>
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
        <h2>How skills start</h2>
        <p>{mine ? 'Select a skill to compare all three agents. Auto allows selection for a matching request without granting permission to act.'
          : 'Installation settings are private. Open a shared skill to read its instructions.'}</p>
      </div>
      <Button onClick={() => navigate('/skill-library?' + servers)}>Browse MCP servers</Button>
    </section>
    {error ? <Notice tone="danger" title={error}><Button onClick={() => setRetry(retry + 1)}>Try again</Button></Notice>
      : !entries ? <p role="status">Loading skills...</p>
      : !entries.length && <p role="status">No matching skills. Return to Skills to change the filters.</p>}
    <div className="skill-groups">
      {(['auto', 'varies', 'manual', 'agent-only', 'off', 'missing', 'unverified'] as const).map(value => {
        const rows = entries?.filter(entry => mine ? mode(entry, agent) === value : value === 'unverified');
        if (!rows?.length) return null;
        return <section key={value} className="skill-panel skill-group">
          {mine && <Status value={value} />}
          <h2>{!mine ? 'Shared skills' : agent ? agents[agent] : value === 'varies' ? 'By agent' : 'All three agents'} · {rows.length}</h2>
          {mine && <p>{value === 'auto' ? 'Eligible on a matching request' : 'Select a skill for the three settings'}</p>}
          <ul>
            {rows.map(entry => <li key={entry.id}>
              <Link to={'/skill-library/' + encodeURIComponent(entry.id) + search}>{entry.name}</Link>
              {entry.provider !== 'Mine' && <span> · {entry.provider}</span>}
            </li>)}
          </ul>
        </section>;
      })}
    </div>
  </div>;
}
