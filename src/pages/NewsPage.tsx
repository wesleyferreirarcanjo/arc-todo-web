import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, EmptyState, Notice, Segmented, Select } from 'arc-frontend/react';
import { NewsCard, TakenDownLine } from '../components/news/NewsCard';
import { NoticeDialog } from '../components/news/NoticeDialog';
import { setNewsCount } from '../hooks/useNewsCount';
import { useProjectStates } from '../hooks/useProjectStates';
import {
  fetchNews,
  fetchNewsCount,
  markNewsSeen,
  putBackNews,
  takeDownNews,
  type NewsEntry,
  type NewsKind,
} from '../lib/api/news';
import { userMessage, WEB_ERROR } from '../lib/errors/messages';
import { byDay } from '../lib/news/days';

type Filters = { kind: NewsKind | 'all'; projectId: string };
const NO_FILTERS: Filters = { kind: 'all', projectId: '' };

export function NewsPage() {
  const projects = useProjectStates();
  const [filters, setFilters] = useState(NO_FILTERS);
  const [attempt, setAttempt] = useState(0);
  const [entries, setEntries] = useState<NewsEntry[] | null>(null);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [down, setDown] = useState<ReadonlySet<string>>(new Set());
  const [problem, setProblem] = useState<string | null>(null);
  const [count, setCount] = useState(0);
  const [dialog, setDialog] = useState<{ open: boolean; turn: number; entry?: NewsEntry }>({ open: false, turn: 0 });
  /** Where the visit began: it keeps the New marks while the person reads. */
  const since = useRef<string | undefined>(undefined);
  /** The list on screen: an answer for another one is thrown away. */
  const shown = useRef(0);
  /** The entry that takes the focus once it is drawn. */
  const focusNext = useRef<string | null>(null);

  const ask = useCallback(
    (before?: string) =>
      fetchNews({
        kind: filters.kind === 'all' ? undefined : filters.kind,
        projectId: filters.projectId,
        before,
        since: since.current,
      }),
    [filters],
  );

  useEffect(() => {
    let active = true;
    shown.current += 1;
    setLoading(true);
    setLoadingMore(false);
    setFailed(false);
    const read = async () => {
      const first = !since.current;
      // The number is read before the visit is saved, because saving clears it.
      const [answer, fresh] = await Promise.all([ask(), first ? fetchNewsCount() : null]);
      if (!active) return;
      setEntries(answer.entries);
      setMore(answer.more);
      if (!first || !fresh) return;
      since.current = answer.since;
      setCount(fresh.count);
      // Only a list without filters shows the newest entry of all.
      const newest = filters === NO_FILTERS ? answer.entries[0] : undefined;
      if (newest) {
        markNewsSeen(newest.publishedAt)
          .then((left) => setNewsCount(left.count))
          .catch((error: unknown) => console.error('Could not save the News visit', error));
      }
    };
    read()
      .catch((error: unknown) => {
        console.error('Could not load News', error);
        if (active) setFailed(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [ask, attempt, filters]);

  useEffect(() => {
    if (!focusNext.current) return;
    const place = document.querySelector<HTMLElement>(`[data-news="${focusNext.current}"]`);
    focusNext.current = null;
    // A line has one button, Undo. A card takes the focus itself.
    (place?.matches('.news-down') ? place.querySelector('button') : place)?.focus();
  }, [entries, down]);

  async function showOlder() {
    const last = entries?.[entries.length - 1];
    if (!last) return;
    const list = shown.current;
    setLoadingMore(true);
    setProblem(null);
    try {
      const answer = await ask(last.id);
      if (list !== shown.current) return;
      focusNext.current = answer.entries[0]?.id ?? null;
      setEntries((now) => [...(now ?? []), ...answer.entries]);
      setMore(answer.more);
    } catch (error) {
      console.error('Could not load older news', error);
      if (list === shown.current) setProblem(userMessage(error, WEB_ERROR.LOAD, { thing: 'older news' }));
    } finally {
      if (list === shown.current) setLoadingMore(false);
    }
  }

  const mark = (id: string, isDown: boolean) => {
    focusNext.current = id;
    setDown((now) => {
      const next = new Set(now);
      if (isDown) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  /** Shown at once, and put back when the save fails. */
  async function setTakenDown(entry: NewsEntry, isDown: boolean) {
    setProblem(null);
    mark(entry.id, isDown);
    try {
      await (isDown ? takeDownNews(entry.id) : putBackNews(entry.id));
    } catch (error) {
      console.error('Could not change a news entry', error);
      mark(entry.id, !isDown);
      setProblem(userMessage(error, WEB_ERROR.SAVE, { thing: 'this entry' }));
    }
  }

  const openDialog = (entry?: NewsEntry) => setDialog(({ turn }) => ({ open: true, turn: turn + 1, entry }));
  const closeDialog = () => setDialog((now) => ({ ...now, open: false }));

  function showSaved(saved: NewsEntry) {
    closeDialog();
    focusNext.current = saved.id;
    if (dialog.entry) {
      setEntries((now) => now && now.map((entry) => (entry.id === saved.id ? { ...saved, isNew: entry.isNew } : entry)));
      return;
    }
    const hidden = filters.kind === 'change' || (filters.projectId && filters.projectId !== saved.projectId);
    if (hidden) setFilters(NO_FILTERS);
    else if (!entries || failed) setAttempt((n) => n + 1);
    else setEntries([saved, ...entries.filter((entry) => entry.id !== saved.id)]);
  }

  const filtered = filters.kind !== 'all' || filters.projectId !== '';
  const ready = entries && !failed;

  return (
    <div className="page-shell news-page">
      <header className="page-header page-header-with-actions">
        <div>
          <h1>News</h1>
          {count > 0 ? <p className="news-count">{count} new since your last visit</p> : null}
        </div>
        {projects?.length ? (
          <Button variant="primary" icon="plus" onClick={() => openDialog()}>
            Write a notice
          </Button>
        ) : null}
      </header>

      {ready && (entries.length > 0 || filtered) ? (
        <div className="news-filters">
          <Segmented
            label="Kind of news"
            options={[
              { value: 'all', label: 'All' },
              { value: 'change', label: 'Changes' },
              { value: 'notice', label: 'Notices' },
            ]}
            value={filters.kind}
            onSelect={(kind) => setFilters({ ...filters, kind: kind as Filters['kind'] })}
          />
          <Select
            aria-label="Project"
            options={[
              { value: '', label: 'All projects' },
              ...(projects ?? []).map((row) => ({ value: row.projectId, label: row.name })),
            ]}
            value={filters.projectId}
            onSelect={(projectId) => setFilters({ ...filters, projectId })}
          />
        </div>
      ) : null}

      {problem ? <Notice tone="danger" title={problem} /> : null}

      {!entries && loading ? (
        <p className="status-message" role="status">
          Loading news...
        </p>
      ) : null}

      {failed ? (
        <EmptyState
          role="alert"
          className="news-message"
          icon="warning"
          title="News did not load"
          body="Check your connection, then try again."
          action={
            <Button icon="retry" busy={loading} onClick={() => setAttempt((n) => n + 1)}>
              Try again
            </Button>
          }
        />
      ) : null}

      {ready && !loading && entries.length === 0 ? (
        filtered ? (
          <EmptyState
            role="status"
            className="news-message"
            title="No news matches this choice."
            action={<Button onClick={() => setFilters(NO_FILTERS)}>Clear filters</Button>}
          />
        ) : (
          <EmptyState
            className="news-message"
            icon="news"
            title="No news yet"
            body="Finished goals and notices from your projects show here."
          />
        )
      ) : null}

      {ready && entries.length > 0 ? (
        <div className="news-days" aria-busy={loading || undefined}>
          {byDay(entries, new Date()).map((group) => (
            <section key={group.day} className="news-day" aria-label={group.day}>
              <h2>{group.day}</h2>
              <ul>
                {group.entries.map((entry) => (
                  <li key={entry.id}>
                    {down.has(entry.id) ? (
                      <TakenDownLine entry={entry} onUndo={() => void setTakenDown(entry, false)} />
                    ) : (
                      <NewsCard
                        entry={entry}
                        onEdit={() => openDialog(entry)}
                        onTakeDown={() => void setTakenDown(entry, true)}
                      />
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {more ? (
            <div className="news-older">
              <Button busy={loadingMore} onClick={() => void showOlder()}>
                Show older
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
      <NoticeDialog
        key={dialog.turn}
        open={dialog.open}
        entry={dialog.entry}
        projects={projects ?? []}
        projectId={filters.projectId}
        onClose={closeDialog}
        onSaved={showSaved}
      />
    </div>
  );
}
