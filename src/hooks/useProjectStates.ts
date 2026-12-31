/** Which projects are on goals, read once for the menu, the board and the switch. */
import { useEffect, useSyncExternalStore } from 'react';
import { fetchProjectStates, type ProjectState } from '../lib/api/goalSwitch';
import { getToken } from '../lib/auth/tokenStorage';

let rows: ProjectState[] | null = null;
/** The session the rows were read with: another person starts over. */
let token: string | null = null;
let loading: Promise<ProjectState[]> | null = null;
const listeners = new Set<() => void>();

export function loadProjectStates(again = false): Promise<ProjectState[]> {
  if (token !== getToken()) {
    token = getToken();
    rows = null;
    loading = null;
  }
  if (!again && loading) return loading;
  const read = fetchProjectStates().then((next) => {
    if (loading === read) {
      rows = next;
      listeners.forEach((listener) => listener());
    }
    return next;
  });
  read.catch(() => {
    if (loading === read) loading = null;
  });
  return (loading = read);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Null until read. */
export function useProjectStates(): ProjectState[] | null {
  const value = useSyncExternalStore(subscribe, () => (token === getToken() ? rows : null));
  useEffect(() => {
    if (!getToken()) return;
    loadProjectStates().catch((error: unknown) => console.error('Could not read which projects are on goals', error));
  }, []);
  return value;
}
