import type { Task } from '../types/todo';
import { taskDescriptionFieldsFromTask } from './tasks/taskDescriptions';

function formatSimpleDueDate(value: string | null | undefined): string {
  if (!value) return 'No due date';
  return new Date(value).toISOString().slice(0, 10);
}

function formatSimpleTaskBlock(task: Task, label = 'Task'): string {
  const fields = taskDescriptionFieldsFromTask(task);
  const sections = [
    `${label}: ${task.title}`,
    `Business description: ${fields.businessDescription ?? 'No description'}`,
    `Plan / code description: ${fields.planCodeDescription ?? 'No description'}`,
    `Test description: ${fields.testDescription ?? 'No description'}`,
    `Due date: ${formatSimpleDueDate(task.dueDate)}`,
  ];
  return sections.join('\n');
}

export function formatTaskCopyText(task: Task, subtasks?: Task[]): string {
  const blocks = [formatSimpleTaskBlock(task)];
  for (const subtask of subtasks ?? []) {
    blocks.push(formatSimpleTaskBlock(subtask, 'Subtask'));
  }
  return blocks.join('\n\n');
}

export interface TaskSmartCopyContext {
  organizationId: string;
  projectId: string;
  organizationName?: string;
  projectName?: string;
  parentDisplayId?: string;
  subtasks?: Task[];
}

function formatSmartCopyFlags(task: Task, context: TaskSmartCopyContext): string[] {
  const subtasks = context.subtasks ?? [];
  const lines = [
    `- display_id: ${task.displayId}`,
    `- title: ${task.title}`,
    `- status: ${task.status}`,
    `- is_bug: ${Boolean(task.isBug)}`,
    `- has_subtasks: ${subtasks.length > 0}`,
  ];
  if (context.parentDisplayId) {
    lines.push(`- parent_display_id: ${context.parentDisplayId}`);
  }
  return lines;
}

const reviewStop = 'REVIEW ONLY — STOP. Show current evidence and alternatives, then wait for a human decision. Never execute or edit from this task.';

function formatSmartCopyRetrieveHint(task: Task): string[] {
  const lines = [
    'Retrieve the live plan with Arc Todo MCP. Do not treat this paste as the execution plan.',
    `get_task(task_id="${task.displayId}", include="plan")`,
  ];
  if (task.metadata?.reviewOnly === true) lines.unshift(reviewStop);
  if (task.isBug) {
    lines.push(
      'If is_bug: also fetch include="qa" plus comments/evidence as needed before fixing.',
    );
  }
  return lines;
}

export function formatTaskSmartCopyText(
  task: Task,
  context: TaskSmartCopyContext,
): string {
  return [
    '# Arc Todo Smart Copy',
    '',
    ...formatSmartCopyFlags(task, context),
    '',
    ...formatSmartCopyRetrieveHint(task),
  ].join('\n');
}

export async function copyTextToClipboard(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      // ponytail: fallback for non-secure contexts and denied permissions
    }
  }

  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.left = '-9999px';
  textarea.style.top = '0';
  // A modal dialog makes the rest of the page inert: a field outside it cannot be selected,
  // and the browser still answers that it copied.
  const focused = document.activeElement as HTMLElement | null;
  (focused?.closest('dialog') ?? document.body).appendChild(textarea);
  textarea.select();
  textarea.setSelectionRange(0, text.length);

  const copied = document.execCommand('copy');
  textarea.remove();
  focused?.focus?.();

  if (!copied) {
    throw new Error('Copy failed');
  }
}

export async function copyTaskToClipboard(task: Task, subtasks?: Task[]): Promise<void> {
  await copyTextToClipboard(formatTaskCopyText(task, subtasks));
}

export async function copyTaskSmartToClipboard(
  task: Task,
  context: TaskSmartCopyContext,
): Promise<void> {
  await copyTextToClipboard(formatTaskSmartCopyText(task, context));
}

export interface TaskBatchSmartCopyItem {
  task: Task;
  context: TaskSmartCopyContext;
}

function formatBatchTaskRow(
  item: TaskBatchSmartCopyItem,
  index: number,
  extraFlag?: string,
): string {
  const hasSubtasks = (item.context.subtasks ?? []).length > 0;
  const flags = [`has_subtasks: ${hasSubtasks}`];
  if (extraFlag) {
    flags.push(extraFlag);
  }
  return `${index + 1}. ${item.task.displayId} — ${item.task.title} — ${flags.join(' — ')}`;
}

/**
 * Multi-task Smart Copy for `arc-todo-batch-execute`.
 * Manager-brief packet: the receiving agent runs one subagent per task,
 * grouped into feature, bug, and improve sections (empty `testDescription`).
 * Throws if `items.length` is 0. No upper cap.
 */
export function formatTasksBatchSmartCopyText(
  items: TaskBatchSmartCopyItem[],
): string {
  if (items.length === 0) {
    throw new Error('Batch Smart Copy requires at least one task');
  }

  const reviews = items.filter(item => item.task.metadata?.reviewOnly === true);
  if (reviews.length) {
    const work = items.filter(item => item.task.metadata?.reviewOnly !== true);
    return [
      work.length ? formatTasksBatchSmartCopyText(work) : '# Arc Todo Batch Smart Copy',
      '## Review only',
      reviewStop,
      ...reviews.map(({task}) => `get_task(task_id="${task.displayId}", include="plan")`),
    ].join('\n') + '\n';
  }

  const needsImprove = (item: TaskBatchSmartCopyItem) =>
    !item.task.testDescription?.trim();
  const improve = items.filter(needsImprove);
  const features = items.filter(
    (item) => !needsImprove(item) && !item.task.isBug,
  );
  const bugs = items.filter((item) => !needsImprove(item) && item.task.isBug);

  const lines: string[] = [
    '# Arc Todo Batch Smart Copy',
    '',
    'You are the manager agent for this batch. Each task below runs in its own subagent — you know what each subagent is doing and report a combined index when they return.',
    'Run `arc-todo-batch-execute` for any mix of sections. Invocation is the go-ahead: no confirm step, no continue.',
    'Spawn every independent card in parallel at once, each worker in its own git worktree. Only hard dependencies (`[after #N]`, `Depends on #...`) wait; same-file overlap is allowed. Parent merges via one merge worker. Bugs stay flagged until a successful /push-deploy.',
    '',
    'Do not treat this paste as the execution plan. Each subagent retrieves its live plan with Arc Todo MCP:',
    'get_task(task_id="<display_id>", include="plan")',
  ];

  if (features.length > 0) {
    lines.push(
      '',
      '## Execute — features / tasks',
      'Command: `arc-todo-batch-execute`',
      ...features.map((item, index) => formatBatchTaskRow(item, index)),
    );
  }

  if (bugs.length > 0) {
    lines.push(
      '',
      '## Execute — bug fixes / retests',
      'Command: `arc-todo-batch-execute`',
      ...bugs.map((item, index) => formatBatchTaskRow(item, index)),
      '',
      'Bug subagents also fetch include="qa" plus comments/evidence before fixing.',
    );
  }

  if (improve.length > 0) {
    lines.push(
      '',
      '## Improve — missing QA checklist',
      'Command: `arc-todo-batch-execute`',
      ...improve.map((item, index) =>
        formatBatchTaskRow(item, index, 'missing: qa_checklist'),
      ),
    );
  }

  return lines.join('\n') + '\n';
}

export async function copyTasksBatchSmartToClipboard(
  items: TaskBatchSmartCopyItem[],
): Promise<void> {
  await copyTextToClipboard(formatTasksBatchSmartCopyText(items));
}
