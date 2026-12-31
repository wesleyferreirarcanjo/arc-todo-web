import { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useDraggable } from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import { motion } from 'framer-motion';
import type { CSSProperties, MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import {
  Button,
  ConfirmDialog,
  Dialog,
  Field,
  Icon,
  IconButton,
  MenuRow,
  Popover,
  Pressable,
  Select,
  Toast,
} from 'arc-frontend/react';
import type { CreateTaskInput, Task, TaskCategory, TaskCriticity, TaskStatus, TaskWithContext, UpdateTaskInput } from '../types/todo';
import { mergeSubtaskProgress, listParentCandidates, splitSubtasksByParentStatus } from '../lib/tasks/taskTree';
import {
  buildTaskMetadataInput,
  codingMetadataFormFromTask,
  type CodingMetadataFormState,
} from '../lib/tasks/taskCategory';
import {
  buildTaskDescriptionInput,
  taskDescriptionFormFromTask,
  type TaskDescriptionFormState,
} from '../lib/tasks/taskDescriptions';
import {
  computeQaChecklistProgress,
  getTaskBugBadgeLabel,
  normalizeQaChecklistState,
} from '../lib/tasks/taskQaChecklist';
import { ReviewActions } from './ReviewActions';
import { useCardVerification } from './BoardVerification';
import { getAdjacentStatus } from '../lib/tasks/adjacentStatus';
import {
  isSmartCopyStatus,
  TASK_STATUS_OPTIONS,
  formatTaskStatusLabel,
} from '../lib/tasks/taskStatus';
import { vibrateSafe } from '../lib/ui/haptics';
import { scatterBounceFromId, type ScatterStage } from '../lib/ui/scatterLights';
import { useAgentRuns } from '../hooks/useAgentRuns';
import { useDeferredDelete } from '../hooks/useDeferredDelete';
import { BOARD_MOBILE_QUERY, useMediaQuery } from '../hooks/useMediaQuery';
import { useAuth } from '../context/AuthContext';
import { useChat } from '../context/ChatContext';
import { useSmartCopyBasket } from '../context/SmartCopyBasketContext';
import { copyTaskSmartToClipboard, copyTaskToClipboard } from '../lib/taskCopy';
import { useMotionTransition } from '../lib/motion/useMotionTransition';
import { DURATION_BASE } from '../lib/motion/variants';
import { useStatusMoveAnimation } from '../lib/motion/StatusMoveAnimationContext';
import { AgentRunPopover } from './AgentRunPopover';
import { EntityScatterLights } from './EntityScatterLights';
import { IosHapticHit } from './IosHapticHit';
import { TaskDetailsModal } from './TaskDetailsModal';
import { DEFAULT_TASK_CATEGORY, TaskCategoryFormFields } from './TaskCategoryFormFields';
import { TaskDescriptionFields } from './TaskDescriptionFields';
import { ReviewWorkflowFields, type ReviewWorkflow } from './ReviewWorkflowFields';
import { TaskForm } from './TaskForm';
import { AssigneeSelect } from './AssigneeSelect';
import { UNASSIGNED_VALUE } from '../lib/users/assigneeDisplay';
import { TaskQaChecklistModal } from './TaskQaChecklistModal';
import { focusAfterDelete } from '../lib/ui/focusAfterDelete';

function formatDueDateForInput(dueDate: string | null): string {
  if (!dueDate) return '';
  return new Date(dueDate).toISOString().slice(0, 10);
}

/** New / Task card footer: project dot + display ID left, priority right. */
function TaskCardFooter({
  task,
  organizationName,
  projectName,
  bugBadgeLabel,
  agentChip,
}: {
  task: Task;
  organizationName?: string;
  projectName?: string;
  bugBadgeLabel?: string | null;
  /** Live "AI working" marker (BR-AGENT-01). */
  agentChip?: ReactNode;
}) {
  const context = [organizationName, projectName].filter(Boolean).join(' / ');
  return (
    <div className="task-context-badges">
      <div className="task-context-badges-main" title={context || undefined}>
        {context ? (
          <>
            <span className="task-card-project-dot" aria-hidden="true" />
            <span className="sr-only">{context}</span>
          </>
        ) : null}
        {task.displayId && (
          <span className="task-display-id" title={task.displayId}>
            {task.displayId}
          </span>
        )}
      </div>
      <div className="task-context-badges-meta">
        {agentChip}
        {bugBadgeLabel && (
          <span
            className={`task-bug-badge${bugBadgeLabel === 'Bug resolvido' ? ' is-resolved' : ''}`}
          >
            {bugBadgeLabel}
          </span>
        )}
        <span className="task-card-priority">{task.criticity}</span>
      </div>
    </div>
  );
}

function resetScatterPointer(card: HTMLElement) {
  card.style.removeProperty('--scatter-mx');
  card.style.removeProperty('--scatter-my');
}

export function SubtaskProgressRing({
  done,
  total,
}: {
  done: number;
  total: number;
}) {
  const size = 11;
  const stroke = 1.75;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const progress = total > 0 ? Math.min(Math.max(done / total, 0), 1) : 0;
  const dashOffset = circumference * (1 - progress);
  const center = size / 2;

  return (
    <svg
      className="subtask-progress-ring"
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      aria-hidden="true"
    >
      <circle
        className="subtask-progress-ring-track"
        cx={center}
        cy={center}
        r={radius}
        fill="none"
        strokeWidth={stroke}
      />
      <circle
        className="subtask-progress-ring-fill"
        cx={center}
        cy={center}
        r={radius}
        fill="none"
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={dashOffset}
        transform={`rotate(-90 ${center} ${center})`}
      />
    </svg>
  );
}

function QaChecklistProgress({
  displayId,
  done,
  total,
  clickable,
  onClick,
}: {
  displayId: string;
  done: number;
  total: number;
  clickable: boolean;
  onClick?: (event: ReactMouseEvent<HTMLButtonElement>) => void;
}) {
  const progress = total > 0 ? Math.min(Math.max(done / total, 0), 1) : 0;
  const label = `Ver checklist, QA ${done}/${total}`;
  const style = { '--qa-progress': progress } as CSSProperties;
  const inner = (
    <>
      <span className="task-card-qa-progress-fill" aria-hidden="true" />
      <span className="task-card-qa-progress-well" aria-hidden="true" />
      <Icon name="clipboard" className="task-card-action-icon" />
      {clickable ? (
        <span className="task-card-action-tooltip" role="tooltip">
          Ver checklist
        </span>
      ) : null}
    </>
  );

  if (clickable) {
    return (
      <Pressable
        className="task-card-action-btn task-card-qa-progress"
        aria-label={`${label} · ${displayId}`}
        aria-haspopup="dialog"
        style={style}
        onClick={onClick}
      >
        {inner}
      </Pressable>
    );
  }

  return (
    <span className="task-card-qa-progress" aria-label={label} style={style}>
      {inner}
    </span>
  );
}

function DoneLightHold() {
  return (
    <span className="task-card-qa-progress task-card-done-hold" aria-hidden="true">
      <span className="task-card-qa-progress-fill" aria-hidden="true" />
      <span className="task-card-qa-progress-well" aria-hidden="true" />
      <Icon name="check" className="task-card-action-icon" />
    </span>
  );
}


interface TaskCardProps {
  task: Task;
  subtasks?: Task[];
  isSubtask?: boolean;
  isDetachedSubtask?: boolean;
  parentDisplayId?: string;
  organizationId?: string;
  projectId?: string;
  organizationName?: string;
  projectName?: string;
  accentColor?: string;
  draggable?: boolean;
  isDragging?: boolean;
  isMoving?: boolean;
  draggingTaskId?: string;
  compact?: boolean;
  onUpdate: (id: string, input: Partial<UpdateTaskInput>, replaced?: Task) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onCreateSubtask?: (parentId: string, input: CreateTaskInput) => Promise<void>;
  onSetParent?: (taskId: string, parentId: string | null) => Promise<void>;
  parentCandidates?: Task[];
  chatContextScope?: {
    organizationId: string;
    projectId: string;
  };
  parentScatterStage?: ScatterStage | null;
}

const criticityOptions: { value: TaskCriticity; label: string }[] = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
  { value: 'critical', label: 'Critical' },
];

