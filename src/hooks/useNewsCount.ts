/** How many News entries are new, read once for the whole app. */
import { useSyncExternalStore } from 'react';
import { fetchNewsCount } from '../lib/api/news';
import { getToken } from '../lib/auth/tokenStorage';

const EVERY_MS = 60_000;

let count = 0;
/** The session the number was read with: another person starts over. */
let token: string | null = null;
let timer: ReturnType<typeof setInterval> | undefined;
/** Goes up with every read and every change, so a late answer never replaces a newer number. */
let turn = 0;
const listeners = new Set<() => void>();

export function setNewsCount(next: number) {
  turn += 1;
  token = getToken();
  count = next;
  listeners.forEach((listener) => listener());
}

function read() {
  if (document.hidden || !getToken()) return;
  const mine = ++turn;
  fetchNewsCount().then(
    (answer) => {
      if (mine === turn) setNewsCount(answer.count);
    },
    (error: unknown) => console.error('Could not read the number of new News entries', error),
  );
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    read();
    timer = setInterval(read, EVERY_MS);
    document.addEventListener('visibilitychange', read);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    clearInterval(timer);
    document.removeEventListener('visibilitychange', read);
  };
}

/** Zero until read, and when it cannot be read. */
export const useNewsCount = () => useSyncExternalStore(subscribe, () => (token === getToken() ? count : 0));
