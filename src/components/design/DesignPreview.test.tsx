import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { createNode } from '../../lib/design/nodeDefaults';
import { resolveInstance, variantTree } from '../../lib/design/components';
import { DesignPreview } from './DesignPreview';

const pages = vi.hoisted(() => ({ next: null as unknown }));
vi.mock('../../lib/api/design', () => ({ fetchDesignPage: vi.fn(async () => pages.next) }));

afterEach(cleanup);

it('applies a style variant before label overrides and preserves instance geometry and component identity', () => {
  const text = createNode('text', { id: 'label' });
  const main = createNode('board', {
    id: 'button', mainComponentId: 'main', w: 80, h: 32, children: [text],
    variants: [{ name: 'Danger', w: 80, h: 32, changes: {
      button: { id: 'invalid', componentId: 'main', fill: { color: '#ff5544', opacity: 1 } },
    } }],
  });
  const copy = createNode('instance', { id: 'i', componentId: 'main', variant: 'Danger', w: 180, h: 32,
    overrides: { label: { text: { ...text.text!, content: 'Delete' } } } });
  const result = resolveInstance(copy, new Map(), new Map([['main', main]]));
  expect(result.fill?.color).toBe('#ff5544');
  expect(result.w).toBe(180);
  expect(result.children?.[0].text?.content).toBe('Delete');
  expect(variantTree(main, 'Danger').id).toBe('button');
  expect(variantTree(main, 'missing')).toBe(main);
  expect(main.fill?.color).not.toBe('#ff5544');
});

it('previews disclosures, tabs, toggles and dropdowns without editing the document', () => {
  const root = createNode('board', { children: [
    createNode('board', { interaction: { kind: 'disclosure', label: 'Details', options: ['Extra'] } }),
    createNode('board', { interaction: { kind: 'toggle', label: 'Sound' } }),
    createNode('board', { interaction: { kind: 'tab', group: 'one', label: 'First', selected: true } }),
    createNode('board', { interaction: { kind: 'tab', group: 'one', label: 'Second' } }),
    createNode('board', { interaction: { kind: 'dropdown', label: 'Format', options: ['PNG', 'JPEG'] }, children: [createNode('text')] }),
    createNode('rect', { name: 'Record', control: { type: 'checkbox', checked: false, accent: 'auto', scheme: 'light' } }),
  ] });
  const before = JSON.stringify(root);
  render(<DesignPreview open doc={{ schema: 1, nodes: [root] }} projectId="p" orgId="o" components={new Map()} liveMains={new Map()} onClose={() => undefined} />);
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
  click('Details');
  expect(screen.getByText('Extra').parentElement).toHaveAttribute('aria-hidden', 'false');
  click('Sound');
  click('Second');
  expect(screen.getByLabelText('First')).toHaveAttribute('aria-pressed', 'false');
  expect(screen.getByLabelText('Sound')).toHaveAttribute('aria-pressed', 'true');
  fireEvent.change(screen.getByLabelText('Format'), { target: { value: 'JPEG' } });
  expect(screen.getByText('JPEG', { selector: '.design-text' })).toBeInTheDocument();
  fireEvent.click(screen.getByLabelText('Record'));
  expect(screen.getByLabelText('Record')).toBeChecked();
  click('Reset');
  expect(screen.getByLabelText('Sound')).toHaveAttribute('aria-pressed', 'false');
  expect(JSON.stringify(root)).toBe(before);
});

it('keeps inline content until folding finishes and cancels on a second click or reset', () => {
  const root = createNode('board', { interaction: { kind: 'disclosure', label: 'Panel' },
    children: [createNode('text'), createNode('rect', { id: 'content' })] });
  const { container } = render(<DesignPreview open doc={{ schema: 1, nodes: [root] }} projectId="p" orgId="o"
    components={new Map()} liveMains={new Map()} onClose={() => undefined} />);
  const click = () => fireEvent.click(screen.getByLabelText('Panel'));
  const content = () => container.ownerDocument.querySelector('[data-node-id="content"]');
  const motion = { matches: false };
  vi.stubGlobal('matchMedia', () => motion);
  try {
    const animation = { cancel: vi.fn(), onfinish: () => {} };
    const animate = vi.fn(() => animation);
    const attach = () => Object.assign(screen.getByLabelText('Panel').previousElementSibling!, { animate });
    attach();
    click();
    expect(content()).toBeTruthy();
    click();
    expect(animation.cancel).toHaveBeenCalledOnce();
    click();
    fireEvent.click(screen.getByText('Reset'));
    act(() => animation.onfinish());
    expect(content()).toBeTruthy();
    attach();
    click();
    act(() => animation.onfinish());
    expect(content()).toBeNull();
    click();
    motion.matches = true;
    click();
    expect(content()).toBeNull();
    expect(animate).toHaveBeenCalledTimes(3);
  } finally {
    vi.unstubAllGlobals();
  }
});

