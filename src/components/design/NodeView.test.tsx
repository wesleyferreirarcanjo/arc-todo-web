import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { createInstanceNode, resolveInstance } from '../../lib/design/components';
import { createNode } from '../../lib/design/nodeDefaults';
import { NodeView } from './NodeView';

it('renders measured effects and respects the grid cell of the copy', () => {
  const gradient = 'radial-gradient(70% 42% at 12% -8%, rgba(72, 98, 206, 0.08), transparent 55%), none';
  const boxShadow = 'rgba(6, 10, 18, 0.36) 0px 4px 18px 0px, white 0px 1px 0px inset';
  const tree = createNode('board', {
    gradient, boxShadow,
    children: [createNode('path', {
      path: { d: 'M 0 0 L 5 5', closed: false, fillRule: 'nonzero' },
      stroke: { color: '#FFFFFF', width: 1.5, style: 'solid', cap: 'round', join: 'round' },
    })],
  });
  const main = { id: 'tab', name: 'Tab', path: '', tree, main_page_id: 'p', main_node_id: tree.id, deleted_at: null, updated_at: '' };
  const copy = createInstanceNode(main, { x: 0, y: 0 });
  copy.layoutItem = { sizingH: 'fill', sizingV: 'fixed', absolute: false, grid: { row: 1, column: 2, rowSpan: 1, columnSpan: 1 } };
  const node = resolveInstance(copy, new Map([[main.id, main]]), new Map());
  const html = renderToStaticMarkup(<NodeView node={node} />);
  expect(html).toContain('background-image:' + gradient);
  expect(html).toContain('box-shadow:' + boxShadow);
  expect(html).toContain('stroke-linecap="round"');
  expect(html).toContain('stroke-linejoin="round"');
  expect(node.layoutItem).toEqual(copy.layoutItem);
});

it('rejects external resources and indirect image references in imported effects', () => {
  for (const value of ['url(https://example.org)', 'var(--image)', 'image-set("a" 1x)', 'u\\72l(a)']) {
    const node = createNode('rect', { gradient: 'linear-gradient(red, blue), ' + value, boxShadow: value });
    const html = renderToStaticMarkup(<NodeView node={node} />);
    expect(html).not.toMatch(/background-image|box-shadow/);
  }
});
