import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Button, ConfirmDialog, Dialog, Icon, Notice, Textarea } from 'arc-frontend/react';
import { DiscussionBar } from '../components/discussion/DiscussionBar';
import { Choice } from '../components/discussion/blocks/Choice';
import { Compare } from '../components/discussion/blocks/Compare';
import { Flow } from '../components/discussion/blocks/Flow';
import { Lanes } from '../components/discussion/blocks/Lanes';
import { Note } from '../components/discussion/blocks/Note';
import { Picture } from '../components/discussion/blocks/Picture';
import { Sketch } from '../components/discussion/blocks/Sketch';
import { Steps } from '../components/discussion/blocks/Steps';
import { Table } from '../components/discussion/blocks/Table';
import { Text } from '../components/discussion/blocks/Text';
import type { Active, AnswerProps } from '../components/discussion/blocks/types';
import { ApiError } from '../lib/api/client';
import { fetchDesign } from '../lib/api/design';
import {
  fetchDiscussion, fetchDiscussionById, saveDiscussionAnswers,
  type Answer, type AnswerInput, type AnswerPatch, type Discussion, type DiscussionBlock, type DiscussionPlace,
  type When,
} from '../lib/api/discussions';
import { fetchProject } from '../lib/api/projects';
import { getProjectColor } from '../lib/color/entityColor';
import { useDesignFonts } from '../lib/design/fonts';
import { designFamily } from '../lib/design/nodeDefaults';
import { userMessage, WEB_ERROR } from '../lib/errors/messages';
import type { DesignFont } from '../types/design';
import { GoalChip } from '../components/goals/GoalChip';

const SAVE_DELAY = 600;
// ponytail: another device's answer arrives by polling; a live stream would replace this.
const POLL = 5000;
const storageKey = (id: string) => `arc-todo-discussion:${id}`;

function readPending(id: string): AnswerPatch {
  try {
    return JSON.parse(localStorage.getItem(storageKey(id)) ?? '{}') as AnswerPatch;
  } catch {
    return {};
  }
}

function writePending(id: string, pending: AnswerPatch) {
  try {
    if (Object.keys(pending).length) localStorage.setItem(storageKey(id), JSON.stringify(pending));
    else localStorage.removeItem(storageKey(id));
  } catch {
    // Storage is blocked: unsent answers live only while the page is open.
  }
}

/** The saved answers with the unsent ones on top. */
function overlay(answers: Record<string, Answer>, pending: AnswerPatch): Record<string, Answer> {
  const merged = { ...answers };
  for (const [blockId, next] of Object.entries(pending)) {
    if (next) merged[blockId] = next;
    else delete merged[blockId];
  }
  return merged;
}

