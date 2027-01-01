import { describe, expect, it } from 'vitest';
import type { GoalCard, GoalProjectSummary, GoalStage } from '../api/goals';
import { applyLive, goalRef, needFirst, orderProjects } from './model';

const card = (id: string, over: Partial<GoalCard> = {}) =>
  ({ id, displayId: `#pos-${id}`, projectId: 'p', stage: 'ready', kind: 'goal', need: null, place: null, canStart: true, ...over }) as GoalCard;

const row = (projectId: string, stages: GoalStage[] = [], needs = 0): GoalProjectSummary => ({
  projectId,
  organizationId: 'o',
  name: projectId,
  acronym: projectId,
  color: null,
  blocks: stages.map((stage, i) => ({ id: `${projectId}${i}`, stage, need: null, kind: 'goal' as const })),
  needs: Array.from({ length: needs }, (_, i) => card(`${projectId}n${i}`)),
  ready: stages.filter((stage) => stage === 'ready').length,
});

describe('goals model', () => {
  it('orders by needs the person, running, ready, then the rest', () => {
    const rows = [row('rest', ['done']), row('ready', ['ready']), row('running', ['running']), row('one', [], 1), row('two', [], 2)];
    expect(orderProjects(rows).map((r) => r.projectId)).toEqual(['two', 'one', 'running', 'ready', 'rest']);
  });

  it('puts goals that need the person first', () => {
    expect(needFirst([{ n: 1, need: null }, { n: 2, need: {} }]).map((g) => g.n)).toEqual([2, 1]);
  });

  it('moves only the block of a live goal and keeps the counts together', () => {
    const before = [row('p', ['ready', 'ready']), row('q', ['done'])];
    const need = { id: 'n', kind: 'decide' as const, question: 'Which?' };
    const [p, q] = applyLive(before, [card('p0', { stage: 'running', need })]);
    expect(p.blocks).toEqual([
      { id: 'p0', stage: 'running', need: 'decide', kind: 'goal' },
      before[0].blocks[1],
    ]);
    expect(p.needs.map((goal) => goal.id)).toEqual(['p0']);
    expect(p.ready).toBe(1);
    expect(q).toBe(before[1]);
    expect(applyLive([p], [], new Set(['p0']))[0]).toMatchObject({ needs: [], blocks: [before[0].blocks[1]] });
    expect(applyLive([p], [card('p0', { place: 'dropped' })])[0]).toMatchObject({ needs: [], blocks: [before[0].blocks[1]] });
  });

  it('writes the number inside the project and the whole id outside', () => {
    expect(goalRef(card('12'), 'POS')).toBe('12');
    expect(goalRef(card('12'), null)).toBe('pos-12');
  });
});
