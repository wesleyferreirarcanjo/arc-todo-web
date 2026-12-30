import { useEffect, useState } from 'react';
import { Button, Dialog } from 'arc-frontend/react';
import { AnimatePresence, motion } from 'framer-motion';
import { fetchProject } from '../lib/api/projects';
import { createProjectTask } from '../lib/api/todos';
import { useMotionTransition } from '../lib/motion/useMotionTransition';
import { verificationEnabled } from '../lib/verification';
import type { Project } from '../types/project';
import type { Task } from '../types/todo';
import { protectedProject } from './BoardVerification';
import { TaskForm } from './TaskForm';
import { noHumanReview } from '../lib/tasks/assisted';

export function useFocusedProject(
  orgId: string | undefined, projectId: string | undefined,
  projects: Project[], loading: boolean, error: string | null,
) {
  const selected = projects.find(p => p.id === projectId);
  const listed = selected?.organizationId === orgId ? selected : undefined;
  const [detail, setDetail] = useState<Project>();
  const fallback = !verificationEnabled() && !!orgId && !!projectId && !loading &&
    !protectedProject(projectId, selected?.acronym) && selected?.assistedEnabled !== false &&
    (Boolean(error) || listed?.assistedEnabled !== true);
  useEffect(() => {
    setDetail(undefined);
    if (!fallback || !orgId || !projectId) return;
    let active = true;
    fetchProject(orgId, projectId).then(project => {
      if (active && project.id === projectId && project.organizationId === orgId) setDetail(project);
    }).catch(() => {
      if (active) setDetail(undefined);
    });
    return () => { active = false; };
  }, [fallback, orgId, projectId]);
  if (fallback && detail?.id === projectId && detail?.organizationId === orgId) return detail;
  return error && listed && !verificationEnabled() ? { ...listed, assistedEnabled: false } : listed;
}

const example = {
  title: 'Example: review a saved draft',
  businessDescription: 'Keep an unpublished draft available after reopening the editor.',
  testDescription: '- Save a draft and reopen it → The text is unchanged.\n- Check the public page → The draft should stay private.',
  status: 'qa_test' as const,
};

export function AssistedView({ project, tasks, onCreated }: {
  project?: Project; tasks: Task[]; onCreated: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const { fast } = useMotionTransition();
  const parents = project ? tasks.filter(task => task.projectId === project.id && !task.parentTaskId) : [];
  const verification = parents.filter(task => task.status === 'dev_test').length;
  const review = parents.filter(task => task.status === 'qa_test' && task.testDescription?.trim() !== noHumanReview).length;
  useEffect(() => setOpen(false), [project?.id]);
  return <>
    <AnimatePresence>
      {project && <motion.section key={project.id} className="board-chrome-panel" aria-label="Assisted view"
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={fast}>
        <div className="tasks-page-actions">
          <strong>Assisted · {project.name}</strong>
          <span>Verification {verification} · Human Review {review}</span>
          <Button size="sm" onClick={() => setOpen(true)}>Create example</Button>
        </div>
        <p className="board-cycle-note">Attach evidence in the checklist.</p>
      </motion.section>}
    </AnimatePresence>
    {project && <Dialog open={open} onClose={() => setOpen(false)} title="Create example"
      eyebrow={project.name} accentColor={project.color} className="task-create-modal">
      {open && <TaskForm project={project} organizationId={project.organizationId} projectId={project.id}
        defaultAssigneeId={project.defaultAssigneeId} hideHeading initial={example} submitLabel="Save task"
        onSubmit={async input => {
          await createProjectTask(project.organizationId, project.id, input);
          setOpen(false);
          await onCreated();
        }} />}
    </Dialog>}
  </>;
}
