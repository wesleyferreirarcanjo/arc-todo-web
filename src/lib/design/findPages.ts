import type { DesignFolder, DesignPageSummary } from '../../types/design';

export interface FoundPage {
  page: DesignPageSummary;
  /** Folder names, root to parent. */
  path: string[];
  /** Sorted, non-overlapping [start, end) offsets in `page.name` to highlight. */
  ranges: [number, number][];
}

const foldChar = (c: string) => c.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const norm = (s: string) => Array.from(s, foldChar).join('');

/** Folded text plus, for each folded UTF-16 unit, the offset of the original character it came from. */
function fold(s: string) {
  let text = '';
  const from: number[] = [];
  let at = 0;
  for (const c of s) {
    const f = foldChar(c);
    text += f;
    for (let i = 0; i < f.length; i++) from.push(at);
    at += c.length;
  }
  from.push(at);
  return { text, from };
}

/** Pages in the order DesignPageBrowser lists them: Components first, then folders depth-first (subfolders before pages). */
function treeOrder(pages: DesignPageSummary[], folders: DesignFolder[]) {
  const byOrder = <T extends { sort_order: number }>(a: T, b: T) => a.sort_order - b.sort_order;
  const out = pages.filter((p) => p.kind === 'components');
  const screens = pages.filter((p) => p.kind === 'screen').sort(byOrder);
  const sorted = [...folders].sort(byOrder);
  const seen = new Set<string>();
  const visit = (parent: string | null) => {
    for (const f of sorted) if (f.parent_id === parent && !seen.has(f.id)) { seen.add(f.id); visit(f.id); }
    out.push(...screens.filter((p) => p.folder_id === parent));
  };
  visit(null);
  // Pages in a folder the list no longer has still show, last.
  return [...out, ...screens.filter((p) => !out.includes(p))];
}

/** Folder names from the root down to `folderId`; stops on a cycle. */
export function folderPath(folders: DesignFolder[], folderId: string | null): string[] {
  const lookup = new Map(folders.map((f) => [f.id, f]));
  const path: string[] = [];
  const seen = new Set<string>();
  for (let f = folderId ? lookup.get(folderId) : undefined; f && !seen.has(f.id); f = f.parent_id ? lookup.get(f.parent_id) : undefined) {
    seen.add(f.id);
    path.unshift(f.name);
  }
  return path;
}

/** Find pages by every word of the query across folder path and name; case and accent insensitive. */
export function findPages(pages: DesignPageSummary[], folders: DesignFolder[], query: string): FoundPage[] {
  const q = norm(query).trim();
  const tokens = q.split(/\s+/).filter(Boolean);
  const found: (FoundPage & { rank: number })[] = [];
  for (const page of treeOrder(pages, folders)) {
    const path = folderPath(folders, page.folder_id);
    if (!tokens.length) { found.push({ page, path, ranges: [], rank: 0 }); continue; }
    if (!tokens.every((t) => norm([...path, page.name].join(' / ')).includes(t))) continue;
    const name = fold(page.name);
    const hits = tokens.map((t) => [name.text.indexOf(t), t.length]).filter(([i]) => i >= 0)
      .map(([i, n]) => [i, i + n] as [number, number]).sort((a, b) => a[0] - b[0]);
    const merged: [number, number][] = [];
    for (const [s, e] of hits) {
      const last = merged[merged.length - 1];
      if (last && s <= last[1]) last[1] = Math.max(last[1], e);
      else merged.push([s, e]);
    }
    const rank = name.text.startsWith(q) ? 0 : hits.length === tokens.length ? 1 : 2;
    // The end maps through the last matched unit so a match never stops inside an original character.
    const end = (e: number) => name.from[e - 1] + ((page.name.codePointAt(name.from[e - 1]) ?? 0) > 0xffff ? 2 : 1);
    found.push({ page, path, rank, ranges: merged.map(([s, e]) => [name.from[s], end(e)]) });
  }
  // Array sort is stable, so tree order holds within a rank.
  return found.sort((a, b) => a.rank - b.rank).map(({ page, path, ranges }) => ({ page, path, ranges }));
}
