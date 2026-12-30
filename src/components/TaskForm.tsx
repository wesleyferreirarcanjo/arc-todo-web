import { usePlanDraft } from './BoardVerification';
import type { Project } from '../types/project';
import { userMessage, WEB_ERROR } from '../lib/errors/messages';
import { FormEvent, useEffect, useState } from 'react';
import { Button, Field, Notice, Select } from 'arc-frontend/react';
import type { CreateTaskInput, TaskCategory, TaskCriticity, TaskStatus } from '../types/todo';
import {
  buildTaskMetadataInput,
  emptyCodingMetadataForm,
  type CodingMetadataFormState,
} from '../lib/tasks/taskCategory';
import {
  buildTaskDescriptionInput,
  type TaskDescriptionFormState,
} from '../lib/tasks/taskDescriptions';
import { useAuth } from '../context/AuthContext';
import { formatTaskStatusLabel, TASK_STATUS_OPTIONS } from '../lib/tasks/taskStatus';
import {
  assigneeCreatePayload,
  UNASSIGNED_VALUE,
} from '../lib/users/assigneeDisplay';
import {
  CategorySelect,
  DEFAULT_TASK_CATEGORY,
  TaskCategoryFormFields,
} from './TaskCategoryFormFields';
import { TaskDescriptionFields } from './TaskDescriptionFields';
import { AssigneeSelect } from './AssigneeSelect';
import { ReviewWorkflowFields, type ReviewWorkflow } from './ReviewWorkflowFields';

interface TaskFormProps {
  onSubmit: (input: CreateTaskInput) => Promise<void>;
  initial?: Pick<CreateTaskInput, 'title' | 'businessDescription' | 'testDescription' | 'status' | 'verificationOutcomes'>;
  parentTaskId?: string;
  defaultCategory?: TaskCategory;
  heading?: string;
  submitLabel?: string;
  hideHeading?: boolean;
  organizationId?: string;
  projectId?: string;
  project?: Project;
  defaultAssigneeId?: string | null;
}

const statuses = TASK_STATUS_OPTIONS;

const criticities: { value: TaskCriticity; label: string }[] = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
  { value: 'critical', label: 'Critical' },
];

export function TaskForm({
  onSubmit,
  initial,
  parentTaskId,
  defaultCategory = DEFAULT_TASK_CATEGORY,
  heading = 'New task',
  submitLabel = 'Add task',
  hideHeading = false,
  organizationId,
  projectId,
  project,
  defaultAssigneeId = null,
}: TaskFormProps) {
  const { isAdmin } = useAuth();
  const plan = usePlanDraft(parentTaskId ? undefined : project, initial?.testDescription, initial?.verificationOutcomes);
  const [title, setTitle] = useState(initial?.title ?? '');
  const [descriptions, setDescriptions] = useState<TaskDescriptionFormState>({
    businessDescription: initial?.businessDescription ?? '',
    planCodeDescription: '',
    testDescription: '',
  });
  const [status, setStatus] = useState<TaskStatus>(initial?.status ?? 'todo');
  const [criticity, setCriticity] = useState<TaskCriticity>('medium');
  const [dueDate, setDueDate] = useState('');
  const [assigneeId, setAssigneeId] = useState(defaultAssigneeId ?? UNASSIGNED_VALUE);
  const [category, setCategory] = useState<TaskCategory>(defaultCategory);
  const [coding, setCoding] = useState<CodingMetadataFormState>(emptyCodingMetadataForm());
  const [loading, setLoading] = useState(false);
  const [workflow, setWorkflow] = useState<ReviewWorkflow | null>(null);
  useEffect(() => setWorkflow(null), [projectId]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setAssigneeId(defaultAssigneeId ?? UNASSIGNED_VALUE);
  }, [defaultAssigneeId, organizationId, projectId]);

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

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!title.trim()) return;

    setLoading(true);
    setError(null);

    try {
      if (plan.incomplete) {
        setError(plan.error);
        plan.reveal();
        return;
      }
      const metadata = buildTaskMetadataInput(category, coding);
      await onSubmit({
        title: title.trim(),
        ...buildTaskDescriptionInput(descriptions),
        ...plan.input,
        status,
        criticity,
        dueDate: dueDate || undefined,
        parentTaskId,
        category,
        metadata: workflow ? { ...metadata, reviewWorkflow: workflow } : metadata,
        ...(isAdmin
          ? assigneeCreatePayload(assigneeId, defaultAssigneeId)
          : {}),
      });
      plan.clear();
      setWorkflow(null);
      setTitle('');
      setDescriptions({
        businessDescription: '',
        planCodeDescription: '',
        testDescription: '',
      });
      setStatus('todo');
      setCriticity('medium');
      setDueDate('');
      setAssigneeId(defaultAssigneeId ?? UNASSIGNED_VALUE);
      setCategory(defaultCategory);
      setCoding(emptyCodingMetadataForm());
    } catch (err) {
      setError(userMessage(err, WEB_ERROR.CREATE, { thing: 'this task' }));
    } finally {
      setLoading(false);
    }
  }

  return (
    <form className="task-form" onSubmit={handleSubmit}>
      {!hideHeading && <h2>{heading}</h2>}
      {error && <Notice tone="danger" title={error} />}

      <Field
        label="Title"
        type="text"
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        placeholder="What needs to be done?"
        required
        data-autofocus
      />

      <TaskDescriptionFields
        values={descriptions}
        onChange={handleDescriptionChange}
        compact
        showAiFields={false}
      />

      {plan.fields}
      {!parentTaskId && <ReviewWorkflowFields value={workflow} onChange={setWorkflow}
        inbox={project?.id === projectId && project?.inboxWorkflow === true} />}
      <div className="form-row">
        <CategorySelect category={category} onCategoryChange={setCategory} />

        <Select
          label="Status"
          value={status}
          onSelect={(nextStatus) => setStatus(nextStatus as TaskStatus)}
          options={statuses.map(({ value }) => ({ value, label: formatTaskStatusLabel(value, plan.enabled) }))}
        />

        <Select
          label="Criticity"
          value={criticity}
          onSelect={(nextCriticity) => setCriticity(nextCriticity as TaskCriticity)}
          options={criticities}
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
            orgId={organizationId}
            projectId={projectId}
            value={assigneeId}
            onChange={setAssigneeId}
          />
        )}
      </div>

      <TaskCategoryFormFields
        category={category}
        onCategoryChange={setCategory}
        coding={coding}
        onCodingChange={handleCodingChange}
        showCategorySelect={false}
      />

      <Button type="submit" variant="primary" disabled={loading}>
        {loading ? 'Adding...' : submitLabel}
      </Button>
    </form>
  );
}