export function TaskCard({
  task,
  subtasks = [],
  isSubtask = false,
  isDetachedSubtask = false,
  parentDisplayId,
  organizationId,
  projectId,
  organizationName,
  projectName,
  accentColor,
  draggable = false,
  isDragging = false,
  isMoving = false,
  draggingTaskId,
  compact = false,
  onUpdate,
  onDelete,
  onCreateSubtask,
  onSetParent,
  parentCandidates = [],
  chatContextScope,
  parentScatterStage = null,
}: TaskCardProps) {
  const { isAdmin } = useAuth();
  const verification = useCardVerification(task, organizationId);
  const { requestTaskInsert, requestTaskRemove, isTaskReferenced } = useChat();
  const {
    isInBasket: isInSmartCopyBasket,
    toggleTask: toggleSmartCopyBasket,
  } = useSmartCopyBasket();
  const { base, reducedMotion } = useMotionTransition();
  const { shouldAnimateStatusMove, markStatusMove } = useStatusMoveAnimation();
  const animateStatusMove = shouldAnimateStatusMove(task.id);
  const menuTriggerRef = useRef<HTMLButtonElement>(null);
  const [contextMenuAnchor, setContextMenuAnchor] = useState<HTMLSpanElement | null>(null);
  const [detailsModalOpen, setDetailsModalOpen] = useState(false);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [subtaskModalOpen, setSubtaskModalOpen] = useState(false);
  const [setParentModalOpen, setSetParentModalOpen] = useState(false);
  const [qaChecklistOpen, setQaChecklistOpen] = useState(false);
  /** A right click opens the menu at the pointer, the card button opens it beside itself. */
  const [overlayMenu, setOverlayMenu] = useState<'kebab' | { x: number; y: number } | null>(null);
  const [copyTooltip, setCopyTooltip] = useState('Copy task');
  const [smartCopyTooltip, setSmartCopyTooltip] = useState('Smart copy');
  const [title, setTitle] = useState(task.title);
  const [descriptions, setDescriptions] = useState<TaskDescriptionFormState>(() =>
    taskDescriptionFormFromTask(task),
  );
  const [status, setStatus] = useState<TaskStatus>(task.status);
  const [criticity, setCriticity] = useState<TaskCriticity>(task.criticity);
  const [dueDate, setDueDate] = useState(formatDueDateForInput(task.dueDate));
  const [category, setCategory] = useState<TaskCategory>(task.category ?? DEFAULT_TASK_CATEGORY);
  const [workflow, setWorkflow] = useState<ReviewWorkflow | null>(null);
  const [coding, setCoding] = useState<CodingMetadataFormState>(() =>
    codingMetadataFormFromTask(task.metadata),
  );
  const [parentTaskId, setParentTaskId] = useState(task.parentTaskId ?? '');
  const [assigneeId, setAssigneeId] = useState(task.assigneeId ?? UNASSIGNED_VALUE);
  const [selectedParentId, setSelectedParentId] = useState(task.parentTaskId ?? '');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [swipeOffset, setSwipeOffset] = useState(0);
  const [swipeHint, setSwipeHint] = useState<string | null>(null);
  const swipeRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    locked: 'horizontal' | 'vertical' | null;
  } | null>(null);
  const scatterRafRef = useRef<number | null>(null);
  const isMobileBoard = useMediaQuery(BOARD_MOBILE_QUERY);

  async function finalizeDelete() {
    setDeleting(true);
    try {
      await onDelete(task.id);
    } finally {
      setDeleting(false);
    }
  }

  const deferredDelete = useDeferredDelete(finalizeDelete);

  const menusOpen = overlayMenu !== null;
  const actionMenuOpen = overlayMenu === 'kebab';
  const isInteractionLocked =
    detailsModalOpen ||
    editModalOpen ||
    subtaskModalOpen ||
    setParentModalOpen ||
    qaChecklistOpen ||
    menusOpen;
  const resolvedOrganizationId = organizationId ?? chatContextScope?.organizationId;
  const resolvedProjectId = projectId ?? chatContextScope?.projectId;
  const canOpenDetails = Boolean(resolvedOrganizationId && resolvedProjectId);
  const agentRun = useAgentRuns(resolvedOrganizationId, resolvedProjectId).find((run) => run.task_id === task.id);
  const isDraggable = draggable && !isInteractionLocked;

  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    isDragging: isDndDragging,
  } = useDraggable({
    id: task.id,
    disabled: !isDraggable,
  });

  const dragStyle: CSSProperties | undefined =
    transform && !isDragging
      ? { transform: CSS.Translate.toString(transform) }
      : undefined;

  function closeActionMenus() {
    setOverlayMenu(null);
  }

  function resetEditFields() {
    setTitle(task.title);
    setDescriptions(taskDescriptionFormFromTask(task));
    setStatus(task.status);
    setCriticity(task.criticity);
    setDueDate(formatDueDateForInput(task.dueDate));
    setCategory(task.category ?? DEFAULT_TASK_CATEGORY);
    setWorkflow((task.metadata?.reviewWorkflow as ReviewWorkflow | undefined) ?? null);
    setCoding(codingMetadataFormFromTask(task.metadata));
    setParentTaskId(task.parentTaskId ?? '');
    setAssigneeId(task.assigneeId ?? UNASSIGNED_VALUE);
    setSelectedParentId(task.parentTaskId ?? '');
  }

  function handleStartEdit() {
    resetEditFields();
    closeActionMenus();
    setDetailsModalOpen(false);
    setEditModalOpen(true);
  }

  function handleOpenDetails() {
    vibrateSafe(10);
    setDetailsModalOpen(true);
  }

  function handleCardDoubleClick(event: ReactMouseEvent<HTMLElement>) {
    if (!canOpenDetails) {
      return;
    }

    const target = event.target as HTMLElement;
    if (
      target.closest(
        'button, a, input, select, textarea, label, [role="menu"], .task-card-actions, .task-card-copy-actions',
      )
    ) {
      return;
    }

    event.stopPropagation();
    handleOpenDetails();
  }

  function handleCardContextMenu(event: ReactMouseEvent<HTMLElement>) {
    const target = event.target as HTMLElement;
    if (
      target.closest(
        'input, select, textarea, label, [role="menu"]',
      )
    ) {
      return;
    }

    // Nested TaskCard handles its own contextmenu; don't bubble to parent card.
    const nestedCard = target.closest('.task-card');
    if (nestedCard && nestedCard !== event.currentTarget) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    setOverlayMenu({ x: event.clientX, y: event.clientY });
  }

  async function handleCopyTask() {
    try {
      await copyTaskToClipboard(task, isSubtask ? undefined : resolvedSubtasks);
      setCopyTooltip('Copied');
      window.setTimeout(() => setCopyTooltip('Copy task'), 2000);
    } catch {
      setCopyTooltip('Copy failed');
      window.setTimeout(() => setCopyTooltip('Copy task'), 2500);
    }
  }

  async function handleSmartCopyTask() {
    if (!resolvedOrganizationId || !resolvedProjectId) {
      return;
    }

    try {
      await copyTaskSmartToClipboard(task, {
        organizationId: resolvedOrganizationId,
        projectId: resolvedProjectId,
        organizationName,
        projectName,
        parentDisplayId,
        subtasks: isSubtask ? undefined : resolvedSubtasks,
      });
      setSmartCopyTooltip('Smart copied');
      window.setTimeout(() => setSmartCopyTooltip('Smart copy'), 2000);
    } catch {
      setSmartCopyTooltip('Copy failed');
      window.setTimeout(() => setSmartCopyTooltip('Smart copy'), 2500);
    }
  }

  function handleToggleSmartCopyBasket() {
    if (!resolvedOrganizationId || !resolvedProjectId) {
      return;
    }

    closeActionMenus();
    toggleSmartCopyBasket(task, {
      organizationId: resolvedOrganizationId,
      projectId: resolvedProjectId,
      organizationName,
      projectName,
      parentDisplayId,
      subtasks: isSubtask ? undefined : resolvedSubtasks,
    });
  }

  function handleCancelEdit() {
    resetEditFields();
    setEditModalOpen(false);
  }

  function handleCodingChange(
    field: keyof CodingMetadataFormState,
    value: string,
  ) {
    setCoding((current) => ({ ...current, [field]: value }));
  }

  function handleDescriptionChange(
    field: keyof TaskDescriptionFormState,
    value: string,
  ) {
    setDescriptions((current) => ({ ...current, [field]: value }));
  }

  async function handleSave() {
    if (!title.trim()) return;

    setSaving(true);
    try {
      const metadata =
        category === 'coding'
          ? buildTaskMetadataInput(category, coding) ?? {}
          : {};
      await onUpdate(task.id, {
        title: title.trim(),
        ...buildTaskDescriptionInput(descriptions),
        status,
        criticity,
        dueDate: dueDate || null,
        parentTaskId: parentTaskId || null,
        ...(isAdmin ? { assigneeId: assigneeId || null } : {}),
        category,
        metadata: workflow || task.metadata?.reviewWorkflow ? { ...metadata, reviewWorkflow: workflow } : metadata,
      });
      setEditModalOpen(false);
    } finally {
      setSaving(false);
    }
  }

  function handleDelete() {
    closeActionMenus();
    deferredDelete.requestDelete();
  }

  async function handleSwipeStatus(direction: 'next' | 'previous') {
    const result = getAdjacentStatus(task.status, direction);
    if (result.clamped) {
      setSwipeHint(
        direction === 'next' ? 'Already at Done' : 'Already at To Do',
      );
      window.setTimeout(() => setSwipeHint(null), 1200);
      vibrateSafe(8);
      return;
    }

    try {
      await onUpdate(task.id, { status: result.status });
      markStatusMove(task.id);
      vibrateSafe(14);
    } catch {
      setSwipeHint('Could not update status');
      window.setTimeout(() => setSwipeHint(null), 1500);
    }
  }

  function handleSwipePointerDown(event: ReactPointerEvent<HTMLElement>) {
    if (!isMobileBoard || isInteractionLocked || isDraggable) return;
    if (event.button !== 0) return;
    const target = event.target as HTMLElement;
    if (target.closest('button, a, input, select, textarea, [role="menuitem"]')) {
      return;
    }
    swipeRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      locked: null,
    };
    setSwipeOffset(0);
  }

  function handleSwipePointerMove(event: ReactPointerEvent<HTMLElement>) {
    const swipe = swipeRef.current;
    if (!swipe || swipe.pointerId !== event.pointerId) return;

    const dx = event.clientX - swipe.startX;
    const dy = event.clientY - swipe.startY;

    if (!swipe.locked) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      swipe.locked = Math.abs(dx) > Math.abs(dy) ? 'horizontal' : 'vertical';
      if (swipe.locked === 'vertical') {
        swipeRef.current = null;
        setSwipeOffset(0);
        return;
      }
    }

    if (swipe.locked === 'horizontal') {
      event.preventDefault();
      setSwipeOffset(Math.max(-80, Math.min(80, dx)));
    }
  }

  function handleSwipePointerUp(event: ReactPointerEvent<HTMLElement>) {
    const swipe = swipeRef.current;
    if (!swipe || swipe.pointerId !== event.pointerId) return;
    const dx = event.clientX - swipe.startX;
    swipeRef.current = null;
    setSwipeOffset(0);

    if (swipe.locked !== 'horizontal' || Math.abs(dx) < 56) {
      return;
    }

    void handleSwipeStatus(dx > 0 ? 'next' : 'previous');
  }

  function handleSwipePointerCancel(event: ReactPointerEvent<HTMLElement>) {
    if (swipeRef.current?.pointerId === event.pointerId) {
      swipeRef.current = null;
      setSwipeOffset(0);
    }
  }

  function handleScatterPointerMove(event: ReactPointerEvent<HTMLElement>) {
    if (reducedMotion || isInteractionLocked) {
      return;
    }

    const card = event.currentTarget;
    if (!card.classList.contains('has-scatter-lights') || card.classList.contains('is-done-stage')) {
      return;
    }

    if (typeof window !== 'undefined' && !window.matchMedia('(hover: hover)').matches) {
      return;
    }

    const { clientX, clientY } = event;
    if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) {
      return;
    }
    if (scatterRafRef.current != null) {
      cancelAnimationFrame(scatterRafRef.current);
    }

    scatterRafRef.current = requestAnimationFrame(() => {
      scatterRafRef.current = null;
      const rect = card.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) {
        return;
      }
      card.style.setProperty(
        '--scatter-mx',
        `${((clientX - rect.left) / rect.width) * 100}%`,
      );
      card.style.setProperty(
        '--scatter-my',
        `${((clientY - rect.top) / rect.height) * 100}%`,
      );
    });
  }

  function handleScatterPointerLeave(event: ReactPointerEvent<HTMLElement>) {
    if (scatterRafRef.current != null) {
      cancelAnimationFrame(scatterRafRef.current);
      scatterRafRef.current = null;
    }
    resetScatterPointer(event.currentTarget);
  }

  function handleCardPointerMove(event: ReactPointerEvent<HTMLElement>) {
    handleScatterPointerMove(event);
    handleSwipePointerMove(event);
  }

  function handleCardPointerLeave(event: ReactPointerEvent<HTMLElement>) {
    handleScatterPointerLeave(event);
  }

  function handleCardPointerCancel(event: ReactPointerEvent<HTMLElement>) {
    handleScatterPointerLeave(event);
    handleSwipePointerCancel(event);
  }

  function stopCardPointer(event: ReactPointerEvent<HTMLElement> | ReactMouseEvent<HTMLElement>) {
    event.stopPropagation();
  }

  function resolveChatContextTask(): TaskWithContext | null {
    const candidate = task as TaskWithContext;

    if (
      candidate.organization?.id &&
      candidate.project?.id &&
      'organization' in task &&
      'project' in task
    ) {
      return candidate;
    }

    if (!chatContextScope) {
      return null;
    }

    return {
      ...task,
      organization: {
        id: chatContextScope.organizationId,
        name: organizationName ?? '',
        slug: '',
      },
      project: {
        id: chatContextScope.projectId,
        name: projectName ?? '',
        organizationId: chatContextScope.organizationId,
        color: accentColor ?? '',
        acronym: task.displayId?.slice(1, 4) ?? '',
      },
    };
  }

  function handleChatContextAction(event: ReactMouseEvent<HTMLElement> | ReactPointerEvent<HTMLElement>) {
    const contextTask = resolveChatContextTask();
    if (!contextTask) {
      return;
    }

    if (event.shiftKey) {
      event.preventDefault();
      event.stopPropagation();
      if (isTaskReferenced(task.id)) {
        requestTaskRemove(task.id);
      }
      return;
    }

    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      event.stopPropagation();
      void requestTaskInsert(contextTask);
    }
  }

  function handleCardPointerDown(event: ReactPointerEvent<HTMLElement>) {
    if (event.button !== 0) {
      return;
    }

    if (event.ctrlKey || event.metaKey || event.shiftKey) {
      handleChatContextAction(event);
      return;
    }

    handleSwipePointerDown(event);
  }

  const draggableProps = useMemo(() => {
    if (!isDraggable) {
      return {
        onPointerDown: handleCardPointerDown,
      };
    }

    return {
      ...attributes,
      onPointerDown: (event: ReactPointerEvent<HTMLElement>) => {
        handleCardPointerDown(event);

        if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey) {
          return;
        }

        listeners?.onPointerDown?.(event);
      },
    };
  }, [attributes, isDraggable, listeners]);

  const inChatContext = isTaskReferenced(task.id);
  const chatContextTask = resolveChatContextTask();
  const subtaskProgress = mergeSubtaskProgress(task.subtaskProgress);
  const checklistProgress =
    task.qaChecklistProgress ??
    computeQaChecklistProgress(
      task.testDescription,
      normalizeQaChecklistState(task.qaChecklistState),
    );
  const resolvedSubtasks =
    subtasks.length > 0 ? subtasks : (task.subtasks ?? []);
  const { nested: nestedSubtasks, detached: detachedSubtasks } =
    splitSubtasksByParentStatus(task.status, resolvedSubtasks);
  const detachedSubtaskCount = detachedSubtasks.length;
  const availableParents = listParentCandidates(
    parentCandidates,
    task.id,
    task.projectId,
  );
  const canSetParent =
    Boolean(onSetParent) &&
    resolvedSubtasks.length === 0 &&
    availableParents.length > 0;
  const canAddSubtask = Boolean(onCreateSubtask) && !isSubtask;
  const qaProgress =
    task.status === 'dev_test' || task.status === 'qa_test'
      ? checklistProgress
      : null;
  const showQaStage =
    Boolean(qaProgress) && (!isSubtask || isDetachedSubtask) &&
    (!verification || verification.legacy);
  const qaProgressRatio =
    qaProgress && qaProgress.total > 0
      ? Math.min(Math.max(qaProgress.done / qaProgress.total, 0), 1)
      : 0;
  const subtaskProgressRatio =
    !isSubtask && subtaskProgress && subtaskProgress.total > 0
      ? Math.min(Math.max(subtaskProgress.done / subtaskProgress.total, 0), 1)
      : 0;
  const scatterBounce =
    isSubtask && !isDetachedSubtask && parentScatterStage
      ? scatterBounceFromId(task.id, parentScatterStage)
      : null;

  const cardStyle = {
    ...(accentColor ? ({ '--entity-accent': accentColor } as CSSProperties) : null),
    ...(showQaStage ? ({ '--qa-progress': qaProgressRatio } as CSSProperties) : null),
    ...(!isSubtask && subtaskProgress
      ? ({ '--subtask-progress': subtaskProgressRatio } as CSSProperties)
      : null),
    ...(scatterBounce
      ? ({
          '--scatter-bounce-x': `${scatterBounce.x}%`,
          '--scatter-bounce-y': `${scatterBounce.y}%`,
          '--scatter-bounce-opacity': String(scatterBounce.o),
        } as CSSProperties)
      : null),
    ...dragStyle,
    ...(swipeOffset
      ? {
          transform: `${dragStyle?.transform ? `${dragStyle.transform} ` : ''}translateX(${swipeOffset}px)`,
        }
      : null),
    ...(isMobileBoard && !isDraggable ? { touchAction: 'pan-y' as const } : null),
  } as CSSProperties | undefined;

  const showAsDragging = isDragging || isDndDragging;
  const showChatHint = Boolean(
    (!isSubtask || isDetachedSubtask) && chatContextTask,
  );
  const showSmartCopy =
    isSmartCopyStatus(task.status) &&
    Boolean(resolvedOrganizationId && resolvedProjectId);
  const showSmartCopyBasketAction =
    showSmartCopy && (!isSubtask || isDetachedSubtask);
  const inSmartCopyBasket = isInSmartCopyBasket(task.id);
  const showDoneHold =
    task.status === 'done' && (!isSubtask || isDetachedSubtask);
  const showCornerActions =
    (!isSubtask || isDetachedSubtask) &&
    (Boolean(qaProgress) || showSmartCopy || showDoneHold);
  const showParentSubtaskMeta =
    !compact &&
    !isSubtask &&
    (Boolean(subtaskProgress) || detachedSubtaskCount > 0);
  const showSubtaskSection =
    !compact &&
    !isSubtask &&
    (nestedSubtasks.length > 0 || showParentSubtaskMeta);
  const scatterStage: ScatterStage | null = (() => {
    if (!accentColor || (isSubtask && !isDetachedSubtask)) {
      return null;
    }
    if (showQaStage && task.status === 'dev_test') {
      return 'dev_test';
    }
    if (showQaStage && task.status === 'qa_test') {
      return 'qa_test';
    }
    if (showDoneHold) {
      return 'done';
    }
    if (task.status === 'todo' || task.status === 'in_progress') {
      return task.status;
    }
    return null;
  })();
  const showScatterLights =
    scatterStage != null && (scatterStage !== 'done' || showSubtaskSection);
  const scatterLoose =
    !showSubtaskSection && (scatterStage === 'todo' || scatterStage === 'in_progress');

  const taskMenuItems = (
    <>
      {canOpenDetails && isSubtask && !isDetachedSubtask && (
        <MenuRow
          icon="eye"
          label="View details"
          onSelect={() => {
            closeActionMenus();
            handleOpenDetails();
          }}
        />
      )}

      <MenuRow icon="pencil" label="Edit" onSelect={handleStartEdit} />

      <MenuRow
        icon="copy"
        label={copyTooltip}
        onSelect={() => {
          closeActionMenus();
          void handleCopyTask();
        }}
      />

      {showSmartCopyBasketAction && (
        <MenuRow
          icon="copy"
          label={inSmartCopyBasket ? 'Remove from Smart Copy' : 'Add to Smart Copy'}
          onSelect={handleToggleSmartCopyBasket}
        />
      )}

      {canAddSubtask && (
        <MenuRow
          label="Add subtask"
          onSelect={() => {
            closeActionMenus();
            setSubtaskModalOpen(true);
          }}
        />
      )}

      {canSetParent && (
        <MenuRow
          label="Set parent task"
          onSelect={() => {
            closeActionMenus();
            setSelectedParentId(task.parentTaskId ?? '');
            setSetParentModalOpen(true);
          }}
        />
      )}

      {isSubtask && onSetParent && (
        <MenuRow
          label="Detach from parent"
          onSelect={() => {
            closeActionMenus();
            void onSetParent(task.id, null);
          }}
        />
      )}

      <MenuRow
        icon="trash"
        tone="danger"
        label={deleting ? 'Deleting...' : 'Delete'}
        disabled={deleting}
        onSelect={() => void handleDelete()}
      />
    </>
  );

  const bugBadgeLabel = getTaskBugBadgeLabel(task);

  return (
    <>
      {!deferredDelete.toastOpen ? (
      <motion.article
        ref={setNodeRef}
        layout={animateStatusMove ? 'position' : false}
        className={`task-card criticity-${task.criticity}${accentColor ? ' has-accent' : ''}${compact ? ' is-compact' : ''}${showAsDragging ? ' is-dragging' : ''}${isMoving ? ' is-moving' : ''}${isInteractionLocked ? ' has-menu-open' : ''}${inChatContext ? ' is-chat-context' : ''}${inSmartCopyBasket ? ' is-smart-copy-basket' : ''}${showChatHint ? ' has-chat-hint' : ''}${isSubtask ? ' is-subtask' : ''}${isDetachedSubtask ? ' is-detached-subtask' : ''}${showSubtaskSection ? ' has-subtasks' : ''}${showCornerActions ? ' has-corner-actions' : ''}${showQaStage ? ' is-qa-stage' : ''}${showScatterLights ? ' has-scatter-lights' : ''}${scatterStage === 'todo' ? ' is-todo-stage' : ''}${scatterStage === 'in_progress' ? ' is-in-progress-stage' : ''}${scatterStage === 'dev_test' ? ' is-dev-test-stage' : ''}${scatterStage === 'qa_test' ? ' is-qa-test-stage' : ''}${showDoneHold ? ' is-done-stage' : ''}${swipeHint ? ' has-swipe-hint' : ''}${isDraggable ? ' is-draggable' : ''}`}
        data-task-id={task.id}
        data-display-id={task.displayId || undefined}
        data-task-title={task.title}
        data-organization-id={resolvedOrganizationId}
        data-project-id={resolvedProjectId}
        style={cardStyle}
        animate={{ opacity: showAsDragging || isMoving ? 0.55 : 1 }}
        aria-busy={isMoving || undefined}
        whileHover={
          !showAsDragging && !isInteractionLocked && !showScatterLights
            ? {
                y: -1,
                boxShadow: 'var(--shadow-lift)',
                borderColor: 'var(--border-strong)',
              }
            : undefined
        }
        transition={{
          opacity: { duration: showAsDragging ? DURATION_BASE : 0 },
          layout: animateStatusMove ? base : { duration: 0 },
          default: base,
        }}
        onDoubleClick={handleCardDoubleClick}
        onContextMenu={handleCardContextMenu}
        {...draggableProps}
        onPointerMove={handleCardPointerMove}
        onPointerUp={handleSwipePointerUp}
        onPointerCancel={handleCardPointerCancel}
        onPointerLeave={handleCardPointerLeave}
      >
        {showScatterLights && scatterStage && scatterStage !== 'done' ? (
          <EntityScatterLights
            seed={task.id}
            stage={scatterStage}
            loose={scatterLoose}
          />
        ) : null}
        {swipeHint ? (
          <span className="task-card-swipe-hint" role="status">
            {swipeHint}
          </span>
        ) : null}
        {task.displayId && isSubtask && !isDetachedSubtask && (
          <span className="task-display-id" title={task.displayId}>
            {task.displayId}
          </span>
        )}

        {isDetachedSubtask && parentDisplayId && (
          <p
            className="task-subtask-parent-chip"
            title={`Subtask of ${parentDisplayId}`}
          >
            Subtask of {parentDisplayId}
          </p>
        )}

        <div
          className="task-card-actions"
          onPointerDown={stopCardPointer}
          onClick={stopCardPointer}
        >
          {canOpenDetails && (!isSubtask || isDetachedSubtask) && (
            <Pressable
              className="task-card-action-btn ios-haptic-host"
              aria-label={`View details · ${task.displayId}`}
              aria-haspopup="dialog"
              onClick={handleOpenDetails}
            >
              <Icon name="eye" className="task-card-action-icon" />
              <span className="task-card-action-tooltip" role="tooltip">
                View details
              </span>
              <IosHapticHit />
            </Pressable>
          )}

          <IconButton
            ref={menuTriggerRef}
            icon="more-vertical"
            label="Task actions"
            variant="quiet"
            size="xs"
            className="task-menu-trigger"
            aria-haspopup="menu"
            aria-expanded={actionMenuOpen}
            onClick={() => setOverlayMenu((current) => (current === 'kebab' ? null : 'kebab'))}
          />
        </div>

        <motion.div
          className="task-card-content"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={base}
        >
          <div className="task-card-header">
            <div className="task-card-heading">
              <h3>{task.title}</h3>
            </div>
            {isSubtask && !isDetachedSubtask && subtaskProgress && (
              <span
                className="subtask-progress-badge"
                style={
                  accentColor
                    ? ({ '--entity-accent': accentColor } as CSSProperties)
                    : undefined
                }
              >
                <SubtaskProgressRing
                  done={subtaskProgress.done}
                  total={subtaskProgress.total}
                />
                {subtaskProgress.done}/{subtaskProgress.total} done
              </span>
            )}
          </div>

          {verification?.label && <motion.p className="task-subtask-summary" key={verification.label}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={base}>{verification.label}</motion.p>}

          {!isSubtask && compact && resolvedSubtasks.length > 0 && (
            <p className="task-subtask-summary">
              {resolvedSubtasks.length} subtask{resolvedSubtasks.length === 1 ? '' : 's'}
              {detachedSubtaskCount > 0
                ? ` · ${detachedSubtaskCount} elsewhere`
                : ''}
            </p>
          )}

          {!compact && (!isSubtask || isDetachedSubtask) && task.dueDate && (
            <div className="task-meta">
              <span>Due: {new Date(task.dueDate).toLocaleDateString()}</span>
            </div>
          )}
        </motion.div>

        {(!isSubtask || isDetachedSubtask) && (
          <TaskCardFooter
            task={task}
            organizationName={organizationName}
            projectName={projectName}
            bugBadgeLabel={bugBadgeLabel}
            agentChip={
              agentRun && resolvedOrganizationId && resolvedProjectId ? (
                <AgentRunPopover run={agentRun} orgId={resolvedOrganizationId} projectId={resolvedProjectId} label="AI working" />
              ) : null
            }
          />
        )}

        {!isSubtask && verification?.plan && verification.enrolled && (
          <ReviewActions task={task} revision={verification.plan.verificationPlan.revision} />
        )}

        {(!isSubtask || isDetachedSubtask) && chatContextTask ? (
          <span className="task-card-tooltip" role="tooltip">
            Ctrl+click insert reference · Shift+click remove
          </span>
        ) : null}

        {showSubtaskSection && (
          <div className="task-subtasks" onPointerDown={stopCardPointer} onClick={stopCardPointer}>
            {showParentSubtaskMeta && (
              <div className="task-subtask-meta">
                {detachedSubtaskCount > 0 && (
                  <span
                    className="task-subtask-elsewhere-badge"
                    title={`${detachedSubtaskCount} subtask${detachedSubtaskCount === 1 ? '' : 's'} in other columns`}
                  >
                    {detachedSubtaskCount} elsewhere
                  </span>
                )}
                {subtaskProgress && (
                  <span
                    className="subtask-progress-badge"
                    style={
                      accentColor
                        ? ({ '--entity-accent': accentColor } as CSSProperties)
                        : undefined
                    }
                  >
                    <SubtaskProgressRing
                      done={subtaskProgress.done}
                      total={subtaskProgress.total}
                    />
                    {subtaskProgress.done}/{subtaskProgress.total} done
                  </span>
                )}
              </div>
            )}
            {nestedSubtasks.map((subtask) => (
              <TaskCard
                key={subtask.id}
                task={subtask}
                isSubtask
                parentDisplayId={task.displayId}
                organizationId={organizationId}
                projectId={projectId}
                organizationName={organizationName}
                projectName={projectName}
                accentColor={accentColor}
                compact={false}
                draggable={isDraggable}
                isDragging={draggingTaskId === subtask.id || draggingTaskId === task.id}
                draggingTaskId={draggingTaskId}
                chatContextScope={chatContextScope}
                parentCandidates={parentCandidates}
                onUpdate={onUpdate}
                onDelete={onDelete}
                onCreateSubtask={onCreateSubtask}
                onSetParent={onSetParent}
                parentScatterStage={scatterStage}
              />
            ))}
          </div>
        )}

        {showCornerActions && (
          <div
            className="task-card-copy-actions"
            onPointerDown={stopCardPointer}
            onClick={stopCardPointer}
          >
            {showSmartCopy && (
              <Pressable
                className="task-card-action-btn task-card-smart-copy-btn"
                aria-label={smartCopyTooltip}
                onClick={(event) => {
                  stopCardPointer(event);
                  void handleSmartCopyTask();
                }}
              >
                <Icon name="copy" className="task-card-action-icon" />
                <span className="task-card-action-tooltip" role="tooltip">
                  {smartCopyTooltip}
                </span>
              </Pressable>
            )}
            {qaProgress && (
              <QaChecklistProgress
                displayId={task.displayId}
                done={qaProgress.done}
                total={qaProgress.total}
                clickable={canOpenDetails}
                onClick={(event) => {
                  stopCardPointer(event);
                  setQaChecklistOpen(true);
                }}
              />
            )}
            {showDoneHold && <DoneLightHold />}
          </div>
        )}

      </motion.article>
      ) : null}

      {overlayMenu &&
        createPortal(
          // React events cross the portal: a press here must not reach the column behind.
          <>
            {overlayMenu !== 'kebab' && (
              <span
                ref={setContextMenuAnchor}
                className="task-context-menu-anchor"
                style={{ left: overlayMenu.x, top: overlayMenu.y }}
              />
            )}
            <Popover
              role="menu"
              label="Task actions"
              anchor={actionMenuOpen ? menuTriggerRef : contextMenuAnchor}
              onClose={closeActionMenus}
              onPointerDown={stopCardPointer}
              onClick={stopCardPointer}
              onContextMenu={(event) => {
                event.preventDefault();
                event.stopPropagation();
              }}
            >
              {taskMenuItems}
            </Popover>
          </>,
          document.body,
        )}

      {canOpenDetails && (qaProgress || qaChecklistOpen) && (
        <TaskQaChecklistModal
          open={qaChecklistOpen}
          onClose={() => setQaChecklistOpen(false)}
          task={task}
          organizationId={resolvedOrganizationId!}
          projectId={resolvedProjectId!}
          accentColor={accentColor}
          onTaskChange={(updated) => void onUpdate(task.id, {}, updated)}
        />
      )}


      {canOpenDetails && (
        <TaskDetailsModal
          open={detailsModalOpen}
          onClose={() => setDetailsModalOpen(false)}
          task={task}
          organizationId={resolvedOrganizationId!}
          projectId={resolvedProjectId!}
          organizationName={organizationName}
          projectName={projectName}
          accentColor={accentColor}
          onEdit={handleStartEdit}
          onTaskSynced={(updated) => void onUpdate(task.id, {}, updated)}
          subtasks={resolvedSubtasks}
          parentDisplayId={parentDisplayId}
        />
      )}

      {!isSubtask && canAddSubtask && (
        <Dialog
          open={subtaskModalOpen}
          onClose={() => setSubtaskModalOpen(false)}
          title={`Add subtask to ${task.title}`}
          className="task-create-modal"
          accentColor={accentColor}
        >
          <TaskForm
            heading="New subtask"
            submitLabel="Add subtask"
            hideHeading
            parentTaskId={task.id}
            defaultCategory={task.category ?? DEFAULT_TASK_CATEGORY}
            organizationId={resolvedOrganizationId}
            projectId={resolvedProjectId}
            onSubmit={async (input) => {
              await onCreateSubtask!(task.id, input);
              setSubtaskModalOpen(false);
            }}
          />
        </Dialog>
      )}

      {canSetParent && (
        <Dialog
          open={setParentModalOpen}
          onClose={() => setSetParentModalOpen(false)}
          title={`Set parent for ${task.title}`}
          className="task-create-modal"
          accentColor={accentColor}
        >
          <form
            className="task-form"
            onSubmit={(event) => {
              event.preventDefault();
              if (!selectedParentId) return;
              void onSetParent!(task.id, selectedParentId).then(() =>
                setSetParentModalOpen(false),
              );
            }}
          >
            <Select
              label="Parent task"
              data-autofocus
              value={selectedParentId}
              placeholder="Choose parent task"
              onSelect={setSelectedParentId}
              options={availableParents.map((parent) => ({
                value: parent.id,
                label: parent.title,
              }))}
            />
            <Button
              type="submit"
              variant="primary"
              disabled={!selectedParentId}
            >
              Set parent
            </Button>
          </form>
        </Dialog>
      )}

      <Dialog
        open={editModalOpen}
        onClose={handleCancelEdit}
        title="Edit task"
        className="task-edit-modal"
        accentColor={accentColor}
      >
        <form
          className="task-edit-form"
          onSubmit={(event) => {
            event.preventDefault();
            void handleSave();
          }}
        >
          <Field
            label="Title"
            type="text"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            required
            data-autofocus
          />

          <TaskDescriptionFields
            reviewMode={verification?.manualTask ? 'assisted' : 'classic'}
            values={descriptions}
            onChange={handleDescriptionChange}
          />

          {!parentTaskId && <ReviewWorkflowFields value={workflow} onChange={setWorkflow}
            inbox={task.inboxWorkflow === true || (task.metadata?.reviewWorkflow as ReviewWorkflow)?.workflowId === 'fictional-inbox'} />}
          <TaskCategoryFormFields
            category={category}
            onCategoryChange={setCategory}
            coding={coding}
            onCodingChange={handleCodingChange}
          />

          <div className="form-row">
            <Select
              label="Status"
              value={status}
              onSelect={(nextStatus) => setStatus(nextStatus as TaskStatus)}
              options={TASK_STATUS_OPTIONS.map(({ value }) => ({
                value, label: formatTaskStatusLabel(value, verification?.enrolled),
              }))}
            />

            <Select
              label="Criticity"
              value={criticity}
              onSelect={(nextCriticity) =>
                setCriticity(nextCriticity as TaskCriticity)
              }
              options={criticityOptions}
            />

            <Field
              label="Due date"
              type="date"
              value={dueDate}
              onChange={(event) => setDueDate(event.target.value)}
            />

            {isAdmin && (
              <AssigneeSelect
                label="Assignee"
                orgId={resolvedOrganizationId}
                projectId={resolvedProjectId}
                value={assigneeId}
                onChange={setAssigneeId}
              />
            )}
          </div>

          {resolvedSubtasks.length === 0 && availableParents.length > 0 && (
            <Select
              label="Parent task"
              value={parentTaskId}
              placeholder="No parent (top-level task)"
              onSelect={setParentTaskId}
              options={[
                { value: '', label: 'No parent (top-level task)' },
                ...availableParents.map((parent) => ({
                  value: parent.id,
                  label: parent.title,
                })),
              ]}
            />
          )}

          <div className="task-edit-form-actions">
            <Button
              variant="quiet"
              disabled={saving}
              onClick={handleCancelEdit}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              disabled={saving || !title.trim()}
            >
              {saving ? 'Saving...' : 'Save'}
            </Button>
          </div>
        </form>
      </Dialog>

      <ConfirmDialog
        open={deferredDelete.confirmOpen}
        title="Delete task"
        description={`Delete ${task.displayId ? `${task.displayId} ` : ''}${task.title}? This cannot be undone.`}
        confirmLabel="Delete task"
        danger
        returnFocus={focusAfterDelete}
        busy={deleting}
        onConfirm={deferredDelete.confirm}
        onCancel={deferredDelete.cancel}
      />

      <Toast
        open={deferredDelete.toastOpen}
        message="Task deleted"
        actionLabel="Undo"
        onAction={deferredDelete.undo}
        onDismiss={deferredDelete.dismiss}
      />
    </>
  );
}

interface TaskCardOverlayProps {
  task: Task;
  organizationName?: string;
  projectName?: string;
  accentColor?: string;
  compact?: boolean;
}

export function TaskCardOverlay({
  task,
  organizationName,
  projectName,
  accentColor,
  compact = false,
}: TaskCardOverlayProps) {
  const cardStyle = accentColor
    ? ({ '--entity-accent': accentColor } as CSSProperties)
    : undefined;

  return (
    <article
      className={`task-card task-card-overlay criticity-${task.criticity}${accentColor ? ' has-accent' : ''}${compact ? ' is-compact' : ''}`}
      style={cardStyle}
    >
      <div className="task-card-header">
        <div className="task-card-heading">
          <h3>{task.title}</h3>
        </div>
      </div>

      <TaskCardFooter
        task={task}
        organizationName={organizationName}
        projectName={projectName}
      />
    </article>
  );
}
