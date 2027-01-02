import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { Button, ConfirmDialog, Dialog, Field, Icon, Notice, PageHeading, Textarea } from 'arc-frontend/react';
import { DiscussionBar } from '../components/discussion/DiscussionBar';
import { NotClear } from '../components/discussion/NotClear';
import { Amount } from '../components/discussion/blocks/Amount';
import { PageTurn } from '../components/discussion/PageTurn';
import { Choice } from '../components/discussion/blocks/Choice';
import { Flow } from '../components/discussion/blocks/Flow';
import { Lanes } from '../components/discussion/blocks/Lanes';
import { Note } from '../components/discussion/blocks/Note';
import { Picture } from '../components/discussion/blocks/Picture';
import { Several } from '../components/discussion/blocks/Several';
import { Sketch } from '../components/discussion/blocks/Sketch';
import { Steps } from '../components/discussion/blocks/Steps';
import { Table } from '../components/discussion/blocks/Table';
import { Text } from '../components/discussion/blocks/Text';
import type { AnswerProps } from '../components/discussion/blocks/types';
import { ApiError } from '../lib/api/client';
import { fetchDesign, fetchDesignLook, type DesignLook } from '../lib/api/design';
import {
  fetchDiscussion, fetchDiscussionById, PAGE_KEY, saveDiscussionAnswers,
  type Answer, type AnswerInput, type AnswerPatch, type Discussion, type DiscussionBlock, type DiscussionPlace,
  type When,
} from '../lib/api/discussions';
import { fetchProject } from '../lib/api/projects';
import { getProjectColor } from '../lib/color/entityColor';
import { useDesignFonts } from '../lib/design/fonts';
import { designFamily, fontStack } from '../lib/design/nodeDefaults';
import { pageLook } from '../lib/discussions/look';
import { acceptAll, activeOptions, fits, isQuestion, matches, visibleBlocks } from '../lib/discussions/visible';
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
  /** A next page was written while this one is open. */
  const [arrived, setArrived] = useState(false);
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
      if (serverRef.current && (next.pages?.length ?? 1) > (serverRef.current.pages?.length ?? 1)) setArrived(true);
      show(next);
      // An unsent answer for a part the page no longer has would be refused with all the others.
      const ids = new Set([PAGE_KEY, ...next.blocks.map((b) => b.id)]);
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
    keep({ ...pendingRef.current, [blockId]: next && { value: next.value, comment: next.comment, unclear: next.unclear } });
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
  return { place, discussion, error, arrived, unsent, answer, flush, reload, latest: () => serverRef.current };
}

const lookKey = (projectId: string) => `arc-todo-look:${projectId}`;

interface Look { name: string; color?: string; design: DesignLook | null }

/** The look read last time, so the page does not change colors while it opens. */
function keptLook(projectId?: string): Look | null {
  try {
    return projectId ? (JSON.parse(localStorage.getItem(lookKey(projectId)) ?? 'null') as Look | null) : null;
  } catch {
    return null;
  }
}

