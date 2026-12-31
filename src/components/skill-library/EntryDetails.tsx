import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Badge, Button, Checkbox, Field, Notice, Select, Textarea } from 'arc-frontend/react';
import { getEntry, type LibraryAgent, type LibraryDetail, type LibraryScope } from '../../lib/api/skillLibrary';
import { userMessage, WEB_ERROR } from '../../lib/errors/messages';
import { agents, Invocation } from './AgentAccess';
import { EntryComments } from './EntryComments';

type Props = LibraryScope & { entryId: string; backTo: string };
type View = 'overview' | 'reader' | 'copy' | 'comment' | 'copied' | 'posted';

export function EntryDetails(props: Props) {
  return <Detail key={JSON.stringify([props.scope, props.projectId, props.entryId])} {...props} />;
}

function Detail({ entryId, scope, projectId, backTo }: Props) {
  const navigate = useNavigate();
  const [entry, setEntry] = useState<LibraryDetail>();
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setError('');
    getEntry(entryId, { scope, projectId }, controller.signal).then(result => {
      if (controller.signal.aborted) return;
      if (result.id !== entryId || result.scope !== scope ||
          (scope === 'project' && result.projectId !== projectId)) {
        setError('This entry is unavailable here. Return to your results.');
        return;
      }
      setEntry(result);
    }).catch(err => {
      if (!controller.signal.aborted) setError(userMessage(err, WEB_ERROR.LOAD, { thing: 'this entry' }));
    });
    return () => controller.abort();
  }, [entryId, scope, projectId, retry]);

  if (!entry) return <div className="skill-view">
    <Button onClick={() => navigate(backTo)}>‹ Back to results</Button>
    {error ? <Notice tone="danger" title={error}><Button onClick={() => setRetry(retry + 1)}>Try again</Button></Notice>
      : <p role="status">Loading entry...</p>}
  </div>;
  return <Content entry={entry} backTo={backTo} />;
}

