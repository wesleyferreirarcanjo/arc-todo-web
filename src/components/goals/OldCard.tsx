/**
 * "From the old card" (#arc-1320): everything an old task card held, read from the task routes.
 * A goal's comments are its conversation, so they stay open for new goals too.
 */
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Button, Field, Icon, Pressable } from 'arc-frontend/react';
import { useAuth } from '../../context/AuthContext';
import { ApiError, triggerBrowserDownload } from '../../lib/api/client';
import type { Goal, Job } from '../../lib/api/goals';
import {
  createTaskComment,
  downloadTaskEvidence,
  downloadTaskLog,
  fetchProjectTask,
  fetchTaskComments,
  fetchTaskEvidence,
  fetchTaskHistory,
  fetchTaskLogs,
} from '../../lib/api/todos';
import { useMotionTransition } from '../../lib/motion/useMotionTransition';
import { parseSessionLogText, readBlobText } from '../../lib/tasks/sessionLogView';
import { formatTaskCategoryLabel, type CodingTaskMetadata } from '../../lib/tasks/taskCategory';
import { taskDescriptionFieldsFromTask } from '../../lib/tasks/taskDescriptions';
import {
  formatChecklistLabel,
  getChecklistItemNotes,
  normalizeQaChecklistState,
  parseQaChecklistDocument,
} from '../../lib/tasks/taskQaChecklist';
import type { Task, TaskComment, TaskEvidence, TaskHistoryEntry, TaskLog } from '../../types/todo';
import { DesignReviewEvidence } from '../DesignReviewEvidence';
import { MarkdownContent } from '../MarkdownContent';
import { SessionLogInlineView } from '../SessionLogInlineView';
import { formatBytes } from '../TaskQaSection';

/** One task on the server: the goal itself or one of its old small cards. */
interface At {
  orgId: string;
  projectId: string;
  taskId: string;
}

interface Card {
  task: Task;
  comments: TaskComment[];
  history: TaskHistoryEntry[];
  evidence: TaskEvidence[];
  logs: TaskLog[];
}

async function loadCard({ orgId, projectId, taskId }: At): Promise<Card> {
  const [task, comments, history, evidence, logs] = await Promise.all([
    fetchProjectTask(orgId, projectId, taskId),
    fetchTaskComments(orgId, projectId, taskId),
    fetchTaskHistory(orgId, projectId, taskId),
    fetchTaskEvidence(orgId, projectId, taskId),
    fetchTaskLogs(orgId, projectId, taskId),
  ]);
  return { task, comments, history, evidence, logs };
}

const date = (value: string) => new Date(value).toLocaleString();
const capital = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);
/** `item-3` is the fourth test step. */
const stepName = (id: string | null) => (id ? `Step ${Number(id.replace('item-', '')) + 1}` : null);

interface FoldProps<T> {
  title: string;
  count?: number;
  aside?: string;
  className?: string;
  /**
   * Read on the first opening; the fold keeps one line until it is there.
   * ponytail: kept until the window shows another goal; refetch on the live event if old cards still change.
   */
  load?: () => Promise<T>;
  defaultOpen?: boolean;
  onToggle?: (open: boolean) => void;
  children: (data: T) => ReactNode;
}

