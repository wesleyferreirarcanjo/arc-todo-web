/** The pages of the project's app with their pictures, as on Workflows. Choosing one opens it there. */
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { SHELL_MOBILE_QUERY, useMediaQuery } from '../../hooks/useMediaQuery';
import type { GoalProjectSummary } from '../../lib/api/goals';
import type { WorkflowMap } from '../../lib/workflows/map';
import { useSummaries } from '../workflows/Panel';
import { SystemMap, type MapLook } from '../workflows/SystemMap';
import '../workflows/workflows.css';

export default function PagesMap({ project, map }: { project: GoalProjectSummary; map: WorkflowMap }) {
  const navigate = useNavigate();
  const mobile = useMediaQuery(SHELL_MOBILE_QUERY);
  const [look, setLook] = useState<MapLook>('pages');
  const { rows } = useSummaries(project.projectId, 0);
  return (
    <div className="gmap-pages">
      <SystemMap projectId={project.projectId} map={map} summaries={rows} mobile={mobile} look={look} onLook={setLook}
        onShowAll={() => undefined}
        onOpen={(workflow, revision, step) => navigate(`/organizations/${project.organizationId}/projects/${project.projectId}/workflows?${new URLSearchParams({
          view: 'map', workflow, revision: String(revision), ...(step ? { step } : {}),
        })}`)} />
    </div>
  );
}
