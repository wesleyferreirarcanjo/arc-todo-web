import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ErrorAlert } from '../components/ErrorAlert';
import { Modal } from '../components/Modal';
import { Select } from '../components/Select';
import { DesignSystemIcon } from '../components/icons';
import { getProjectColor } from '../lib/color/entityColor';
import {
  fetchDesignBoards,
  fetchDesignSystem,
  upsertDesignSystem,
} from '../lib/api/designSystem';
import { fetchOrganizations } from '../lib/api/organizations';
import { fetchProjects } from '../lib/api/projects';
import { catalogMessage, userMessage, WEB_ERROR } from '../lib/errors/messages';
import type { DesignSystem } from '../types/designSystem';
import type { Organization } from '../types/organization';
import type { Project } from '../types/project';

interface HubDesign {
  design: DesignSystem;
  org: Organization;
  project: Project;
  components: number;
  pages: number;
}

function formatUpdatedAt(value: string): string {
  try {
    return new Date(value).toLocaleString();
  } catch {
    return value;
  }
}

export function DesignSystemsHubPage() {
  const navigate = useNavigate();
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [items, setItems] = useState<HubDesign[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | undefined>();
  const [createOpen, setCreateOpen] = useState(false);
  const [createOrgId, setCreateOrgId] = useState('');
  const [createProjectId, setCreateProjectId] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);
  const [createErrorCode, setCreateErrorCode] = useState<string | undefined>();
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      setErrorCode(undefined);
      try {
        const orgs = await fetchOrganizations();
        const entries = (
          await Promise.all(
            orgs.map(async (org) =>
              (await fetchProjects(org.id)).map((project) => ({ org, project })),
            ),
          )
        ).flat();
        const found = await Promise.all(
          entries.map(async ({ org, project }) => {
            const design = await fetchDesignSystem(org.id, project.id);
            if (!design) return null;
            const boards = await fetchDesignBoards(org.id, project.id);
            return {
              design,
              org,
              project,
              components: boards.filter((b) => b.kind === 'component').length,
              pages: boards.filter((b) => b.kind === 'page').length,
            };
          }),
        );
        if (!cancelled) {
          setOrganizations(orgs);
          setProjects(entries.map((entry) => entry.project));
          setItems(found.filter((item): item is HubDesign => item !== null));
        }
      } catch (err) {
        if (!cancelled) {
          setError(userMessage(err, WEB_ERROR.LOAD, { thing: 'design systems' }));
          setErrorCode(WEB_ERROR.LOAD);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const withDesign = useMemo(
    () => new Set(items.map((item) => item.project.id)),
    [items],
  );
  const availableProjects = useMemo(
    () => projects.filter((project) => !withDesign.has(project.id)),
    [projects, withDesign],
  );
  const createProjectOptions = useMemo(
    () =>
      availableProjects.filter((project) => project.organizationId === createOrgId),
    [availableProjects, createOrgId],
  );
  const createOrgOptions = useMemo(
    () =>
      organizations.filter((org) =>
        availableProjects.some((project) => project.organizationId === org.id),
      ),
    [organizations, availableProjects],
  );
  const canCreate = availableProjects.length > 0;

  function openCreate() {
    const defaultOrg = createOrgOptions.length === 1 ? createOrgOptions[0].id : '';
    const forOrg = availableProjects.filter(
      (project) => project.organizationId === defaultOrg,
    );
    setCreateOrgId(defaultOrg);
    setCreateProjectId(forOrg.length === 1 ? forOrg[0].id : '');
    setCreateError(null);
    setCreateErrorCode(undefined);
    setCreateOpen(true);
  }

  async function handleCreate() {
    if (!createOrgId) {
      setCreateError(catalogMessage(WEB_ERROR.VAL_ORG));
      setCreateErrorCode(WEB_ERROR.VAL_ORG);
      return;
    }
    if (!createProjectId) {
      setCreateError(catalogMessage(WEB_ERROR.VAL_PROJECT));
      setCreateErrorCode(WEB_ERROR.VAL_PROJECT);
      return;
    }
    setCreating(true);
    setCreateError(null);
    setCreateErrorCode(undefined);
    try {
      await upsertDesignSystem(createOrgId, createProjectId, {});
      setCreateOpen(false);
      navigate(
        `/organizations/${createOrgId}/projects/${createProjectId}/design-system`,
      );
    } catch (err) {
      setCreateError(
        userMessage(err, WEB_ERROR.CREATE, { thing: 'this design system' }),
      );
      setCreateErrorCode(WEB_ERROR.CREATE);
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="page-shell diagrams-hub-page">
      <header className="page-header">
        <h1>Design system</h1>
        {!loading && !error && items.length > 0 && canCreate && (
          <button type="button" className="btn btn-primary" onClick={openCreate}>
            New design system
          </button>
        )}
      </header>

      {loading && <p className="status-message">Loading design systems...</p>}
      {error && <ErrorAlert code={errorCode}>{error}</ErrorAlert>}

      {!loading && !error && items.length === 0 && (
        <div className="diagrams-empty">
          <span className="hub-empty-glyph" aria-hidden="true">
            <DesignSystemIcon className="arc-icon-empty" />
          </span>
          <p className="status-message">
            No design systems yet.{' '}
            {canCreate ? (
              'Create one to see every component and page at each breakpoint.'
            ) : (
              <>
                <Link to="/organizations" className="text-link">
                  Open a project
                </Link>{' '}
                to create the first one.
              </>
            )}
          </p>
          {canCreate && (
            <button type="button" className="btn btn-primary" onClick={openCreate}>
              New design system
            </button>
          )}
        </div>
      )}

      {!loading && !error && items.length > 0 && (
        <ul className="diagrams-grid">
          {items.map(({ design, org, project, components, pages }) => {
            const accent = getProjectColor(project);
            const path = `/organizations/${org.id}/projects/${project.id}/design-system`;
            return (
              <li
                key={design.id}
                className="diagram-card entity-card has-accent"
                style={{ '--entity-accent': accent } as CSSProperties}
              >
                <div className="diagram-card-body">
                  <div className="diagram-card-badges">
                    <span className="task-badge task-badge-org" title={org.name}>
                      {org.name}
                    </span>
                    <span
                      className="task-badge task-badge-project"
                      title={project.name}
                      style={{ '--entity-accent': accent } as CSSProperties}
                    >
                      {project.name}
                    </span>
                  </div>
                  <h3 className="diagram-card-title">
                    <Link to={path}>{design.title}</Link>
                  </h3>
                  <p className="diagram-card-meta">
                    {components} {components === 1 ? 'component' : 'components'}
                    {', '}
                    {pages} {pages === 1 ? 'page' : 'pages'}
                    {' · '}
                    Updated {formatUpdatedAt(design.updated_at)}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <Modal
        open={createOpen}
        onClose={() => (creating ? undefined : setCreateOpen(false))}
        title="New design system"
        titleId="new-design-system-title"
      >
        <div className="form-field">
          <span>Organization</span>
          <Select
            value={createOrgId}
            onChange={(value) => {
              setCreateOrgId(value);
              setCreateProjectId('');
            }}
            options={[
              { value: '', label: 'Select organization' },
              ...createOrgOptions.map((org) => ({ value: org.id, label: org.name })),
            ]}
          />
        </div>
        <div className="form-field">
          <span>Project</span>
          <Select
            value={createProjectId}
            onChange={setCreateProjectId}
            disabled={!createOrgId}
            options={[
              { value: '', label: 'Select project' },
              ...createProjectOptions.map((project) => ({
                value: project.id,
                label: project.name,
              })),
            ]}
          />
        </div>
        {createError && (
          <ErrorAlert code={createErrorCode}>{createError}</ErrorAlert>
        )}
        <div className="hub-actions">
          <button
            type="button"
            className="btn btn-primary"
            disabled={creating}
            onClick={() => void handleCreate()}
          >
            {creating ? 'Creating...' : 'Create'}
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={creating}
            onClick={() => setCreateOpen(false)}
          >
            Cancel
          </button>
        </div>
      </Modal>
    </div>
  );
}
