import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const here = dirname(fileURLToPath(import.meta.url));
const hub = readFileSync(resolve(here, 'WireframesHubPage.tsx'), 'utf8');
const project = readFileSync(
  resolve(here, 'ProjectWireframesPage.tsx'),
  'utf8',
);
const preview = readFileSync(
  resolve(here, 'ProjectWireframePreviewPage.tsx'),
  'utf8',
);
const cardPreview = readFileSync(
  resolve(here, '../components/WireframeCardPreview.tsx'),
  'utf8',
);

describe('wireframe pages UI floor (#arc-766)', () => {
  it('renders one h1 per view, no h2 page title', () => {
    expect(hub).toContain('<h1>Wireframes</h1>');
    expect(project).toContain("wireframes</h1>");
    expect(preview).toContain('<h1 className="wireframe-preview-title">');
    for (const page of [hub, project, preview]) {
      expect(page).not.toMatch(/<h2>[^<]*Wireframes/i);
    }
  });

  it('sets document.title on the standalone preview', () => {
    expect(preview).toContain('document.title');
    expect(preview).toContain('Arc Todo');
  });

  it('names the back link and keeps the preview in a main landmark', () => {
    expect(preview).toContain('Back to wireframes');
    expect(preview).toContain('<main className="wireframe-preview-main">');
    expect(preview).toContain('sandbox="allow-scripts"');
  });

  it('keeps carousel dots a plain button group, not an ARIA tablist', () => {
    expect(cardPreview).not.toContain('role="tablist"');
    expect(cardPreview).not.toContain('role="tab"');
    expect(cardPreview).toContain('role="group"');
    expect(cardPreview).toContain('aria-current');
  });

  it('returns focus to the trigger when a modal closes', () => {
    // The library dialog returns it; Modal.focus.test.tsx checks the behavior.
    for (const page of [hub, project, preview]) {
      expect(page).toMatch(/import \{[^}]*\bDialog\b[^}]*\} from 'arc-frontend\/react'/);
      expect(page).toContain('<Dialog');
    }
  });

  it('focuses Cancel first in a destructive confirm', () => {
    // The library focuses Cancel when the dialog is marked as danger.
    for (const page of [hub, project, preview]) {
      expect(page).toMatch(/<ConfirmDialog[\s\S]*?\n\s+danger\r?\n/);
    }
  });
});
