/** Batches copied and not taken yet, and the AI chosen for each project (#arc-1330). */
import { useSyncExternalStore } from 'react';
import { createGoalBatch, type StartTool } from '../api/goals';
import { copyTextToClipboard } from '../taskCopy';

export interface WaitingBatch {
  id: string;
  projectId: string;
  goalIds: string[];
  /** As the API sent it, for "Copy again". */
  text: string;
}

export interface StartChoice {
  tool: StartTool;
  agents: number;
}

const BATCHES_KEY = 'arc_todo_goals_batches';
const CHOICE_KEY = 'arc_todo_goals_start';
const listeners = new Set<() => void>();

function read(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    // A value that is not JSON counts as nothing saved.
    return null;
  }
}

let cached: { raw: string | null; list: WaitingBatch[] } = { raw: null, list: [] };
function batches(): WaitingBatch[] {
  const raw = localStorage.getItem(BATCHES_KEY);
  if (raw !== cached.raw) {
    const saved = read(BATCHES_KEY);
    cached = { raw, list: Array.isArray(saved) ? (saved as WaitingBatch[]).filter((b) => Array.isArray(b?.goalIds)) : [] };
  }
  return cached.list;
}

function write(key: string, value: unknown) {
  localStorage.setItem(key, JSON.stringify(value));
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export const useWaitingBatches = () => useSyncExternalStore(subscribe, batches);

export function dropBatch(id: string) {
  write(BATCHES_KEY, batches().filter((batch) => batch.id !== id));
}

export function useStartChoice(projectId: string): [StartChoice, (patch: Partial<StartChoice>) => void] {
  const key = `${CHOICE_KEY}:${projectId}`;
  const raw = useSyncExternalStore(subscribe, () => localStorage.getItem(key));
  const saved = raw ? (read(key) as Partial<StartChoice> | null) : null;
  const choice: StartChoice = { tool: saved?.tool ?? 'claude_code', agents: saved?.agents ?? 3 };
  return [choice, (patch) => write(key, { ...choice, ...patch })];
}

/** Copies the text. False when the browser refuses, so the text can be shown instead. */
export async function copyStartText(text: string): Promise<boolean> {
  try {
    await copyTextToClipboard(text);
    return true;
  } catch (error) {
    console.error('Could not copy the start text', error);
    return false;
  }
}

/** Saves the batch in the API, keeps it as waiting and copies its text. */
export async function startBatch(
  orgId: string,
  projectId: string,
  goalIds: string[],
  choice: StartChoice,
): Promise<{ batch: WaitingBatch; copied: boolean }> {
  const { id, text } = await createGoalBatch(orgId, projectId, {
    goal_ids: goalIds,
    tool: choice.tool,
    agents: goalIds.length === 1 ? 1 : choice.agents,
  });
  const batch: WaitingBatch = { id, projectId, goalIds, text };
  // A goal waits in one batch only: the newest.
  const others = batches().filter((other) => !other.goalIds.some((goal) => goalIds.includes(goal)));
  const copied = await copyStartText(text);
  write(BATCHES_KEY, [...others, batch]);
  return { batch, copied };
}
