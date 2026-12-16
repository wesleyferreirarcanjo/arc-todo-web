import { useEffect, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { ErrorAlert } from '../components/ErrorAlert';
import { ProductIcon } from '../components/icons';
import { ApiError } from '../lib/api/client';
import { fetchOrganizations } from '../lib/api/organizations';
import { fetchProductRevision } from '../lib/api/product';
import { fetchProjects } from '../lib/api/projects';
import { getProjectColor } from '../lib/color/entityColor';
import { userMessage, WEB_ERROR } from '../lib/errors/messages';
import type { Organization } from '../types/organization';
import type { Project } from '../types/project';

interface HubProduct {
  org: Organization;
  project: Project;
  hasMap: boolean;
}

export function ProductHubPage() {
  const [items, setItems] = useState<HubProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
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
            try {
              const revision = await fetchProductRevision(org.id, project.id);
              return { org, project, hasMap: revision > 0 };
            } catch (err) {
              // A project the reader cannot open is left out, not shown as an error.
              if (err instanceof ApiError && (err.status === 403 || err.status === 404)) return null;
              throw err;
            }
          }),
        );
        if (!cancelled) {
          setItems(
            found
              .filter((item): item is HubProduct => item !== null)
              .sort((a, b) => Number(b.hasMap) - Number(a.hasMap) || a.project.name.localeCompare(b.project.name)),
          );
        }
      } catch (err) {
        if (!cancelled) setError(userMessage(err, WEB_ERROR.LOAD, { thing: 'Product maps' }));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="page-shell diagrams-hub-page">
      <header className="page-header">
        <h1>Product</h1>
      </header>

      {loading && <p className="status-message">Loading Product maps...</p>}
      {error && <ErrorAlert code={WEB_ERROR.LOAD}>{error}</ErrorAlert>}

      {!loading && !error && items.length === 0 && (
        <div className="diagrams-empty">
          <span className="hub-empty-glyph" aria-hidden="true">
            <ProductIcon className="arc-icon-empty" />
          </span>
          <p className="status-message">
            No projects yet.{' '}
            <Link to="/organizations" className="text-link">
              Open an organization
            </Link>{' '}
            to add one.
          </p>
        </div>
      )}

      {!loading && !error && items.length > 0 && (
        <ul className="diagrams-grid">
          {items.map(({ org, project, hasMap }) => {
            const accent = getProjectColor(project);
            return (
              <li
                key={project.id}
                className="diagram-card entity-card has-accent"
                style={{ '--entity-accent': accent } as CSSProperties}
              >
                <div className="diagram-card-body">
                  <div className="diagram-card-badges">
                    <span className="task-badge task-badge-org" title={org.name}>
                      {org.name}
                    </span>
                  </div>
                  <h3 className="diagram-card-title">
                    <Link to={`/organizations/${org.id}/projects/${project.id}/product`}>
                      {project.name}
                    </Link>
                  </h3>
                  <p className="diagram-card-meta">{hasMap ? 'Map saved' : 'No map yet'}</p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
