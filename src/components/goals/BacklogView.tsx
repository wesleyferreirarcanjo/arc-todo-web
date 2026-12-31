import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { DndContext, DragOverlay, PointerSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { AnimatePresence, motion } from 'framer-motion';
import { Button, Checkbox, Icon, IconButton, Notice, Pressable, Toast } from 'arc-frontend/react';
import { useBacklog } from '../../hooks/useBacklog';
import { BOARD_MOBILE_QUERY, useMediaQuery } from '../../hooks/useMediaQuery';
import { answerTip, fetchSortText, fetchTips, type BulkAction, type GoalTip } from '../../lib/api/backlog';
import type { GoalCard, GoalPlace } from '../../lib/api/goals';
import { fetchSystems, type GoalSystem } from '../../lib/api/goalWindow';
import { getProjectColor } from '../../lib/color/entityColor';
import { groupsOf, PLACE, placeOf, rangeOf, SHOWN, type Group, type Level } from '../../lib/goals/backlog';
import { useMotionTransition } from '../../lib/motion/useMotionTransition';
import { copyTextToClipboard } from '../../lib/taskCopy';
import { AddLine } from './AddLine';
import { BacklogRow, type RowActions } from './BacklogRow';
import { BacklogTips } from './BacklogTips';
import type { GoalsSlotProps } from './slots';

type Said = { message: string; undo?: () => void };

const many = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;
const shortId = (goal?: GoalCard) => goal?.displayId.replace(/^#/, '') ?? 'Item';

/** The open tips of the projects in scope that have something in the backlog. */
function useTips(projects: GoalsSlotProps['projects']) {
  const [tips, setTips] = useState<GoalTip[]>([]);
  const [attempt, setAttempt] = useState(0);
  const key = projects.map((row) => row.projectId).join();
  useEffect(() => {
    let active = true;
    // ponytail: one read per project; a tips list on the goals API would be one.
    void Promise.all(
      projects.map((row) =>
        fetchTips(row.organizationId, row.projectId).catch((error: unknown) => {
          console.error('Could not load the tips', error);
          return [] as GoalTip[];
        }),
      ),
    ).then((lists) => {
      if (active) setTips(lists.flat());
    });
    return () => {
      active = false;
    };
    // `key` stands for `projects`, which is a new array on every render.
  }, [key, attempt]);
  return { tips, readTips: () => setAttempt((n) => n + 1) };
}

/** The systems and features of the projects in scope. */
function useSystems(projects: GoalsSlotProps['projects']) {
  const [systems, setSystems] = useState(new Map<string, GoalSystem[]>());
  const key = projects.map((row) => row.projectId).join();
  useEffect(() => {
    let active = true;
    // ponytail: one read per project; a systems list on the goals API would be one.
    for (const row of projects) {
      fetchSystems(row.organizationId, row.projectId).then(
        (rows) => {
          if (active) setSystems((now) => new Map(now).set(row.projectId, rows));
        },
        (error: unknown) => console.error('Could not load the systems', error),
      );
    }
    return () => {
      active = false;
    };
    // `key` stands for `projects`, which is a new array on every render.
  }, [key]);
  return systems;
}

/** The number of a group: the new one comes from above. */
function Count({ n }: { n: number }) {
  const { base, reducedMotion } = useMotionTransition();
  return (
    <motion.span
      key={n}
      className="backlog-count"
      initial={{ opacity: 0, y: reducedMotion ? 0 : -4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={base}
    >
      {n}
    </motion.span>
  );
}

/** The whole backlog of a level: what is new, what comes next, what waits and what was dropped (#arc-1328). */
export function BacklogView({ route, go, projects, project, openGoal }: GoalsSlotProps) {
  const level: Level = !project ? 'all' : route.system ? 'system' : 'project';
  const { base, reducedMotion } = useMotionTransition();
  const phone = useMediaQuery(BOARD_MOBILE_QUERY);
  const { items, failed, error, refused, reload, act, add, restore } = useBacklog(projects, project?.projectId ?? null);
  const inScope = project ? [project] : projects.filter((row) => row.blocks.some((block) => block.stage === 'backlog'));
  const systems = useSystems(inScope);
  const allSystems = [...systems.values()].flat();
  const { tips, readTips } = useTips(inScope);

  const [picked, setPicked] = useState<string[]>([]);
  const [shut, setShut] = useState<string[]>([]);
  const [more, setMore] = useState<string[]>([]);
  const [droppedOpen, setDroppedOpen] = useState(false);
  const [asked, setAsked] = useState<{ tips: GoalTip[]; goals: GoalCard[] } | null>(null);
  const [chosen, setChosen] = useState('');
  const [dragged, setDragged] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [said, setSaid] = useState('');
  const [toast, setToast] = useState<Said | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const anchor = useRef<string | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));

  useEffect(() => {
    setPicked([]);
    setShut([]);
    setMore([]);
    setDroppedOpen(false);
  }, [project?.projectId, route.system]);

  const scope = (items ?? []).filter((goal) => !route.system || !project || goal.systemId === route.system);
  const names = { projects, systems: (project && systems.get(project.projectId)) || [] };
  // The features of another system would only be empty groups.
  if (level === 'system') names.systems = names.systems.filter((row) => row.parentId === route.system);
  const groups = groupsOf(scope, level, names);
  const flat = (list: Group[]) => list.flatMap((group) => group.items);
  const fresh = flat(groups.new);
  const next = flat(groups.next);
  const later = flat(groups.later);

  const isShut = (group: Group) => shut.includes(group.key);
  const rowsIn = (place: GoalPlace, group: Group) => {
    if (place !== 'later') return group.items;
    if (isShut(group)) return [];
    return more.includes(group.key) ? group.items : group.items.slice(0, SHOWN);
  };
  /** The rows on the screen, from top to bottom. */
  const shown = [
    ...groups.new.flatMap((group) => rowsIn('new', group)),
    ...groups.next.flatMap((group) => rowsIn('next', group)),
    ...groups.later.flatMap((group) => rowsIn('later', group)),
    ...(droppedOpen ? groups.dropped : []),
  ].map((goal) => goal.id);
  const basket = picked.filter((id) => scope.some((goal) => goal.id === id));
  const nextOf = (projectId: string) => next.filter((goal) => goal.projectId === projectId);
  const openTips = tips.filter((tip) =>
    tip.goalIds.every((id) => scope.some((goal) => goal.id === id && placeOf(goal) !== 'dropped')),
  );
  const colorOf = (projectId: string) =>
    getProjectColor({ id: projectId, color: projects.find((row) => row.projectId === projectId)?.color });

  useEffect(() => {
    if (!basket.length) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented && !document.querySelector('dialog[open]')) setPicked([]);
    };
    addEventListener('keydown', escape);
    return () => removeEventListener('keydown', escape);
  }, [basket.length > 0]);

  const findRow = (id: string) => root.current?.querySelector<HTMLElement>(`[data-item="${id}"]`);

  /** When rows leave, the focus goes to the row that takes their place, never to the page. */
  const keepFocus = (ids: string[]) => {
    const rows = [...(root.current?.querySelectorAll<HTMLElement>('[data-item]') ?? [])];
    const from = Math.max(rows.findIndex((row) => ids.includes(row.dataset.item!)), 0);
    const stays = (row: HTMLElement) => !ids.includes(row.dataset.item!);
    const target = rows.slice(from + 1).find(stays) ?? rows.slice(0, from).reverse().find(stays);
    const wasAccept = document.activeElement?.classList.contains('backlog-accept');
    // After the menu gave the focus back to its trigger, which leaves with the row.
    setTimeout(() => {
      const control =
        (wasAccept && target?.querySelector<HTMLElement>('.backlog-accept')) ||
        target?.querySelector<HTMLElement>('.backlog-title') ||
        root.current?.querySelector<HTMLElement>('.backlog-add input');
      control?.focus({ preventScroll: true });
    });
  };

  /** One action on one or many rows, with one Undo. */
  const run = async (ids: string[], action: BulkAction, done: string) => {
    if (!ids.length) return;
    const what = ids.length > 1 ? many(ids.length, 'item') : shortId(scope.find((goal) => goal.id === ids[0]));
    keepFocus(ids);
    setPicked((now) => now.filter((id) => !ids.includes(id)));
    const undo = await act(ids, action);
    if (undo) setToast({ message: `${what} ${done}`, undo });
  };

  const move = async (goal: GoalCard, before: string | null, focus?: string) => {
    const id = shortId(goal);
    const list = nextOf(goal.projectId).filter((row) => row.id !== goal.id);
    const at = before ? list.findIndex((row) => row.id === before) : list.length;
    setSaid(`${id} is now ${at + 1} of ${list.length + 1}`);
    // The row is moved in the page, which drops its focus.
    if (focus) setTimeout(() => findRow(goal.id)?.querySelector<HTMLElement>(focus)?.focus({ preventScroll: true }));
    const undo = await act([goal.id], { before });
    // The handle moves one step at a time, and says so itself.
    if (undo && focus !== '.backlog-handle') setToast({ message: `${id} moved`, undo });
  };

  const rowActions: RowActions = {
    pick: (id, range) => {
      const on = !basket.includes(id);
      const ids = range ? rangeOf(shown, anchor.current, id) : [id];
      anchor.current = id;
      setPicked(on ? [...new Set([...basket, ...ids])] : basket.filter((other) => !ids.includes(other)));
    },
    open: openGoal,
    place: (ids, place) => void run(ids, { place }, place === 'dropped' ? 'dropped' : `moved to ${PLACE[place]}`),
    accept: (ids) => void run(ids, 'accept', 'sorted'),
    plan: (ids) => {
      const goals = scope.filter((goal) => ids.includes(goal.id));
      const ready = goals.filter((goal) => goal.size === 'small' && goal.lines.total).length;
      const where =
        ready === goals.length
          ? 'moved to Ready'
          : ready
            ? `planned: ${ready} to Ready, ${goals.length - ready} to Discuss`
            : 'moved to Discuss';
      void run(ids, 'plan', where);
    },
    move: (goal, step, quiet) => {
      const list = nextOf(goal.projectId);
      const i = list.findIndex((row) => row.id === goal.id);
      const target = step === 'up' ? i - 1 : step === 'down' ? i + 1 : 0;
      if (target === i || target < 0 || target >= list.length) return;
      const before = step === 'down' ? (list[i + 2]?.id ?? null) : list[target].id;
      void move(goal, before, quiet ? '.backlog-handle' : '.backlog-title');
    },
  };

  // Drag in Next, inside one project.
  const dragGoal = dragged ? next.find((goal) => goal.id === dragged) : undefined;
  const dragList = dragGoal ? nextOf(dragGoal.projectId).map((goal) => goal.id) : [];
  const lands = dragged && over && dragged !== over && dragList.includes(over);
  const side = lands ? (dragList.indexOf(over) > dragList.indexOf(dragged) ? 'after' : 'before') : undefined;
  const dragStop = () => {
    setDragged(null);
    setOver(null);
  };
  const dragEnd = (_: DragEndEvent) => {
    if (dragGoal && lands) {
      void move(dragGoal, side === 'after' ? (dragList[dragList.indexOf(over) + 1] ?? null) : over);
    }
    dragStop();
  };

  const addItems = async (titles: string[]) => {
    const to = project?.projectId ?? (chosen || projects[0]?.projectId);
    const result = await add(to, titles, route.system);
    if (!result) return false;
    setToast({
      message: titles.length > 1 ? `${titles.length} items added` : `${shortId(result.added[0])} added`,
      undo: result.undo,
    });
    return true;
  };

  const sortWithAi = async () => {
    if (!project) return;
    try {
      const { text } = await fetchSortText(project.organizationId, project.projectId);
      await copyTextToClipboard(text);
      setToast({ message: 'Copied' });
    } catch (failure) {
      refused(failure);
    }
  };

  const acceptTip = async (tip: GoalTip) => {
    const orgId = projects.find((row) => row.projectId === tip.projectId)!.organizationId;
    try {
      const { changed } = await answerTip(orgId, tip.projectId, tip.id, 'accept');
      reload();
      return () => {
        void restore([{ projectId: tip.projectId, rows: changed ?? [] }]).then(readTips);
      };
    } catch (failure) {
      refused(failure);
      return null;
    }
  };
  const leaveTip = (tip: GoalTip) => {
    const orgId = projects.find((row) => row.projectId === tip.projectId)!.organizationId;
    answerTip(orgId, tip.projectId, tip.id, 'leave').then(readTips, (failure: unknown) => refused(failure));
  };

  const pickAll = (all: GoalCard[], name: string) => {
    const ids = all.map((goal) => goal.id);
    const on = ids.filter((id) => basket.includes(id)).length;
    return (
      <Checkbox
        className="backlog-check"
        hideLabel
        label={`Pick all of ${name}`}
        checked={ids.length > 0 && on === ids.length}
        mixed={on > 0 && on < ids.length}
        onChange={() =>
          setPicked(on === ids.length ? basket.filter((id) => !ids.includes(id)) : [...new Set([...basket, ...ids])])
        }
      />
    );
  };

  const planFirst = (list: GoalCard[], name: string) => {
    const first = list.slice(0, 3).map((goal) => goal.id);
    return first.length ? (
      <Button
        size="sm"
        variant="quiet"
        icon="plan"
        aria-label={`Plan the first ${first.length} of ${name}`}
        onClick={() => rowActions.plan(first)}
      >
        {first.length > 1 ? `Plan the first ${first.length}` : 'Plan it'}
      </Button>
    ) : null;
  };

  const rows = (list: GoalCard[], projectNumbers: boolean) => (
    <ul className="backlog-list">
      <AnimatePresence initial={false}>
        {list.map((goal) => {
          const order = projectNumbers ? nextOf(goal.projectId) : [];
          return (
            <BacklogRow
              key={goal.id}
              goal={goal}
              level={level}
              systems={allSystems}
              color={colorOf(goal.projectId)}
              picked={basket.includes(goal.id)}
              actions={rowActions}
              at={projectNumbers ? order.indexOf(goal) + 1 : undefined}
              total={order.length || undefined}
              drop={over === goal.id ? side : undefined}
              draggable={!phone}
            />
          );
        })}
      </AnimatePresence>
    </ul>
  );

  const groupList = (place: 'new' | 'next' | 'later') => (
    <AnimatePresence initial={false}>
      {groups[place].map((group) => {
        const foldable = place === 'later';
        const visible = rowsIn(place, group);
        const hidden = group.items.length - visible.length;
        const closed = foldable && isShut(group);
        return (
          <motion.div
            key={group.key}
            layout={reducedMotion ? false : 'position'}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={base}
            className={`backlog-group${level === 'all' ? ' has-dot' : ''}${group.name && foldable ? ' has-fold' : ''}`}
          >
            {group.name ? (
              <div className="backlog-group-head">
                {pickAll(group.items, `${group.name} in ${PLACE[place]}`)}
                {foldable ? (
                  <IconButton
                    size="sm"
                    variant="quiet"
                    className="backlog-fold"
                    icon={closed ? 'chevron-right' : 'chevron-down'}
                    aria-expanded={!closed}
                    label={`${closed ? 'Show' : 'Fold'} ${group.name}`}
                    onClick={() =>
                      setShut((now) => (closed ? now.filter((key) => key !== group.key) : [...now, group.key]))
                    }
                  />
                ) : null}
                <h3 style={{ '--entity-accent': colorOf(group.projectId ?? '') } as CSSProperties}>
                  {group.projectId ? <span className="backlog-dot" aria-hidden="true" /> : null}
                  {group.projectId ? (
                    <Pressable
                      className="backlog-link"
                      onClick={() =>
                        go({ project: projects.find((row) => row.projectId === group.projectId)!.acronym.toLowerCase() })
                      }
                    >
                      {group.name}
                    </Pressable>
                  ) : (
                    group.name
                  )}
                  <Count n={group.items.length} />
                </h3>
                {place === 'next' && level === 'all' ? (
                  <span className="backlog-head-end">{planFirst(group.items, group.name)}</span>
                ) : null}
              </div>
            ) : null}
            {rows(visible, place === 'next')}
            {foldable && !closed && group.items.length > SHOWN ? (
              <Button
                size="sm"
                variant="link"
                className="backlog-more"
                aria-expanded={!hidden}
                onClick={() => setMore((now) => (hidden ? [...now, group.key] : now.filter((key) => key !== group.key)))}
              >
                {hidden ? `Show ${hidden} more` : 'Show less'}
              </Button>
            ) : null}
          </motion.div>
        );
      })}
    </AnimatePresence>
  );

  const section = (place: 'new' | 'next' | 'later', all: GoalCard[], action?: ReactNode) => (
    <AnimatePresence initial={false}>
      {all.length ? (
        <motion.section
          key={place}
          className={`backlog-section is-${place}`}
          aria-label={PLACE[place]}
          layout={reducedMotion ? false : 'position'}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={base}
        >
          <div className="backlog-head">
            {pickAll(all, PLACE[place])}
            <h2>
              {PLACE[place]}
              <Count n={all.length} />
            </h2>
            <span className="backlog-head-end">{action}</span>
          </div>
          {groupList(place)}
        </motion.section>
      ) : null}
    </AnimatePresence>
  );

  const acceptable = fresh.filter((goal) => goal.suggestion).map((goal) => goal.id);

  return (
    <div ref={root} className={`backlog${basket.length ? ' has-picked' : ''}`}>
      <AddLine
        projects={level === 'all' ? projects : []}
        project={chosen || (projects[0]?.projectId ?? '')}
        onProject={setChosen}
        onAdd={addItems}
        onSort={project ? () => void sortWithAi() : undefined}
      />
      {error ? <Notice tone="danger" title={error} /> : null}
      <AnimatePresence initial={false}>
        {openTips.length ? (
          <motion.div
            key="tips"
            className="backlog-tips-line"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={base}
          >
            <Icon name="sparkles" />
            <span>{many(openTips.length, 'tip')} from the AI</span>
            <Button size="sm" onClick={() => setAsked({ tips: openTips, goals: scope })}>
              Go through them
            </Button>
          </motion.div>
        ) : null}
      </AnimatePresence>
      {!items ? (
        failed ? (
          <Notice tone="danger" title="Could not load the backlog">
            <Button size="sm" icon="retry" onClick={reload}>
              Retry
            </Button>
          </Notice>
        ) : (
          <p className="status-message" role="status">
            Loading the backlog...
          </p>
        )
      ) : !scope.length ? (
        <p className="empty-column">Nothing in the backlog. Add the first item above.</p>
      ) : null}
      {section(
        'new',
        fresh,
        acceptable.length ? (
          <Button size="sm" icon="check-all" onClick={() => rowActions.accept(acceptable)}>
            Accept all {acceptable.length}
          </Button>
        ) : null,
      )}
      <DndContext
        sensors={sensors}
        onDragStart={(event) => setDragged(String(event.active.id))}
        onDragOver={(event) => setOver(event.over ? String(event.over.id) : null)}
        onDragEnd={dragEnd}
        onDragCancel={dragStop}
      >
        {section('next', next, level === 'all' ? null : planFirst(next, 'Next'))}
        <DragOverlay dropAnimation={null}>
          {dragGoal ? (
            <div className="backlog-ghost">
              <Icon name="grip" />
              {dragGoal.title}
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>
      {section('later', later)}
      {groups.dropped.length ? (
        <motion.section layout={reducedMotion ? false : 'position'} transition={base} className="backlog-section is-dropped" aria-label="Dropped">
          <Button
            variant="quiet"
            size="sm"
            icon={droppedOpen ? 'chevron-down' : 'chevron-right'}
            aria-expanded={droppedOpen}
            onClick={() => setDroppedOpen(!droppedOpen)}
          >
            Dropped {groups.dropped.length}
          </Button>
          {rows(droppedOpen ? groups.dropped : [], false)}
        </motion.section>
      ) : null}
      <p className="visually-hidden" role="status">
        {said}
      </p>
      <AnimatePresence>
        {basket.length ? (
          <motion.div
            key="tray"
            className="backlog-tray-wrap"
            initial={{ opacity: 0, y: reducedMotion ? 0 : 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: reducedMotion ? 0 : 12 }}
            transition={base}
          >
            <div className="smart-copy-basket-tray backlog-tray" role="region" aria-label="Picked items">
              <div className="smart-copy-basket-tray-header" role="status">
                <strong>{basket.length} picked</strong>
              </div>
              <div className="backlog-tray-actions">
                <Button size="sm" variant="primary" icon="chat" onClick={() => rowActions.plan(basket)}>
                  Plan with AI
                </Button>
                <Button size="sm" onClick={() => rowActions.place(basket, 'next')}>
                  Next
                </Button>
                <Button size="sm" onClick={() => rowActions.place(basket, 'later')}>
                  Later
                </Button>
                <Button size="sm" onClick={() => rowActions.place(basket, 'dropped')}>
                  Drop
                </Button>
                <Button size="sm" variant="quiet" onClick={() => setPicked([])}>
                  Clear
                </Button>
              </div>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
      {asked ? (
        <BacklogTips
          tips={asked.tips}
          goals={asked.goals}
          systems={allSystems}
          project={(id) => ({ name: projects.find((row) => row.projectId === id)?.name ?? '', color: colorOf(id) })}
          onAccept={acceptTip}
          onLeave={leaveTip}
          onClose={(last) => {
            setAsked(null);
            readTips();
            if (last) setToast({ message: `${last.message}. No more tips`, undo: last.undo });
          }}
        />
      ) : null}
      <Toast
        open={!!toast}
        message={toast?.message ?? ''}
        actionLabel={toast?.undo ? 'Undo' : undefined}
        onAction={() => {
          toast?.undo?.();
          setToast(null);
        }}
        onDismiss={() => setToast(null)}
        duration={toast?.undo ? 8000 : undefined}
      />
    </div>
  );
}
