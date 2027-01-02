import { useState, type CSSProperties } from 'react';
import { motion } from 'framer-motion';
import { Badge, Button, Pressable } from 'arc-frontend/react';
import { fetchGoals, type GoalCard, type GoalProjectSummary, type GoalStage } from '../../lib/api/goals';
import type { AgentRun } from '../../lib/api/agentRuns';
import { userMessage, WEB_ERROR } from '../../lib/errors/messages';
import { needFirst } from '../../lib/goals/model';
import { agentName } from '../../lib/goals/runState';
import { useMotionTransition } from '../../lib/motion/useMotionTransition';
import { EntityScatterLights } from '../EntityScatterLights';
import type { GoalsSlotProps } from './slots';

const STAGES: { id: GoalStage; label: string }[] = [
  { id: 'backlog', label: 'Backlog' },
  { id: 'discuss', label: 'Discuss' },
  { id: 'ready', label: 'Ready' },
  { id: 'running', label: 'Running' },
  { id: 'done', label: 'Done' },
];
/** Blocks in one column. More than this only shows in the number. */
const BLOCKS = 9;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

interface Props {
  row: GoalProjectSummary;
  organization: string;
  tint: CSSProperties;
  goals: Map<string, GoalCard>;
  runs: AgentRun[];
  onOpen: () => void;
  openGoal: GoalsSlotProps['openGoal'];
  onStart: GoalsSlotProps['onStart'];
  /** Its blocks can grow into the board's cards. */
  armed: boolean;
}

/** The agents at work in this project: on a running goal that does not wait for the person, or on no goal. */
function agentsOf({ row, goals, runs }: Props): { run: AgentRun; goal?: GoalCard }[] {
  return runs.flatMap((run) => {
    const goal = run.task_id ? goals.get(run.task_id) : undefined;
    if (!goal) return run.project_id === row.projectId ? [{ run }] : [];
    const on = goal.projectId === row.projectId && goal.stage === 'running' && !goal.need && !goal.stopped;
    return on ? [{ run, goal }] : [];
  });
}

/** The board of a project, very small. A block is a goal and grows into its card on the board. */
function MiniBoard({ row, working, armed }: { row: GoalProjectSummary; working: ReturnType<typeof agentsOf>; armed: boolean }) {
  const { reducedMotion, travel } = useMotionTransition();
  return (
    <div className="goal-mini" aria-hidden="true">
      {STAGES.map((stage) => {
        const list = needFirst(row.blocks.filter((block) => block.stage === stage.id));
        return (
          <div key={stage.id} className="goal-mini-column" data-more={list.length > BLOCKS || undefined}>
            <div className="goal-mini-stack">
              {list.slice(0, BLOCKS).map((block) => {
                const run = working.find((line) => line.goal?.id === block.id)?.run;
                return (
                  <motion.span
                    // A new key mounts the block again: framer-motion reads `layoutId` only then.
                    key={armed ? `${block.id}:armed` : block.id}
                    layoutId={reducedMotion || !armed ? undefined : block.id}
                    transition={{ layout: travel }}
                    className="goal-block"
                    data-goal={block.id}
                    data-kind={block.need ? 'need' : block.stage === 'running' || block.stage === 'done' ? block.stage : undefined}
                  >
                    {/* One sweep of light for each step: a new key mounts it again. */}
                    {run && !reducedMotion ? (
                      <span key={`${run.job_id}-${run.step}`} className="goal-block-sweep" />
                    ) : null}
                  </motion.span>
                );
              })}
            </div>
            <span className="goal-mini-count" data-zero={!list.length || undefined}>
              {list.length}
            </span>
            <span className="goal-mini-stage">{stage.label}</span>
          </div>
        );
      })}
    </div>
  );
}

