import { ErrorAlert } from './ErrorAlert';
import { userMessage, WEB_ERROR } from '../lib/errors/messages';
import { useState, type CSSProperties } from 'react';
import { Link, useParams } from 'react-router-dom';
import { BOARD_MOBILE_QUERY, useMediaQuery } from '../hooks/useMediaQuery';
import { deleteProject, updateProject } from '../lib/api/projects';
import { projectTasksHref } from '../lib/board/boardShellPath';
import { getProjectColor } from '../lib/color/entityColor';
import { UNASSIGNED_VALUE } from '../lib/users/assigneeDisplay';
import type { Project, UpdateProjectInput } from '../types/project';
import { AssigneeSelect } from './AssigneeSelect';
import { ConfirmDialog } from './ConfirmDialog';
import { Modal } from './Modal';
import { UndoToast } from './UndoToast';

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
      {deleteError && <ErrorAlert>{deleteError}</ErrorAlert>}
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
              <button
                type="button"
                className="btn btn-quiet"
                aria-expanded={moreOpenId === project.id}
                aria-controls={`project-pages-${project.id}`}
                aria-label={`More pages: ${project.name}`}
                onClick={() =>
                  setMoreOpenId((open) => (open === project.id ? null : project.id))
                }
              >
                More
              </button>
              {canManage && (
                <>
                  <button
                    type="button"
                    className="btn btn-quiet"
                    disabled={isDeleting}
                    onClick={() => handleStartEdit(project)}
                    aria-label={`Edit ${project.name}`}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className="btn btn-quiet hub-card-delete"
                    disabled={isDeleting}
                    aria-label={`Delete ${project.name}`}
                    onClick={() => requestDelete(project)}
                  >
                    {isDeleting ? 'Deleting...' : 'Delete'}
                  </button>
                </>
              )}
            </div>
            {moreOpenId === project.id && (
              <nav
                id={`project-pages-${project.id}`}
                className="hub-card-more-links"
                aria-label={`${project.name} pages`}
              >
                <Link className="btn btn-link" to={projectHref(project, 'product')}>
                  Product
                </Link>
                <Link className="btn btn-link" to={projectHref(project, 'diagrams')}>
                  Diagrams
                </Link>
                <Link className="btn btn-link" to={projectHref(project, 'qa-info')}>
                  QA info
                </Link>
                <Link className="btn btn-link" to={projectHref(project, 'wireframes')}>
                  Wireframes
                </Link>
                <Link className="btn btn-link" to={projectHref(project, 'design')}>
                  Design
                </Link>
                <Link className="btn btn-link" to={projectHref(project, 'videos')}>
                  Videos
                </Link>
                <Link className="btn btn-link" to="/names">
                  Names
                </Link>
                <Link className="btn btn-link" to={projectHref(project, 'seo')}>
                  SEO
                </Link>
              </nav>
            )}
          </article>
        );
      })}
      <Modal
        open={editing !== null}
        onClose={() => (saving ? undefined : handleCancelEdit())}
        title="Edit project"
        titleId="edit-project-title"
      >
        {editing && (
          <form
            className="entity-edit"
            onSubmit={(event) => {
              event.preventDefault();
              void handleSave(editing);
            }}
          >
            <label>
              Name
              <input
                type="text"
                value={name}
                onChange={(event) => setName(event.target.value)}
                required
                autoFocus
              />
            </label>

            <label>
              Description
              <textarea
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                rows={3}
                placeholder="Optional project details"
              />
            </label>

            <label className="color-field">
              Color
              <div className="color-input-row">
                <input
                  type="color"
                  className="color-picker"
                  value={color}
                  onChange={(event) => setColor(event.target.value)}
                  aria-label="Project color"
                />
                <span className="color-value">{color}</span>
              </div>
            </label>

            <label>
              Default assignee
              <AssigneeSelect
                orgId={orgId}
                projectId={editing.id}
                value={defaultAssigneeId}
                onChange={setDefaultAssigneeId}
              />
            </label>

            <div className="entity-edit-actions">
              <button
                type="submit"
                className="btn btn-primary"
                disabled={saving || !name.trim()}
              >
                {saving ? 'Saving...' : 'Save'}
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={saving}
                onClick={handleCancelEdit}
              >
                Cancel
              </button>
            </div>
          </form>
        )}
      </Modal>
      <ConfirmDialog
        open={Boolean(confirmProject)}
        title="Delete project"
        description={`Delete "${confirmProject?.name ?? 'this project'}"? This will remove the project and its tasks.`}
        confirmLabel="Delete"
        variant="danger"
        loading={Boolean(confirmProject && deletingId === confirmProject.id)}
        onConfirm={() => {
          if (confirmProject) void commitDelete(confirmProject);
        }}
        onCancel={() => setConfirmProject(null)}
      />
      <UndoToast
        open={Boolean(pendingProject)}
        message="Project deleted"
        onUndo={() => setPendingProject(null)}
        onDismiss={() => {
          if (pendingProject) void commitDelete(pendingProject);
        }}
      />
    </div>
  );
}
