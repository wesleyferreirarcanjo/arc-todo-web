import { userMessage, WEB_ERROR } from '../lib/errors/messages';
import { useState, type CSSProperties } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Button, ConfirmDialog, Dialog, Field, Notice, Select, Toast } from 'arc-frontend/react';
import { useAssignableUsers } from '../hooks/useAssignableUsers';
import { BOARD_MOBILE_QUERY, useMediaQuery } from '../hooks/useMediaQuery';
import { deleteProject, updateProject } from '../lib/api/projects';
import { switchGoals } from '../lib/api/goalSwitch';
import { loadProjectStates } from '../hooks/useProjectStates';
import { projectTasksHref } from '../lib/board/boardShellPath';
import { getProjectColor } from '../lib/color/entityColor';
import { UNASSIGNED_VALUE } from '../lib/users/assigneeDisplay';
import type { Project, UpdateProjectInput } from '../types/project';
import { AgentModelFields } from './AgentModelFields';
import { ColorField } from './ColorField';
import { assigneeOptions } from './ProjectForm';
import { focusAfterDelete } from '../lib/ui/focusAfterDelete';

interface ProjectListProps {
  projects: Project[];
  canManage?: boolean;
  onUpdated?: () => Promise<void>;
}

export function ProjectList({ projects, canManage = false, onUpdated }: ProjectListProps) {
  const { orgId } = useParams();
  const isMobile = useMediaQuery(BOARD_MOBILE_QUERY);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [color, setColor] = useState('');
  const [defaultAssigneeId, setDefaultAssigneeId] = useState(UNASSIGNED_VALUE);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [confirmProject, setConfirmProject] = useState<Project | null>(null);
  const [pendingProject, setPendingProject] = useState<Project | null>(null);
  const [moreOpenId, setMoreOpenId] = useState<string | null>(null);
  const [leaving, setLeaving] = useState<Project | null>(null);
  const [leaveBusy, setLeaveBusy] = useState(false);
  const [leaveError, setLeaveError] = useState<string | null>(null);
  const assignableUsers = useAssignableUsers(editingId ? orgId : null, editingId);

  if (!orgId) {
    return null;
  }

  function handleStartEdit(project: Project) {
    setName(project.name);
    setDescription(project.description ?? '');
    setColor(getProjectColor(project));
    setDefaultAssigneeId(project.defaultAssigneeId ?? UNASSIGNED_VALUE);
    setEditingId(project.id);
  }

  function handleCancelEdit() {
    setEditingId(null);
    setName('');
    setDescription('');
    setColor('');
    setDefaultAssigneeId(UNASSIGNED_VALUE);
  }

  async function handleSave(project: Project) {
    if (!name.trim()) return;

    const input: UpdateProjectInput = {};
    const trimmedName = name.trim();
    const trimmedDescription = description.trim();

    if (trimmedName !== project.name) input.name = trimmedName;
    if (trimmedDescription !== (project.description ?? '')) {
      input.description = trimmedDescription || null;
    }
    if (color !== getProjectColor(project)) input.color = color;
    const nextDefault = defaultAssigneeId || null;
    if (nextDefault !== (project.defaultAssigneeId ?? null)) {
      input.defaultAssigneeId = nextDefault;
    }

    if (Object.keys(input).length === 0) {
      handleCancelEdit();
      return;
    }

    setSaving(true);
    try {
      await updateProject(orgId!, project.id, input);
      await onUpdated?.();
      handleCancelEdit();
    } finally {
      setSaving(false);
    }
  }

  async function changeBoard(project: Project, goals: boolean) {
    setLeaveBusy(true);
    setLeaveError(null);
    try {
      await switchGoals({ organizationId: orgId!, projectId: project.id }, goals);
      await Promise.all([onUpdated?.(), loadProjectStates(true)]);
      setLeaving(null);
      handleCancelEdit();
    } catch (err) {
      console.error('Could not change the board of the project', err);
      setLeaveError(userMessage(err, WEB_ERROR.SAVE, { thing: 'this project' }));
      setLeaving(null);
    } finally {
      setLeaveBusy(false);
    }
  }

  function requestDelete(project: Project) {
    setDeleteError(null);
    if (isMobile) {
      setConfirmProject(null);
      setPendingProject(project);
      return;
    }
    setPendingProject(null);
    setConfirmProject(project);
  }

  async function commitDelete(project: Project) {
    setDeletingId(project.id);
    setDeleteError(null);
    try {
      await deleteProject(orgId!, project.id);
      await onUpdated?.();
    } catch (err) {
      setDeleteError(userMessage(err, WEB_ERROR.DELETE, { thing: 'this project' }));
    } finally {
      setDeletingId(null);
      setConfirmProject(null);
      setPendingProject(null);
    }
  }

  const editing = projects.find((project) => project.id === editingId) ?? null;
  const projectHref = (project: Project, page: string) =>
    `/organizations/${orgId}/projects/${project.id}/${page}`;

  return (
    <div className="entity-list">
      {deleteError && <Notice tone="danger" title={deleteError} />}
      {projects.map((project) => {
        const accent = getProjectColor(project);
        const isDeleting = deletingId === project.id;
        const cardStyle = { '--entity-accent': accent } as CSSProperties;

        return (
          <article
            key={project.id}
            className="entity-card hub-card"
            style={cardStyle}
          >
            <h3 className="hub-card-title">
              <span className="hub-card-dot" aria-hidden="true" />
              {project.name}
            </h3>
            <p className="entity-meta">
              {project.description || 'No description yet'}
            </p>
            <div className="hub-card-actions">
              <Link
                to={projectTasksHref(orgId, project.id)}
                className="entity-card-action hub-card-open"
                aria-label={`Open board: ${project.name}`}
              >
                Open board
              </Link>
              <Button
                variant="quiet"
                aria-expanded={moreOpenId === project.id}
                aria-controls={`project-pages-${project.id}`}
                aria-label={`More pages: ${project.name}`}
                onClick={() =>
                  setMoreOpenId((open) => (open === project.id ? null : project.id))
                }
              >
                More
              </Button>
              {canManage && (
                <>
                  <Button
                    variant="quiet"
                    disabled={isDeleting}
                    onClick={() => handleStartEdit(project)}
                    aria-label={`Edit ${project.name}`}
                  >
                    Edit
                  </Button>
                  <Button
                    variant="quiet-danger"
                    disabled={isDeleting}
                    aria-label={`Delete ${project.name}`}
                    onClick={() => requestDelete(project)}
                  >
                    {isDeleting ? 'Deleting...' : 'Delete'}
                  </Button>
                </>
              )}
            </div>
            {moreOpenId === project.id && (
              <nav
                id={`project-pages-${project.id}`}
                className="hub-card-more-links"
                aria-label={`${project.name} pages`}
              >
                <Link data-variant="link" className="arc-btn" to={projectHref(project, 'product')}>
                  Product
                </Link>
                <Link data-variant="link" className="arc-btn" to={projectHref(project, 'diagrams')}>
                  Diagrams
                </Link>
                <Link data-variant="link" className="arc-btn" to={projectHref(project, 'qa-info')}>
                  QA info
                </Link>
                <Link data-variant="link" className="arc-btn" to={projectHref(project, 'wireframes')}>
                  Wireframes
                </Link>
                <Link data-variant="link" className="arc-btn" to={projectHref(project, 'design')}>
                  Design
                </Link>
                <Link data-variant="link" className="arc-btn" to={projectHref(project, 'videos')}>
                  Videos
                </Link>
                <Link data-variant="link" className="arc-btn" to="/names">
                  Names
                </Link>
                <Link data-variant="link" className="arc-btn" to={projectHref(project, 'seo')}>
                  SEO
                </Link>
              </nav>
            )}
          </article>
        );
      })}
      <Dialog
        open={editing !== null}
        onClose={() => (saving ? undefined : handleCancelEdit())}
        title="Edit project"
      >
        {editing && (
          <form
            className="entity-edit"
            onSubmit={(event) => {
              event.preventDefault();
              void handleSave(editing);
            }}
          >
            <Field
              label="Name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
              data-autofocus
            />

            <Field
              label="Description"
              as="textarea"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              rows={3}
              placeholder="Optional project details"
            />

            <ColorField label="Color" name="Project color" value={color} onChange={setColor} />

            <Select
              label="Default assignee"
              value={defaultAssigneeId}
              onSelect={setDefaultAssigneeId}
              options={assigneeOptions(assignableUsers)}
            />

            {leaveError && <Notice tone="danger" title={leaveError} />}
            {editing.goalsSince ? (
              <Button icon="tool-board" disabled={saving} onClick={() => setLeaving(editing)}>
                Go back to the old board
              </Button>
            ) : (
              <Button icon="tool-board" disabled={saving || leaveBusy} onClick={() => void changeBoard(editing, true)}>
                Use goals in this project
              </Button>
            )}

            <div className="entity-edit-actions">
              <Button
                type="submit"
                variant="primary"
                disabled={saving || !name.trim()}
              >
                {saving ? 'Saving...' : 'Save'}
              </Button>
              <Button
                disabled={saving}
                onClick={handleCancelEdit}
              >
                Cancel
              </Button>
            </div>
          </form>
        )}
        {editing && (
          <div className="project-agent-models">
            <h3>Agent models</h3>
            <AgentModelFields
              key={editing.id}
              project={{ organizationId: orgId, projectId: editing.id }}
              heading="h3"
            />
          </div>
        )}
      </Dialog>
      <ConfirmDialog
        open={Boolean(leaving)}
        title="Go back to the old board"
        description={`${leaving?.name ?? 'This project'} leaves Goals. Nothing is lost.`}
        confirmLabel="Go back"
        busy={leaveBusy}
        onConfirm={() => {
          if (leaving) void changeBoard(leaving, false);
        }}
        onCancel={() => setLeaving(null)}
      />
      <ConfirmDialog
        open={Boolean(confirmProject)}
        title="Delete project"
        description={`Delete "${confirmProject?.name ?? 'this project'}"? This will remove the project and its tasks.`}
        confirmLabel="Delete"
        danger
        returnFocus={focusAfterDelete}
        busy={Boolean(confirmProject && deletingId === confirmProject.id)}
        onConfirm={() => {
          if (confirmProject) void commitDelete(confirmProject);
        }}
        onCancel={() => setConfirmProject(null)}
      />
      <Toast
        open={Boolean(pendingProject)}
        message="Project deleted"
        actionLabel="Undo"
        onAction={() => setPendingProject(null)}
        onDismiss={() => {
          if (pendingProject) void commitDelete(pendingProject);
        }}
      />
    </div>
  );
}