function useDiscussion(id: string, queryOrg: string | null, queryProject: string | null) {
  const [place, setPlace] = useState<DiscussionPlace | null>(null);
  const [server, setServer] = useState<Discussion | null>(null);
  const [pending, setPending] = useState<AnswerPatch>(() => readPending(id));
  const [error, setError] = useState<string | null>(null);
  const [unsent, setUnsent] = useState<'offline' | 'refused' | null>(null);
  const pendingRef = useRef(pending);
  const serverRef = useRef(server);
  const placeRef = useRef(place);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const sending = useRef<Promise<void>>(Promise.resolve());
  // A read that started before the latest save must not bring old answers back.
  const generation = useRef(0);

  const keep = useCallback((next: AnswerPatch) => {
    pendingRef.current = next;
    writePending(id, next);
    setPending(next);
  }, [id]);

  const show = useCallback((next: Discussion) => {
    serverRef.current = next;
    setServer(next);
  }, []);

  const reload = useCallback(async () => {
    const mine = ++generation.current;
    try {
      let at = placeRef.current;
      if (!at && queryOrg && queryProject) at = { orgId: queryOrg, projectId: queryProject };
      const next = at ? await fetchDiscussion(at, id) : await fetchDiscussionById(id);
      if (!placeRef.current) {
        at ??= { orgId: next.organization_id, projectId: next.project_id };
        placeRef.current = at;
        setPlace(at);
      }
      if (mine !== generation.current) return;
      show(next);
      // An unsent answer for a part the page no longer has would be refused with all the others.
      const ids = new Set(next.blocks.map((b) => b.id));
      const kept = Object.entries(pendingRef.current).filter(([blockId]) => ids.has(blockId));
      if (kept.length !== Object.keys(pendingRef.current).length) keep(Object.fromEntries(kept));
      setError(null);
    } catch (err) {
      if (!serverRef.current) setError(userMessage(err, WEB_ERROR.LOAD, { thing: 'this page' }));
    }
  }, [id, keep, queryOrg, queryProject, show]);

  const send = useCallback(async (keepalive = false) => {
    const at = placeRef.current;
    const snapshot = pendingRef.current;
    if (!at || !Object.keys(snapshot).length) return;
    try {
      await saveDiscussionAnswers(at, id, snapshot, keepalive);
    } catch (err) {
      // The answers stay and the next poll or `online` sends them again.
      setUnsent(err instanceof ApiError ? 'refused' : 'offline');
      return;
    }
    setUnsent(null);
    generation.current += 1;
    if (serverRef.current) show({ ...serverRef.current, answers: overlay(serverRef.current.answers, snapshot) });
    keep(Object.fromEntries(Object.entries(pendingRef.current).filter(([key, value]) => snapshot[key] !== value)));
    await reload();
  }, [id, keep, reload, show]);

  const flush = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = undefined;
    sending.current = sending.current.then(() => send());
    return sending.current;
  }, [send]);

  const answer = useCallback((blockId: string, next: AnswerInput | null) => {
    keep({ ...pendingRef.current, [blockId]: next && { value: next.value, comment: next.comment } });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), SAVE_DELAY);
  }, [flush, keep]);

  useEffect(() => {
    void reload().then(flush);
    const sync = () => {
      if (document.visibilityState === 'hidden' || timer.current) return;
      void (Object.keys(pendingRef.current).length && placeRef.current ? flush() : reload());
    };
    // The page is closing: send once more, past the life of the page.
    const close = () => void send(true);
    const poll = setInterval(sync, POLL);
    window.addEventListener('online', sync);
    window.addEventListener('pagehide', close);
    document.addEventListener('visibilitychange', sync);
    return () => {
      clearInterval(poll);
      clearTimeout(timer.current);
      timer.current = undefined;
      window.removeEventListener('online', sync);
      window.removeEventListener('pagehide', close);
      document.removeEventListener('visibilitychange', sync);
      close();
    };
  }, [flush, reload, send]);

  const discussion = server && { ...server, answers: overlay(server.answers, pending) };
  return { place, discussion, error, unsent, answer, flush, reload, latest: () => serverRef.current };
}

/** The project's color and, when its design has them, its fonts. Layout and controls stay Arc Todo's. */
function useProjectLook(place: DiscussionPlace | null) {
  const [color, setColor] = useState<string>();
  const [fonts, setFonts] = useState<DesignFont[]>([]);
  useEffect(() => {
    if (!place) return;
    fetchProject(place.orgId, place.projectId).then((p) => setColor(getProjectColor(p)), () => {});
    fetchDesign(place.orgId, place.projectId).then((d) => setFonts(d?.fonts ?? []), () => {});
  }, [place]);
  const ready = useDesignFonts(place?.orgId, place?.projectId, fonts);
  const style: Record<string, string> = {};
  if (color) {
    style['--accent'] = color;
    style['--gradient-accent'] = color;
  }
  // ponytail: a design does not say which family is for titles; the first is, the second is for text.
  const families = [...new Set(fonts.map((f) => f.family))];
  if (ready && families.length) {
    style['--font-display'] = `"${designFamily(families[0])}", Newsreader, Georgia, serif`;
    style['--font-body'] = `"${designFamily(families[1] ?? families[0])}", Figtree, system-ui, sans-serif`;
  }
  return { color, style: style as CSSProperties };
}

type Question = Extract<DiscussionBlock, { kind: 'choice' | 'compare' }>;
const isQuestion = (b: DiscussionBlock): b is Question => b.kind === 'choice' || b.kind === 'compare';

const isDrawing = (b: DiscussionBlock) => b.kind === 'flow' || b.kind === 'lanes';

/** Every `when` of a drawing, one entry for each part that has it. */
function conditions(block: DiscussionBlock): When[] {
  const parts: { when?: When }[] = block.kind === 'flow' ? [...block.nodes, ...block.edges]
    : block.kind === 'lanes' ? [...block.lanes, ...block.lanes.flatMap((l) => l.items), ...(block.summary ?? [])]
    : [];
  return parts.flatMap((p) => (p.when ? [p.when] : []));
}

/** What the drawings follow: the choice, or the recommendation while a question is open. */
function activeOptions(discussion: Discussion): Active {
  return Object.fromEntries(discussion.blocks.filter(isQuestion).map((q) => {
    const value = discussion.answers[q.id]?.value;
    return [q.id, typeof value === 'string' ? value : q.options.find((o) => o.recommended)?.id];
  }));
}

