import { useEffect, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { ErrorAlert } from '../components/ErrorAlert';
import { useWorkspace } from '../context/WorkspaceContext';
import { fetchProjects } from '../lib/api/projects';
import { getProjectColor } from '../lib/color/entityColor';
import { userMessage, WEB_ERROR } from '../lib/errors/messages';
import { hubCountLabel } from '../lib/ui/hubCount';
import type { Project } from '../types/project';

export function WorkflowsHubPage() {
  const { organizations, loadingOrganizations, organizationsError } = useWorkspace();
  const [projects, setProjects] = useState<Project[]>();
  const [failure, setFailure] = useState<string>();

  useEffect(() => {
    if (loadingOrganizations || organizationsError) return;
    let active = true;
    Promise.all(organizations.map(org => fetchProjects(org.id)))
      .then(groups => {
        if (active) setProjects(groups.flat().sort((a, b) => a.name.localeCompare(b.name)));
      })
      .catch(error => {
        if (active) setFailure(userMessage(error, WEB_ERROR.LOAD, { thing: 'projects' }));
      });
    return () => { active = false; };
  }, [organizations, loadingOrganizations, organizationsError]);

  const error = organizationsError || failure;
  return (
    <div className="page-shell diagrams-hub-page hub-page">
      <header className="page-header">
        <h1>Workflows</h1>
        {projects && <p className="page-subtitle">{hubCountLabel(projects.length, 'project')}</p>}
      </header>
      {error ? <ErrorAlert code={WEB_ERROR.LOAD}>{error}</ErrorAlert> : !projects ? (
        <p className="status-message" role="status">Loading projects...</p>
      ) : projects.length === 0 ? (
        <p className="status-message">No projects yet. <Link to="/organizations">Open organizations</Link></p>
      ) : (
        <ul className="diagrams-grid">
          {projects.map(project => (
            <li key={project.id} className="diagram-card entity-card"
              style={{ '--entity-accent': getProjectColor(project) } as CSSProperties}>
              <div className="diagram-card-body">
                <h2 className="diagram-card-title">
                  <Link to={`/organizations/${project.organizationId}/projects/${project.id}/workflows?view=library`}>
                    {project.name}
                  </Link>
                </h2>
                <p className="diagram-card-meta">{organizations.find(org => org.id === project.organizationId)?.name}</p>
                <span className="hub-card-open" aria-hidden="true">Open workflows</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
