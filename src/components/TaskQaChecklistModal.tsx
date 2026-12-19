import { userMessage, WEB_ERROR } from '../lib/errors/messages';
import { useEffect, useMemo, useRef, useState } from 'react';
import { apiRequest } from '../lib/api/client';
import { Link } from 'react-router-dom';
import {
  createProjectTask,
  deleteTaskEvidence,
  downloadTaskEvidence,
  downloadTaskLog,
  fetchTaskEvidence,
  fetchTaskLogs,
  updateProjectTask,
  uploadTaskEvidence,
} from '../lib/api/todos';
import {
  clipboardMediaKind,
  extractClipboardImage,
} from '../lib/tasks/clipboardImage';
import {
  parseSessionLogText,
  readBlobText,
  type SessionLogView,
} from '../lib/tasks/sessionLogView';
import {
  addChecklistItemImprovementTaskRef,
  buildChecklistTaskUpdate,
  buildImprovementTaskDraft,
  clearChecklistItemBug,
  clearChecklistItemBugNote,
  formatChecklistLabel,
  humanCheckLinks,
  type HumanCheckSummary,
  getChecklistItemNotes,
  normalizeQaChecklistState,
  parseQaChecklistDocument,
  setChecklistItemBugged,
  updateChecklistItemBugNote,
} from '../lib/tasks/taskQaChecklist';
import type { QaChecklistState, Task, TaskEvidence, TaskLog } from '../types/todo';
import { ConfirmDialog } from './ConfirmDialog';
import { MarkdownContent } from './MarkdownContent';
import { Modal } from './Modal';
import { ProjectQaInfoForm } from './ProjectQaInfoForm';
import { SessionLogInlineView } from './SessionLogInlineView';

interface TaskQaChecklistModalProps {
  open: boolean;
  onClose: () => void;
  task: Task;
  organizationId: string;
  projectId: string;
  accentColor?: string;
  onTaskChange?: (task: Task) => void;
  onError?: (message: string) => void;
  onEvidenceChange?: (evidence: TaskEvidence[]) => void;
}

type ReportMode = 'bug' | 'improvement';

function sortIds(ids: string[]): string {
  return [...ids].sort().join(',');
}

function sortNotes(notes: Record<string, string[]>): string {
  return Object.keys(notes)
    .sort()
    .map((key) => `${key}:${notes[key].join('||')}`)
    .join('|');
}

function sortImprovementRefs(
  refs: Record<string, { id: string; displayId: string }[]>,
): string {
  return Object.keys(refs)
    .sort()
    .map(
      (key) =>
        `${key}:${refs[key].map((ref) => `${ref.id}:${ref.displayId}`).join(',')}`,
    )
    .join('|');
}

function isSameChecklistState(a: QaChecklistState, b: QaChecklistState): boolean {
  return (
    sortIds(a.checkedItemIds) === sortIds(b.checkedItemIds) &&
    sortIds(a.buggedItemIds) === sortIds(b.buggedItemIds) &&
    sortNotes(a.buggedItemNotes) === sortNotes(b.buggedItemNotes) &&
    sortIds(a.improvementTasks.map((ref) => ref.id)) ===
      sortIds(b.improvementTasks.map((ref) => ref.id)) &&
    sortImprovementRefs(a.improvementItemTasks) ===
      sortImprovementRefs(b.improvementItemTasks)
  );
}

function isImageEvidence(item: TaskEvidence): boolean {
  return item.mimeType.startsWith('image/');
}

function BugIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="14"
      height="14"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M9 5.5V4a3 3 0 0 1 6 0v1.5" />
      <rect x="6" y="8" width="12" height="10.5" rx="5" />
      <path d="M6 12H3M21 12h-3M6 16.5 3.5 18M18 16.5l2.5 1.5M6 8.5 4 6.5M18 8.5 20 6.5M12 8.5v10.5" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="14"
      height="14"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M4 12.5 9.5 18 20 6" />
    </svg>
  );
}

function CheckAllIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="14"
      height="14"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M2 12.5 6.5 17 15 7" />
      <path d="M11 12.5 15.5 17 22 7" />
    </svg>
  );
}

function MelhoriaIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="14"
      height="14"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1" />
      <circle cx="12" cy="12" r="3.5" />
    </svg>
  );
}

