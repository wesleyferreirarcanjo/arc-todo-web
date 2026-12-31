import { expect, it } from 'vitest';
import { orderNeeds } from './needs';

const need = (id: string, projectId: string, kind: 'decide' | 'approve') => ({
  id,
  projectId,
  need: { id, kind, question: id },
});

it('goes one project after the other, decide before approve inside each', () => {
  const rows = [need('a', 'p', 'approve'), need('b', 'q', 'decide'), need('c', 'p', 'decide'), need('d', 'q', 'approve')];
  expect(orderNeeds(rows).map((row) => row.id)).toEqual(['c', 'a', 'b', 'd']);
  expect(rows[0].id).toBe('a');
});