/** What waits for the person, then what happens in the project now. */
function Now(props: Props & { working: ReturnType<typeof agentsOf> }) {
  const { row, working, openGoal, onStart } = props;
  const { fast, reducedMotion } = useMotionTransition();
  const [failure, setFailure] = useState<string | null>(null);
  const talk = row.blocks.filter((block) => block.stage === 'discuss').length;
  const room = row.needs.length > 1 ? 3 : row.needs.length ? 1 : 2;

  /** The summary has no number for a goal in discussion, so it is read on the press. */
  const answer = async () => {
    setFailure(null);
    try {
      const { items } = await fetchGoals({ projectId: row.projectId, stage: 'discuss', limit: '1' });
      if (items[0]) openGoal(items[0]);
    } catch (error) {
      console.error('Could not open the goal in discussion', error);
      setFailure(userMessage(error, WEB_ERROR.LOAD, { thing: 'the goal' }));
    }
  };

  return (
    <div className="goal-now">
      {row.needs.slice(0, 2).map((goal) => {
        const decide = goal.need?.kind === 'decide';
        return (
          <div key={goal.id} className="goal-now-need">
            <p>{goal.need?.question || goal.title}</p>
            <Button size="sm" icon={decide ? 'chat' : 'eye'} onClick={() => openGoal(goal)}>
              {decide ? 'Decide' : 'Check it'}
            </Button>
          </div>
        );
      })}
      {working.length ? (
        <ul className="goal-now-agents">
          {working.slice(0, room).map(({ run, goal }) => (
            <li key={run.id}>
              <strong>{agentName(run)}</strong>
              <motion.span
                key={run.step ?? goal?.title ?? 'none'}
                initial={reducedMotion ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={fast}
              >
                {run.step ?? goal?.title ?? 'Working without a goal'}
              </motion.span>
            </li>
          ))}
          {working.length > room ? <li>{plural(working.length - room, 'more agent', 'more agents')}</li> : null}
        </ul>
      ) : !row.needs.length && row.ready ? (
        <div className="goal-now-line">
          <p>{plural(row.ready, 'goal is', 'goals are')} ready to start</p>
          <Button
            size="sm"
            icon="play"
            onClick={() => onStart(row.blocks.filter((block) => block.stage === 'ready').map((block) => block.id))}
          >
            Start
          </Button>
        </div>
      ) : !row.needs.length && talk ? (
        <div className="goal-now-line">
          <p>{plural(talk, 'goal', 'goals')} to discuss</p>
          <Button size="sm" icon="chat" onClick={() => void answer()}>
            Answer
          </Button>
        </div>
      ) : null}
      {failure ? (
        <p role="alert" data-error-code={WEB_ERROR.LOAD}>
          {failure}
        </p>
      ) : null}
    </div>
  );
}

export function ProjectCard(props: Props) {
  const { row, organization, tint, onOpen } = props;
  const working = agentsOf(props);
  const counts = STAGES.map(
    (stage) => `${stage.label} ${row.blocks.filter((block) => block.stage === stage.id).length}`,
  ).join(', ');

  return (
    <article
      className={`task-card has-accent has-scatter-lights goal-wall-card ${working.length ? 'is-in-progress-stage' : 'is-todo-stage'}`}
      style={tint}
      data-guide="project"
    >
      <EntityScatterLights seed={row.projectId} stage="in_progress" loose />
      <header className="goal-wall-head">
        <h2>
          {/* Its ::after covers the card, so a press anywhere opens the project. */}
          <Pressable className="goal-wall-open" data-project={row.projectId} aria-label={`${row.name}. ${counts}`} onClick={onOpen}>
            {row.name}
          </Pressable>
        </h2>
        <span className="goal-wall-org">{organization}</span>
        {row.needs.length ? <Badge tone="attention">{row.needs.length} for you</Badge> : null}
      </header>
      <div className="goal-wall-body">
        <MiniBoard row={row} working={working} armed={props.armed} />
        <Now {...props} working={working} />
      </div>
    </article>
  );
}
