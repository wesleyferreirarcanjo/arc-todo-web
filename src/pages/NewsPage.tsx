import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Button, EmptyState, Notice, Segmented, Select } from 'arc-frontend/react';
import { NewsCard, TakenDownLine } from '../components/news/NewsCard';
import { NoticeDialog } from '../components/news/NoticeDialog';
import { SHELL_MOBILE_QUERY, useMediaQuery } from '../hooks/useMediaQuery';
import { setNewsCount } from '../hooks/useNewsCount';
import { useProjectStates } from '../hooks/useProjectStates';
import {
  fetchNews,
  fetchNewsCount,
  markNewsSeen,
  placeOf,
  putBackNews,
  takeDownNews,
  type NewsEntry,
  type NewsKind,
} from '../lib/api/news';
import { userMessage, WEB_ERROR } from '../lib/errors/messages';
import { byDay, withTakenDown } from '../lib/news/days';

type Filters = { kind: NewsKind | 'all'; projectId: string };
const NO_FILTERS: Filters = { kind: 'all', projectId: '' };

/** The list is worth showing without its number. */
const readCount = () =>
  fetchNewsCount().catch((error: unknown) => {
    console.error('Could not read the number of new News entries', error);
    return null;
  });

/** Pressing News in the menu is a new visit, also while News is open. */
export function NewsPage() {
  return <NewsVisit key={useLocation().key} />;
}

function NewsVisit() {
  const projects = useProjectStates();
  const isPhone = useMediaQuery(SHELL_MOBILE_QUERY);
  const [filters, setFilters] = useState(NO_FILTERS);
  const [attempt, setAttempt] = useState(0);
  const [entries, setEntries] = useState<NewsEntry[] | null>(null);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  /** Taken down in this visit: the server no longer sends them, and Undo must stay. */
  const [down, setDown] = useState<NewsEntry[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [count, setCount] = useState(0);
  const [dialog, setDialog] = useState<{ open: boolean; turn: number; entry?: NewsEntry }>({ open: false, turn: 0 });
  /** Where the visit began: it keeps the New marks while the person reads. */
  const since = useRef<string | undefined>(undefined);
  /** The list on screen: an answer for another one is thrown away. */
  const shown = useRef(0);
  /** The entry that takes the focus once it is drawn, or `first`. */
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
    const read = async () => {
      const first = !since.current;
      // The number is read before the visit is saved, because saving clears it.
      const [answer, fresh] = await Promise.all([ask(), first ? readCount() : null]);
      if (!active) return;
      // Only now, so Try again stays on screen and keeps the focus while it loads.
      setFailed(false);
      setEntries(answer.entries);
      setMore(answer.more);
      if (!first) return;
      since.current = answer.since;
      setCount(fresh?.count ?? 0);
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
    const place = document.querySelector<HTMLElement>(
      focusNext.current === 'first' ? '[data-news]' : `[data-news="${focusNext.current}"]`,
    );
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
      const answer = await ask(placeOf(last));
      if (list !== shown.current) return;
      focusNext.current = answer.entries[0]?.id ?? null;
      setEntries((now) => [...(now ?? []), ...answer.entries.filter((entry) => !now?.some((old) => old.id === entry.id))]);
      setMore(answer.more);
    } catch (error) {
      console.error('Could not load older news', error);
      if (list === shown.current) setProblem(userMessage(error, WEB_ERROR.LOAD, { thing: 'older news' }));
    } finally {
      if (list === shown.current) setLoadingMore(false);
    }
  }

  const mark = (entry: NewsEntry, isDown: boolean) => {
    focusNext.current = entry.id;
    const others = down.filter((old) => old.id !== entry.id);
    // The list may have been read again without it, so it goes back to its place.
    setEntries((now) => now && withTakenDown(now, [entry], true));
    setDown(isDown ? [...others, entry] : others);
  };

  /** Shown at once, and put back when the save fails. */
  async function setTakenDown(entry: NewsEntry, isDown: boolean) {
    setProblem(null);
    mark(entry, isDown);
    try {
      await (isDown ? takeDownNews(entry.id) : putBackNews(entry.id));
    } catch (error) {
      console.error('Could not change a news entry', error);
      mark(entry, !isDown);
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
  const fits = (entry: NewsEntry) =>
    (filters.kind === 'all' || filters.kind === entry.kind) && (!filters.projectId || filters.projectId === entry.projectId);
  const shownEntries = withTakenDown(entries ?? [], down.filter(fits), !more);
  const tryAgain = () => {
    focusNext.current = 'first';
    setAttempt((n) => n + 1);
  };
  const clearFilters = () => {
    focusNext.current = 'first';
    setFilters(NO_FILTERS);
  };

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

      {ready && (shownEntries.length > 0 || filtered) ? (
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
              { value: '', label: isPhone ? 'Projects' : 'All projects' },
              ...(projects ?? []).map((row) => ({ value: row.projectId, label: row.name })),
            ]}
            value={filters.projectId}
            onSelect={(projectId) => setFilters({ ...filters, projectId })}
          />
        </div>
      ) : null}

      {problem ? <Notice tone="danger" title={problem} /> : null}

      {!entries && loading && !failed ? (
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
            <Button icon="retry" busy={loading} onClick={tryAgain}>
              Try again
            </Button>
          }
        />
      ) : null}

      {ready && !loading && shownEntries.length === 0 ? (
        filtered ? (
          <EmptyState
            role="status"
            className="news-message"
            title="No news matches this choice."
            action={<Button onClick={clearFilters}>Clear filters</Button>}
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

      {ready && shownEntries.length > 0 ? (
        <div className="news-days" aria-busy={loading || undefined}>
          {byDay(shownEntries, new Date()).map((group) => (
            <section key={group.day} className="news-day" aria-label={group.day}>
              <h2>{group.day}</h2>
              <ul>
                {group.entries.map((entry) => (
                  <li key={entry.id}>
                    {down.some((old) => old.id === entry.id) ? (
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
