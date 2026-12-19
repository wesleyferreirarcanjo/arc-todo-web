import { useCallback, useSyncExternalStore } from 'react';
import { fetchAgentRuns, streamAgentRuns, type AgentRun } from '../lib/api/agentRuns';

/** A run with no MCP call for this long is no longer "working" (BR-AGENT-01). */
export const AGENT_RUN_ACTIVE_MS = 90_000;
const TICK_MS = 1_000;
const RECONNECT_MS = 5_000;

type Seen = { run: AgentRun; seenAt: number };

interface Store {
  runs: Map<string, Seen>;
  snapshot: AgentRun[];
  listeners: Set<() => void>;
  stop: () => void;
}

const EMPTY: AgentRun[] = [];
const stores = new Map<string, Store>();

function refresh(store: Store) {
  const now = Date.now();
  for (const [id, seen] of store.runs) {
    if (now - seen.seenAt > AGENT_RUN_ACTIVE_MS) store.runs.delete(id);
  }
  const next = [...store.runs.values()].map((s) => s.run);
  const same =
    next.length === store.snapshot.length && next.every((run, i) => run === store.snapshot[i]);
  if (same) return;
  store.snapshot = next;
  store.listeners.forEach((listener) => listener());
}

/**
 * One list + SSE subscription per project, shared by every caller (Design header and each
 * task card). Stream events are stamped with the local receive time so clock skew between
 * browser and API never hides a live agent.
 */
function start(orgId: string, projectId: string): Store {
  const store: Store = { runs: new Map(), snapshot: EMPTY, listeners: new Set(), stop: () => undefined };
  let closed = false;
  let close: () => void = () => undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;

  const upsert = (run: AgentRun, seenAt: number) => {
    store.runs.set(run.id, { run, seenAt });
    refresh(store);
  };
  const connect = () => {
    fetchAgentRuns(orgId, projectId)
      .then(({ runs }) => {
        if (closed) return;
        const now = Date.now();
        runs.forEach((run) => {
          if (!store.runs.has(run.id)) upsert(run, Math.min(now, Date.parse(run.last_seen_at) || now));
        });
      })
      .catch((error: unknown) => console.error('Could not load working agents', error));
    close = streamAgentRuns(
      orgId,
      projectId,
      (run) => upsert(run, Date.now()),
      () => {
        if (!closed) retry = setTimeout(connect, RECONNECT_MS);
      },
    );
  };
  connect();
  const tick = setInterval(() => refresh(store), TICK_MS);
  store.stop = () => {
    closed = true;
    close();
    clearTimeout(retry);
    clearInterval(tick);
  };
  return store;
}

function subscribe(key: string, orgId: string, projectId: string, listener: () => void) {
  let store = stores.get(key);
  if (!store) {
    store = start(orgId, projectId);
    stores.set(key, store);
  }
  store.listeners.add(listener);
  const owned = store;
  return () => {
    owned.listeners.delete(listener);
    if (owned.listeners.size === 0) {
      owned.stop();
      stores.delete(key);
    }
  };
}

/** Agents working in a project right now; empty until both ids are known. */
export function useAgentRuns(orgId: string | undefined, projectId: string | undefined): AgentRun[] {
  const key = orgId && projectId ? `${orgId}/${projectId}` : '';
  const listen = useCallback(
    (listener: () => void) => (key ? subscribe(key, orgId!, projectId!, listener) : () => undefined),
    // orgId and projectId are encoded in key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key],
  );
  return useSyncExternalStore(listen, () => (key ? stores.get(key)?.snapshot ?? EMPTY : EMPTY));
}
