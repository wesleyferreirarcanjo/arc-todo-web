import { expect, it } from 'vitest';
import type { GoalCard, GoalSystem } from '../api/goals';
import { mapOf } from './map';

const goal = (n: number, over: Partial<GoalCard> = {}) =>
  ({ id: `g${n}`, displayId: `#exa-${n}`, stage: 'backlog', need: null, systemId: 's', featureId: null, waitsFor: [], ...over }) as unknown as GoalCard;
const system = (id: string, over: Partial<GoalSystem> = {}) => ({ id, name: id, parentId: null, ...over }) as GoalSystem;
const ids = (goals: GoalCard[]) => goals.map((g) => g.id);

it('places goals under their feature, after what they wait for, and the shared part first', () => {
  const [part, rest] = mapOf(
    [goal(1, { featureId: 'base' }), goal(2, { featureId: 'f', waitsFor: ['#exa-1'] }), goal(3, { featureId: 'f', waitsFor: ['#exa-2', '#exa-99'] }),
      goal(4, { featureId: 'f' }), goal(5, { featureId: 'f', need: { id: 'n', kind: 'decide', question: '?' } }), goal(6, { systemId: null })],
    [system('s'), system('f', { parentId: 's' }), system('base', { parentId: 's', shared: true }), system('empty')],
  );
  expect(part.rows.map((r) => r.feature?.id)).toEqual(['base', 'f']);
  expect(part.rows.map((r) => r.steps.map(ids))).toEqual([[['g1'], [], []], [[], ['g2'], ['g3']]]);
  expect(ids(part.rows[1].loose)).toEqual(['g5', 'g4']);
  expect(part.links).toEqual([{ from: 'g1', to: 'g2' }, { from: 'g2', to: 'g3' }]);
  expect([rest.system, ids(rest.goals)]).toEqual([null, ['g6']]);
});

it('ends for goals that wait for each other', () => {
  const [part] = mapOf([goal(1, { waitsFor: ['#exa-2'] }), goal(2, { waitsFor: ['#exa-1'] })], [system('s')]);
  expect(part.rows[0].steps.flat()).toHaveLength(2);
});
