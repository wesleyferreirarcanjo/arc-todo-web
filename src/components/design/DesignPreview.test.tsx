import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { createNode } from '../../lib/design/nodeDefaults';
import { resolveInstance, variantTree } from '../../lib/design/components';
import { DesignPreview } from './DesignPreview';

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
