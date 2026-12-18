import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ErrorAlert } from '../components/ErrorAlert';
import { Modal } from '../components/Modal';
import { Select } from '../components/Select';
import { DesignIcon } from '../components/icons';
import { getProjectColor } from '../lib/color/entityColor';
import { distinctProjectCount, hubCountLabel } from '../lib/ui/hubCount';
import {
  fetchDesign,
  fetchDesignPages,
  upsertDesign,
} from '../lib/api/design';
import { fetchOrganizations } from '../lib/api/organizations';
import { fetchProjects } from '../lib/api/projects';
import { catalogMessage, userMessage, WEB_ERROR } from '../lib/errors/messages';
import type { Design } from '../types/design';
import type { Organization } from '../types/organization';
import type { Project } from '../types/project';

interface HubDesign {
  design: Design;
  org: Organization;
  project: Project;
  pages: number;
  openComments: number;
  latestEdit: string;
}

function formatUpdatedAt(value: string): string {
  try {
    return new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  } catch {
    return value;
  }
}

export function DesignsHubPage() {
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
            const design = await fetchDesign(org.id, project.id);
            if (!design) return null;
            const pages = await fetchDesignPages(org.id, project.id);
            return {
              design,
              org,
              project,
              pages: pages.filter((p) => p.kind === 'screen').length,
              openComments: pages.reduce((count, p) => count + (p.open_comment_count ?? 0), 0),
              latestEdit: pages.reduce((latest, p) =>
                Date.parse(p.updated_at) > Date.parse(latest) ? p.updated_at : latest, design.updated_at),
            };
          }),
        );
        if (!cancelled) {
          setOrganizations(orgs);
          setProjects(entries.map((entry) => entry.project));
          setItems(found.filter((item): item is HubDesign => item !== null)
            .sort((a, b) => Date.parse(b.latestEdit) - Date.parse(a.latestEdit)));
        }
      } catch (err) {
        if (!cancelled) {
          setError(userMessage(err, WEB_ERROR.LOAD, { thing: 'designs' }));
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
      await upsertDesign(createOrgId, createProjectId, {});
      setCreateOpen(false);
      navigate(
        `/organizations/${createOrgId}/projects/${createProjectId}/design`,
      );
    } catch (err) {
      setCreateError(
        userMessage(err, WEB_ERROR.CREATE, { thing: 'this design' }),
      );
      setCreateErrorCode(WEB_ERROR.CREATE);
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="page-shell diagrams-hub-page hub-page">
      <header className="page-header page-header-with-actions">
        <div>
          <h1>Design</h1>
          {!loading && !error && items.length > 0 && (
            <p className="page-subtitle">
              {hubCountLabel(items.length, 'design', distinctProjectCount(items))}
            </p>
          )}
        </div>
        {!loading && !error && items.length > 0 && canCreate && (
          <button type="button" className="btn btn-primary" onClick={openCreate}>
            New design
          </button>
        )}
      </header>

      {loading && <p className="status-message">Loading designs...</p>}
      {error && <ErrorAlert code={errorCode}>{error}</ErrorAlert>}

      {!loading && !error && items.length === 0 && (
        <div className="diagrams-empty">
          <span className="hub-empty-glyph" aria-hidden="true">
            <DesignIcon className="arc-icon-empty" />
          </span>
          <p className="status-message">
            No designs yet.{' '}
            {canCreate ? (
              'Draw boards, shapes and text for each screen of a project.'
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
              New design
            </button>
          )}
        </div>
      )}

      {!loading && !error && items.length > 0 && (
        <ul className="diagrams-grid">
          {items.map(({ design, org, project, pages, openComments, latestEdit }) => {
            const accent = getProjectColor(project);
            const path = `/organizations/${org.id}/projects/${project.id}/design`;
            return (
              <li
                key={design.id}
                className="diagram-card entity-card"
                style={{ '--entity-accent': accent } as CSSProperties}
              >
                <div className="diagram-card-body">
                  <p className="diagram-card-meta">
                    {org.name}{project.name !== design.title && <> &middot; {project.name}</>}
                  </p>
                  <h2 className="diagram-card-title">
                    <Link to={path}>{design.title}</Link>
                  </h2>
                  <p className="diagram-card-meta">
                    {pages} {pages === 1 ? 'page' : 'pages'}
                    {' · '}
                    <time dateTime={latestEdit}>Updated {formatUpdatedAt(latestEdit)}</time>
                  </p>
                  <div className="diagram-card-actions">
                    <span className="hub-card-open" aria-hidden="true">Open design</span>
                    {openComments > 0 && <span className="diagram-card-meta">
                      {openComments} open {openComments === 1 ? 'comment' : 'comments'}
                    </span>}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <Modal
        open={createOpen}
        onClose={() => (creating ? undefined : setCreateOpen(false))}
        title="New design"
        titleId="new-design-title"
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
