import { useEffect, useRef, useState, type ReactNode } from 'react';
import { DndContext, DragOverlay, PointerSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { motion } from 'framer-motion';
import { Button, ConfirmDialog, Notice } from 'arc-frontend/react';
import { loadBoardGoals, useBoardGoals, useGoalSystems } from '../../hooks/useBoardGoals';
import { BOARD_MOBILE_QUERY, useMediaQuery } from '../../hooks/useMediaQuery';
import { fetchGoals, type GoalCard as Goal, type GoalStage } from '../../lib/api/goals';
import { columnCollisionDetection } from '../../lib/board/columnCollisionDetection';
import { getProjectColor } from '../../lib/color/entityColor';
import { userMessage, WEB_ERROR } from '../../lib/errors/messages';
import { BOARD_STAGES, firstCards, needFirst, onBoard, rowsOf } from '../../lib/goals/model';
import { useMotionTransition } from '../../lib/motion/useMotionTransition';
import { getFoldedRows, setFoldedRows } from '../../lib/storage/appStorage';
import { BoardColumn } from '../BoardColumn';
import { BoardColumnShowMore } from '../BoardColumnShowMore';
import { FeatureRow } from './FeatureRow';
import { GoalCard, HAND_STAGES } from './GoalCard';
import type { GoalsSlotProps } from './slots';
import { BugsOnly, StartAllReady, SystemTabs } from './SystemTabs';

/** How many cards a column shows at first: on a plain board, of the backlog, and of a row's backlog. */
const MOST = 12;
const MOST_BACKLOG = 5;
const MOST_ROW_BACKLOG = 2;
/** A card with its gap is taller than this, so more than a screen of them is never cut. */
const CARD_HEIGHT = 150;

/**
 * A column's cards below the first screen mount two frames after the board, so opening a project
 * has a shorter long frame. They do not travel from the wall: nobody sees where they end up.
 */
function useFirstScreen() {
  const [whole, setWhole] = useState(false);
  useEffect(() => {
    let frame = requestAnimationFrame(() => (frame = requestAnimationFrame(() => setWhole(true))));
    return () => cancelAnimationFrame(frame);
  }, []);
  return (cards: Goal[]) => (whole ? cards : cards.slice(0, Math.ceil(window.innerHeight / CARD_HEIGHT)));
}

export function GoalsBoard({
  route,
  go,
  projects,
  project,
  openGoal,
  picked: pickedIds,
  onStart,
  stage: only,
}: GoalsSlotProps & { stage?: GoalStage }) {
  const { goals, failed, move } = useBoardGoals();
  const { base, reducedMotion } = useMotionTransition();
  const isPhone = useMediaQuery(BOARD_MOBILE_QUERY);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }));
  const [bugsOnly, setBugsOnly] = useState(false);
  const [whole, setWhole] = useState<GoalStage[]>([]);
  const [dragged, setDragged] = useState<Goal | null>(null);
  const [asking, setAsking] = useState<{ goal: Goal; stage: GoalStage } | null>(null);
  const [moveError, setMoveError] = useState<string | null>(null);
  const screenful = useFirstScreen();
  const picked = new Set(pickedIds);
  const projectOf = (goal: Goal) => projects.find((row) => row.projectId === goal.projectId);

  /** Goals the weekly cycle took off the wall, read on "Show earlier" for the project in view. */
  const [earlier, setEarlier] = useState<{ key: string; goals: Goal[] } | null>(null);
  const earlierKey = project?.projectId ?? 'all';
  const older = earlier?.key === earlierKey ? earlier.goals : null;
  const archived = new Set(older?.map((goal) => goal.id));
  const all = [...(goals ?? []).filter((goal) => !archived.has(goal.id)), ...(older ?? [])].filter(onBoard);

  async function toggleEarlier() {
    if (older) return setEarlier(null);
    setMoveError(null);
    try {
      // ponytail: the newest 200; page with `next` when one project has more.
      const page = await fetchGoals({
        archived: 'true',
        limit: '200',
        ...(project ? { projectId: project.projectId } : {}),
      });
      setEarlier({ key: earlierKey, goals: page.items });
    } catch (error) {
      console.error('Could not load the earlier goals', error);
      setMoveError(userMessage(error, WEB_ERROR.LOAD, { thing: 'earlier goals' }));
    }
  }
  const inProject = project ? all.filter((goal) => goal.projectId === project.projectId) : all;
  const systems = useGoalSystems(
    project ? [project] : projects.filter((p) => inProject.some((goal) => goal.projectId === p.projectId)),
  );
  const projectSystems = (project && systems.get(project.projectId)) || [];
  const tabs = projectSystems.filter((row) => !row.parentId);
  const systemRow = route.system ? tabs.find((row) => row.id === route.system) : undefined;
  const scope = systemRow ? inProject.filter((goal) => goal.systemId === systemRow.id) : inProject;
  const shown = bugsOnly ? scope.filter((goal) => goal.kind === 'bug') : scope;

  const foldKey = project && systemRow ? `${project.projectId}:${systemRow.id}` : null;
  const [folded, setFolded] = useState<{ key: string | null; ids: string[] }>({ key: null, ids: [] });
  const foldedIds = folded.key === foldKey ? folded.ids : foldKey ? getFoldedRows(foldKey) : [];

  // The first paint of a page does not animate. Coming from another view, the cards fade in.
  const fadeIn = useRef(goals !== null);
  if (!fadeIn.current && goals) requestAnimationFrame(() => (fadeIn.current = true));

  function toggleFold(rowId: string) {
    const ids = foldedIds.includes(rowId) ? foldedIds.filter((id) => id !== rowId) : [...foldedIds, rowId];
    if (foldKey) setFoldedRows(foldKey, ids);
    setFolded({ key: foldKey, ids });
  }

  async function doMove(goal: Goal, stage: GoalStage) {
    const orgId = projectOf(goal)?.organizationId;
    if (!orgId) return;
    setMoveError(null);
    try {
      await move(goal, orgId, stage);
    } catch (error) {
      console.error('Could not move the goal', error);
      setMoveError(userMessage(error, WEB_ERROR.MOVE, { thing: goal.displayId }));
    }
  }

  /** Running and Done say something was proved, so a move by hand asks first. */
  const askMove = (goal: Goal, stage: GoalStage) => {
    if (HAND_STAGES.includes(stage)) void doMove(goal, stage);
    else setAsking({ goal, stage });
  };

  function handleDragEnd(event: DragEndEvent) {
    const goal = dragged;
    setDragged(null);
    const stage = String(event.over?.id ?? '').split(':')[1] as GoalStage | undefined;
    if (!goal || !stage || stage === goal.stage) return;
    if (stage === 'running' && goal.stage === 'ready') addPicked([goal.id]);
    else if (HAND_STAGES.includes(stage)) void doMove(goal, stage);
  }

  // The picked goals are the start tray's list, so closing the tray clears the boxes.
  const togglePick = (id: string) => {
    if (!picked.delete(id)) picked.add(id);
    onStart([...picked]);
  };

  /** "Start" on a row or a system adds to what is picked. */
  const addPicked = (ids: string[]) => onStart([...new Set([...pickedIds, ...ids])]);
  /** Only the AI starts a goal: a ready card dropped on Running is picked and stays in Ready. */
  const takes = (stage: GoalStage) => HAND_STAGES.includes(stage) || (stage === 'running' && dragged?.stage === 'ready');

  const colorOf = (goal: Goal) => getProjectColor({ id: goal.projectId, color: projectOf(goal)?.color });

  function whereOf(goal: Goal): string | null {
    if (systemRow) return null;
    const rows = systems.get(goal.projectId);
    // Keeps the line, so the card neither jumps nor says "Not placed yet" before the systems are in.
    if (!rows) return '\u00a0';
    const nameOf = (id: string | null) => rows.find((row) => row.id === id)?.name;
    if (!project) return [projectOf(goal)?.name, nameOf(goal.systemId)].filter(Boolean).join(' · ');
    return [nameOf(goal.systemId), nameOf(goal.featureId) ?? 'Not placed yet'].filter(Boolean).join(' · ');
  }

  const card = (goal: Goal) => (
    <GoalCard
      key={goal.id}
      goal={goal}
      where={whereOf(goal)}
      color={colorOf(goal)}
      picked={picked.has(goal.id)}
      onPick={togglePick}
      onOpen={openGoal}
      onMove={askMove}
      draggable={!isPhone && !archived.has(goal.id)}
      fadeIn={fadeIn.current}
    />
  );

  const backlogLink = (label: string) => (
    <Button variant="quiet" size="sm" iconEnd="arrow-right" onClick={() => go({ view: 'backlog' })}>
      {label}
    </Button>
  );

  const readyGoals = shown.filter((goal) => goal.stage === 'ready' && !goal.need && !goal.stopped);
  const everyReady = readyGoals.length > 0 && readyGoals.every((goal) => picked.has(goal.id));
  const headAction = (stage: GoalStage) =>
    stage === 'ready' && readyGoals.length ? (
      <Button
        variant="quiet"
        size="sm"
        onClick={() =>
          everyReady
            ? onStart(pickedIds.filter((id) => !readyGoals.some((goal) => goal.id === id)))
            : addPicked(readyGoals.map((goal) => goal.id))
        }
      >
        {everyReady ? 'Pick none' : 'Pick all'}
      </Button>
    ) : null;

  function plainBoard() {
    return (
      <div className="goals-columns">
        {BOARD_STAGES.map(({ id: stage, label }) => {
          const list = shown.filter((goal) => goal.stage === stage);
          const expanded = whole.includes(stage);
          const first = firstCards(list, stage, stage === 'backlog' ? MOST_BACKLOG : MOST);
          const visible = expanded ? needFirst(list) : first;
          return (
            <BoardColumn
              key={stage}
              status={stage}
              title={label}
              noun="goals"
              taskCount={list.length}
              isDropTarget={false}
              isFocused={false}
              isCompact={false}
              focusEnabled={false}
              droppable={takes(stage)}
              action={headAction(stage)}
            >
              {screenful(visible).map(card)}
              {list.length ? null : <p className="empty-column">No goals here</p>}
              {visible.length === list.length ? null : stage === 'backlog' ? (
                backlogLink(`See all ${list.length}`)
              ) : (
                <BoardColumnShowMore hiddenCount={list.length - visible.length} onShowMore={() => setWhole([...whole, stage])} />
              )}
            </BoardColumn>
          );
        })}
      </div>
    );
  }

  const bugsButton = <BugsOnly pressed={bugsOnly} onToggle={() => setBugsOnly((current) => !current)} />;

  function featureRows() {
    const features = projectSystems.filter((row) => row.parentId === systemRow!.id);
    // On the phone a feature with nothing in this stage has no heading.
    const rows = rowsOf(shown, features).filter((row) => !only || row.cells[only].length);
    return (
      <>
        <div className="goals-columns goals-heads">
          {BOARD_STAGES.map(({ id: stage, label }) => (
            <header key={stage} className="board-column-header">
              <div className="board-column-header-main">
                <span className="goals-head-name">
                  <h2>{label}</h2>
                  <span className="count-badge">{shown.filter((goal) => goal.stage === stage).length}</span>
                </span>
                {headAction(stage)}
              </div>
            </header>
          ))}
        </div>
        {rows.map((row) => {
          const id = row.feature?.id ?? 'loose';
          const own = !!dragged && Object.values(row.cells).some((cell) => cell.some((goal) => goal.id === dragged.id));
          return (
            <FeatureRow
              key={`${systemRow!.id}:${id}`}
              row={row}
              open={!foldedIds.includes(id)}
              onToggle={() => toggleFold(id)}
              onStart={addPicked}
              only={only}
              droppable={(stage) => own && takes(stage)}
              renderCell={(stage) => {
                const list = row.cells[stage];
                if (stage !== 'backlog') return list.map(card);
                const visible = firstCards(list, stage, MOST_ROW_BACKLOG);
                const rest = list.length - visible.length;
                return (
                  <>
                    {visible.map(card)}
                    {rest ? backlogLink(visible.length ? `${rest} more` : `${rest} in the backlog`) : null}
                  </>
                );
              }}
            />
          );
        })}
        {rows.length ? null : <p className="empty-column">No goals here</p>}
      </>
    );
  }

  /** The phone: one stage, one card below the other. */
  function stageList(stage: GoalStage) {
    const { label } = BOARD_STAGES.find((column) => column.id === stage)!;
    const list = shown.filter((goal) => goal.stage === stage);
    const visible = whole.includes(stage) ? needFirst(list) : firstCards(list, stage, MOST);
    return (
      <motion.section
        key={stage}
        className="goals-list"
        aria-label={label}
        initial={fadeIn.current && !reducedMotion ? { opacity: 0 } : false}
        animate={{ opacity: 1 }}
        transition={base}
      >
        <header className="goals-list-head">
          <h2>{label}</h2>
          {bugsButton}
          {headAction(stage)}
        </header>
        {systemRow ? (
          featureRows()
        ) : (
          <>
            {screenful(visible).map(card)}
            {list.length ? null : <p className="empty-column">No goals here</p>}
            {visible.length === list.length ? null : (
              <BoardColumnShowMore hiddenCount={list.length - visible.length} onShowMore={() => setWhole([...whole, stage])} />
            )}
          </>
        )}
      </motion.section>
    );
  }

  let body: ReactNode;
  if (!goals) {
    body = failed ? (
      <Notice tone="danger" title="Could not load the goals">
        <Button size="sm" icon="retry" onClick={() => void loadBoardGoals()}>
          Retry
        </Button>
      </Notice>
    ) : (
      <p className="status-message" role="status">
        Loading goals...
      </p>
    );
  } else {
    body = only ? stageList(only) : systemRow ? featureRows() : plainBoard();
  }

  return (
    <div className="goals-board">
      <div className="goals-board-bar">
        {project ? (
          <div className="goals-systems" data-guide="systems">
            <SystemTabs
              systems={tabs}
              goals={inProject}
              selected={systemRow?.id ?? null}
              onSelect={(system) => go({ system })}
            />
          </div>
        ) : null}
        {only && project ? (
          <Button size="sm" icon="workflows" onClick={() => go({ view: 'map', system: null })}>
            Map
          </Button>
        ) : null}
        {systemRow ? (
          <span data-guide="plan">
            <Button size="sm" icon="plan" onClick={() => go({ view: 'plan', system: systemRow.id })}>
              Plan
            </Button>
          </span>
        ) : null}
        {systemRow && readyGoals.length ? (
          <StartAllReady onStart={() => addPicked(readyGoals.map((goal) => goal.id))} />
        ) : null}
        {only ? null : bugsButton}
        <Button variant="quiet" icon="clock" pressed={Boolean(older)} onClick={() => void toggleEarlier()}>
          Show earlier
        </Button>
      </div>
      {moveError ? <Notice tone="danger" title={moveError} /> : null}
      <DndContext
        sensors={sensors}
        collisionDetection={columnCollisionDetection}
        onDragStart={(event) => setDragged(all.find((goal) => goal.id === event.active.id) ?? null)}
        onDragEnd={handleDragEnd}
        onDragCancel={() => setDragged(null)}
      >
        <div
          role={project ? 'tabpanel' : undefined}
          id={project ? `goals-system-${systemRow?.id ?? 'all'}-panel` : undefined}
          aria-labelledby={project ? `goals-system-${systemRow?.id ?? 'all'}` : undefined}
        >
          {body}
        </div>
        <DragOverlay dropAnimation={reducedMotion ? null : undefined}>
          {dragged ? <GoalCard goal={dragged} where={whereOf(dragged)} color={colorOf(dragged)} onOpen={openGoal} overlay /> : null}
        </DragOverlay>
      </DndContext>
      <ConfirmDialog
        open={!!asking}
        title="Move without proof?"
        description={asking ? `${asking.goal.displayId} goes to ${BOARD_STAGES.find((s) => s.id === asking.stage)!.label} by hand.` : undefined}
        confirmLabel="Move it"
        onConfirm={() => {
          if (asking) void doMove(asking.goal, asking.stage);
          setAsking(null);
        }}
        onCancel={() => setAsking(null)}
      />
    </div>
  );
}

/** "All projects / Post Infinito / Calendar": the page title of the board. */
export function GoalsPath({ route, go, project }: GoalsSlotProps) {
  const systems = useGoalSystems(project ? [project] : []);
  const system = project && systems.get(project.projectId)?.find((row) => row.id === route.system && !row.parentId);
  if (!project) return <>All projects</>;
  return (
    <span className="goals-path">
      <Button variant="quiet" size="sm" onClick={() => go({ project: null, system: null, view: 'projects', goal: null })}>
        All projects
      </Button>
      <span aria-hidden="true">/</span>
      {system ? (
        <>
          <Button variant="quiet" size="sm" onClick={() => go({ system: null, view: 'board' })}>
            {project.name}
          </Button>
          <span aria-hidden="true">/</span>
          {route.view === 'plan' ? (
            <>
              <Button variant="quiet" size="sm" onClick={() => go({ view: 'board' })}>
                {system.name}
              </Button>
              <span aria-hidden="true">/</span>
              <span>Plan</span>
            </>
          ) : (
            <span>{system.name}</span>
          )}
        </>
      ) : (
        <span>{project.name}</span>
      )}
    </span>
  );
}
