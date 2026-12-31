import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GoalsGuide } from '../../components/goals/GoalsGuide';
import { visibleTarget } from './guide';

vi.mock('../api/goals', () => ({ fetchGoalSystems: vi.fn(async () => []) }));
vi.mock('framer-motion', async (original) => ({
  ...(await original<typeof import('framer-motion')>()),
  useReducedMotion: () => true,
}));

/** jsdom lays nothing out: an element counts as visible unless it is inside `[hidden]`. */
const rects = Element.prototype.getClientRects;

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers();
  Element.prototype.getClientRects = function (this: Element) {
    return (this.closest('[hidden]') ? [] : [this.getBoundingClientRect()]) as unknown as DOMRectList;
  };
  Element.prototype.scrollIntoView = () => undefined;
});
afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
  vi.useRealTimers();
  Element.prototype.getClientRects = rects;
});

function put(name: string) {
  const element = document.createElement('button');
  element.dataset.guide = name;
  document.body.append(element);
  return element;
}

/** In small pieces: React runs the effects of a new step when `act` returns. */
const wait = async (ms: number) => {
  for (let passed = 0; passed < ms; passed += 100) await act(async () => void (await vi.advanceTimersByTimeAsync(100)));
};

function show() {
  render(
    createElement(GoalsGuide, {
      route: { project: null, system: null, view: 'projects', goal: null },
      go: vi.fn(),
      projects: [],
      picked: 0,
      setStage: vi.fn(),
    }),
  );
}

describe('visibleTarget', () => {
  it('takes the first mark that is on the page and shown', () => {
    const hidden = put('pick');
    hidden.hidden = true;
    const shown = put('pick');
    expect(visibleTarget('pick')).toBe(shown);
    expect(visibleTarget('plan')).toBeNull();
  });
});

describe('the guide', () => {
  it('opens on the first visit only, and "Got it" is remembered', () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: "Got it, don't show again" }));
    expect(localStorage.getItem('arc-todo-goals-guide')).toBe('seen');
    cleanup();
    show();
    expect(screen.queryByRole('button', { name: "Got it, don't show again" })).toBeNull();
  });

  it('skips a step whose button is not on the page', async () => {
    put('project');
    put('systems');
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Show me, 7 steps' }));
    await wait(200);
    expect(screen.getByText('1 of 7')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    await wait(2000);
    // "needs" is not on the page.
    expect(screen.getByText('3 of 7')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    await wait(2000);
    expect(screen.getByText('1 of 7')).toBeInTheDocument();
  });

  it('ends when no later button is on the page', async () => {
    put('project');
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Show me, 7 steps' }));
    await wait(200);
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    await wait(12000);
    expect(screen.queryByText(/of 7/)).toBeNull();
  });

  it('hides while a window is open and returns after it', async () => {
    put('project');
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Show me, 7 steps' }));
    await wait(200);
    const windowOpen = document.createElement('dialog');
    windowOpen.setAttribute('open', '');
    document.body.append(windowOpen);
    await wait(200);
    expect(screen.queryByText('1 of 7')).toBeNull();
    windowOpen.remove();
    await wait(200);
    expect(screen.getByText('1 of 7')).toBeInTheDocument();
  });
});
