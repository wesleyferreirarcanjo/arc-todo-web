import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Button, EmptyState, Icon, IconButton, Notice, Toast } from 'arc-frontend/react';
import { useMediaQuery, SHELL_MOBILE_QUERY } from '../../hooks/useMediaQuery';
import {
  answerNeed, fetchGoal, fetchGoals, fetchGoalSystems, undoNeed, type Goal, type GoalCard, type GoalProjectSummary, type GoalSystem, type Need,
  type Rule,
} from '../../lib/api/goals';
import {
  answerAll, createFeature, fetchPlanText, fetchRules,
} from '../../lib/api/plan';
import { patchGoal, saveGoals } from '../../lib/api/goalWindow';
import { forgetGoalSystems } from '../../hooks/useBoardGoals';
import { userMessage, WEB_ERROR } from '../../lib/errors/messages';
import { useMotionTransition } from '../../lib/motion/useMotionTransition';
import { AddFeaturesDialog } from './AddFeaturesDialog';
import { PlanPath, type PlanFeature } from './PlanPath';
import { QuestionBlock } from './QuestionBlock';
import type { GoalsSlotProps } from './slots';

type Decide = Extract<Need, { kind: 'decide' }>;

interface Data {
  systems: GoalSystem[];
  goals: GoalCard[];
  /** The goals in Discuss, with their questions. */
  talk: Goal[];
  rules: Rule[];
}

async function readPlan(orgId: string, projectId: string, systemId: string): Promise<Data> {
  const [systems, page, rules] = await Promise.all([
    fetchGoalSystems(orgId, projectId),
    // ponytail: one page of 200 goals; follow `next` when a system has more.
    fetchGoals({ projectId, systemId, limit: '200' }),
    fetchRules(orgId, projectId),
  ]);
  const talk = await Promise.all(
    page.items.filter((goal) => goal.stage === 'discuss').map((goal) => fetchGoal(orgId, projectId, goal.id)),
  );
  return { systems, goals: page.items, talk, rules };
}

const questionsOf = (goal: Goal) =>
  goal.needs.filter((need): need is Decide => need.kind === 'decide' && need.state !== 'withdrawn');

const serverChoice = (need: Decide) =>
  need.state === 'answered' && need.answer && 'optionId' in need.answer ? need.answer.optionId : null;

interface Props {
  project: GoalProjectSummary;
  systemId: string;
  go: GoalsSlotProps['go'];
}