/** The page looks like the project it is about: colors, corners and fonts of its design. */
function useProjectLook(place: DiscussionPlace | null) {
  const [read, setRead] = useState<Look | null>(null);
  const [fonts, setFonts] = useState<DesignFont[]>([]);
  useEffect(() => {
    if (!place) return undefined;
    let stopped = false;
    const { orgId, projectId } = place;
    Promise.all([fetchProject(orgId, projectId), fetchDesignLook(orgId, projectId).catch(() => null)]).then(([project, design]) => {
      if (stopped) return;
      const next = { name: project.name, color: getProjectColor(project), design };
      setRead(next);
      try {
        localStorage.setItem(lookKey(projectId), JSON.stringify(next));
      } catch {
        // Storage is blocked: the look is read again next time.
      }
    }, () => {});
    fetchDesign(orgId, projectId).then((d) => { if (!stopped) setFonts(d?.fonts ?? []); }, () => {});
    return () => { stopped = true; };
  }, [place]);
  const ready = useDesignFonts(place?.orgId, place?.projectId, fonts);
  const look = read ?? keptLook(place?.projectId);
  const mine = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
  const { theme, tokens } = pageLook(look?.design ?? null, look?.color, mine);
  const style: Record<string, string> = { ...tokens };
  // ponytail: a design does not say which family is for titles; the first is, the second is for text.
  const families = [...new Set(fonts.map((f) => f.family))];
  const design = look?.design;
  if (design?.title_font && design.text_font) {
    style['--font-display'] = fontStack(design.title_font);
    style['--font-body'] = fontStack(design.text_font);
  } else if (ready && families.length) {
    style['--font-display'] = `"${designFamily(families[0])}", Newsreader, Georgia, serif`;
    style['--font-body'] = `"${designFamily(families[1] ?? families[0])}", Figtree, system-ui, sans-serif`;
  }
  return { name: look?.name, color: look?.color, theme, style: style as CSSProperties };
}

/** What a part is called where its "Not clear" button is read aloud. */
const nameOf = (b: DiscussionBlock) =>
  (isQuestion(b) && b.question) || b.title || (b.kind === 'text' ? b.text.slice(0, 60) : 'This part');

/** Every `when` of a drawing, one entry for each part that has it. */
function conditions(block: DiscussionBlock): When[] {
  const parts: { when?: When }[] = block.kind === 'flow' ? [...block.nodes, ...block.edges]
    : block.kind === 'lanes' ? [...block.lanes, ...block.lanes.flatMap((l) => l.items), ...(block.summary ?? [])]
    : [];
  return parts.flatMap((p) => (p.when ? [p.when] : []));
}

