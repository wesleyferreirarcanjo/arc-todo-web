import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const here = dirname(fileURLToPath(import.meta.url));
const page = readFileSync(resolve(here, 'ProjectDiagramsPage.tsx'), 'utf8');

describe('project diagrams UI floor (#arc-765)', () => {
  it('names the view with one h1, including the forbidden state', () => {
    expect(page).toContain('<h1>{currentProject?.name ?? \'Project\'} diagrams</h1>');
    const forbiddenStart = page.indexOf('if (forbidden)');
    const forbidden = page.slice(forbiddenStart, page.indexOf('\n  return (', forbiddenStart));
    expect(forbidden).toContain('<h1>Diagrams</h1>');
    expect(page).not.toContain('<h2>');
  });
});

describe('project diagrams list (#arc-665)', () => {
  it('uses the hub card on list cards', () => {
    expect(page).toContain('className="diagram-card entity-card"');
  });

  it('keeps New diagram out of the header', () => {
    const headerStart = page.lastIndexOf('<header className="page-header">');
    const headerEnd = page.indexOf('</header>', headerStart);
    const header = page.slice(headerStart, headerEnd);
    expect(header).toContain('Back to board');
    expect(header).not.toContain('New diagram');
    expect(header).not.toContain('page-header-with-actions');
    expect(header).not.toContain('page-subtitle');
    expect(page).toContain('title="New diagram"');
    expect(page).toContain('No diagrams yet. Create the first whiteboard for this project.');
  });

  it('uses a danger Notice ERR-ARC-ACL-02 for forbidden', () => {
    const forbiddenStart = page.indexOf('if (forbidden)');
    const mainReturn = page.indexOf('\n  return (', forbiddenStart);
    const forbidden = page.slice(forbiddenStart, mainReturn);
    expect(forbidden).toContain('<Notice tone="danger"');
    expect(forbidden).toContain('ERR-ARC-ACL-02');
  });
});