interface Group { kind: 'single' | 'cards' | 'split' | 'pane'; blocks: DiscussionBlock[] }

/** Questions sit two to a row; a drawing that follows only the question before it stands beside it. */
function groups(blocks: DiscussionBlock[]): Group[] {
  const out: Group[] = [];
  for (let i = 0; i < blocks.length; i += 1) {
    const block = blocks[i];
    if (!isQuestion(block)) {
      const before = out[out.length - 1];
      const followed = isDrawing(block) ? conditions(block).flatMap(Object.keys) : [];
      if (before?.kind === 'cards' && followed.length && followed.every((key) => before.blocks.some((b) => b.id === key))) {
        before.kind = 'pane';
        before.blocks.push(block);
      } else out.push({ kind: 'single', blocks: [block] });
      continue;
    }
    const next = blocks[i + 1];
    const keys = next && isDrawing(next) ? conditions(next).flatMap(Object.keys) : [];
    if (keys.length && keys.every((key) => key === block.id)) {
      out.push({ kind: 'split', blocks: [block, next] });
      i += 1;
      continue;
    }
    const last = out[out.length - 1];
    if (last?.kind === 'cards' && !block.title) last.blocks.push(block);
    else out.push({ kind: 'cards', blocks: [block] });
  }
  return out;
}

function Block({ block, discussion, place, ...answering }: {
  block: DiscussionBlock; discussion: Discussion; place: DiscussionPlace;
} & AnswerProps) {
  const title = block.title && <h2>{block.title}</h2>;
  switch (block.kind) {
    case 'text': return <>{title}<Text block={block} /></>;
    case 'steps': return <Steps block={block} {...answering} />;
    case 'choice': return <Choice block={block} {...answering} />;
    case 'compare': return <Compare block={block} {...answering} />;
    case 'flow':
    case 'lanes': {
      const active = activeOptions(discussion);
      const open = conditions(block).flatMap(Object.keys)
        .some((key) => discussion.answers[key]?.value === undefined && active[key]);
      return (
        <>
          {title}
          {block.kind === 'flow' ? <Flow block={block} active={active} /> : <Lanes block={block} active={active} />}
          {open && <p className="discussion-quiet">Showing the recommended choice</p>}
        </>
      );
    }
    case 'table': return <>{title}<Table block={block} /></>;
    case 'picture': return <>{title}<Picture block={block} place={place} taskIds={discussion.task_ids} /></>;
    case 'sketch': return <>{title}<Sketch block={block} /></>;
    case 'note': return <Note block={block} {...answering} />;
    default: {
      const unknown = block as { title?: string };
      return (
        <>
          <h2>{unknown.title ?? 'New part'}</h2>
          <p className="discussion-quiet">This part needs a newer version</p>
        </>
      );
    }
  }
}

export function DiscussionPage() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  return <DiscussionView key={id} id={id} org={params.get('org')} project={params.get('project')} />;
}