export function TaskQaChecklistModal({
  open,
  onClose,
  task,
  organizationId,
  projectId,
  accentColor,
  onTaskChange,
  onError,
  onEvidenceChange,
}: TaskQaChecklistModalProps) {
  const [draftState, setDraftState] = useState<QaChecklistState>({
    checkedItemIds: [],
    buggedItemIds: [],
    buggedItemNotes: {},
    improvementTasks: [],
    improvementItemTasks: {},
  });
  const [saving, setSaving] = useState(false);
  const [evidence, setEvidence] = useState<TaskEvidence[]>([]);
  const [logs, setLogs] = useState<TaskLog[]>([]);
  const [thumbUrls, setThumbUrls] = useState<Record<string, string>>({});
  const [openLogId, setOpenLogId] = useState<string | null>(null);
  const [logView, setLogView] = useState<SessionLogView | null>(null);
  const [loadingLogId, setLoadingLogId] = useState<string | null>(null);
  const logViewRequestRef = useRef(0);
  const [reportingItemId, setReportingItemId] = useState<string | null>(null);
  const [reportMode, setReportMode] = useState<ReportMode | null>(null);
  const [reportTitle, setReportTitle] = useState('');
  const [reportNote, setReportNote] = useState('');
  const [reportFiles, setReportFiles] = useState<File[]>([]);
  const [reportPasteCue, setReportPasteCue] = useState(false);
  const [uploadingItemId, setUploadingItemId] = useState<string | null>(null);
  const [lastIdleItemId, setLastIdleItemId] = useState<string | null>(null);
  const [editingNoteKey, setEditingNoteKey] = useState<string | null>(null);
  const [editNoteDraft, setEditNoteDraft] = useState('');
  const [notePendingDelete, setNotePendingDelete] = useState<{
    itemId: string;
    noteIndex: number;
  } | null>(null);
  const [qaInfoOpen, setQaInfoOpen] = useState(false);
  const reportingItemIdRef = useRef<string | null>(null);
  reportingItemIdRef.current = reportingItemId;
  const lastIdleItemIdRef = useRef<string | null>(null);
  lastIdleItemIdRef.current = lastIdleItemId;

  const checklistDocument = useMemo(
    () => parseQaChecklistDocument(task.testDescription),
    [task.testDescription],
  );
  const checklistItems = checklistDocument.items;
  const [checks, setChecks] = useState<string[]>([]);
  const [checkError, setCheckError] = useState(false);
  useEffect(() => {
    if (!open) return;
    let current = true;
    setChecks([]);
    setCheckError(false);
    void apiRequest<HumanCheckSummary[]>('/projects/' + projectId + '/qa-runs/exceptions')
      .then((rows) => {
        if (current) setChecks(humanCheckLinks(rows, projectId, task.id));
      })
      .catch(() => {
        if (current) setCheckError(true);
      });
    return () => { current = false; };
  }, [open, projectId, task.id]);
  const helpMarkdown = checklistDocument.helpMarkdown;
  const savedState = useMemo(
    () => normalizeQaChecklistState(task.qaChecklistState),
    [task.qaChecklistState],
  );

  const openedForTaskRef = useRef<string | null>(null);

  useEffect(() => {
    if (!open) {
      openedForTaskRef.current = null;
      return;
    }
    // Only reset when the modal actually opens (or switches task), not on
    // every re-render caused by the board's silent background refresh —
    // otherwise an in-progress "Bug" note/upload gets wiped mid-typing.
    if (openedForTaskRef.current === task.id) return;
    openedForTaskRef.current = task.id;
    setDraftState(normalizeQaChecklistState(task.qaChecklistState));
    setReportingItemId(null);
    setReportMode(null);
    setReportTitle('');
    setReportNote('');
    setReportFiles([]);
    setReportPasteCue(false);
    setLastIdleItemId(null);
    setEditingNoteKey(null);
    setEditNoteDraft('');
    setNotePendingDelete(null);
  }, [open, task.id, task.qaChecklistState]);

  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    void fetchTaskEvidence(organizationId, projectId, task.id)
      .then((rows) => {
        if (cancelled) return;
        setEvidence(rows);
        onEvidenceChange?.(rows);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        onError?.(
          userMessage(error, WEB_ERROR.LOAD, { thing: 'evidence' }),
        );
      });

    void fetchTaskLogs(organizationId, projectId, task.id)
      .then((rows) => {
        if (cancelled) return;
        setLogs(rows);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        onError?.(
          userMessage(error, WEB_ERROR.LOAD, { thing: 'session logs' }),
        );
      });

    return () => {
      cancelled = true;
    };
  }, [open, organizationId, projectId, task.id, onEvidenceChange, onError]);

  useEffect(() => {
    if (open) return;
    logViewRequestRef.current += 1;
    setOpenLogId(null);
    setLogView(null);
    setLoadingLogId(null);
  }, [open]);

  useEffect(() => {
    if (!open) setQaInfoOpen(false);
  }, [open]);

  const itemEvidenceIds = useMemo(
    () =>
      evidence
        .filter((item) => item.checklistItemId && isImageEvidence(item))
        .map((item) => item.id)
        .join(','),
    [evidence],
  );

  useEffect(() => {
    if (!open || !itemEvidenceIds) {
      setThumbUrls({});
      return;
    }

    let cancelled = false;
    const createdUrls: string[] = [];
    const ids = itemEvidenceIds.split(',').filter(Boolean);

    void (async () => {
      const next: Record<string, string> = {};
      await Promise.all(
        ids.map(async (evidenceId) => {
          try {
            const { blob } = await downloadTaskEvidence(
              organizationId,
              projectId,
              task.id,
              evidenceId,
            );
            if (cancelled) return;
            const url = URL.createObjectURL(blob);
            createdUrls.push(url);
            next[evidenceId] = url;
          } catch {
            // Thumbnail is best-effort.
          }
        }),
      );
      if (!cancelled) {
        setThumbUrls(next);
      }
    })();

    return () => {
      cancelled = true;
      for (const url of createdUrls) {
        URL.revokeObjectURL(url);
      }
      setThumbUrls({});
    };
  }, [open, itemEvidenceIds, organizationId, projectId, task.id]);

  const checkedIds = new Set(draftState.checkedItemIds);
  const buggedIds = new Set(draftState.buggedItemIds);

  function handleToggleChecklistItem(itemId: string) {
    setDraftState((current) => {
      const nextChecked = new Set(current.checkedItemIds);
      if (nextChecked.has(itemId)) {
        nextChecked.delete(itemId);
      } else {
        nextChecked.add(itemId);
      }

      return {
        ...current,
        checkedItemIds: [...nextChecked],
      };
    });
  }

  function startReportItem(itemId: string, mode: ReportMode) {
    setReportingItemId(itemId);
    setReportMode(mode);
    setReportTitle('');
    setReportNote('');
    setReportFiles([]);
    setReportPasteCue(false);
  }

  function cancelReportItem() {
    setReportingItemId(null);
    setReportMode(null);
    setReportTitle('');
    setReportNote('');
    setReportFiles([]);
    setReportPasteCue(false);
  }

  useEffect(() => {
    if (!reportPasteCue) return;
    const id = window.setTimeout(() => setReportPasteCue(false), 4500);
    return () => window.clearTimeout(id);
  }, [reportPasteCue]);

  async function uploadIdleItemEvidence(itemId: string, file: File) {
    if (clipboardMediaKind(file) !== 'image') return;

    setUploadingItemId(itemId);
    try {
      const created = await uploadTaskEvidence(
        organizationId,
        projectId,
        task.id,
        file,
        itemId,
      );
      setEvidence((current) => {
        const next = [created, ...current];
        onEvidenceChange?.(next);
        return next;
      });
    } catch (error: unknown) {
      onError?.(userMessage(error, WEB_ERROR.SAVE, { thing: 'item evidence' }));
    } finally {
      setUploadingItemId(null);
    }
  }

  const uploadIdleItemEvidenceRef = useRef(uploadIdleItemEvidence);
  uploadIdleItemEvidenceRef.current = uploadIdleItemEvidence;

  // Idle item: Ctrl+V / Cmd+V uploads an image immediately onto the last
  // focused item. While reporting Bug/melhoria, paste still only stages
  // optional attachments (image or video) until confirm.
  useEffect(() => {
    if (!open) return;

    function onDocumentPaste(event: ClipboardEvent) {
      const file = extractClipboardImage(event.clipboardData);
      if (!file) return;

      if (reportingItemIdRef.current) {
        event.preventDefault();
        setReportFiles((current) => [...current, file]);
        setReportPasteCue(true);
        return;
      }

      const itemId = lastIdleItemIdRef.current;
      if (!itemId || clipboardMediaKind(file) !== 'image') return;
      event.preventDefault();
      void uploadIdleItemEvidenceRef.current(itemId, file);
    }

    document.addEventListener('paste', onDocumentPaste);
    return () => document.removeEventListener('paste', onDocumentPaste);
  }, [open]);

  async function confirmReportItem(itemId: string) {
    const note = reportNote.trim();
    const title = reportTitle.trim();

    if (reportMode === 'improvement') {
      if (!title) {
        onError?.('O título da melhoria do item é obrigatório.');
        return;
      }
      if (!note) {
        onError?.('A descrição da melhoria do item é obrigatória.');
        return;
      }
    } else if (!note) {
      onError?.('O motivo do bug do item é obrigatório.');
      return;
    }

    const filesToUpload = [...reportFiles];
    const item = checklistItems.find((entry) => entry.id === itemId);

    if (reportMode === 'improvement') {
      setUploadingItemId(itemId);
      try {
        const draft = buildImprovementTaskDraft(
          {
            displayId: task.displayId ?? task.id,
            title: task.title,
          },
          title,
          note,
          item?.label,
        );
        const created = await createProjectTask(organizationId, projectId, {
          title: draft.title,
          businessDescription: draft.businessDescription,
          planCodeDescription: draft.planCodeDescription,
          status: 'todo',
          criticity: task.criticity ?? 'medium',
          category: task.category,
        });

        if (filesToUpload.length > 0) {
          for (const file of filesToUpload) {
            await uploadTaskEvidence(
              organizationId,
              projectId,
              created.id,
              file,
            );
          }
        }

        const nextState = addChecklistItemImprovementTaskRef(
          draftState,
          itemId,
          {
            id: created.id,
            displayId: created.displayId ?? created.id,
          },
        );
        setDraftState(nextState);
        cancelReportItem();
      } catch (error: unknown) {
        onError?.(userMessage(error, WEB_ERROR.CREATE, { thing: 'the improvement task' }));
      } finally {
        setUploadingItemId(null);
      }
      return;
    }

    let nextState: QaChecklistState;
    try {
      const result = setChecklistItemBugged(draftState, itemId, note);
      nextState = result.nextState;
      reReportRef.current = result.reReport;
    } catch (error: unknown) {
      onError?.(
        userMessage(error, WEB_ERROR.SAVE, { thing: 'this bug flag' }),
      );
      return;
    }

    setDraftState(nextState);
    cancelReportItem();

    if (filesToUpload.length === 0) return;

    setUploadingItemId(itemId);
    try {
      const createdRows: TaskEvidence[] = [];
      for (const file of filesToUpload) {
        const created = await uploadTaskEvidence(
          organizationId,
          projectId,
          task.id,
          file,
          itemId,
        );
        createdRows.push(created);
      }
      if (createdRows.length > 0) {
        setEvidence((current) => {
          const next = [...createdRows, ...current];
          onEvidenceChange?.(next);
          return next;
        });
      }
    } catch (error: unknown) {
      onError?.(userMessage(error, WEB_ERROR.SAVE, { thing: 'item evidence' }));
    } finally {
      setUploadingItemId(null);
    }
  }

  function handleSolveItem(itemId: string) {
    const result = clearChecklistItemBug(draftState, itemId);
    setDraftState(result.nextState);
    if (reportingItemId === itemId) {
      cancelReportItem();
    }
  }

  function handleSolveItemNote(itemId: string, noteIndex: number) {
    const result = clearChecklistItemBugNote(draftState, itemId, noteIndex);
    setDraftState(result.nextState);
    const key = `${itemId}:${noteIndex}`;
    if (editingNoteKey === key) {
      setEditingNoteKey(null);
      setEditNoteDraft('');
    }
  }

  function noteKey(itemId: string, noteIndex: number): string {
    return `${itemId}:${noteIndex}`;
  }

  function handleStartEditNote(itemId: string, noteIndex: number, note: string) {
    setEditingNoteKey(noteKey(itemId, noteIndex));
    setEditNoteDraft(note);
  }

  function handleCancelEditNote() {
    setEditingNoteKey(null);
    setEditNoteDraft('');
  }

  function handleSaveEditNote(itemId: string, noteIndex: number) {
    try {
      const result = updateChecklistItemBugNote(
        draftState,
        itemId,
        noteIndex,
        editNoteDraft,
      );
      setDraftState(result.nextState);
      handleCancelEditNote();
    } catch (error: unknown) {
      onError?.(
        userMessage(error, WEB_ERROR.SAVE, { thing: 'the bug note' }),
      );
    }
  }

  function handleConfirmDeleteNote() {
    if (!notePendingDelete) return;
    handleSolveItemNote(
      notePendingDelete.itemId,
      notePendingDelete.noteIndex,
    );
    setNotePendingDelete(null);
  }

  const draftStateRef = useRef(draftState);
  draftStateRef.current = draftState;
  const savedStateRef = useRef(savedState);
  savedStateRef.current = savedState;
  const checklistItemsRef = useRef(checklistItems);
  checklistItemsRef.current = checklistItems;
  const savingRef = useRef(false);
  const reReportRef = useRef(false);
  const uploadingItemIdRef = useRef(uploadingItemId);
  uploadingItemIdRef.current = uploadingItemId;

  async function persistAndClose() {
    if (savingRef.current || uploadingItemIdRef.current) return;

    // Incomplete inline Bug/Melhoria form is discarded; only confirmed draftState persists.
    setReportingItemId(null);
    setReportMode(null);
    setReportTitle('');
    setReportNote('');
    setReportFiles([]);
    setReportPasteCue(false);

    const current = draftStateRef.current;
    const dirty = !isSameChecklistState(current, savedStateRef.current);
    if (!dirty) {
      onClose();
      return;
    }

    savingRef.current = true;
    setSaving(true);
    try {
      const updated = await updateProjectTask(
        organizationId,
        projectId,
        task.id,
        {
          qaChecklistState: current,
          ...buildChecklistTaskUpdate(current, checklistItemsRef.current),
          ...(reReportRef.current ? { reReport: true } : {}),
        },
      );
      onTaskChange?.(updated);
      onClose();
    } catch (error: unknown) {
      onError?.(
        userMessage(error, WEB_ERROR.SAVE, { thing: 'the checklist' }),
      );
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  async function handleOpenEvidence(item: TaskEvidence) {
    if (isImageEvidence(item) && thumbUrls[item.id]) {
      window.open(thumbUrls[item.id], '_blank', 'noopener,noreferrer');
      return;
    }
    try {
      const { blob } = await downloadTaskEvidence(
        organizationId,
        projectId,
        task.id,
        item.id,
      );
      const url = URL.createObjectURL(blob);
      window.open(url, '_blank', 'noopener,noreferrer');
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (error: unknown) {
      onError?.(
        userMessage(error, WEB_ERROR.LOAD, { thing: 'this evidence' }),
      );
    }
  }

  async function handleDeleteItemEvidence(evidenceId: string) {
    try {
      await deleteTaskEvidence(organizationId, projectId, task.id, evidenceId);
      setEvidence((current) => {
        const next = current.filter((row) => row.id !== evidenceId);
        onEvidenceChange?.(next);
        return next;
      });
    } catch (error: unknown) {
      onError?.(
        userMessage(error, WEB_ERROR.DELETE, { thing: 'this evidence' }),
      );
    }
  }

  async function handleOpenLog(item: TaskLog) {
    try {
      const { blob } = await downloadTaskLog(
        organizationId,
        projectId,
        task.id,
        item.id,
      );
      const url = URL.createObjectURL(blob);
      window.open(url, '_blank', 'noopener,noreferrer');
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (error: unknown) {
      onError?.(
        userMessage(error, WEB_ERROR.LOAD, { thing: 'this session log' }),
      );
    }
  }

  async function handleToggleLogView(item: TaskLog) {
    if (openLogId === item.id) {
      logViewRequestRef.current += 1;
      setOpenLogId(null);
      setLogView(null);
      setLoadingLogId(null);
      return;
    }

    const requestId = logViewRequestRef.current + 1;
    logViewRequestRef.current = requestId;
    setOpenLogId(item.id);
    setLogView(null);
    setLoadingLogId(item.id);
    try {
      const { blob } = await downloadTaskLog(
        organizationId,
        projectId,
        task.id,
        item.id,
      );
      const text = await readBlobText(blob);
      if (logViewRequestRef.current !== requestId) return;
      setLogView(parseSessionLogText(text));
    } catch (error: unknown) {
      if (logViewRequestRef.current !== requestId) return;
      onError?.(
        userMessage(error, WEB_ERROR.LOAD, { thing: 'this session log' }),
      );
      setOpenLogId(null);
      setLogView(null);
    } finally {
      if (logViewRequestRef.current === requestId) {
        setLoadingLogId(null);
      }
    }
  }

  const taskLevelLogs = useMemo(
    () => logs.filter((row) => !row.checklistItemId),
    [logs],
  );

  return (
    <>
    <Modal
      open={open}
      onClose={() => void persistAndClose()}
      title={task.title.trim() || 'Checklist de QA'}
      titleId={`task-qa-checklist-${task.id}`}
      className="task-qa-checklist-modal"
      accentColor={accentColor}
      eyebrow={
        <p className="task-qa-checklist-kicker">
          {task.displayId ? (
            <span className="task-display-id">{task.displayId}</span>
          ) : null}
          <span>Checklist de QA</span>
        </p>
      }
    >
      <section className="task-qa-checklist-help" aria-label="QA info">
        <div className="task-qa-checklist-help-summary">
          <button
            type="button"
            className="task-qa-checklist-help-toggle"
            aria-expanded={qaInfoOpen}
            onClick={() => setQaInfoOpen((current) => !current)}
          >
            QA info
          </button>
          <p className="qa-info-form-lede">
            Saved for this whole project, not only this task.{' '}
            <Link
              to={`/organizations/${organizationId}/projects/${projectId}/qa-info`}
            >
              Open full page
            </Link>
          </p>
        </div>
        <div hidden={!qaInfoOpen}>
          <ProjectQaInfoForm
            organizationId={organizationId}
            projectId={projectId}
            compact
            showLede={false}
          />
        </div>
      </section>
      {helpMarkdown && (
        <section className="task-qa-checklist-help" aria-label="Test description">
          <h4 className="task-qa-checklist-help-title">Test description</h4>
          <MarkdownContent
            className="task-qa-checklist-help-content"
            variant="full"
            content={helpMarkdown}
          />
        </section>
      )}

      {checkError && (
        <p role="alert">Couldn’t load human checks. Reopen the task to retry.</p>
      )}
      {checks.map((href, index) => (
        <a className="btn btn-secondary" key={href} href={href} target="_blank" rel="noopener noreferrer">
          Open human check{checks.length > 1 ? ' ' + (index + 1) : ''}
        </a>
      ))}
      {checklistItems.length > 0 && (
        <div className="task-qa-checklist-panel">
          <div className="task-qa-checklist-heading" aria-hidden="true">
            <span>OK</span>
            <span>Verificação</span>
            <span>Ações</span>
          </div>
          <ul className="task-qa-checklist-items">
            {checklistItems.map((item) => {
              const isBugged = buggedIds.has(item.id);
              const isReporting = reportingItemId === item.id;
              const notes = getChecklistItemNotes(draftState, item.id);
              const itemImprovements =
                draftState.improvementItemTasks[item.id] ?? [];
              const itemEvidence = evidence.filter(
                (row) => row.checklistItemId === item.id,
              );
              const itemLogs = logs.filter(
                (row) => row.checklistItemId === item.id,
              );
              const isImprovementReport = reportMode === 'improvement';
              const canConfirmReport = isImprovementReport
                ? reportTitle.trim().length > 0 && reportNote.trim().length > 0
                : reportNote.trim().length > 0;
              const lastReportFile = reportFiles[reportFiles.length - 1];

              return (
                <li
                  key={item.id}
                  className={`task-qa-checklist-item${isBugged ? ' is-bugged' : ''}${itemImprovements.length > 0 ? ' has-improvement' : ''}`}
                  onClick={() => setLastIdleItemId(item.id)}
                  onFocusCapture={() => setLastIdleItemId(item.id)}
                >
                  <label className="task-qa-checklist-check">
                    <input
                      type="checkbox"
                      aria-label={`Marcar ${formatChecklistLabel(item.label)} como verificado`}
                      checked={checkedIds.has(item.id)}
                      disabled={saving}
                      onChange={() => handleToggleChecklistItem(item.id)}
                    />
                  </label>
                  <div className="task-qa-checklist-main">
                    <p className="task-qa-checklist-label">
                      {formatChecklistLabel(item.label)}
                    </p>
                    {notes.length > 0 && (
                      <ul className="task-qa-checklist-bug-notes">
                        {notes.map((note, noteIndex) => {
                          const key = noteKey(item.id, noteIndex);
                          const isEditingNote = editingNoteKey === key;
                          return (
                          <li
                            key={`${item.id}-note-${noteIndex}`}
                            className="task-qa-checklist-bug-note"
                          >
                            {isEditingNote ? (
                              <div className="task-qa-checklist-bug-note-edit">
                                <label>
                                  Motivo do bug
                                  <textarea
                                    value={editNoteDraft}
                                    onChange={(event) =>
                                      setEditNoteDraft(event.target.value)
                                    }
                                    rows={3}
                                    disabled={saving}
                                    autoFocus
                                  />
                                </label>
                                <div className="task-qa-checklist-bug-note-actions">
                                  <button
                                    type="button"
                                    className="btn btn-primary btn-sm"
                                    disabled={saving || !editNoteDraft.trim()}
                                    onClick={() =>
                                      handleSaveEditNote(item.id, noteIndex)
                                    }
                                  >
                                    Salvar
                                  </button>
                                  <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    disabled={saving}
                                    onClick={handleCancelEditNote}
                                  >
                                    Cancelar
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <>
                                <p>
                                  <strong>
                                    {notes.length > 1
                                      ? `Motivo ${noteIndex + 1}:`
                                      : 'Motivo:'}
                                  </strong>{' '}
                                  {note}
                                </p>
                                <div className="task-qa-checklist-bug-note-actions">
                                  <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    disabled={saving}
                                    onClick={() =>
                                      handleStartEditNote(
                                        item.id,
                                        noteIndex,
                                        note,
                                      )
                                    }
                                  >
                                    Editar
                                  </button>
                                  <button
                                    type="button"
                                    className="btn btn-danger btn-sm"
                                    disabled={saving}
                                    onClick={() =>
                                      setNotePendingDelete({
                                        itemId: item.id,
                                        noteIndex,
                                      })
                                    }
                                  >
                                    Excluir
                                  </button>
                                  <button
                                    type="button"
                                    className="btn btn-secondary btn-sm task-qa-checklist-resolve-btn"
                                    disabled={saving}
                                    onClick={() =>
                                      handleSolveItemNote(item.id, noteIndex)
                                    }
                                  >
                                    <CheckIcon />
                                    Resolvido
                                  </button>
                                </div>
                              </>
                            )}
                          </li>
                          );
                        })}
                      </ul>
                    )}
                    {itemImprovements.length > 0 && (
                      <ul className="task-qa-checklist-improvement-refs">
                        {itemImprovements.map((ref) => (
                          <li key={ref.id}>
                            <span className="task-qa-improvement-link">
                              Melhoria criada: {ref.displayId}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                    {itemEvidence.length > 0 && (
                      <ul className="task-qa-checklist-item-evidence">
                        {itemEvidence.map((row) => {
                          const thumbUrl = thumbUrls[row.id];
                          return (
                            <li key={row.id}>
                              <button
                                type="button"
                                className="task-qa-checklist-evidence-btn"
                                onClick={() => void handleOpenEvidence(row)}
                              >
                                {isImageEvidence(row) && thumbUrl ? (
                                  <img
                                    src={thumbUrl}
                                    alt=""
                                    className="task-qa-checklist-evidence-thumb"
                                  />
                                ) : null}
                                <span>{row.originalFilename}</span>
                              </button>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                disabled={saving}
                                onClick={() =>
                                  void handleDeleteItemEvidence(row.id)
                                }
                              >
                                Remover
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                    {itemLogs.length > 0 && (
                      <ul
                        className="task-qa-checklist-item-logs"
                        aria-label="Session logs"
                      >
                        {itemLogs.map((row) => {
                          const expanded = openLogId === row.id;
                          const loading = loadingLogId === row.id;
                          return (
                            <li key={row.id}>
                              <div className="task-qa-checklist-log-row">
                                <button
                                  type="button"
                                  className="task-qa-checklist-evidence-btn"
                                  onClick={() => void handleOpenLog(row)}
                                >
                                  <span>{row.originalFilename}</span>
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  onClick={() => void handleToggleLogView(row)}
                                >
                                  {expanded ? 'Hide' : 'View'}
                                </button>
                              </div>
                              {expanded && loading ? (
                                <p className="task-details-muted task-qa-session-log-loading">
                                  Loading session log...
                                </p>
                              ) : null}
                              {expanded && !loading && logView ? (
                                <SessionLogInlineView view={logView} />
                              ) : null}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                    {isReporting && (
                      <div
                        className={`task-qa-checklist-report${isImprovementReport ? ' is-improvement' : ''}`}
                      >
                        {isImprovementReport ? (
                          <>
                            <label>
                              Título da melhoria (obrigatório)
                              <input
                                type="text"
                                value={reportTitle}
                                onChange={(event) =>
                                  setReportTitle(event.target.value)
                                }
                                placeholder="Ex.: Atalho de teclado neste passo"
                                disabled={saving || uploadingItemId === item.id}
                                autoFocus
                              />
                            </label>
                            <label>
                              Descrição da melhoria (obrigatório)
                              <textarea
                                value={reportNote}
                                onChange={(event) =>
                                  setReportNote(event.target.value)
                                }
                                placeholder="Descreva a melhoria neste item"
                                disabled={saving || uploadingItemId === item.id}
                                rows={3}
                              />
                            </label>
                          </>
                        ) : (
                          <label>
                            Motivo do bug (obrigatório)
                            <textarea
                              value={reportNote}
                              onChange={(event) =>
                                setReportNote(event.target.value)
                              }
                              placeholder="Descreva o problema neste item"
                              disabled={saving || uploadingItemId === item.id}
                              rows={3}
                              autoFocus
                            />
                          </label>
                        )}
                        <label className="btn btn-secondary btn-sm task-qa-upload-btn">
                          {uploadingItemId === item.id
                            ? 'Enviando...'
                            : reportFiles.length > 0
                              ? `${reportFiles.length} arquivo(s)`
                              : 'Imagens opcionais'}
                          <input
                            type="file"
                            accept="image/*,video/*"
                            multiple
                            disabled={saving || uploadingItemId === item.id}
                            onChange={(event) => {
                              const picked = Array.from(
                                event.target.files ?? [],
                              );
                              if (picked.length > 0) {
                                setReportFiles((current) => [
                                  ...current,
                                  ...picked,
                                ]);
                              }
                              setReportPasteCue(false);
                              event.target.value = '';
                            }}
                          />
                        </label>
                        {reportFiles.length > 0 && (
                          <ul className="task-qa-checklist-staged-files">
                            {reportFiles.map((file, index) => (
                              <li key={`${file.name}-${index}`}>
                                <span>{file.name}</span>
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  disabled={
                                    saving || uploadingItemId === item.id
                                  }
                                  onClick={() =>
                                    setReportFiles((current) =>
                                      current.filter((_, i) => i !== index),
                                    )
                                  }
                                >
                                  Remover
                                </button>
                              </li>
                            ))}
                          </ul>
                        )}
                        <p className="task-qa-evidence-paste-hint">
                          {isImprovementReport
                            ? 'Cole imagens ou vídeos (Ctrl+V / Cmd+V) ou escolha arquivos. Os arquivos vão para a nova tarefa de melhoria ao confirmar.'
                            : 'Cole imagens ou vídeos (Ctrl+V / Cmd+V) ou escolha arquivos. Os arquivos só são enviados ao confirmar. Você pode adicionar vários motivos neste mesmo item.'}
                        </p>
                        {reportPasteCue && lastReportFile && (
                          <p className="task-qa-paste-cue" role="status">
                            {clipboardMediaKind(lastReportFile) === 'video'
                              ? 'Vídeo colado'
                              : 'Imagem colada'}
                            : {lastReportFile.name}
                          </p>
                        )}
                        {!canConfirmReport && (
                          <p className="task-qa-bug-reason-hint" role="status">
                            {isImprovementReport
                              ? 'Informe título e descrição para criar uma melhoria neste item.'
                              : 'Informe o motivo para marcar este item como bug.'}
                          </p>
                        )}
                        <div className="task-qa-checklist-report-actions">
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={
                              saving ||
                              !canConfirmReport ||
                              uploadingItemId === item.id
                            }
                            onClick={() => void confirmReportItem(item.id)}
                          >
                            {isImprovementReport
                              ? 'Confirmar melhoria'
                              : 'Confirmar bug'}
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            disabled={saving || uploadingItemId === item.id}
                            onClick={cancelReportItem}
                          >
                            Cancelar
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                  <div className="task-qa-checklist-item-actions">
                    {!isReporting && (
                      <>
                        <label
                          className="btn btn-secondary btn-sm task-qa-upload-btn"
                          title="Paste image (Ctrl+V) onto this item"
                        >
                          {uploadingItemId === item.id
                            ? 'Sending...'
                            : 'Send image'}
                          <input
                            type="file"
                            accept="image/*"
                            aria-label={`Send image for ${formatChecklistLabel(item.label)}`}
                            disabled={saving || uploadingItemId === item.id}
                            onChange={(event) => {
                              const file = event.target.files?.[0];
                              event.target.value = '';
                              if (!file) return;
                              setLastIdleItemId(item.id);
                              void uploadIdleItemEvidence(item.id, file);
                            }}
                          />
                        </label>
                        <button
                          type="button"
                          className={`btn btn-secondary btn-sm task-qa-checklist-bug-btn${isBugged ? ' is-active' : ''}`}
                          disabled={saving}
                          onClick={() => startReportItem(item.id, 'bug')}
                          title={
                            isBugged
                              ? 'Reportar outro bug neste item'
                              : 'Marcar como bug'
                          }
                        >
                          <BugIcon />
                          {isBugged ? '+ Bug' : 'Bug'}
                        </button>
                        <button
                          type="button"
                          className={`btn btn-secondary btn-sm task-qa-checklist-improvement-btn${itemImprovements.length > 0 ? ' is-active' : ''}`}
                          disabled={saving}
                          onClick={() =>
                            startReportItem(item.id, 'improvement')
                          }
                          title="Criar tarefa de melhoria a partir deste item"
                        >
                          <MelhoriaIcon />
                          Melhoria
                        </button>
                      </>
                    )}
                    {isBugged && notes.length > 1 && !isReporting && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm task-qa-checklist-resolve-btn"
                        disabled={saving}
                        onClick={() => handleSolveItem(item.id)}
                        title="Marcar todos os motivos deste item como resolvidos"
                      >
                        <CheckAllIcon />
                        Resolver todos
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          {taskLevelLogs.length > 0 && (
            <section
              className="task-qa-checklist-task-logs"
              aria-label="Session logs"
            >
              <h4 className="task-qa-checklist-help-title">Session logs</h4>
              <ul className="task-qa-checklist-item-logs">
                {taskLevelLogs.map((row) => {
                  const expanded = openLogId === row.id;
                  const loading = loadingLogId === row.id;
                  return (
                    <li key={row.id}>
                      <div className="task-qa-checklist-log-row">
                        <button
                          type="button"
                          className="task-qa-checklist-evidence-btn"
                          onClick={() => void handleOpenLog(row)}
                        >
                          <span>{row.originalFilename}</span>
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => void handleToggleLogView(row)}
                        >
                          {expanded ? 'Hide' : 'View'}
                        </button>
                      </div>
                      {expanded && loading ? (
                        <p className="task-details-muted task-qa-session-log-loading">
                          Loading session log...
                        </p>
                      ) : null}
                      {expanded && !loading && logView ? (
                        <SessionLogInlineView view={logView} />
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
          {saving && (
            <p className="task-details-muted" role="status">
              Salvando...
            </p>
          )}
        </div>
      )}
    </Modal>

      <ConfirmDialog
        open={Boolean(notePendingDelete)}
        title="Excluir motivo"
        description="Excluir este motivo de bug? O item sai da lista de bugs abertos se não restar nenhum motivo."
        confirmLabel="Excluir"
        cancelLabel="Cancelar"
        variant="danger"
        onConfirm={handleConfirmDeleteNote}
        onCancel={() => setNotePendingDelete(null)}
      />
    </>
  );
}