function Content({ entry, backTo }: { entry: LibraryDetail; backTo: string }) {
  const { search } = useLocation();
  const navigate = useNavigate();
  const [view, setView] = useState<View>('overview');
  const heading = useRef<HTMLHeadingElement>(null);
  const origin = useRef('');
  const composing = view !== 'overview' && view !== 'reader';
  const skill = entry.kind === 'skill';
  const kind = skill ? 'Skill' : entry.kind === 'server' ? 'MCP server' : 'Tool';
  const file = 'SKILL.md';
  const preview = entry.instructions?.replace(/^# [^\n]+\n+/, '').split(/\n\n#/)[0];
  const mine = entry.scope === 'mine';
  const provider = !mine && entry.provider === 'Mine' ? entry.publisherName : entry.provider;
  const title = { overview: entry.name, reader: skill ? file : 'Instructions', copy: 'Copy for AI', comment: 'Comment', copied: 'Copied', posted: 'Discussion' };
  const section = new URLSearchParams(search).get('tab');
  const backLabel = section === 'directory' ? 'Directory' : section === 'agents' ? 'Agent access'
    : section === 'tools' ? 'Tools' : section === 'servers' ? 'MCP servers' : 'Skills';
  const server = entry.kind === 'server';
  const secondary = skill ? entry.instructions ? 'Inside SKILL.md' : 'How to use it' : server ? 'Connection' : 'Arguments';
  const originName = server ? entry.repository?.split('/')[0] || provider : provider;
  const related = entry.links.every(link => link.kind === 'skill') ? 'Related skills'
    : skill ? 'MCP server and tool' : server ? 'Tool and skill' : 'MCP server and skill';
  const toolList = new URLSearchParams(search);
  toolList.set('tab', 'directory');
  toolList.set('server', entry.name);
  toolList.delete('part');
  const overview = () => setView('overview');
  const show = (target: View, trigger: string) => {
    if (view === 'overview') origin.current = trigger;
    setView(target);
  };

  useLayoutEffect(() => {
    const target = view === 'overview' && origin.current ? document.getElementById(origin.current) : null;
    if (view !== 'comment') (target ?? heading.current)?.focus();
  }, [view]);

  const read = skill && entry.instructions && <Button id="skill-read" onClick={() => show('reader', 'skill-read')}>
    View {file}
  </Button>;

  return <div className="skill-view" onKeyDown={event => {
    if (event.key === 'Escape' && !event.defaultPrevented && view !== 'overview') overview();
  }}>
    <header className="page-header">
      <h1 ref={heading} tabIndex={-1}>{title[view]}</h1>
      <p className="page-subtitle">{view === 'overview' ?
        [kind + 's', entry.tags[0]].filter(Boolean).join(' / ') : entry.name}</p>
    </header>
    <div className="skill-actions">
      {view === 'overview' ? <Button onClick={() => navigate(backTo)}>‹ {backLabel}</Button>
        : <Button onClick={overview}>‹ Overview</Button>}
      {!composing && <>
        <Button id="skill-comment-open" onClick={() => show('comment', 'skill-comment-open')}>Comment</Button>
        <Button id="skill-copy" variant="primary" onClick={() => show('copy', 'skill-copy')}>Copy for AI</Button>
      </>}
    </div>
    <div className={'skill-layout is-' + view}>
      {view === 'overview' && <>
        <section className="skill-panel skill-overview">
          <h2>{skill ? 'What it does' : server ? 'What this server does' : 'What this tool does'}</h2>
          <p>{entry.summary || 'No summary was published.'}</p>
          <h2>{secondary}</h2>
          <p>{preview ? preview.slice(0, 180) + (preview.length > 180 ? '…' : '')
            : skill ? entry.usage || 'The publisher did not include instructions.'
              : server ? entry.repository || entry.name : entry.usage || 'No argument names were published.'}</p>
          {read}
          {entry.usage && <div className="skill-example">
            <h3>{skill ? 'Example prompt · Codex' : 'Example prompt'}</h3>
            <p>{entry.usage}</p>
          </div>}
        </section>
        <aside className="skill-aside">
          <section className="skill-panel skill-source">
            <h2>Source</h2>
            <div className="skill-inline"><Badge tone={mine && provider === 'Mine' ? 'success' : 'info'}
              style={{ minWidth: `min(100%, ${Math.max(78, 30 + 7 * originName.length) / 16}rem)` }}>{originName}</Badge>
              {entry.tags.map(t => <Badge key={t}>{t}</Badge>)}</div>
            <h3>{entry.repository ? 'Repository' : 'Provider'}</h3><p>{entry.repository || provider}</p>
            {!skill && <><h3>{server ? 'MCP server' : 'Server and tool'}</h3>
              <p>{server ? entry.name : provider + ' / ' + entry.name}</p></>}
            {mine && skill && entry.filePath && <><h3>File</h3><p>{entry.filePath}</p></>}
          </section>
          {!!entry.links.length && <section className="skill-panel skill-related">
            <h2>{related}</h2>
            {entry.links.slice(0, server ? 2 : undefined).map(item => <Link className="arc-btn" key={item.id} to={'/skill-library/' + encodeURIComponent(item.id) + search}>
              {item.name}<span aria-hidden="true"> ›</span>
            </Link>)}
            {server && entry.links.length > 2 && <Link className="arc-btn" to={'/skill-library?' + toolList}>All tools ›</Link>}
          </section>}
        </aside>
        {mine && skill && <Invocation entry={entry} />}
      </>}
      {view === 'reader' && <section className="skill-panel skill-reader">
        {entry.repository && <p>{entry.repository}</p>}
        {mine && entry.filePath && <p>{entry.filePath}</p>}
        {entry.excerpt && <div className="skill-inline"><Badge title="Only this section was published.">Excerpt</Badge></div>}
        <pre>{entry.instructions}</pre>
        <Button onClick={overview}>Back to {entry.kind}</Button>
      </section>}
      {(view === 'copy' || view === 'copied') && <CopyPrompt entry={entry} cancel={overview} provider={provider}
        copied={view === 'copied'} onCopied={() => setView('copied')} />}
      {(view === 'overview' || view === 'comment' || view === 'posted') && <EntryComments entry={entry} composing={view === 'comment'} posted={view === 'posted'} onPosted={() => setView('posted')}
        open={() => show('comment', 'skill-comment-open')} close={overview} />}
      {composing && <aside className="skill-panel skill-context">
        <p>{kind}</p><h2>{entry.name}</h2><p>{entry.summary}</p>{read}
      </aside>}
    </div>
  </div>;
}

function CopyPrompt({ entry, cancel, provider, copied, onCopied }: {
  entry: LibraryDetail; cancel: () => void; provider: string; copied: boolean; onCopied: () => void;
}) {
  const [agent, setAgent] = useState<LibraryAgent>('codex');
  const [request, setRequest] = useState('');
  const [source, setSource] = useState(false);
  const [state, setState] = useState<'idle' | 'copying' | 'denied'>('idle');
  const preview = useRef<HTMLTextAreaElement>(null);
  const attribution = ['Source · ' + (entry.repository || provider), entry.scope === 'mine' && entry.filePath].filter(Boolean).join('\n');
  const example = agent === 'codex' && !request.trim() ? entry.usage : undefined;
  const invocation = entry.kind === 'skill' ? (agent === 'codex' ? '$' : '/') + entry.name : entry.name;
  const text = example || `Use ${invocation} in ${agents[agent]}. ${request.trim() || entry.summary}`;
  const prompt = source ? text + '\n\n' + attribution : text;
  const busy = state === 'copying';
  useLayoutEffect(() => {
    if (state === 'denied') {
      preview.current?.focus();
      preview.current?.select();
    }
  }, [state]);

  async function copy() {
    setState('copying');
    try {
      await navigator.clipboard.writeText(prompt);
      onCopied();
    } catch {
      setState('denied');
    }
  }
  return <section className="skill-panel skill-compose skill-copy">
    <h2>{copied ? 'Prompt copied' : 'Prompt for AI'}</h2>
    {copied && <Badge tone="success" role="status">Copied</Badge>}
    {state === 'denied' ? <>
      <Textarea ref={preview} aria-label="Prompt preview" readOnly value={prompt} rows={5} />
      <p role="alert">Clipboard access failed. Copy the selected text manually.</p>
    </> : <p className="skill-prompt">{text}</p>}
    {!copied && <details>
      <summary>Customize prompt</summary>
      <div className="skill-request">
      <Select label="Agent" value={agent} disabled={busy}
        options={Object.entries(agents).map(([value, label]) => ({ value, label }))}
        onSelect={value => { setAgent(value as LibraryAgent); setState('idle'); }} />
      <Field label="Your request" value={request} readOnly={busy}
        onChange={event => { setRequest(event.target.value); setState('idle'); }} />
      </div>
    </details>}
    {(!copied || source) && <p className="skill-attribution">{attribution}</p>}
    {!copied && <Checkbox label="Include source" checked={source} disabled={busy}
      onChange={event => { setSource(event.target.checked); setState('idle'); }} />}
    <footer>{copied ? <Button variant="primary" onClick={cancel}>Back to {entry.kind}</Button> : <>
      <Button variant="quiet" onClick={cancel}>Cancel</Button>
      <Button variant="primary" busy={busy} onClick={copy}>Copy prompt</Button>
    </>}</footer>
  </section>;
}
