import { useEffect, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { ErrorAlert } from '../components/ErrorAlert';
import { Modal } from '../components/Modal';
import { useWorkspace } from '../context/WorkspaceContext';
import { fetchProjects } from '../lib/api/projects';
import { getProjectColor } from '../lib/color/entityColor';
import { userMessage, WEB_ERROR } from '../lib/errors/messages';
import { hubCountLabel } from '../lib/ui/hubCount';
import {
  createWorkflow,
  listLibrary,
  setWorkflowProjects,
  type LibraryEntry,
  type WorkflowDraft,
  type WorkflowLibrary,
} from '../lib/workflows/library';
import type { Project } from '../types/project';

const title = (entry: LibraryEntry) => entry.name || 'Untitled workflow';

type WorkflowProject = LibraryEntry['projects'][number];

function byProject(workflows: LibraryEntry[]) {
  const groups = new Map<string, { project: WorkflowProject; entries: LibraryEntry[] }>();
  const unlinked: LibraryEntry[] = [];
  for (const entry of workflows) {
    if (!entry.projects.length) unlinked.push(entry);
    for (const project of entry.projects) {
      const group = groups.get(project.id);
      if (group) group.entries.push(entry);
      else groups.set(project.id, { project, entries: [entry] });
    }
  }
  const sorted = [...groups.values()].sort((a, b) => a.project.name.localeCompare(b.project.name));
  return unlinked.length ? [...sorted, { project: null, entries: unlinked }] : sorted;
}

// ponytail: a minimal valid draft so a standalone workflow can exist; agents author the real steps over MCP.
function starterDraft(journey: string, module: string): WorkflowDraft {
  const step = {
    screenId: 'start',
    preconditions: [],
    outcome: { expected: ['Page opens'], forbidden: ['Error page'], deadlineMs: 10000 },
    checkpoint: 'none' as const,
    requiresAi: false,
    sideEffects: [],
  };
  return {
    module,
    journey,
    entry: 'open',
    screens: [{ id: 'start', version: 1, description: journey }],
    steps: [
      { ...step, id: 'open', action: 'navigate', target: '/' },
      { ...step, id: 'done', action: 'pass', target: 'Journey complete' },
    ],
    edges: [{ from: 'open', to: 'done', condition: 'Page opened' }],
    personaRefs: [],
    environmentRef: 'unassigned',
    setupRef: 'none',
    mode: 'offline',
    budgets: { maxSteps: 50, timeoutMs: 600000 },
    provenance: 'workflows-hub',
  };
}

function ProjectPicker({
  projects,
  selected,
  onChange,
}: {
  projects: Project[] | undefined;
  selected: string[];
  onChange: (ids: string[]) => void;
}) {
  const { organizations } = useWorkspace();
  if (!projects) return <p className="status-message" role="status">Loading projects...</p>;
  return (
    <fieldset className="project-assignment-fieldset">
      <legend>Projects (optional)</legend>
      {projects.length === 0 ? (
        <p className="status-message">No projects yet.</p>
      ) : (
        organizations.map(org => {
          const group = projects.filter(p => p.organizationId === org.id);
          return group.length > 0 && (
            <div key={org.id} className="project-assignment-group">
              <p className="project-assignment-group-title">{org.name}</p>
              <ul className="project-assignment-list">
                {group.map(project => (
                  <li key={project.id}>
                    <label className="checkbox-field">
                      <input
                        type="checkbox"
                        checked={selected.includes(project.id)}
                        onChange={() => onChange(selected.includes(project.id)
                          ? selected.filter(id => id !== project.id)
                          : [...selected, project.id])}
                      />
                      {project.name}
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          );
        })
      )}
    </fieldset>
  );
}

export function WorkflowsHubPage() {
  const { organizations, loadingOrganizations, organizationsError } = useWorkspace();
  const [library, setLibrary] = useState<WorkflowLibrary>();
  const [failure, setFailure] = useState<string>();
  const [reload, setReload] = useState(0);
  const [projects, setProjects] = useState<Project[]>();
  // undefined: closed. null: creating. entry: editing that workflow's links.
  const [editing, setEditing] = useState<LibraryEntry | null>();
  const [selected, setSelected] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [module, setModule] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string>();

  useEffect(() => {
    document.title = 'Workflows';
    const controller = new AbortController();
    listLibrary(controller.signal)
      .then(result => { if (!controller.signal.aborted) setLibrary(result); })
      .catch(error => {
        if (!controller.signal.aborted) setFailure(userMessage(error, WEB_ERROR.LOAD, { thing: 'workflows' }));
      });
    return () => controller.abort();
  }, [reload]);

  // Only the owner picks projects, so only the owner loads the full list.
  useEffect(() => {
    if (!library?.canManage || loadingOrganizations || organizationsError) return;
    let active = true;
    Promise.all(organizations.map(org => fetchProjects(org.id)))
      .then(groups => {
        if (active) setProjects(groups.flat().sort((a, b) => a.name.localeCompare(b.name)));
      })
      .catch(error => {
        if (active) setSaveError(userMessage(error, WEB_ERROR.LOAD, { thing: 'projects' }));
      });
    return () => { active = false; };
  }, [library?.canManage, organizations, loadingOrganizations, organizationsError]);

  function open(entry: LibraryEntry | null) {
    setEditing(entry);
    setSelected(entry ? entry.projects.map(p => p.id) : []);
    setName('');
    setModule('');
    setSaveError(undefined);
  }

  async function save() {
    if (editing === null && (!name.trim() || !module.trim())) {
      setSaveError('Enter a name and a module.');
      return;
    }
    setSaving(true);
    setSaveError(undefined);
    try {
      if (editing) await setWorkflowProjects(editing.workflowId, selected);
      else await createWorkflow(starterDraft(name.trim(), module.trim()), selected);
      setEditing(undefined);
      setReload(n => n + 1);
    } catch (error) {
      // The server keeps the previous links; the picks stay for a retry.
      setSaveError(userMessage(error, WEB_ERROR.SAVE, { thing: 'workflow' }));
    } finally {
      setSaving(false);
    }
  }

  const workflows = library?.workflows;
  return (
    <div className="page-shell diagrams-hub-page hub-page">
      <header className="page-header">
        <h1>Workflows</h1>
        {workflows && <p className="page-subtitle">{hubCountLabel(workflows.length, 'workflow')}</p>}
      </header>
      {library?.canManage && (
        <div className="hub-actions">
          <button type="button" className="btn btn-primary" onClick={() => open(null)}>New workflow</button>
        </div>
      )}
      {failure ? <ErrorAlert code={WEB_ERROR.LOAD}>{failure}</ErrorAlert> : !workflows ? (
        <p className="status-message" role="status">Loading workflows...</p>
      ) : workflows.length === 0 ? (
        <p className="status-message">No workflows yet.</p>
      ) : (
        <ul className="diagrams-grid workflow-groups">
          {byProject(workflows).map(({ project, entries }) => {
            const path = project && `/organizations/${project.organizationId}/projects/${project.id}/workflows`;
            return (
              <li key={project?.id ?? 'unlinked'} className="diagram-card entity-card"
                style={project ? { '--entity-accent': getProjectColor(project) } as CSSProperties : undefined}>
                <div className="diagram-card-body">
                  <h2 className="diagram-card-title">
                    {project && path ? <Link to={path}>{project.name}</Link> : 'Not linked to a project'}
                  </h2>
                  <ul className="workflow-entries">
                    {entries.map(entry => (
                      <li key={entry.workflowId} className="diagram-card-actions">
                        <div>
                          {path ? (
                            <Link to={{ pathname: path, search: '?' + new URLSearchParams({
                              view: 'map', workflow: entry.workflowId, revision: String(entry.revision),
                            }) }}>{title(entry)}</Link>
                          ) : title(entry)}
                          <p className="diagram-card-meta">
                            {[entry.module, entry.revision ? 'Revision ' + entry.revision : null].filter(Boolean).join(' · ')}
                          </p>
                        </div>
                        {library.canManage && (
                          <button type="button" className="btn btn-quiet btn-sm"
                            aria-label={`Projects for ${title(entry)}`} onClick={() => open(entry)}>
                            Projects
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <Modal
        open={editing !== undefined}
        onClose={() => (saving ? undefined : setEditing(undefined))}
        title={editing ? 'Projects for ' + title(editing) : 'New workflow'}
        titleId="workflow-hub-dialog-title"
      >
        {editing === null && (
          <>
            <label className="form-field">
              <span>Name</span>
              <input type="text" value={name} onChange={e => setName(e.target.value)} autoFocus />
            </label>
            <label className="form-field">
              <span>Module</span>
              <input type="text" value={module} onChange={e => setModule(e.target.value)} />
            </label>
          </>
        )}
        <ProjectPicker projects={projects} selected={selected} onChange={setSelected} />
        {saveError && <ErrorAlert>{saveError}</ErrorAlert>}
        <div className="hub-actions">
          <button type="button" className="btn btn-primary" disabled={saving} onClick={() => void save()}>
            {saving ? 'Saving...' : editing ? 'Save projects' : 'Create workflow'}
          </button>
          <button type="button" className="btn btn-secondary" disabled={saving} onClick={() => setEditing(undefined)}>
            Cancel
          </button>
        </div>
      </Modal>
    </div>
  );
}