export function PlanPage({ project, systemId, go }: Props) {
  const { organizationId: orgId, projectId } = project;
  const { base, travel } = useMotionTransition();
  const phone = useMediaQuery(SHELL_MOBILE_QUERY);
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Choices the server has not confirmed yet; `null` is an answer taken back. */
  const [picked, setPicked] = useState<Record<string, string | null>>({});
  const [adding, setAdding] = useState(false);
  const [toast, setToast] = useState<{ message: string; undo?: () => void } | null>(null);
  const [moving, setMoving] = useState(false);

  /** Needs the server holds an answer for: they are taken back before a new one. */
  const answered = useRef(new Set<string>());
  /** The goal of each question; its answer routes are under the goal. */
  const goalOf = (needId: string) => talkRef.current.find((goal) => goal.needs.some((need) => need.id === needId))!.id;
  const talkRef = useRef<Goal[]>([]);
  /** Writes run one after the other, in the order of the presses. */
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const waiting = useRef(0);
  const reading = useRef(0);

  const load = useCallback(async () => {
    const turn = ++reading.current;
    try {
      const next = await readPlan(orgId, projectId, systemId);
      if (turn !== reading.current) return;
      talkRef.current = next.talk;
      setData(next);
      if (waiting.current) return;
      answered.current = new Set(
        next.talk.flatMap(questionsOf).filter((need) => need.state === 'answered').map((need) => need.id),
      );
      setPicked({});
    } catch (failure) {
      console.error('Could not load the plan', failure);
      if (turn === reading.current) setError(userMessage(failure, WEB_ERROR.LOAD, { thing: 'the plan' }));
    }
  }, [orgId, projectId, systemId]);

  // A goal that changes elsewhere reads the plan again.
  const live = project.blocks.map((block) => `${block.id}:${block.stage}:${block.need}`).join();
  useEffect(() => {
    void load();
  }, [load, live]);

  const write = (job: () => Promise<void>) => {
    waiting.current += 1;
    setError(null);
    queue.current = queue.current.then(async () => {
      let failed = false;
      try {
        await job();
      } catch (failure) {
        failed = true;
        console.error('Could not save the plan', failure);
        setError(userMessage(failure, WEB_ERROR.SAVE, { thing: 'the answer' }));
      }
      waiting.current -= 1;
      // What was not saved must not look saved.
      if (failed) setPicked({});
      if (!waiting.current) await load();
    });
  };

  const takeBack = async (needId: string) => {
    if (!answered.current.has(needId)) return;
    await undoNeed(orgId, projectId, goalOf(needId), needId);
    answered.current.delete(needId);
  };

  const system = data?.systems.find((row) => row.id === systemId);
  const features = (data?.systems ?? []).filter((row) => row.parentId === systemId);
  const order = [...features.filter((f) => f.shared), ...features.filter((f) => !f.shared)].map((f) => f.id);
  const rank = (goal: Goal) => {
    const at = order.indexOf(goal.featureId ?? '');
    return at < 0 ? order.length : at;
  };
  const talk = [...(data?.talk ?? [])].sort((a, b) => rank(a) - rank(b));
  const choice = (need: Decide) => (need.id in picked ? picked[need.id] : serverChoice(need));
  const openOf = (goal: Goal) => questionsOf(goal).filter((need) => !choice(need));
  const total = talk.reduce((n, goal) => n + questionsOf(goal).length, 0);
  const left = talk.reduce((n, goal) => n + openOf(goal).length, 0);
  const path: PlanFeature[] = features.flatMap((f) => {
    const goals = data!.goals.filter((goal) => goal.featureId === f.id);
    if (!goals.length) return [];
    const mine = talk.filter((goal) => goal.featureId === f.id);
    return {
      id: f.id,
      name: f.name,
      shared: !!f.shared,
      open: mine.reduce((n, goal) => n + openOf(goal).length, 0),
      talking: mine.length > 0,
      asked: mine.some((goal) => questionsOf(goal).length),
      done: goals.filter((goal) => goal.stage === 'done').length,
      goals: goals.length,
    };
  });

  const answer = (need: Decide, optionId: string) => {
    if (choice(need) === optionId) return;
    setPicked((now) => ({ ...now, [need.id]: optionId }));
    write(async () => {
      await takeBack(need.id);
      await answerNeed(orgId, projectId, goalOf(need.id), need.id, { optionId });
      answered.current.add(need.id);
    });
  };

  const takeAll = () => {
    const open = talk.flatMap(openOf);
    if (!open.length) return;
    setPicked((now) => ({ ...now, ...Object.fromEntries(open.map((need) => [need.id, need.body.recommended])) }));
    write(async () => {
      const { needIds } = await answerAll(orgId, projectId, systemId);
      for (const id of needIds) answered.current.add(id);
      const undo = () => {
        setToast(null);
        setPicked((now) => ({ ...now, ...Object.fromEntries(needIds.map((id) => [id, null])) }));
        write(async () => {
          for (const id of needIds) await takeBack(id);
        });
      };
      setToast({ message: `Took ${needIds.length} ${needIds.length === 1 ? 'recommendation' : 'recommendations'}`, undo });
    });
  };

  const copy = async () => {
    setError(null);
    try {
      await queue.current;
      const { text } = await fetchPlanText(orgId, projectId, systemId);
      await navigator.clipboard.writeText(text);
      setToast({ message: 'Answers copied. Paste them in your AI' });
    } catch (failure) {
      console.error('Could not copy the plan', failure);
      setError('Could not copy the answers. Try again.');
    }
  };

  /** The goals with questions go to Ready, the shared part first; the rest wait for it. */
  const ready = async () => {
    setMoving(true);
    setError(null);
    try {
      await queue.current;
      const shared = new Set(features.filter((f) => f.shared).map((f) => f.id));
      const sharedIds = data!.goals
        .filter((goal) => goal.featureId && shared.has(goal.featureId) && goal.stage !== 'done')
        .map((goal) => goal.id);
      for (const goal of talk.filter((g) => questionsOf(g).length)) {
        if (!sharedIds.length || shared.has(goal.featureId ?? '')) {
          await patchGoal(orgId, projectId, goal.id, { stage: 'ready' });
          continue;
        }
        // `after` replaces the list, so what the goal already waits for goes back with it.
        const before = await Promise.all(
          goal.waitsFor.map(async (displayId) => {
            const found =
              data!.goals.find((g) => g.displayId === displayId) ??
              (await fetchGoals({ projectId, q: displayId.replace(/\D*(\d+)$/, '$1') })).items.find(
                (g) => g.displayId === displayId,
              );
            if (!found) throw new Error(`Could not find ${displayId}, which "${goal.title}" waits for.`);
            return found.id;
          }),
        );
        await patchGoal(orgId, projectId, goal.id, { stage: 'ready', after: [...new Set([...before, ...sharedIds])] });
      }
      go({ view: 'board' });
    } catch (failure) {
      console.error('Could not move to Ready', failure);
      setError(userMessage(failure, WEB_ERROR.MOVE, { thing: 'the goals' }));
      setMoving(false);
      void load();
    }
  };

  const add = async (names: string[]) => {
    const items = [];
    for (const name of names) {
      // A feature left without a goal by a failed save is used again.
      const feature =
        features.find((f) => f.name.toLowerCase() === name.toLowerCase()) ??
        (await createFeature(orgId, projectId, systemId, name));
      items.push({ title: name, systemId, featureId: feature.id, stage: 'discuss' as const });
    }
    try {
      await saveGoals(orgId, projectId, items);
    } finally {
      // The board reads the systems once, so it is told to read them again.
      forgetGoalSystems(projectId);
      await load();
    }
  };

  const back = (
    <div className="plan-top">
      <Button variant="quiet" size="sm" icon="arrow-left" onClick={() => go({ view: 'board' })}>
        Back to board
      </Button>
      {system ? (
        <Button size="sm" icon="plus" onClick={() => setAdding(true)}>
          Add features
        </Button>
      ) : null}
    </div>
  );

  const answerable = talk.some((goal) => questionsOf(goal).length);
  return (
    <motion.div className="plan" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={base}>
      {back}
      {error ? (
        <Notice tone="danger" title={error}>
          <Button size="sm" icon="retry" onClick={() => { setError(null); void load(); }}>
            Retry
          </Button>
        </Notice>
      ) : null}
      {!data && !error ? <p className="status-message" role="status">Loading the plan...</p> : null}
      {data && !system ? <EmptyState icon="plan" level={2} title="This system is gone" /> : null}
      {system && path.length ? <PlanPath features={path} /> : null}
      {system && !talk.length ? (
        <EmptyState
          icon="plan"
          level={2}
          title={`Nothing to plan in ${system.name}`}
          action={<Button variant="primary" icon="plus" onClick={() => setAdding(true)}>Add features</Button>}
        />
      ) : null}
      {system && talk.length ? (
        <>
          <div className="plan-body">
            <div className="plan-questions">
              {talk.map((goal) => (
                <motion.section
                  key={goal.id}
                  layout="position"
                  transition={travel}
                  className="entity-card plan-card"
                  aria-labelledby={`plan-${goal.id}`}
                >
                  <h2 id={`plan-${goal.id}`}>{features.find((f) => f.id === goal.featureId)?.name ?? goal.title}</h2>
                  <p className="plan-soft">{goal.displayId.replace(/^#/, '')} {goal.title}</p>
                  {questionsOf(goal).length ? null : <p className="plan-soft">No questions yet</p>}
                  {questionsOf(goal).map((need) => (
                    <QuestionBlock
                      key={need.id}
                      question={need.body.question}
                      why={need.body.why}
                      options={need.body.options.map((option) => ({
                        id: option.id,
                        label: option.label,
                        good: [option.good],
                        bad: [option.bad],
                        recommended: option.id === need.body.recommended,
                      }))}
                      value={choice(need) ?? undefined}
                      onSelect={(optionId) => answer(need, optionId)}
                    />
                  ))}
                </motion.section>
              ))}
            </div>
            <aside className="plan-rules" aria-labelledby="plan-rules-title">
              <h2 id="plan-rules-title">Rules of {system.name}</h2>
              {data!.rules.some((rule) => rule.active && rule.systemId === systemId) ? (
                <ul>
                  {data!.rules
                    .filter((rule) => rule.active && rule.systemId === systemId)
                    .map((rule) => (
                      <li key={rule.id}><Icon name="check" />{rule.text}</li>
                    ))}
                </ul>
              ) : (
                <p className="plan-soft">None yet</p>
              )}
            </aside>
          </div>

          <div className="plan-bar" role="region" aria-label="Plan actions">
            <strong role="status">{total - left} of {total} answered</strong>
            {phone ? <IconButton icon="copy" label="Copy answers for the AI" variant="quiet" className="plan-copy" onClick={copy} /> : null}
            {phone && !left ? null : (
              <Button className="plan-take" icon="check" aria-disabled={!left} onClick={takeAll}>Take all recommendations</Button>
            )}
            {phone ? null : <Button icon="copy" onClick={copy}>Copy answers for the AI</Button>}
            {/* Its own place at the end, so the other buttons do not move. */}
            <div className="plan-go">
              <AnimatePresence initial={false} mode="popLayout">
                {answerable && !left ? (
                  <motion.div key="go" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={base}>
                    <Button variant="primary" icon="arrow-right" disabled={moving} onClick={ready}>Move to Ready</Button>
                  </motion.div>
                ) : (
                  <motion.span key="why" className="plan-soft" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={base}>
                    {answerable ? `${left} to answer before Ready` : 'Waiting for questions'}
                  </motion.span>
                )}
              </AnimatePresence>
            </div>
          </div>
        </>
      ) : null}
      <AddFeaturesDialog
        open={adding}
        onClose={() => setAdding(false)}
        taken={path.map((f) => f.name)}
        onAdd={add}
      />
      <Toast
        open={!!toast}
        message={toast?.message ?? ''}
        actionLabel={toast?.undo ? 'Undo' : undefined}
        onAction={toast?.undo}
        onDismiss={() => setToast(null)}
      />
    </motion.div>
  );
}
