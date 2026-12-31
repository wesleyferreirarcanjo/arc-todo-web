import type { GoalsSlotProps } from './slots';
import { PlanPage } from './PlanPage';

/** Slot of the plan page (#arc-1325). */
export function PlanView({ route, go, project }: GoalsSlotProps) {
  if (route.view !== 'plan' || !project || !route.system) return null;
  return <PlanPage key={route.system} project={project} systemId={route.system} go={go} />;
}
