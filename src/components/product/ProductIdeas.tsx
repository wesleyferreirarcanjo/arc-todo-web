import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from 'arc-frontend/react';
import { useChat } from '../../context/ChatContext';
import { apiRequest } from '../../lib/api/client';
import { getStoredUser } from '../../lib/auth/tokenStorage';
import { projectTasksHref } from '../../lib/board/boardShellPath';

type Destination = 'discussion' | 'task' | 'prototype';
type Links = Partial<Record<Destination, string>>;
type Idea = { id: string; links: Links; draft: {
  note: string; role: string; journey: string; screen: string; step: number; revision: number;
  edition: number; chapter: string; feature?: string; rule?: string; element?: string;
  reference?: string; result?: string; scenario?: string; friction?: string;
} };
const choices = ['discussion', 'task', 'prototype'] as const;

export function ProductIdeas({ org, project, map, user }: {
  org: string; project: string; map: string; user: string;
}) {
  const [ideas, setIdeas] = useState<Idea[]>();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [request, setRequest] = useState(0);
  const [selected, setSelected] = useState<string>();
  const [choice, setChoice] = useState<Destination>();
  const chat = useChat();
  const path = '/projects/' + project + '/product-ideas/' + map;
  const base = '/organizations/' + org + '/projects/' + project;
  const idea = ideas?.find(item => item.id === selected);
  const draft = idea?.draft;
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    apiRequest<Idea[]>(path, { cache: 'no-store' }).then(rows => {
      if (active && getStoredUser()?.id === user) setIdeas(rows);
    }).catch(() => {
      if (active) {
        setIdeas(undefined);
        setError('Could not load your ideas. Check your access and refresh.');
      }
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [path, user, request]);

  async function confirm() {
    if (!idea || !choice || loading || getStoredUser()?.id !== user) return;
    setLoading(true);
    setError('');
    try {
      const links = await apiRequest<Links>(path + '/' + idea.id + '/promote',
        { method: 'POST', body: { destination: choice, confirmed: true } });
      setIdeas(rows => rows?.map(row => row.id === idea.id ? { ...row, links } : row));
      setChoice(undefined);
    } catch {
      setError('Could not confirm the handoff. Check your access and try again.');
    } finally { setLoading(false); }
  }

  async function discuss(id: string) {
    try {
      await chat.refreshConversations();
      await chat.selectConversation(id);
      chat.setChatOpen(true);
    } catch { setError('Could not open the discussion. Refresh and try again.'); }
  }

  if (getStoredUser()?.id !== user) return null;
  return <section className="product-view" aria-label="Private ideas" aria-busy={loading}>
    <div className="product-toolbar">
      <h2>Private ideas</h2>
      <Button size="sm" disabled={loading} onClick={() => { setChoice(undefined); setRequest(request + 1); }}>Refresh</Button>
    </div>
    {loading && <p role="status">Working…</p>}
    {error && <p role="alert">{error}</p>}
    {ideas?.length === 0 && <p>Save an idea from the side panel during a product tour.</p>}
    {idea && draft ? <div className="product-view" key={idea.id}>
      <Button variant="link" disabled={loading} onClick={() => { setSelected(undefined); setChoice(undefined); setError(''); }}>All ideas</Button>
      <h3>Suggestion</h3>
      <p style={{ overflowWrap: 'anywhere' }}>{draft.note}</p>
      <p>{draft.journey} · {draft.role} · Step {draft.step + 1} · {draft.screen} {draft.scenario}</p>
      <div className="product-toolbar">
        <span>Map v{draft.revision} · Manual v{draft.edition}</span>
        <Link className="text-link" to={base + '/documentation/' + map + '?chapter=' + draft.chapter}>Manual</Link>
        {draft.feature && <Link className="text-link" to={'?id=' + encodeURIComponent(draft.feature)}>Feature and rules</Link>}
        {draft.rule && <Link className="text-link" to={'?id=' + encodeURIComponent(draft.rule)}>{draft.rule}</Link>}
      </div>
      {draft.element && <p>Element · {draft.element}</p>}
      {draft.friction && <p>Observed friction · {draft.friction}</p>}
      {draft.result && <p>Example result · {draft.result} ({draft.reference})</p>}
      <div className="product-toolbar" aria-live="polite">
        {choice ? <>
          <p>{choice === 'discussion' ? 'Use this note to start a private conversation?' :
            'Share the suggestion and idea ID with the project in a new ' + choice + '?'}</p>
          <Button disabled={loading} onClick={() => setChoice(undefined)}>Cancel</Button>
          <Button disabled={loading} onClick={() => void confirm()}>Create {choice}</Button>
        </> : choices.map(destination => {
          const id = idea.links[destination];
          if (!id) return <Button key={destination} disabled={loading} onClick={() => setChoice(destination)}>
            {destination === 'discussion' ? 'Discuss' : 'New ' + destination}</Button>;
          if (destination === 'discussion') return <Button key={destination} onClick={() => void discuss(id)}>Open discussion</Button>;
          return <Link key={destination} className="text-link" to={destination === 'task'
            ? projectTasksHref(org, project) + '&task=' + id : base + '/design?page=' + id}>Open {destination}</Link>;
        })}
      </div>
    </div> : ideas?.map(item => <div key={item.id} className="product-toolbar">
      <Button variant="link" onClick={() => setSelected(item.id)}>{item.draft.note.slice(0, 65)}</Button>
      <span>{item.draft.journey} · {item.draft.role}</span>
    </div>)}
  </section>;
}
