import { usePlanDraft } from './BoardVerification';
import { userMessage, WEB_ERROR } from '../lib/errors/messages';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Button, Dialog, Field, Notice, Select } from 'arc-frontend/react';
import { createProjectTask } from '../lib/api/todos';
import { fetchProjects } from '../lib/api/projects';
import {
  getLastOrganizationId,
  getLastProjectId,
  setLastOrganizationId,
  setLastProjectId,
} from '../lib/storage/appStorage';
import { useWorkspace } from '../context/WorkspaceContext';
import type { Project } from '../types/project';
import { getProjectColor } from '../lib/color/entityColor';

export interface MobileQuickCreateScope {
  /** When set, skip org/project pickers and create in this project. */
  organizationId?: string;
  projectId?: string;
}

interface MobileQuickCreateSheetProps {
  open: boolean;
  onClose: () => void;
  onCreated: () => Promise<void>;
  scope?: MobileQuickCreateScope;
}

export function MobileQuickCreateSheet({
  open,
  onClose,
  onCreated,
  scope,
}: MobileQuickCreateSheetProps) {
  const { organizations, loadingOrganizations, projects: workspaceProjects } = useWorkspace();
  const fixedScope = Boolean(scope?.organizationId && scope?.projectId);
  const [organizationId, setOrganizationId] = useState(scope?.organizationId ?? '');
  const [projectId, setProjectId] = useState(scope?.projectId ?? '');
  const [projects, setProjects] = useState<Project[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(false);
  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadProjects = useCallback(async (orgId: string) => {
    setLoadingProjects(true);
    try {
      const data = await fetchProjects(orgId);
      setProjects(data);
      return data;
    } finally {
      setLoadingProjects(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;

    setTitle('');
    setDueDate('');
    setError(null);

    if (fixedScope && scope?.organizationId && scope?.projectId) {
      setOrganizationId(scope.organizationId);
      setProjectId(scope.projectId);
      return;
    }

    const lastOrgId = getLastOrganizationId();
    const lastProjectId = getLastProjectId();
    const initialOrg =
      lastOrgId && organizations.some((org) => org.id === lastOrgId)
        ? lastOrgId
        : organizations[0]?.id ?? '';

    setOrganizationId(initialOrg);
    setProjectId('');

    if (initialOrg) {
      void loadProjects(initialOrg).then((data) => {
        const initialProject =
          lastProjectId && data.some((project) => project.id === lastProjectId)
            ? lastProjectId
            : data[0]?.id ?? '';
        setProjectId(initialProject);
      });
    } else {
      setProjects([]);
    }
  }, [open, organizations, loadProjects, fixedScope, scope?.organizationId, scope?.projectId]);

  async function handleOrganizationChange(nextOrgId: string) {
    setOrganizationId(nextOrgId);
    setProjectId('');
    setProjects([]);
    if (nextOrgId) {
      setLastOrganizationId(nextOrgId);
      const data = await loadProjects(nextOrgId);
      setProjectId(data[0]?.id ?? '');
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!title.trim() || !organizationId || !projectId) return;

    setLoading(true);
    setError(null);
    try {
      if (plan.incomplete) {
        setError('Complete or clear the verification outcome.');
        return;
      }
      await createProjectTask(organizationId, projectId, {
        ...plan.input,
        title: title.trim(),
        dueDate: dueDate || undefined,
      });
      setLastOrganizationId(organizationId);
      setLastProjectId(projectId);
      await onCreated();
      onClose();
    } catch (err) {
      setError(userMessage(err, WEB_ERROR.CREATE, { thing: 'this task' }));
    } finally {
      setLoading(false);
    }
  }

  const canCreate = Boolean(organizationId && projectId && title.trim());
  const selectedProject =
    projects.find((project) => project.id === projectId)
    ?? workspaceProjects.find((project) => project.id === projectId);
  const plan = usePlanDraft(open ? selectedProject : undefined);

  return (
    <Dialog
      open={open}
      onClose={loading ? () => undefined : onClose}
      title="New task"
      className="mobile-quick-create-modal"
      accentColor={selectedProject ? getProjectColor(selectedProject) : undefined}
    >
      <form className="mobile-quick-create-form" onSubmit={(event) => void handleSubmit(event)}>
        {error ? <Notice tone="danger" title={error} /> : null}

        {!fixedScope ? (
          <div className="quick-create-context">
            <Select
              className="board-filter-field"
              label="Organization"
              value={organizationId}
              placeholder={
                loadingOrganizations ? 'Loading...' : 'Select organization'
              }
              disabled={loadingOrganizations || organizations.length === 0}
              onSelect={(value) => void handleOrganizationChange(value)}
              options={organizations.map((organization) => ({
                value: organization.id,
                label: organization.name,
              }))}
            />

            <Select
              className="board-filter-field"
              label="Project"
              value={projectId}
              placeholder={
                loadingProjects
                  ? 'Loading projects...'
                  : organizationId
                    ? 'Select project'
                    : 'Choose organization first'
              }
              disabled={!organizationId || loadingProjects || projects.length === 0}
              onSelect={(value) => {
                setProjectId(value);
                if (value) setLastProjectId(value);
              }}
              options={projects.map((project) => ({
                value: project.id,
                label: project.name,
              }))}
            />
          </div>
        ) : null}

        <Field
          label="Title"
          type="text"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="What needs to be done?"
          required
          data-autofocus
        />

        <Field
          label="Due date"
          type="date"
          value={dueDate}
          onChange={(event) => setDueDate(event.target.value)}
        />

        {plan.fields}
        <div className="mobile-quick-create-actions">
          <Button
            type="submit"
            variant="primary"
            disabled={!canCreate || loading}
          >
            {loading ? 'Adding...' : 'Add task'}
          </Button>
          <Button
            disabled={loading}
            onClick={onClose}
          >
            Cancel
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
