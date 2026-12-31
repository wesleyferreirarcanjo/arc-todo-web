import { apiRequest, apiDownload, apiUpload } from './client';
import type {
  CreateTaskCommentInput,
  CreateTaskInput,
  ListTasksQuery,
  Task,
  TaskComment,
  TaskEvidence,
  TaskLog,
  TaskHistoryEntry,
  TaskResolveResponse,
  TaskWithContext,
  UpdateTaskInput,
} from '../../types/todo';

function buildTasksQueryString(query?: ListTasksQuery): string {
  if (!query) return '';

  const params = new URLSearchParams();
  if (query.organizationId) params.set('organizationId', query.organizationId);
  if (query.projectId) params.set('projectId', query.projectId);
  if (query.status) params.set('status', query.status);
  if (query.criticity) params.set('criticity', query.criticity);
  if (query.category) params.set('category', query.category);
  if (query.parentTaskId) params.set('parentTaskId', query.parentTaskId);
  if (query.isBug) params.set('isBug', 'true');
  if (query.createdByMe) params.set('createdByMe', 'true');

  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

export function fetchAllTasks(query?: ListTasksQuery): Promise<TaskWithContext[]> {
  return apiRequest<TaskWithContext[]>(`/tasks${buildTasksQueryString(query)}`);
}

export function resolveTaskByIdentifier(
  identifier: string,
): Promise<TaskResolveResponse> {
  const params = new URLSearchParams({ identifier });
  return apiRequest<TaskResolveResponse>(`/tasks/resolve?${params.toString()}`);
}

export function fetchProjectTasks(
  orgId: string,
  projectId: string,
): Promise<Task[]> {
  return apiRequest<Task[]>(
    `/organizations/${orgId}/projects/${projectId}/tasks`,
  );
}

export function fetchProjectTask(
  orgId: string,
  projectId: string,
  taskId: string,
): Promise<Task> {
  return apiRequest<Task>(
    `/organizations/${orgId}/projects/${projectId}/tasks/${taskId}`,
  );
}

export function createProjectTask(
  orgId: string,
  projectId: string,
  input: CreateTaskInput,
): Promise<Task> {
  return apiRequest<Task>(
    `/organizations/${orgId}/projects/${projectId}/tasks`,
    {
      method: 'POST',
      body: input,
    },
  );
}

export function updateProjectTask(
  orgId: string,
  projectId: string,
  taskId: string,
  input: UpdateTaskInput,
): Promise<Task> {
  return apiRequest<Task>(
    `/organizations/${orgId}/projects/${projectId}/tasks/${taskId}`,
    {
      method: 'PATCH',
      body: input,
    },
  );
}

export function deleteProjectTask(
  orgId: string,
  projectId: string,
  taskId: string,
): Promise<void> {
  return apiRequest<void>(
    `/organizations/${orgId}/projects/${projectId}/tasks/${taskId}`,
    {
      method: 'DELETE',
    },
  );
}

export function fetchTaskComments(
  orgId: string,
  projectId: string,
  taskId: string,
): Promise<TaskComment[]> {
  return apiRequest<TaskComment[]>(
    `/organizations/${orgId}/projects/${projectId}/tasks/${taskId}/comments`,
  );
}

export function createTaskComment(
  orgId: string,
  projectId: string,
  taskId: string,
  input: CreateTaskCommentInput,
): Promise<TaskComment> {
  return apiRequest<TaskComment>(
    `/organizations/${orgId}/projects/${projectId}/tasks/${taskId}/comments`,
    {
      method: 'POST',
      body: input,
    },
  );
}

export function updateTaskComment(
  orgId: string,
  projectId: string,
  taskId: string,
  commentId: string,
  input: CreateTaskCommentInput,
): Promise<TaskComment> {
  return apiRequest<TaskComment>(
    `/organizations/${orgId}/projects/${projectId}/tasks/${taskId}/comments/${commentId}`,
    {
      method: 'PATCH',
      body: input,
    },
  );
}

export function deleteTaskComment(
  orgId: string,
  projectId: string,
  taskId: string,
  commentId: string,
): Promise<void> {
  return apiRequest<void>(
    `/organizations/${orgId}/projects/${projectId}/tasks/${taskId}/comments/${commentId}`,
    {
      method: 'DELETE',
    },
  );
}

export function fetchTaskHistory(
  orgId: string,
  projectId: string,
  taskId: string,
): Promise<TaskHistoryEntry[]> {
  return apiRequest<TaskHistoryEntry[]>(
    `/organizations/${orgId}/projects/${projectId}/tasks/${taskId}/history`,
  );
}

export function fetchTaskEvidence(
  orgId: string,
  projectId: string,
  taskId: string,
): Promise<TaskEvidence[]> {
  return apiRequest<TaskEvidence[]>(
    `/organizations/${orgId}/projects/${projectId}/tasks/${taskId}/evidence`,
  );
}

export function fetchTaskLogs(
  orgId: string,
  projectId: string,
  taskId: string,
): Promise<TaskLog[]> {
  return apiRequest<TaskLog[]>(
    `/organizations/${orgId}/projects/${projectId}/tasks/${taskId}/logs`,
  );
}

export function uploadTaskEvidence(
  orgId: string,
  projectId: string,
  taskId: string,
  file: File,
  checklistItemId?: string | null,
): Promise<TaskEvidence> {
  const formData = new FormData();
  formData.append('file', file);
  if (checklistItemId) {
    formData.append('checklistItemId', checklistItemId);
  }
  return apiUpload<TaskEvidence>(
    `/organizations/${orgId}/projects/${projectId}/tasks/${taskId}/evidence`,
    formData,
  );
}

export function downloadTaskEvidence(
  orgId: string,
  projectId: string,
  taskId: string,
  evidenceId: string,
): Promise<{ blob: Blob; filename: string }> {
  return apiDownload(
    `/organizations/${orgId}/projects/${projectId}/tasks/${taskId}/evidence/${evidenceId}/download`,
  );
}

export function downloadTaskLog(
  orgId: string,
  projectId: string,
  taskId: string,
  logId: string,
): Promise<{ blob: Blob; filename: string }> {
  return apiDownload(
    `/organizations/${orgId}/projects/${projectId}/tasks/${taskId}/logs/${logId}/download`,
  );
}

export function deleteTaskEvidence(
  orgId: string,
  projectId: string,
  taskId: string,
  evidenceId: string,
): Promise<void> {
  return apiRequest<void>(
    `/organizations/${orgId}/projects/${projectId}/tasks/${taskId}/evidence/${evidenceId}`,
    { method: 'DELETE' },
  );
}
