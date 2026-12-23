import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Button, Field, Notice, Select } from 'arc-frontend/react';
import { OBSERVER_LIVE_TAIL_MS, searchLogs, tailLogs, isObserverLevel } from '../../lib/api/observer';
import { OBSERVER_LOG_LEVELS, type ObserverLogLine, type ObserverWindow } from '../../types/observer';
import type { CloudDeployment } from '../../types/cloud';

interface Props {
  tail: number;
  appLogLines: string[] | null;
  loading: boolean;
  onTailChange: (value: number) => void;
  onRefresh: () => void;
}

export function AppDetailLogs({
  tail,
  appLogLines,
  loading,
  onTailChange,
  onRefresh,
}: Props) {
  return (
    <div className="cloud-app-section">
      <h2>Direct container tail</h2>
      <div className="cloud-log-actions">
        <Select
          className="cloud-log-tail"
          label="Tail"
          value={String(tail)}
          onSelect={(value) => onTailChange(Number(value))}
          options={[
            { value: '100', label: '100' },
            { value: '200', label: '200' },
            { value: '500', label: '500' },
          ]}
        />
        <Button
          disabled={loading}
          onClick={onRefresh}
        >
          {loading ? 'Refreshing…' : 'Refresh'}
        </Button>
      </div>
      {appLogLines === null ? (
        <p className="status-message">Loading container logs...</p>
      ) : appLogLines.length === 0 ? (
        <p className="status-message">No log output.</p>
      ) : (
        <pre className="cloud-log-view" aria-label="Container logs">
          {appLogLines.join('\n')}
        </pre>
      )}
    </div>
  );
}

interface RuntimeScope {
  server: string;
  workload: string;
  period: ObserverWindow;
  release?: CloudDeployment;
  end?: number;
}

const HOURS = { '1h': 1, '24h': 24, '7d': 168 };

export function RuntimeLogs(scope: RuntimeScope) {
  const [level, setLevel] = useState('');
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  return <section className="cloud-app-section" aria-label="Runtime logs">
    <div className="cloud-log-actions">
      <Select label="Level" value={level} onSelect={setLevel}
        options={[{value:'', label:'All levels'}, ...OBSERVER_LOG_LEVELS.map(value => ({label:value, value}))]} />
      <form className="cloud-log-actions" onSubmit={event => { event.preventDefault(); setQuery(text.trim()); }}>
        <Field type="search" label="Search messages" maxLength={200} value={text}
          onChange={event => setText(event.target.value)} />
        <Button type="submit">Search</Button>
      </form>
    </div>
    <RuntimeWindow key={JSON.stringify([scope.server,scope.workload,scope.period,scope.release?.id,scope.end,level,query])}
      scope={scope} level={level} q={query} />
  </section>;
}

function RuntimeWindow({ scope, level, q }: { scope: RuntimeScope; level: string; q: string }) {
  const { server, workload, period, release, end } = scope;
  const [lines, setLines] = useState<ObserverLogLine[]>();
  const [hasMore, setMore] = useState(false);
  const [live, setLive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const view = useRef<HTMLPreElement>(null);
  const cursor = useRef<ObserverLogLine | undefined>(undefined);
  const oldHeight = useRef<number | null>(null);
  const abort = useRef<AbortController | null>(null);
  const [initial] = useState(Date.now);
  const [resume, setResume] = useState(false);
  const fromMs = release ? Math.max(initial - 168 * 3600000, Date.parse(release.startedAt))
    : initial - HOURS[period] * 3600000;
  const toMs = Math.min(initial, end ?? initial);
  const deployment = workload.startsWith('arc:') ? release?.id : undefined;
  const filters = {server, workload, deployment, fromMs, q: q || undefined, level: isObserverLevel(level) ? level : undefined};

  async function search(older?: ObserverLogLine) {
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    setBusy(true);
    setError(false);
    try {
      const page = await searchLogs({...filters, toMs, limit: 200,
        beforeMs: older ? Date.parse(older.ts) : undefined, beforeId: older?.lineId ?? undefined,
      }, controller.signal);
      if (controller.signal.aborted) return;
      if (older) oldHeight.current = view.current?.scrollHeight ?? null;
      else cursor.current = page.lines[0];
      const previous = [...page.lines].reverse();
      setLines(current => older ? [...previous, ...(current ?? [])] : previous);
      setMore(page.hasMore);
    } catch {
      if (!controller.signal.aborted) setError(true);
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  useEffect(() => {
    if (toMs >= fromMs) void search();
    return () => abort.current?.abort();
  }, []);

  useEffect(() => {
    if (!live) return;
    const controller = new AbortController();
    let pending = false;
    async function poll() {
      if (pending || document.hidden) return;
      pending = true;
      try {
        const last = cursor.current;
        const page = await tailLogs({...filters, limit: 200,
          fromMs: Math.max(fromMs, Date.now() - HOURS[period] * 3600000),
          afterMs: last ? Date.parse(last.ts) : initial, afterId: last?.lineId ?? '0',
        }, controller.signal);
        if (controller.signal.aborted || !page.lines.length) return;
        cursor.current = page.lines[page.lines.length - 1];
        setMore(true);
        setLines(current => [...(current ?? []), ...page.lines].slice(-500));
      } catch {
        if (!controller.signal.aborted) { setError(true); setLive(false); }
      } finally {
        pending = false;
      }
    }
    void poll();
    const timer = window.setInterval(poll, OBSERVER_LIVE_TAIL_MS);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [live]);

  useLayoutEffect(() => {
    const el = view.current;
    if (!el) return;
    if (oldHeight.current !== null) el.scrollTop += el.scrollHeight - oldHeight.current;
    else el.scrollTop = el.scrollHeight;
    oldHeight.current = null;
  }, [lines]);

  if (toMs < fromMs) return <p className="status-message">Outside the seven-day log window.</p>;
  return <>
    <div className="cloud-log-actions">
      {!release && <Button disabled={busy || !lines} aria-pressed={live}
        onClick={() => { setError(false); setResume(true); setLive(!live); }}>
        {live ? 'Pause' : resume ? 'Resume' : 'Live tail'}
      </Button>}
      {hasMore && <Button disabled={busy || live} onClick={() => void search(lines?.[0])}>
        Load older lines
      </Button>}
      <span className="entity-meta">
        {new Date(fromMs).toLocaleString()} – {live ? 'Live' : new Date(toMs).toLocaleString()}
        {release && (deployment ? ' · Version ' + deployment.slice(0,8) : ' · Release window')}
      </span>
    </div>
    {error && <Notice tone="danger" title="Runtime logs unavailable" />}
    {error && !lines && <Button onClick={() => void search()}>Retry</Button>}
    {busy && <p role="status">Loading logs…</p>}
    {lines?.length === 0 && <p className="status-message">No matching lines.</p>}
    {lines && lines.length > 0 && <pre className="cloud-log-view" ref={view} aria-label="Runtime output"
      tabIndex={0} onScroll={event => {
        const el = event.currentTarget;
        if (live && el.scrollTop + el.clientHeight < el.scrollHeight - 1) setLive(false);
      }}>{lines.map(line => [new Date(line.ts).toLocaleString(), line.server,
        line.deployment?.slice(0,8) ?? line.name, line.level, line.message].join(' ')).join('\n')}</pre>}
  </>;
}
