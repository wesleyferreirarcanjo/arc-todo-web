import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { DiscussionBlock } from '../../lib/api/discussions';
import { MainDrawing } from './MainDrawing';

const place = { orgId: 'o', projectId: 'p' };
const option = (id: string) => ({ id, label: id, html: `<style>@keyframes a{}</style><b>${id}</b>` });

const blocks: DiscussionBlock[] = [
  { id: 'look', kind: 'choice', question: 'Which look?', options: [option('grid'), { ...option('list'), recommended: true }] },
  { id: 'time', kind: 'choice', question: 'When?', options: [option('early'), option('late'), { id: 'never', label: 'never' }] },
  { id: 'hidden', kind: 'sketch', title: 'Hidden', html: '<b>hidden</b>', when: { time: ['never'] } },
  {
    id: 'flow', kind: 'flow', edges: [],
    nodes: [{ id: 't', label: 'Talk' }, { id: 'g', label: 'Group', when: { look: ['grid'] } }],
  },
];

const draw = (props: Partial<Parameters<typeof MainDrawing>[0]> = {}) =>
  render(<MainDrawing blocks={blocks} answers={{}} place={place} {...props} />);
const picture = () => document.querySelector('iframe')?.title;

afterEach(cleanup);

describe('MainDrawing', () => {
  it('shows the picture of the option chosen in the pressed question', () => {
    draw({ answers: { look: { value: 'grid' }, time: { value: 'late' } }, pressed: 'look' });
    expect(picture()).toBe('grid');
  });

  it('follows a newer answer from another tab once the press is saved', () => {
    draw({ answers: { look: { value: 'grid', at: '2027-01-02T10:00:00.000Z' }, time: { value: 'late', at: '2027-01-02T09:00:00.000Z' } }, pressed: 'time' });
    expect(picture()).toBe('grid');
  });

  it('follows the newest answer after a reload', () => {
    draw({ answers: { look: { value: 'grid', at: '2027-01-02T10:00:00.000Z' }, time: { value: 'late', at: '2027-01-02T09:00:00.000Z' } } });
    expect(picture()).toBe('grid');
  });

  it('shows the first visible drawing when the pressed choice has no picture', () => {
    draw({ answers: { look: { value: 'grid' }, time: { value: 'never' } }, pressed: 'time' });
    expect(picture()).toBe('Hidden');
  });

  it('follows the when rules of a flow, by the answer and else by the recommendation', () => {
    const flow = blocks.slice(3);
    const { rerender } = draw({ blocks: [blocks[0], ...flow] });
    expect(screen.queryByText('Group')).toBeNull();
    const talk = screen.getByText('Talk');
    rerender(<MainDrawing blocks={[{ ...blocks[0], options: [{ id: 'grid', label: 'grid' }] } as DiscussionBlock, ...flow]}
      answers={{ look: { value: 'grid' } }} place={place} pressed="look" />);
    expect(screen.getByText('Group')).toBeTruthy();
    // The same flow is not drawn again from nothing.
    expect(screen.getByText('Talk')).toBe(talk);
  });

  it('skips a hidden drawing', () => {
    draw();
    expect(picture()).toBeUndefined();
    expect(screen.getByRole('group', { name: 'Flow' })).toBeTruthy();
  });

  it('shows the last answered picture of the page after a reload', () => {
    draw({ answers: { look: { value: 'grid' }, time: { value: 'early' } } });
    expect(picture()).toBe('early');
    cleanup();
    draw({ answers: { look: { value: 'grid' }, time: { value: 'never' } } });
    expect(picture()).toBe('grid');
  });

  it('shows the last pick of several that has a picture', () => {
    const many: DiscussionBlock = { id: 'many', kind: 'several', question: 'Which?', options: [option('a'), option('b'), { id: 'c', label: 'c' }] };
    draw({ blocks: [many], answers: { many: { value: ['a', 'b', 'c'] } } });
    expect(picture()).toBe('b');
  });

  it('says so while there is no drawing', () => {
    draw({ blocks: blocks.slice(0, 2), small: true });
    expect(screen.getByText('The drawing comes next')).toBeTruthy();
  });

  it('is still on a card: no button, and nothing takes the focus', () => {
    draw({ answers: { look: { value: 'grid' } }, small: true });
    expect(picture()).toBe('grid');
    expect(screen.queryByRole('button', { hidden: true })).toBeNull();
    expect(document.querySelector('iframe')!.closest('[inert]')).toBeTruthy();
    cleanup();
    draw({ blocks: blocks.slice(3), small: true });
    expect(document.querySelector('[tabindex]')!.closest('[inert]')).toBeTruthy();
    expect(screen.queryByRole('group')).toBeNull();
  });
});
