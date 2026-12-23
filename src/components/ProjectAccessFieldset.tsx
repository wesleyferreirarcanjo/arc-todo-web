import { Checkbox, GroupLabel } from 'arc-frontend/react';
import type { ProjectOption } from '../types/user';

interface ProjectAccessFieldsetProps {
  projectOptions: ProjectOption[];
  selectedIds: string[];
  onToggle: (projectId: string) => void;
}

/** The projects a user can open, one group per organization. */
export function ProjectAccessFieldset({ projectOptions, selectedIds, onToggle }: ProjectAccessFieldsetProps) {
  const groups = projectOptions.reduce<Record<string, ProjectOption[]>>((all, project) => {
    (all[project.organizationName] ??= []).push(project);
    return all;
  }, {});

  return (
    <fieldset className="project-access">
      <legend className="sr-only">Project access</legend>
      {projectOptions.length === 0 ? (
        <>
          <GroupLabel text="Project access" level={3} />
          <p className="status-message">No projects available yet.</p>
        </>
      ) : (
        Object.entries(groups).map(([organizationName, projects]) => (
          <div key={organizationName} className="project-access-group">
            <GroupLabel text="Project access" meta={organizationName} level={3} />
            <ul className="project-access-list" aria-label={organizationName}>
              {projects.map((project) => (
                <li key={project.id}>
                  <Checkbox
                    label={project.name}
                    checked={selectedIds.includes(project.id)}
                    onChange={() => onToggle(project.id)}
                  />
                </li>
              ))}
            </ul>
          </div>
        ))
      )}
    </fieldset>
  );
}
