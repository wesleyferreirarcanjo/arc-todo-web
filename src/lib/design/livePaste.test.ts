import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DesignDoc, DesignNode } from '../../types/design';
import { parseColor, parseLivePaste } from './livePaste';
import { applyOps } from './review';

const target = { baseVersion: 4, parentId: null, at: { x: 0, y: 0 } };
const empty: DesignDoc = { schema: 1, nodes: [] };

const all = (nodes: DesignNode[]): DesignNode[] => nodes.flatMap((n) => [n, ...all(n.children ?? [])]);

afterEach(() => {
  vi.restoreAllMocks();
});

describe('parseLivePaste', () => {
  it('accepts a native proposal envelope and keeps its version', () => {
    const r = parseLivePaste(
      JSON.stringify({ arcDesignProposal: 1, baseVersion: 3, label: 'Bigger title', ops: [{ op: 'update', id: 't1', patch: { w: 200 } }] }),
      target,
    );
    expect(r).toMatchObject({ ok: true, source: 'paste', label: 'Bigger title', baseVersion: 3 });
    expect(r.ok && r.warnings).toEqual(['Made for an older version of this page.']);
  });

  it('rejects malformed, unknown and oversized input', () => {
    expect(parseLivePaste('{not json', target)).toMatchObject({ ok: false });
    expect(parseLivePaste('{"ops":[]}', target)).toMatchObject({ ok: false, error: expect.stringMatching(/arcDesignProposal/) });
    expect(parseLivePaste('[{"op":"update","id":"a"}]', target)).toMatchObject({ ok: false, error: expect.stringMatching(/patch/) });
    expect(parseLivePaste(`<div>${'x'.repeat(600_000)}</div>`, target)).toMatchObject({ ok: false, error: expect.stringMatching(/too large/) });
    expect(parseLivePaste('hello', target)).toMatchObject({ ok: false });
  });

  it('converts a styled button into editable layers whose label can change', () => {
    const r = parseLivePaste(
      '<style>.cta { background: #0057FF; border-radius: 8px; padding: 12px 20px; color: #fff; font-size: 18px }</style><button class="cta">Buy now</button>',
      target,
    );
    if (!r.ok) throw new Error(r.error);
    expect(r.source).toBe('markup');
    expect(r.warnings).toEqual([]);
    const applied = applyOps(empty, r.ops);
    if ('error' in applied) throw new Error(applied.error);
    const button = applied.doc.nodes[0];
    expect(button).toMatchObject({ type: 'board', radius: 8, fill: { color: '#0057FF', opacity: 1 }, interaction: { kind: 'button' } });
    expect(button.layout).toMatchObject({ type: 'flex', padding: [12, 20, 12, 20] });
    const label = button.children![0];
    expect(label.text).toMatchObject({ content: 'Buy now', color: '#FFFFFF', fontSize: 18 });
    const edited = applyOps(applied.doc, [{ op: 'update', id: label.id, patch: { text: { content: 'Buy later' } as never } }]);
    expect('doc' in edited && edited.doc.nodes[0].children![0].text?.content).toBe('Buy later');
  });

  it('blocks scripts, handlers, remote images and CSS URLs without running or fetching anything', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(() => Promise.reject(new Error('no network')));
    const w = window as unknown as { pwned?: boolean };
    const r = parseLivePaste(
      [
        '<script>window.pwned = true</script>',
        '<style>@import url("https://evil.test/x.css"); .x { background: url(https://evil.test/a.png) }</style>',
        '<div class="x" onclick="window.pwned = true">',
        '<img src="https://evil.test/a.png" onerror="window.pwned = true">',
        '<a href="javascript:alert(1)">Click</a>',
        '<p style="background-image: url(https://evil.test/b.png)">Safe text</p>',
        '</div>',
      ].join(''),
      target,
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(w.pwned).toBeUndefined();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(r.warnings.join(' ')).toMatch(/script/);
    expect(r.warnings.join(' ')).toMatch(/onclick/);
    expect(r.warnings.join(' ')).toMatch(/Images in markup/);
    expect(r.warnings.join(' ')).toMatch(/external resource/);
    expect(r.warnings.join(' ')).toMatch(/unsafe href/);
    const applied = applyOps(empty, r.ops);
    if ('error' in applied) throw new Error(applied.error);
    const nodes = all(applied.doc.nodes);
    expect(nodes.some((n) => n.type === 'image')).toBe(false);
    expect(JSON.stringify(applied.doc)).not.toMatch(/evil|javascript|onclick/);
    expect(nodes.filter((n) => n.type === 'text').map((n) => n.text?.content)).toEqual(['Click', 'Safe text']);
  });
});

describe('parseColor', () => {
  it('reads hex, rgb and rgba', () => {
    expect(parseColor('#abc')).toEqual({ color: '#AABBCC', opacity: 1 });
    expect(parseColor('rgba(255, 0, 0, 0.5)')).toEqual({ color: '#FF0000', opacity: 0.5 });
    expect(parseColor('linear-gradient(red, blue)')).toBeNull();
  });
});
