import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { createNode } from '../../lib/design/nodeDefaults';
import { resolveInstance, variantTree } from '../../lib/design/components';
import { controlGroup, previewRoot, projectState } from '../../lib/design/preview';
import type { DesignNode } from '../../types/design';
import { DesignPreview } from './DesignPreview';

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

it('projects a nested copy with an override the same way at 390 and 1440 and differs only on a draft edit', () => {
  const label = createNode('text', { id: 'label', text: { ...createNode('text').text!, content: 'Go' } });
  const button = createNode('board', { id: 'btn', mainComponentId: 'button', w: 80, h: 32, children: [label] });
  const inner = createNode('instance', { id: 'inner', componentId: 'button', w: 80, h: 32 });
  const card = createNode('board', { id: 'card', mainComponentId: 'card', w: 200, h: 100, children: [inner] });
  const override = (content: string) => ({ 'inner/label': { text: { ...label.text!, content } } });
  const copy = createNode('instance', { id: 'c', componentId: 'card', x: 180, w: 200, h: 100,
    constraints: { h: 'right', v: 'top' }, overrides: override('Buy now') });
  const screen = createNode('board', { id: 'screen', w: 390, h: 300, children: [copy] });
  const liveMains = new Map([['button', button], ['card', card]]);
  const texts = (n: DesignNode): string[] => n.text ? [n.text.content] : (n.children ?? []).flatMap(texts);
  const at = (board: DesignNode, width?: number) => previewRoot({ board, components: new Map(), liveMains, width });
  const narrow = at(screen, 390);
  const wide = at(screen, 1440);
  expect(texts(narrow)).toEqual(['Buy now']);
  expect(texts(wide)).toEqual(['Buy now']);
  expect(wide.w).toBe(1440);
  expect(wide.children![0].x - narrow.children![0].x).toBe(1050);
  expect(JSON.stringify(at(structuredClone(screen), 390))).toBe(JSON.stringify(narrow));
  const draft = { ...screen, children: [{ ...copy, overrides: override('Pay') }] };
  expect(texts(at(draft, 390))).toEqual(['Pay']);
  expect(copy.overrides).toEqual(override('Buy now'));
});

it('projects interaction states on an isolated copy and names unsupported ones', () => {
  const tab = createNode('board', { id: 'g/t2', interaction: { kind: 'tab', group: 'one' } });
  const root = createNode('board', { id: 'root', children: [
    tab,
    createNode('board', { id: 'more', interaction: { kind: 'disclosure', options: ['A'] } }),
    createNode('board', { id: 'menu', interaction: { kind: 'dropdown', options: ['A'] } }),
    createNode('rect', { id: 'plain' }),
  ] });
  const before = JSON.stringify(root);
  expect([...projectState(root, { kind: 'selected', nodeId: 'g/t2' }).values]).toEqual([['tabs:one', 'g/t2']]);
  expect(controlGroup(tab)).toBe('tabs:one');
  expect([...projectState(root, { kind: 'expanded', nodeId: 'more' }).values]).toEqual([['more', true]]);
  expect(projectState(root, { kind: 'focus', nodeId: 'more' }).pointer).toBe('focus');
  expect(projectState(root, { kind: 'menu', nodeId: 'menu' }).unsupported).toMatch(/system list/);
  expect(projectState(root, { kind: 'hover', nodeId: 'plain' }).unsupported).toMatch(/no Preview action/);
  expect(projectState(root, { kind: 'press', nodeId: 'nope' }).unsupported).toMatch(/No layer nope/);
  expect(JSON.stringify(root)).toBe(before);
});