it('plays saved motion from load and click through the shared evaluator, pauses, and never edits the document', () => {
  const frames: FrameRequestCallback[] = [];
  let now = 0;
  const reduce = { matches: false };
  vi.stubGlobal('matchMedia', () => reduce);
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb));
  vi.stubGlobal('cancelAnimationFrame', () => { frames.length = 0; });
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  const step = (ms: number) => { now = ms; act(() => { frames.splice(0).forEach((cb) => cb(ms)); }); };
  try {
    const opacity = (from: number, to: number) => ({ id: `t${from}`, targetId: 'a', property: 'opacity' as const,
      keyframes: [{ offset: 0, value: from }, { offset: 1, value: to }] });
    const root = createNode('board', { id: 'b', children: [createNode('rect', { id: 'a', name: 'Card' }), createNode('rect', { id: 'btn', name: 'Go' })],
      motion: [
        { id: 'in', name: 'Fade in', trigger: { kind: 'load' }, duration: 400, tracks: [opacity(0, 1)] },
        { id: 'out', name: 'Dim card', trigger: { kind: 'click', sourceId: 'btn' }, duration: 400, tracks: [opacity(1, 0.2)] },
      ] });
    const before = JSON.stringify(root);
    const { container } = render(<DesignPreview open doc={{ schema: 1, nodes: [root] }} projectId="p" orgId="o"
      components={new Map()} liveMains={new Map()} onClose={() => undefined} />);
    const card = () => container.ownerDocument.querySelector<HTMLElement>('[data-node-id="a"]')!;
    step(200);
    expect(card().style.opacity).toBe('0.5');
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    step(300);
    expect(card().style.opacity).toBe('0.5');
    fireEvent.click(screen.getByRole('button', { name: 'Play' }));
    step(400);
    expect(card().style.opacity).toBe('0.75');
    step(900);
    const go = screen.getByRole('button', { name: 'Dim card' });
    fireEvent.keyDown(go, { key: 'Enter' });
    step(1100);
    expect(card().style.opacity).toBe('0.6');
    expect(JSON.stringify(root)).toBe(before);
  } finally {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
});

it('runs Smart Animate on matched layers, fades the rest and reports repeated labels', async () => {
  const animate = vi.fn(() => ({ cancel: vi.fn() }));
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  Object.assign(HTMLElement.prototype, { animate, getAnimations: () => [] });
  const box = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => new DOMRect(0, 0, 40, 40));
  try {
    const kid = (id: string, name: string) => createNode('rect', { id, name });
    const from = createNode('board', { id: 'list', w: 300, children: [kid('thumb', 'Photo'), kid('l1', 'Label'), kid('l2', 'Label'),
      createNode('board', { id: 'open', name: 'Open', interaction: { kind: 'button', label: 'Open', pageId: 'p2', transition: 'smart' } })] });
    pages.next = { doc: { schema: 1, nodes: [createNode('board', { id: 'detail', w: 300, children: [kid('photo', 'Photo'), kid('k1', 'Label'), kid('k2', 'Label')] })] } };
    render(<DesignPreview open doc={{ schema: 1, nodes: [from] }} projectId="p" orgId="o" components={new Map()} liveMains={new Map()} onClose={() => undefined} />);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Open' })); });
    const targets = (animate.mock.contexts as HTMLElement[]).map((el) => el.dataset.nodeId);
    expect(targets).toContain('photo');
    expect(targets.filter((t) => t === 'k1' || t === 'k2')).toHaveLength(2);
    expect(screen.getByRole('status')).toHaveTextContent('4 layers are named Label');
  } finally {
    box.mockRestore();
    delete (HTMLElement.prototype as Partial<HTMLElement>).animate;
    delete (HTMLElement.prototype as Partial<HTMLElement>).getAnimations;
    vi.unstubAllGlobals();
  }
});
