/** The seven "Show me" steps of the goals guide, and how each one is checked (#arc-1321). */
import { fetchGoalSystems, type GoalProjectSummary, type GoalStage } from '../api/goals';
import type { GoalsRoute } from './route';

/** What a step looks at to see that the person did it. */
export interface GuideNow {
  route: GoalsRoute;
  /** Goals that need the person. */
  needs: number;
  /** Goals picked to start. */
  picked: number;
}

/** What a step may change to bring its button on the page. */
export interface GuideWorld {
  route: GoalsRoute;
  projects: GoalProjectSummary[];
  go: (patch: Partial<GoalsRoute>, options?: { replace?: boolean }) => void;
  /** The stage tab of the phone. */
  setStage: (stage: GoalStage) => void;
}

export interface GuideStep {
  /** Matches `data-guide="..."`. The first visible one is used; without one the step is skipped. */
  target: string;
  title: string;
  text: string;
  before?: (world: GuideWorld) => void | Promise<void>;
  done?: (now: GuideNow, start: GuideNow) => boolean;
}

export const visibleTarget = (name: string): HTMLElement | null =>
  [...document.querySelectorAll<HTMLElement>(`[data-guide="${name}"]`)].find((el) => el.getClientRects().length > 0) ?? null;

/** The project in view when it serves the step, else the first one that does. */
function projectFor(world: GuideWorld, serves: (row: GoalProjectSummary) => boolean = () => true) {
  const current = world.projects.find((row) => row.acronym.toLowerCase() === world.route.project?.toLowerCase());
  return (current && serves(current) ? current : world.projects.find(serves)) ?? current ?? world.projects[0];
}

function board(world: GuideWorld, serves?: (row: GoalProjectSummary) => boolean, system: string | null = null) {
  const project = projectFor(world, serves);
  if (project) world.go({ project: project.acronym, system, view: 'board', goal: null }, { replace: true });
}

const wall = (world: GuideWorld) => world.go({ project: null, system: null, view: 'projects', goal: null }, { replace: true });

const has = (stage: GoalStage) => (row: GoalProjectSummary) => row.blocks.some((block) => block.stage === stage);

export const GUIDE_STEPS: GuideStep[] = [
  {
    target: 'project',
    title: 'Every project is a card',
    text: 'The blocks are its goals. Amber needs you. Press the card to open it.',
    before: wall,
    done: (now) => now.route.project !== null,
  },
  {
    target: 'needs',
    title: 'Answer what needs you',
    text: 'Press it, then decide or check the screen.',
    before: wall,
    done: (now, start) => now.needs < start.needs,
  },
  {
    target: 'systems',
    title: 'Choose a system',
    text: 'Press one. The same cards move under one heading for each feature.',
    before: (world) => board(world),
    done: (now) => now.route.system !== null,
  },
  {
    target: 'agent',
    title: 'The agent on a card',
    text: 'Press this line to see what it does, tell it something or stop it.',
    before: (world) => {
      world.setStage('running');
      board(world, has('running'));
    },
  },
  {
    target: 'views',
    title: 'Open the backlog',
    text: 'Press Backlog. New ideas and bugs wait there until you say yes.',
    before: (world) => board(world),
    done: (now) => now.route.view === 'backlog',
  },
  {
    target: 'pick',
    title: 'Pick and start',
    text: 'Check a Ready goal, choose the AI, then press Copy to start.',
    before: (world) => {
      world.setStage('ready');
      board(world, (row) => row.ready > 0);
    },
    done: (now, start) => now.picked > start.picked,
  },
  {
    target: 'plan',
    title: 'Plan a system',
    text: 'Plan shows the build order and the questions of its features.',
    before: async (world) => {
      const project = projectFor(world);
      if (!project) return;
      // A read that fails leaves the board without a system, and the step is skipped.
      const systems = world.route.system
        ? []
        : await fetchGoalSystems(project.organizationId, project.projectId).catch((error: unknown) => {
            console.error('Could not load the systems', error);
            return [];
          });
      board(world, undefined, world.route.system ?? systems.find((row) => !row.parentId)?.id ?? null);
    },
  },
];