function DiscussionView({ id, org, project }: { id: string; org: string | null; project: string | null }) {
  const { place, discussion, error, unsent, answer, flush, reload, latest } = useDiscussion(id, org, project);
  const { color, style } = useProjectLook(place);
  /** Null while closed; `blocked` when the browser refused to copy. */
  const [preview, setPreview] = useState<{ blocked: boolean } | null>(null);
  const [copied, setCopied] = useState(false);
  const [filled, setFilled] = useState<{ id: string; value: string }[]>([]);
  const [clearing, setClearing] = useState(false);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const title = discussion?.title;

  useEffect(() => {
    document.title = `${title ?? 'Discussion'} · Arc Todo`;
    return () => { document.title = 'Arc Todo'; };
  }, [title]);

  useEffect(() => {
    if (!copied) return undefined;
    const done = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(done);
  }, [copied]);

  const text = discussion?.copy_text ?? '';
  useEffect(() => {
    if (preview?.blocked) textRef.current?.select();
  }, [preview, text]);

  if (!discussion || !place) {
    return (
      <main className="discussion discussion-wrap">
        {error ? (
          <Notice tone="danger" title={error} actions={<Button onClick={() => void reload()}>Try again</Button>} />
        ) : (
          <p className="status-message" aria-busy="true">Loading discussion...</p>
        )}
      </main>
    );
  }

  const readOnly = discussion.state === 'closed';
  const questions = discussion.blocks.filter(isQuestion);
  // A first paragraph without a title introduces the page, so it sits in the header.
  const first = discussion.blocks[0];
  const lead = first?.kind === 'text' && !first.title ? first : undefined;
  const body = lead ? discussion.blocks.slice(1) : discussion.blocks;
  const choiceOf = (blockId: string) => discussion.answers[blockId]?.value;
  const open = questions.filter((q) => !choiceOf(q.id) && q.options.some((o) => o.recommended));
  const undoable = filled.filter((f) => choiceOf(f.id) === f.value);

  function acceptAll() {
    const next = open.map((q) => ({ id: q.id, value: q.options.find((o) => o.recommended)!.id }));
    next.forEach((f) => answer(f.id, { value: f.value, comment: discussion!.answers[f.id]?.comment }));
    setFilled(next);
  }

  function undoAll() {
    undoable.forEach((f) => {
      const comment = discussion!.answers[f.id]?.comment;
      answer(f.id, comment ? { comment } : null);
    });
    setFilled([]);
  }

  async function copy() {
    await flush();
    try {
      await navigator.clipboard.writeText(latest()?.copy_text ?? '');
      setCopied(true);
    } catch {
      setPreview({ blocked: true });
    }
  }

  return (
    <div className="discussion" style={style}>
      <a className="discussion-skip" href="#discussion-main">Skip to the discussion</a>
      <header className="discussion-head arc-frame">
        <div className="discussion-wrap">
          <Link to="/board" className="discussion-brand"><Icon name="brand" />Arc Todo</Link>
          <div className="goal-chip-row">
            <p className="discussion-kicker">Discussion</p>
            <GoalChip orgId={place.orgId} projectId={place.projectId} kind="discussion" refId={id} />
          </div>
          <h1>{discussion.title}</h1>
          {lead && <Text block={lead} />}
        </div>
      </header>

      <main id="discussion-main" className="discussion-wrap">
        {readOnly && <Notice title="This discussion is closed. Answers cannot change." />}
        {unsent && (
          <Notice tone="attention" title={unsent === 'offline'
            ? 'You are offline. Your answers are kept on this device and sent later.'
            : 'Your latest answers were not saved. Arc Todo will try again.'} />
        )}
        {groups(body).map((group) => {
          const [head] = group.blocks;
          const heading = isQuestion(head) && head.title !== head.question ? head.title : undefined;
          return (
            <section key={head.id} className="discussion-block discussion-in" data-group={group.kind}>
              {heading && <h2>{heading}</h2>}
              <div className="discussion-row">
                {group.blocks.map((block) => (
                  <div key={block.id} className="discussion-part" data-kind={block.kind}>
                    <Block block={block} discussion={discussion} place={place} readOnly={readOnly}
                      answer={discussion.answers[block.id]} onAnswer={(next) => answer(block.id, next)} />
                  </div>
                ))}
              </div>
            </section>
          );
        })}
        {!readOnly && Object.keys(discussion.answers).length > 0 && (
          <Button variant="quiet" onClick={() => setClearing(true)}>Clear my answers</Button>
        )}
      </main>

      <DiscussionBar
        decided={questions.map((q) => !!choiceOf(q.id))}
        canAccept={open.length > 0}
        canUndo={undoable.length > 0}
        copied={copied}
        readOnly={readOnly}
        onAccept={acceptAll}
        onUndo={undoAll}
        onPreview={() => { setPreview({ blocked: false }); void flush(); }}
        onCopy={() => void copy()}
      />

      <Dialog
        open={!!preview}
        onClose={() => setPreview(null)}
        title="What will be copied"
        accentColor={color}
        footer={
          <>
            <Button onClick={() => setPreview(null)}>Close</Button>
            <Button variant="primary" onClick={() => void copy()}>{copied ? 'Copied' : 'Copy for the AI'}</Button>
          </>
        }
      >
        <Textarea ref={textRef} className="discussion-copy-text" readOnly rows={16} value={text} aria-label="What will be copied" />
        {preview?.blocked && <p role="status">Text selected. Press Ctrl+C to copy.</p>}
        {unsent && <p role="status">Your latest answers are not in this text yet.</p>}
      </Dialog>

      <ConfirmDialog
        open={clearing}
        title="Clear your answers?"
        description="Your choices, comments and order are removed from this page."
        confirmLabel="Clear my answers"
        danger
        onCancel={() => setClearing(false)}
        onConfirm={() => {
          Object.keys(discussion.answers).forEach((blockId) => answer(blockId, null));
          setFilled([]);
          setClearing(false);
        }}
      />
    </div>
  );
}
