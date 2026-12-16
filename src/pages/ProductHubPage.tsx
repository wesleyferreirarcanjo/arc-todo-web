import { useEffect, useState, type CSSProperties } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ErrorAlert } from '../components/ErrorAlert';
import { ProductIcon } from '../components/icons';
import { ApiError } from '../lib/api/client';
import { fetchOrganizations } from '../lib/api/organizations';
import { fetchProductMaps } from '../lib/api/product';
import { fetchProjects } from '../lib/api/projects';
import { getProjectColor } from '../lib/color/entityColor';
import { userMessage, WEB_ERROR } from '../lib/errors/messages';
import type { Organization } from '../types/organization';
import type { ProductMapSummary } from '../types/product';
import type { Project } from '../types/project';

interface HubProduct {
  org: Organization;
  project: Project;
  map: ProductMapSummary;
}

/** One card per Product map; with :projectId in the route, only that project's maps. */
export function ProductHubPage() {
  const { projectId: onlyProjectId } = useParams();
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
        )
          .flat()
          .filter(({ project }) => !onlyProjectId || project.id === onlyProjectId);
        const found = await Promise.all(
          entries.map(async ({ org, project }) => {
            try {
              const maps = await fetchProductMaps(org.id, project.id);
              return maps.map((map) => ({ org, project, map }));
            } catch (err) {
              // A project the reader cannot open is left out, not shown as an error.
              if (err instanceof ApiError && (err.status === 403 || err.status === 404)) return [];
              throw err;
            }
          }),
        );
        if (!cancelled) {
          setItems(
            found
              .flat()
              .sort(
                (a, b) =>
                  a.project.name.localeCompare(b.project.name) || a.map.name.localeCompare(b.map.name),
              ),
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
  }, [onlyProjectId]);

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
            No Product maps yet. Ask an agent to map a product with the arc-todo-product skill.
          </p>
        </div>
      )}

      {!loading && !error && items.length > 0 && (
        <ul className="diagrams-grid">
          {items.map(({ org, project, map }) => {
            const accent = getProjectColor(project);
            return (
              <li
                key={`${project.id}/${map.id}`}
                className="diagram-card entity-card has-accent"
                style={{ '--entity-accent': accent } as CSSProperties}
              >
                <div className="diagram-card-body">
                  <div className="diagram-card-badges">
                    <span className="task-badge task-badge-org" title={org.name}>
                      {org.name}
                    </span>
                    <span className="task-badge" title={project.name}>
                      {project.name}
                    </span>
                  </div>
                  <h3 className="diagram-card-title">
                    <Link to={`/organizations/${org.id}/projects/${project.id}/product/${map.id}`}>
                      {map.name}
                    </Link>
                  </h3>
                  <p className="diagram-card-meta">Revision {map.revision}</p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