function Block({ block, visible, discussion, place, ...answering }: {
  block: DiscussionBlock; visible: DiscussionBlock[]; discussion: Discussion; place: DiscussionPlace;
} & AnswerProps) {
  const title = block.title && <h2>{block.title}</h2>;
  switch (block.kind) {
    case 'text': return <>{title}<Text block={block} /></>;
    case 'steps': return <Steps block={block} {...answering} />;
    case 'choice':
    case 'compare': {
      const heading = block.title !== block.question && block.question ? title : null;
      return <>{heading}<Choice block={block} place={place} {...answering} /></>;
    }
    case 'several':
    case 'amount': {
      const heading = block.title !== block.question && title;
      if (block.kind === 'several') return <>{heading}<Several block={block} place={place} {...answering} /></>;
      const ids = new Set(visible.map((b) => b.id));
      const results = block.results?.filter((r) => matches(r.when, ids, discussion.answers));
      return <>{heading}<Amount block={{ ...block, results }} {...answering} /></>;
    }
    case 'flow':
    case 'lanes': {
      const active = activeOptions(visible, discussion.answers);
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
  const { place, discussion, error, arrived, unsent, answer, flush, reload, latest } = useDiscussion(id, org, project);
  const asked = useMemo(() => (org && project ? { orgId: org, projectId: project } : null), [org, project]);
  const { name, color, theme, style } = useProjectLook(asked ?? place);
  /** Null while closed; `blocked` when the browser refused to copy. */
  const [preview, setPreview] = useState<{ blocked: boolean } | null>(null);
  const [copied, setCopied] = useState(false);
  const [filled, setFilled] = useState<ReturnType<typeof acceptAll>>([]);
  const [clearing, setClearing] = useState(false);
  const [improving, setImproving] = useState(false);
  /** What a screen reader hears when an answer brings questions. `at` makes the same words count again. */
  const [more, setMore] = useState({ text: '', at: 0 });
  const seen = useRef<{ all: string[]; shown: string[] }>(undefined);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const { state, search } = useLocation();
  const turned = !!(state as { turned?: boolean } | null)?.turned;
  const loaded = !!discussion;
  const title = discussion?.title;

  useEffect(() => {
    document.title = `${title ?? 'Discussion'} · Arc Todo`;
    return () => { document.title = 'Arc Todo'; };
  }, [title]);

  // Turning a page starts at its top, also for the keyboard and a screen reader.
  useEffect(() => {
    if (!turned || !loaded) return;
    window.scrollTo(0, 0);
    mainRef.current?.focus({ preventScroll: true });
  }, [turned, loaded]);

  useEffect(() => {
    if (!copied) return undefined;
    const done = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(done);
  }, [copied]);

  const text = discussion?.copy_text ?? '';
  useEffect(() => {
    if (preview?.blocked) textRef.current?.select();
  }, [preview, text]);

  const visible = discussion ? visibleBlocks(discussion.blocks, discussion.answers) : [];
  const questions = visible.filter(isQuestion);
  const shownKey = discussion ? questions.map((q) => q.id).join() : undefined;
  useEffect(() => {
    if (!discussion) return;
    const before = seen.current;
    const shown = questions.map((q) => q.id);
    seen.current = { all: discussion.blocks.map((b) => b.id), shown };
    if (!before) return;
    // A question a newer version adds did not appear because of an answer.
    const added = shown.filter((q) => before.all.includes(q) && !before.shown.includes(q)).length;
    if (added) setMore((m) => ({ text: `${added} more question${added > 1 ? 's' : ''}`, at: m.at + 1 }));
    else if (before.shown.some((q) => !shown.includes(q))) setMore((m) => ({ ...m, text: '' }));
    // Only a change of what is shown speaks, not each read of the page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shownKey]);

  if (!discussion || !place) {
    return (
      <div className="discussion" data-theme={theme} style={style}><main className="discussion-wrap">
        {error ? (
          <Notice tone="danger" title={error} actions={<Button onClick={() => void reload()}>Try again</Button>} />
        ) : (
          <p className="status-message" aria-busy="true">Loading discussion...</p>
        )}
      </main></div>
    );
  }

  const readOnly = discussion.state === 'closed';
  const newest = discussion.pages?.[discussion.pages.length - 1];
  // A first paragraph without a title introduces the page, so it sits under the page title.
  const first = visible[0];
  const lead = first?.kind === 'text' && !first.title ? first : undefined;
  const body = lead ? visible.slice(1) : visible;
  const choiceOf = (blockId: string) => discussion.answers[blockId]?.value;
  const acceptable = acceptAll(discussion.blocks, discussion.answers);
  // Also the ones hidden since. Lists compare by content.
  const undoable = filled.filter((f) => JSON.stringify(choiceOf(f.id)) === JSON.stringify(f.value));

  /** A choice, an order or a text of one part. What the person marked as not clear stays. */
  function edit(blockId: string, next: AnswerInput | null) {
    const { unclear, comment } = discussion!.answers[blockId] ?? {};
    answer(blockId, unclear ? { ...(next && { comment }), ...next, unclear } : next);
  }

  function mark(blockId: string, change: AnswerInput) {
    const { value, comment, unclear } = { ...discussion!.answers[blockId], ...change };
    const block = discussion!.blocks.find((b) => b.id === blockId)!;
    // Words about what was not clear go with the mark, except on a question, where they are its comment.
    const words = unclear || isQuestion(block) ? comment : undefined;
    const kept = value !== undefined && fits(block, value) ? value : undefined;
    answer(blockId, kept !== undefined || words || unclear ? { value: kept, comment: words, unclear: unclear || undefined } : null);
  }

  function accept() {
    acceptable.forEach((f) => answer(f.id, { value: f.value, comment: discussion!.answers[f.id]?.comment }));
    setFilled(acceptable);
  }

  function undoAll() {
    undoable.forEach((f) => {
      const comment = discussion!.answers[f.id]?.comment;
      edit(f.id, comment ? { comment } : null);
    });
    setFilled([]);
  }

  async function copy() {
    await flush();
    try {
      await navigator.clipboard.writeText(latest()?.copy_text ?? '');
      setCopied(true);
    } catch {
      setImproving(false);
      setPreview({ blocked: true });
    }
  }

  return (
    <div className="discussion" data-theme={theme} style={style}>
      <a className="discussion-skip" href="#discussion-main">Skip to the discussion</a>
      <header className="discussion-head arc-frame">
        <div className="discussion-wrap">
          <Link to="/board" className="discussion-brand" aria-label={name ? `${name}, back to Arc Todo` : undefined}>
            {name ? <span className="discussion-mark" aria-hidden="true">{name[0]}</span> : <Icon name="brand" />}{name ?? 'Arc Todo'}
          </Link>
          <GoalChip orgId={place.orgId} projectId={place.projectId} kind="discussion" refId={id} />
        </div>
      </header>

      <main id="discussion-main" ref={mainRef} tabIndex={-1} className="discussion-wrap">
        <PageTurn id={id} pages={discussion.pages} label="Pages of this discussion" />
        <div className="discussion-title">
          <PageHeading title={discussion.title} />
          {lead && <Text block={lead} />}
        </div>
        {readOnly && <Notice title="This discussion is closed. Answers cannot change." />}
        {unsent && (
          <Notice tone="attention" title={unsent === 'offline'
            ? 'You are offline. Your answers are kept on this device and sent later.'
            : 'Your latest answers were not saved. Arc Todo will try again.'} />
        )}
        {body.map((block) => (
          <section key={block.id} className="discussion-block discussion-in" data-kind={block.kind}>
            <Block block={block} visible={visible} discussion={discussion} place={place} readOnly={readOnly}
              answer={discussion.answers[block.id]} onAnswer={(next) => edit(block.id, next)} />
            {!readOnly && block.kind !== 'note' && (
              <NotClear about={nameOf(block)} answer={discussion.answers[block.id]} ownComment={isQuestion(block)}
                onMark={(unclear) => mark(block.id, { unclear })} onComment={(comment) => mark(block.id, { comment })} />
            )}
          </section>
        ))}
        {!readOnly && Object.keys(discussion.answers).length > 0 && (
          <Button className="discussion-clear" variant="quiet" size="sm" onClick={() => setClearing(true)}>Clear my answers</Button>
        )}
        {arrived && newest && newest.id !== id && (
          <div className="discussion-arrived discussion-in">
            <Notice icon="check" title="The next page is ready" actions={<Link to={{ pathname: `/discuss/${newest.id}`, search }} state={{ turned: true }}>Open it</Link>} />
          </div>
        )}
        <p className="sr-only" aria-live="polite"><span key={more.at}>{more.text}</span></p>
        <PageTurn id={id} pages={discussion.pages} label="Pages of this discussion, end of page" />
      </main>

      <DiscussionBar
        decided={questions.map((q) => choiceOf(q.id) !== undefined)}
        canAccept={acceptable.length > 0}
        canUndo={undoable.length > 0}
        copied={copied}
        readOnly={readOnly}
        onAccept={accept}
        onUndo={undoAll}
        onImprove={() => setImproving(true)}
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

      <Dialog
        open={improving}
        onClose={() => setImproving(false)}
        title="Improve this page"
        accentColor={color}
        footer={
          <>
            <Button onClick={() => setImproving(false)}>Close</Button>
            <Button variant="primary" onClick={() => void copy()}>{copied ? 'Copied' : 'Copy for the AI'}</Button>
          </>
        }
      >
        <Field as="textarea" label="What would make it better?" rows={4} placeholder="Show a real day, with a drawing of each step"
          value={discussion.answers[PAGE_KEY]?.comment ?? ''}
          onChange={(e) => answer(PAGE_KEY, e.target.value ? { comment: e.target.value } : null)} />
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
