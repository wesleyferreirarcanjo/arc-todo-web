import type { TaskStatus } from '../../types/todo';

export const TASK_STATUS_ORDER: TaskStatus[] = [
  'todo',
  'in_progress',
  'dev_test',
  'qa_test',
  'done',
];

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  todo: 'To Do',
  in_progress: 'In Progress',
  dev_test: 'Dev Test',
  qa_test: 'QA Test',
  done: 'Done',
};

export const TASK_STATUS_OPTIONS = TASK_STATUS_ORDER.map((value) => ({
  value,
  label: TASK_STATUS_LABELS[value],
}));

export function formatTaskStatusLabel(status: TaskStatus, verification = false): string {
  if (verification && status === 'dev_test') return 'Verification';
  if (verification && status === 'qa_test') return 'Human Review';
  return TASK_STATUS_LABELS[status] ?? status.replace(/_/g, ' ');
}

export function isTaskStatus(value: string): value is TaskStatus {
  return TASK_STATUS_ORDER.includes(value as TaskStatus);
}

/** Smart copy is for agent execution (To Do / In Progress) before Dev Test / QA / Done. */
export function isSmartCopyStatus(status: TaskStatus): boolean {
  return status === 'todo' || status === 'in_progress';
}

export interface StatusColumn {
  status: TaskStatus;
  label: string;
}

export function getVisibleStatusColumns(hidden: TaskStatus[], verification = false): StatusColumn[] {
  const hiddenSet = new Set(hidden);
  return TASK_STATUS_OPTIONS.filter(({ value }) => !hiddenSet.has(value)).map(
    ({ value }) => ({ status: value, label: formatTaskStatusLabel(value, verification) }),
  );
}

export function canHideColumn(status: TaskStatus, hidden: TaskStatus[]): boolean {
  const hiddenSet = new Set(hidden);
  if (hiddenSet.has(status)) return true;
  const visibleCount = TASK_STATUS_ORDER.filter((item) => !hiddenSet.has(item)).length;
  return visibleCount > 1;
}
