import { useEffect, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { Badge, Button, Notice } from 'arc-frontend/react';
import { listEntries, type LibraryEntry, type LibraryScope } from '../../lib/api/skillLibrary';
import { DirectoryRow } from './DirectoryRow';
import { CardTags } from './CardTags';
import { userMessage, WEB_ERROR } from '../../lib/errors/messages';

const pageSize = 120;

export function McpDirectory({ scope, projectId }: LibraryScope) {
  const [params, setParams] = useSearchParams();
  const { search } = useLocation();
  const server = params.get('server') || '';
  const [rows, setRows] = useState<LibraryEntry[]>();
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      setError('');
      const entries: LibraryEntry[] = [];
      let cursor: string | undefined;
      do {
        const result = await listEntries({ scope, projectId, kind: server ? 'tool' : 'server',
          source: server || undefined, cursor }, signal);
        if (signal.aborted) return;
        entries.push(...result.items);
        cursor = result.nextCursor ?? undefined;
      } while (cursor);
      if (!server) {
        const tools = await listEntries({ scope, projectId, kind: 'tool' }, signal);
        if (signal.aborted) return;
        setCounts(tools.facets.sources);
      }
      setRows(entries);
    }
    load().catch(err => {
      if (!signal.aborted) setError(userMessage(err, WEB_ERROR.LOAD, { thing: 'the directory' }));
    });
    return () => controller.abort();
  }, [scope, projectId, server, retry]);

  function destination(tab: string, name?: string, part?: number) {
    const next = new URLSearchParams({ scope, tab });
    if (projectId && scope === 'project') next.set('projectId', projectId);
    if (name) next.set('server', name);
    if (part) next.set('part', String(part));
    return next;
  }

  const pages = Math.ceil((rows?.length ?? 0) / pageSize);
  const part = Math.max(1, Math.min(pages, Math.trunc(Number(params.get('part'))) || 1));
  const slice = rows?.slice((part - 1) * pageSize, part * pageSize) ?? [];
  const mid = Math.ceil(slice.length / 2);
  const back = () => setParams(destination(server ? 'directory' : 'servers'));
  const next = () => setParams(destination('directory', server, part + 1));
  const servers = new Map(rows?.map(row => [row.name, row]));
  const names = [...new Set([...servers.keys(), ...Object.keys(counts)])].sort();
  const total = Object.values(counts).reduce((sum, n) => sum + n, 0);
  const heading = server ? server + ' · ' + slice.length + (slice.length === 1 ? ' tool' : ' tools') + (pages > 1 ? ' · ' + part + ' of ' + pages : '')
    : names.length + ' servers · ' + total + ' tools';

  return <div className={'skill-view ' + (server ? 'skill-tools' : 'skill-directory')}>
    <header className="page-header">
      <h1>{server ? 'Tool directory' : 'MCP directory'}</h1>
      <p className="page-subtitle">{rows && heading}</p>
    </header>
    <div className="skill-actions">
      <Button onClick={back}>‹ {server ? 'MCP directory' : 'MCP servers'}</Button>
      {part < pages && server ? <Button onClick={next}>Next tools ›</Button> :
        <Button onClick={() => setParams(destination(server ? 'tools' : 'agents'))}>
          {server ? 'Tool examples' : 'Agent access'}
        </Button>}
    </div>
    {error ? <Notice tone="danger" title={error}><Button onClick={() => setRetry(n => n + 1)}>Try again</Button></Notice>
      : !rows ? <p role="status">Loading directory...</p>
      : server ? <>
        {slice.length ? <div className="skill-groups">
          {[slice.slice(0, mid), slice.slice(mid)].map((group, index) => group.length > 0 &&
            <section key={index} className="skill-panel skill-group">
              <Badge tone="success">{scope === 'mine' ? 'Codex' : 'Project'}</Badge>
              <h2>Tools · {group.length}</h2>
              <p>Select a tool for its argument names</p>
              <ul>{group.map(tool => <DirectoryRow key={tool.id} entry={tool} />)}</ul>
            </section>)}
        </div> : <p role="status">No tools available for this server.</p>}
        {pages > 1 && <Button onClick={part < pages ? next : back}>{part < pages ? 'Next tools ›' : '‹ MCP directory'}</Button>}
      </> : names.length ? <ul className="diagrams-grid library-grid">
        {names.map(name => {
          const row = servers.get(name);
          const count = typeof counts[name] === 'number' ? counts[name] : 0;
          const target = count ? '/skill-library?' + destination('directory', name)
            : row && '/skill-library/' + encodeURIComponent(row.id) + search;
          return <li key={name} className="diagram-card entity-card">
            <div className="diagram-card-body">
              <h2 className="diagram-card-title">{target ? <Link to={target}>{name}</Link> : name}</h2>
              <p className="diagram-card-meta" title={row?.repository}>{row?.summary || row?.repository || name}</p>
              {row && <CardTags tags={row.tags} onSelect={tag => {
                const next = destination('servers');
                next.set('tags', tag);
                setParams(next);
              }} />}
              <span className="hub-card-open">{count ? 'View ' + count + ' tools  ›' : 'Unavailable · No tool list'}</span>
            </div>
          </li>;
        })}
      </ul> : <p role="status">No servers available.</p>}
  </div>;
}