function Fold<T>({ title, count, aside, className, load, defaultOpen = false, onToggle, children }: FoldProps<T>) {
  const { base } = useMotionTransition();
  const id = useId();
  const [open, setOpen] = useState(defaultOpen);
  const [data, setData] = useState<T>();
  const [failed, setFailed] = useState(false);
  const reading = useRef(false);

  const read = () => {
    if (!load || reading.current) return;
    reading.current = true;
    setFailed(false);
    load()
      .then(setData)
      .catch((error: unknown) => {
        console.error(`Could not load ${title}`, error);
        setFailed(true);
      })
      .finally(() => {
        reading.current = false;
      });
  };
  const ready = !load || data !== undefined;

  return (
    <div className={className ? `goal-fold ${className}` : 'goal-fold'}>
      <Pressable
        className="goal-fold-head"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => {
          if (!open && data === undefined) read();
          setOpen(!open);
          onToggle?.(!open);
        }}
      >
        <Icon name={open ? 'chevron-down' : 'chevron-right'} />
        <strong>{count === undefined ? title : `${title} ${count}`}</strong>
        {aside ? <small> {aside}</small> : null}
      </Pressable>
      <div id={id}>
        {open && !ready ? (
          <p className="goal-fold-wait" role="status">
            {failed ? (
              <>
                Could not load. <Button size="sm" onClick={read}>Retry</Button>
              </>
            ) : (
              'Loading'
            )}
          </p>
        ) : null}
        <AnimatePresence initial={false}>
          {open && ready ? (
            <motion.div
              className="goal-fold-clip"
              initial={{ height: load ? '1.5rem' : 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={base}
            >
              <div className="goal-fold-body">{children(data as T)}</div>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>
    </div>
  );
}

function CommentList({ comments }: { comments: TaskComment[] }) {
  const { user } = useAuth();
  return (
    <ul className="task-comment-list">
      {comments.map((comment) => (
        <li key={comment.id} className="task-comment-item">
          <p>{comment.body}</p>
          <div className="task-comment-meta goal-old-quiet">
            <span>{user?.id && comment.createdById === user.id ? 'You' : comment.createdByUsername?.trim() || 'Unknown'}</span>
            <time dateTime={comment.createdAt}>
              {date(comment.createdAt)}
              {comment.updatedAt !== comment.createdAt ? ' (edited)' : ''}
            </time>
          </div>
        </li>
      ))}
    </ul>
  );
}

function CommentsFold({
  at,
  initial,
  onPosted,
}: {
  at: At;
  initial?: TaskComment[];
  onPosted?: (comment: TaskComment) => void;
}) {
  const [comments, setComments] = useState(initial);
  const [draft, setDraft] = useState('');
  const [posting, setPosting] = useState(false);
  const [problem, setProblem] = useState('');

  const post = async () => {
    setPosting(true);
    setProblem('');
    try {
      const created = await createTaskComment(at.orgId, at.projectId, at.taskId, { body: draft.trim() });
      setComments((now) => [...(now ?? []), created]);
      onPosted?.(created);
      setDraft('');
    } catch (error) {
      console.error('Could not post the comment', error);
      setProblem('Could not post the comment. Try again.');
    } finally {
      setPosting(false);
    }
  };

  return (
    <Fold
      title="Comments"
      count={comments?.length}
      load={
        initial
          ? undefined
          : async () => {
              const rows = await fetchTaskComments(at.orgId, at.projectId, at.taskId);
              setComments(rows);
              return rows;
            }
      }
    >
      {() => (
        <>
          {comments?.length ? <CommentList comments={comments} /> : null}
          <form
            className="goal-comment-form"
            onSubmit={(event) => {
              event.preventDefault();
              if (draft.trim()) void post();
            }}
          >
            <Field as="textarea" label="Add comment" rows={3} value={draft} onChange={(event) => setDraft(event.target.value)} />
            {problem ? <p role="alert">{problem}</p> : null}
            <Button type="submit" size="sm" disabled={posting || !draft.trim()}>
              {posting ? 'Posting...' : 'Post comment'}
            </Button>
          </form>
        </>
      )}
    </Fold>
  );
}

function Overview({ at, task }: { at: At; task: Task }) {
  const overview = taskDescriptionFieldsFromTask(task).businessDescription;
  const improvements = normalizeQaChecklistState(task.qaChecklistState).improvementTasks;
  const reported = task.bugReportCount ?? 0;
  const facts = [
    task.dueDate ? `Due ${new Date(task.dueDate).toLocaleDateString(undefined, { timeZone: 'UTC' })}` : null,
    task.criticity ? `${capital(task.criticity)} priority` : null,
    task.category ? formatTaskCategoryLabel(task.category) : null,
    task.assignee ? `Assigned to ${task.assignee.username}` : null,
    task.isBug ? `Open bug${task.bugReason ? `: ${task.bugReason}` : ''}` : null,
    reported ? `Bug reported ${reported} times, resolved ${task.bugResolveCount ?? 0}` : null,
    improvements.length ? `Improvements: ${improvements.map((ref) => ref.displayId).join(', ')}` : null,
  ].filter(Boolean);

  return (
    <>
      {overview ? <MarkdownContent variant="full" content={overview} /> : null}
      <p className="goal-old-quiet">{facts.join(' · ')}</p>
      {task.metadata?.reviewOnly === true ? (
        <DesignReviewEvidence organizationId={at.orgId} projectId={at.projectId} taskId={at.taskId} />
      ) : null}
    </>
  );
}

function codeFacts(task: Task): [string, string][] {
  const code = (task.metadata ?? {}) as CodingTaskMetadata;
  const rows: [string, string | undefined][] = [
    ['Repository', code.repositoryUrl],
    ['Branch', code.branch],
    ['Commits', code.commits?.join(', ')],
    ['Pull request', code.pullRequestUrl],
    ['Deployment', code.deploymentUrl],
    ['Implementation notes', code.implementationNotes?.trim()],
  ];
  return rows.filter((row): row is [string, string] => Boolean(row[1]));
}

function TestSteps({ task }: { task: Task }) {
  const { helpMarkdown, items } = parseQaChecklistDocument(task.testDescription);
  const state = normalizeQaChecklistState(task.qaChecklistState);
  if (!items.length) return <MarkdownContent variant="full" content={task.testDescription ?? ''} />;

  return (
    <>
      {helpMarkdown ? <MarkdownContent variant="full" content={helpMarkdown} /> : null}
      <ul className="goal-rows">
        {items.map((item) => {
          const bug = state.buggedItemIds.includes(item.id);
          const passed = state.checkedItemIds.includes(item.id);
          const notes = getChecklistItemNotes(state, item.id);
          const improvements = state.improvementItemTasks[item.id] ?? [];
          return (
            <li key={item.id} data-state={bug ? 'bug' : passed ? 'passed' : 'open'} data-done={(passed && !bug) || undefined}>
              <Icon name={bug ? 'bug' : passed ? 'check' : 'minus'} />
              <span>
                {formatChecklistLabel(item.label)}
                <small>{passed ? 'Passed' : 'Not checked'}</small>
                {bug ? (
                  <span className="goal-old-bug">
                    <strong>Bug:</strong> {notes.join('; ')}
                  </span>
                ) : null}
                {improvements.length ? (
                  <small>Improvements: {improvements.map((ref) => ref.displayId).join(', ')}</small>
                ) : null}
              </span>
            </li>
          );
        })}
      </ul>
    </>
  );
}

function Media({ at, item }: { at: At; item: TaskEvidence }) {
  const image = item.mimeType.startsWith('image/');
  const video = item.mimeType.startsWith('video/');
  const kind = image ? 'Picture' : video ? 'Video' : 'File';
  /** A picture loads with the fold; a video or a file only when it is asked for. */
  const [asked, setAsked] = useState(image ? 1 : 0);
  const [url, setUrl] = useState('');
  const [problem, setProblem] = useState<'gone' | 'failed' | null>(null);

  useEffect(() => {
    if (!asked) return undefined;
    let cancelled = false;
    let made = '';
    setProblem(null);
    downloadTaskEvidence(at.orgId, at.projectId, at.taskId, item.id)
      .then(({ blob }) => {
        if (cancelled) return;
        if (!image && !video) {
          triggerBrowserDownload(blob, item.originalFilename);
          return;
        }
        made = URL.createObjectURL(blob);
        setUrl(made);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        console.error('Could not load the file', error);
        setProblem(error instanceof ApiError && (error.status === 404 || error.status === 410) ? 'gone' : 'failed');
      });
    return () => {
      cancelled = true;
      if (made) URL.revokeObjectURL(made);
    };
  }, [asked]); // eslint-disable-line react-hooks/exhaustive-deps

  let content: ReactNode;
  if (problem === 'gone') content = <span>{kind} no longer kept</span>;
  else if (problem) {
    content = (
      <>
        <span>Could not load</span>
        <Button size="sm" onClick={() => setAsked((n) => n + 1)}>Retry</Button>
      </>
    );
  } else if (url && image) {
    content = (
      <a href={url} target="_blank" rel="noreferrer">
        <img src={url} alt={item.originalFilename} onError={() => setProblem('gone')} />
      </a>
    );
  } else if (url) content = <video src={url} controls autoPlay onError={() => setProblem('gone')} />;
  else if (image) content = <span>Loading</span>;
  else content = <Button size="sm" onClick={() => setAsked((n) => n + 1)}>{video ? 'Play video' : 'Download'}</Button>;

  return (
    <li>
      <div className="goal-old-frame">{content}</div>
      <small>{[stepName(item.checklistItemId), item.originalFilename].filter(Boolean).join(' · ')}</small>
    </li>
  );
}

function LogFold({ at, log }: { at: At; log: TaskLog }) {
  const download = () => downloadTaskLog(at.orgId, at.projectId, at.taskId, log.id);
  const file = useRef<Blob>(undefined);
  return (
    <Fold
      title={log.originalFilename}
      aside={[stepName(log.checklistItemId), formatBytes(log.sizeBytes)].filter(Boolean).join(' · ')}
      load={async () => {
        file.current = (await download()).blob;
        return parseSessionLogText(await readBlobText(file.current));
      }}
    >
      {(view) => (
        <>
          <SessionLogInlineView view={view} />
          <Button size="sm" onClick={() => triggerBrowserDownload(file.current!, log.originalFilename)}>
            Download
          </Button>
        </>
      )}
    </Fold>
  );
}

const HISTORY: Partial<Record<TaskHistoryEntry['field'], string>> = {
  title: 'Title',
  description: 'Description',
  dueDate: 'Due date',
};

function historyText(entry: TaskHistoryEntry): ReactNode {
  if (entry.field === 'isBug') return entry.newValue === 'true' ? 'Marked as bug' : 'Bug resolved';
  if (entry.field === 'bugReason') return entry.newValue ? `Bug reason: ${entry.newValue}` : 'Bug reason removed';
  return `${HISTORY[entry.field]}: ${entry.oldValue || 'Empty'} → ${entry.newValue || 'Empty'}`;
}

/** The folds of one old card, in the card's order. A part without content is left out. */
function CardFolds({ at, card }: { at: At; card: Card }) {
  const { task, evidence, logs } = card;
  const plan = taskDescriptionFieldsFromTask(task).planCodeDescription;
  const code = codeFacts(task);
  const steps = parseQaChecklistDocument(task.testDescription).items.length;
  // As today's details window: assignee changes are not listed.
  const history = card.history.filter((entry) => entry.field !== 'assignee');

  return (
    <>
      <Fold title="Overview">{() => <Overview at={at} task={task} />}</Fold>
      {plan || code.length ? (
        <Fold title="Plan">
          {() => (
            <>
              {plan ? <MarkdownContent variant="full" content={plan} /> : null}
              {code.length ? (
                <dl className="goal-old-code">
                  {code.map(([name, value]) => (
                    <div key={name}>
                      <dt>{name}</dt>
                      <dd>
                        {/^https?:\/\//.test(value) ? (
                          <a href={value} target="_blank" rel="noreferrer">{value}</a>
                        ) : (
                          value
                        )}
                      </dd>
                    </div>
                  ))}
                </dl>
              ) : null}
            </>
          )}
        </Fold>
      ) : null}
      {task.testDescription?.trim() ? (
        <Fold title="Test steps" count={steps || undefined}>{() => <TestSteps task={task} />}</Fold>
      ) : null}
      <CommentsFold
        at={at}
        initial={card.comments}
        // The loaded card outlives this fold: closing and opening keeps the new comment.
        onPosted={(comment) => {
          card.comments = [...card.comments, comment];
        }}
      />
      {evidence.length ? (
        <Fold title="Pictures and videos" count={evidence.length}>
          {() => <MediaList at={at} evidence={evidence} />}
        </Fold>
      ) : null}
      {logs.length ? (
        <Fold title="Log files" count={logs.length}>
          {() => logs.map((log) => <LogFold key={log.id} at={at} log={log} />)}
        </Fold>
      ) : null}
      <Fold title="History" count={history.length}>
        {() => (
          <ul className="goal-plain goal-old-quiet">
            <li>Created {date(task.createdAt)}</li>
            {[...history]
              .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
              .map((entry) => (
                <li key={entry.id}>
                  <time dateTime={entry.createdAt}>{date(entry.createdAt)}</time> · {historyText(entry)}
                </li>
              ))}
            <li>Last changed {date(task.updatedAt)}</li>
          </ul>
        )}
      </Fold>
    </>
  );
}

function MediaList({ at, evidence }: { at: At; evidence: TaskEvidence[] }) {
  return (
    <ul className="goal-old-media">
      {evidence.map((item) => (
        <Media key={item.id} at={at} item={item} />
      ))}
    </ul>
  );
}

export interface StepCardProps {
  at: At;
  card: NonNullable<Job['card']>;
  defaultOpen: boolean;
  onToggle: (open: boolean) => void;
}

/** "From the card": what a card held before it was grouped into a module as one of its steps. */
export function StepCard({ at, card, defaultOpen, onToggle }: StepCardProps) {
  const texts: [string, string | null][] = [
    ['Objective', card.objective],
    ['Limits', card.limits.map((limit) => `- ${limit}`).join('\n')],
    ['Overview', card.overview],
    ['Plan', card.plan],
    ['Test steps', card.testSteps],
  ];
  return (
    <Fold title="From the card" className="goal-step-card" defaultOpen={defaultOpen} onToggle={onToggle}>
      {() => (
        <>
          {texts.map(([name, text]) =>
            text?.trim() ? (
              <div key={name}>
                <h4>{name}</h4>
                <MarkdownContent variant="full" content={text} />
              </div>
            ) : null,
          )}
          {card.hasComments ? <CommentsFold at={at} /> : null}
          {card.hasEvidence ? (
            <Fold title="Pictures and videos" load={() => fetchTaskEvidence(at.orgId, at.projectId, at.taskId)}>
              {(evidence) => <MediaList at={at} evidence={evidence} />}
            </Fold>
          ) : null}
        </>
      )}
    </Fold>
  );
}

/** An old small card is a job now; its own content stays reachable under its number. */
function SmallCards({ at, jobs }: { at: At; jobs: Job[] }) {
  return (
    <Fold title="Small cards" count={jobs.length}>
      {() =>
        jobs.map((job) => {
          const own = { ...at, taskId: job.id };
          return (
            <Fold key={job.id} title={job.title} aside={job.displayId} load={() => loadCard(own)}>
              {(card) => <CardFolds at={own} card={card} />}
            </Fold>
          );
        })
      }
    </Fold>
  );
}

export function OldCard({ goal, orgId }: { goal: Goal; orgId: string }) {
  const at = { orgId, projectId: goal.projectId, taskId: goal.id };
  if (!goal.old?.cameFromCard) {
    return (
      <section className="goal-part">
        <CommentsFold at={at} />
      </section>
    );
  }
  return (
    <section className="goal-part goal-old">
      <Fold title="From the old card" aside={goal.displayId} load={() => loadCard(at)}>
        {(card) => (
          <>
            <CardFolds at={at} card={card} />
            {goal.jobs.length ? <SmallCards at={at} jobs={goal.jobs} /> : null}
          </>
        )}
      </Fold>
    </section>
  );
}
