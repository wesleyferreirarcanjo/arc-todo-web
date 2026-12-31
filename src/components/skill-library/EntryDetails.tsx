import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Badge, Button, Checkbox, Field, Notice, Select, Textarea } from 'arc-frontend/react';
import { getEntry, type LibraryAgent, type LibraryDetail, type LibraryScope } from '../../lib/api/skillLibrary';
import { userMessage, WEB_ERROR } from '../../lib/errors/messages';
import { MarkdownContent } from '../MarkdownContent';
import { agents, Invocation } from './AgentAccess';
import { EntryComments } from './EntryComments';

type Props = LibraryScope & { entryId: string; backTo: string };
type View = 'overview' | 'reader' | 'copy' | 'comment';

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
  const composing = view === 'comment' || view === 'copy';
  const skill = entry.kind === 'skill';
  const kind = skill ? 'Skill' : entry.kind === 'server' ? 'MCP server' : 'Tool';
  const file = skill ? 'SKILL.md' : 'instructions';
  const preview = entry.instructions?.replace(/^# [^\n]+\n+/, '').split(/\n\n#/)[0];
  const mine = entry.scope === 'mine';
  const provider = !mine && entry.provider === 'Mine' ? entry.publisherName : entry.provider;
  const title = { overview: entry.name, reader: skill ? file : 'Instructions', copy: 'Copy for AI', comment: 'Comment' };
  const overview = () => setView('overview');
  const show = (target: View, trigger: string) => {
    if (view === 'overview') origin.current = trigger;
    setView(target);
  };

  useLayoutEffect(() => {
    const target = view === 'overview' && origin.current ? document.getElementById(origin.current) : null;
    if (view !== 'comment') (target ?? heading.current)?.focus();
  }, [view]);

  const read = entry.instructions && <Button id="skill-read" onClick={() => show('reader', 'skill-read')}>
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
      {view === 'overview' ? <Button onClick={() => navigate(backTo)}>‹ Back to results</Button>
        : <Button onClick={overview}>‹ Overview</Button>}
      {!composing && <>
        <Button id="skill-comment-open" onClick={() => show('comment', 'skill-comment-open')}>Comment</Button>
        <Button id="skill-copy" variant="primary" onClick={() => show('copy', 'skill-copy')}>Copy for AI</Button>
      </>}
    </div>
    <div className={'skill-layout is-' + view}>
      {view === 'overview' && <>
        <section className="skill-panel skill-overview">
          <h2>What it does</h2>
          <p>{entry.summary || 'No summary was published.'}</p>
          <h2>Inside {file}</h2>
          <p>{preview ? preview.slice(0, 180) + (preview.length > 180 ? '…' : '')
            : 'The publisher did not include instructions.'}</p>
          {read}
          {entry.usage && <div className="skill-example">
            <h3>{skill ? 'Example prompt · Codex' : 'Example'}</h3>
            <p>{entry.usage}</p>
          </div>}
        </section>
        <aside className="skill-aside">
          <section className="skill-panel skill-source">
            <h2>Source</h2>
            <div className="skill-inline"><Badge tone={mine && provider === 'Mine' ? 'success' : 'info'}>{provider}</Badge>
              {entry.tags.map(t => <Badge key={t}>{t}</Badge>)}</div>
            {entry.repository && <><h3>Repository</h3><p>{entry.repository}</p></>}
            {mine && entry.filePath && <><h3>File</h3><p>{entry.filePath}</p></>}
          </section>
          {!!entry.links.length && <section className="skill-panel skill-related">
            <h2>{skill ? 'MCP server and tool' : 'Related entries'}</h2>
            {entry.links.map(item => <Link className="arc-btn" key={item.id} to={'/skill-library/' + encodeURIComponent(item.id) + search}>
              {item.name}<span aria-hidden="true"> ›</span>
            </Link>)}
          </section>}
        </aside>
        {mine && skill && <Invocation entry={entry} />}
      </>}
      {view === 'reader' && <section className="skill-panel skill-reader">
        {entry.repository && <p>{entry.repository}</p>}
        {mine && entry.filePath && <p>{entry.filePath}</p>}
        {entry.excerpt && <div className="skill-inline"><Badge>Excerpt</Badge>Only this section was published.</div>}
        <MarkdownContent content={entry.instructions ?? ''} variant="full" textOnly />
        <Button onClick={overview}>Back to {entry.kind}</Button>
      </section>}
      {view === 'copy' && <CopyPrompt entry={entry} cancel={overview} provider={provider} />}
      {(view === 'overview' || view === 'comment') && <EntryComments entry={entry} composing={view === 'comment'}
        open={() => show('comment', 'skill-comment-open')} close={overview} />}
      {composing && <aside className="skill-panel skill-context">
        <p>{kind}</p><h2>{entry.name}</h2><p>{entry.summary}</p>{read}
      </aside>}
    </div>
  </div>;
}

function CopyPrompt({ entry, cancel, provider }: { entry: LibraryDetail; cancel: () => void; provider: string }) {
  const [agent, setAgent] = useState<LibraryAgent>('codex');
  const [request, setRequest] = useState('');
  const [source, setSource] = useState(false);
  const [state, setState] = useState<'idle' | 'copying' | 'copied' | 'denied'>('idle');
  const preview = useRef<HTMLTextAreaElement>(null);
  const attribution = [provider, entry.repository, entry.scope === 'mine' && entry.filePath].filter(Boolean).join(' · ');
  const example = agent === 'codex' && entry.kind === 'skill' ? entry.usage : undefined;
  const prompt = [agents[agent] + ' · ' + entry.kind + ' · ' + entry.name, request.trim() || example || entry.summary,
    source && 'Source · ' + attribution].filter(Boolean).join('\n\n');
  const busy = state === 'copying';
  async function copy() {
    setState('copying');
    try {
      await navigator.clipboard.writeText(prompt);
      setState('copied');
    } catch {
      setState('denied');
      preview.current?.focus();
      preview.current?.select();
    }
  }
  return <section className="skill-panel skill-compose skill-copy">
    <h2>Prompt for AI</h2>
    <div className="skill-request">
      <Select label="Agent" value={agent} disabled={busy}
        options={Object.entries(agents).map(([value, label]) => ({ value, label }))}
        onSelect={value => { setAgent(value as LibraryAgent); setState('idle'); }} />
      <Field label="Your request" value={request} readOnly={busy}
        onChange={event => { setRequest(event.target.value); setState('idle'); }} />
    </div>
    <Textarea ref={preview} aria-label="Prompt preview" readOnly value={prompt} rows={5} />
    <Checkbox label="Include source" checked={source} disabled={busy}
      onChange={event => { setSource(event.target.checked); setState('idle'); }} />
    <div role="status">{state === 'copied' ? 'Copied' :
      state === 'denied' && 'Clipboard access failed. Copy the selected text manually.'}</div>
    <footer><Button onClick={cancel}>Cancel</Button>
      <Button variant="primary" busy={busy} onClick={copy}>Copy prompt</Button></footer>
  </section>;
}
