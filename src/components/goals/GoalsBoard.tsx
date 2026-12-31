import { useRef, useState, type ReactNode } from 'react';
import { DndContext, DragOverlay, PointerSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { motion } from 'framer-motion';
import { Button, ConfirmDialog, Notice } from 'arc-frontend/react';
import { loadBoardGoals, useBoardGoals, useGoalSystems } from '../../hooks/useBoardGoals';
import { BOARD_MOBILE_QUERY, useMediaQuery } from '../../hooks/useMediaQuery';
import type { GoalCard as Goal, GoalStage } from '../../lib/api/goals';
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
import { BugsOnly, SystemTabs } from './SystemTabs';

/** How many cards a column shows at first: on a plain board, of the backlog, and of a row's backlog. */
const MOST = 12;
const MOST_BACKLOG = 5;
const MOST_ROW_BACKLOG = 2;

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
  const picked = new Set(pickedIds);
  const projectOf = (goal: Goal) => projects.find((row) => row.projectId === goal.projectId);

  const all = (goals ?? []).filter(onBoard);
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
    if (goal && stage && stage !== goal.stage && HAND_STAGES.includes(stage)) void doMove(goal, stage);
  }

  // The picked goals are the start tray's list, so closing the tray clears the boxes.
  const togglePick = (id: string) => {
    if (!picked.delete(id)) picked.add(id);
    onStart([...picked]);
  };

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
      draggable={!isPhone}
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
        onClick={() => onStart(everyReady ? [] : readyGoals.map((goal) => goal.id))}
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
              droppable={HAND_STAGES.includes(stage)}
              action={headAction(stage)}
            >
              {visible.map(card)}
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
              onStart={onStart}
              only={only}
              droppable={(stage) => own && HAND_STAGES.includes(stage)}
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
            {visible.map(card)}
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
        {only ? null : bugsButton}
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
          <Button variant="quiet" size="sm" onClick={() => go({ system: null })}>
            {project.name}
          </Button>
          <span aria-hidden="true">/</span>
          <span>{system.name}</span>
        </>
      ) : (
        <span>{project.name}</span>
      )}
    </span>
  );
}
