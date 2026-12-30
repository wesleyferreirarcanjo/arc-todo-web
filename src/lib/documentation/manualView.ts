import type { Chapter, Prose } from '../api/documentation';

export function splitParagraphs(text: string) {
  return text.replace(/\r\n?/g, '\n').trim().split(/\n(?:[ \t]*\n)+/).filter(Boolean);
}

export function chapterSections(text: string) {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const sections = [{ id: '', title: '', start: 0 }];
  // ponytail: older manuals use short labels after a blank line. Require a
  // repeated pattern before inferring headings. Prefer Markdown for ambiguous text.
  const plain = (line: string, i: number) => i < lines.length - 1 && (!i || !lines[i - 1].trim()) &&
    /^\p{Lu}[\p{L}\p{M}\d ,&'’()-]{0,63}$/u.test(line.trim());
  const infer = lines.filter(plain).length > 1;
  let fence = '';
  for (const [i, line] of lines.entries()) {
    const marker = /^ {0,3}(```+|~{3,})/.exec(line)?.[1];
    if (fence) {
      if (marker?.startsWith(fence) && line.trim() === marker) fence = '';
      continue;
    }
    if (marker) {
      fence = marker;
      continue;
    }
    const title = /^#{1,6}\s+(.+)/.exec(line)?.[1] ?? (infer && plain(line, i) ? line : '');
    if (title) sections.push({ id: 'manual-section-' + sections.length, title: title.trim(), start: i + 1 });
  }
  return sections.map(({ id, title, start }, i) => ({
    id, title, text: lines.slice(start, sections[i + 1] ? sections[i + 1].start - 1 : lines.length).join('\n').trim(),
  }));
}

type DiffBlock = { kind: 'unchanged' | 'removed' | 'added'; label: string; text: string };

export function diffChapter(original: Prose, current: Prose) {
  const blocks: DiffBlock[] = [];
  const before = splitParagraphs(original.text);
  const after = splitParagraphs(current.text);
  let changedCount = 0;
  let unchangedCount = 0;

  function changed(previous: string, next: string, label = '') {
    if (previous) blocks.push({ kind: 'removed', label: 'Previous' + label, text: previous });
    if (next) blocks.push({ kind: 'added', label: 'Current' + label, text: next });
  }
  if (original.title !== current.title) changed(original.title, current.title, ' title');

  // ponytail: match equal paragraphs in order in linear space. Moves appear as a
  // removal and insertion. Use a shortest edit script if move detection is needed.
  const positions = new Map<string, number[]>();
  for (let i = after.length - 1; i >= 0; i--) {
    const matches = positions.get(after[i]) ?? [];
    matches.push(i);
    positions.set(after[i], matches);
  }
  let oldStart = 0;
  let newStart = 0;
  for (let i = 0; i <= before.length; i++) {
    const matches = positions.get(before[i]);
    while (matches?.length && matches[matches.length - 1] < newStart) matches.pop();
    const j = i === before.length ? after.length : matches?.pop();
    if (j === undefined) continue;
    changedCount += Math.max(i - oldStart, j - newStart);
    changed(before.slice(oldStart, i).join('\n\n'), after.slice(newStart, j).join('\n\n'));
    if (i === before.length) break;
    const start = i;
    while (i + 1 < before.length && before[i + 1] === after[j + i - start + 1]) i++;
    const count = i - start + 1;
    unchangedCount += count;
    blocks.push({ kind: 'unchanged', label: 'Unchanged', text: count + (count === 1 ? ' identical paragraph hidden.' : ' identical paragraphs hidden.') });
    oldStart = i + 1;
    newStart = j + count;
  }

  const exampleChanged = original.example !== current.example;
  if (exampleChanged) changed(original.example, current.example, ' example');
  return { blocks, changedCount, unchangedCount, exampleChanged };
}

export function describeGap(raw: string) {
  if (raw === 'Recorded steps') return {
    raw, title: 'Missing proof', detail: 'Recorded steps are missing. Record a verified pass in Workflows before approving this chapter.',
    actionLabel: 'Open Workflows', actionRoute: 'workflows',
  };
  if (raw === 'Product source' || raw.startsWith('product:')) return {
    raw, title: 'Missing or changed Product source', detail: 'Check the Product map and ask your agent to refresh this chapter.',
    actionLabel: 'Open Product map', actionRoute: 'product',
  };
  if (raw === 'Versioned diagram') return {
    raw, title: 'Missing diagram version', detail: 'Ask your agent to attach a verified version of the diagram.',
  };
  return {
    raw, title: raw.startsWith('asset:') ? 'Missing or changed image' : 'Missing or changed source',
    detail: 'Ask your agent to verify and attach this reference again.',
  };
}

export function formatSourceItem(source: string, productPath: string) {
  if (!source.startsWith('product:')) return { label: source };
  const id = source.slice(8);
  const words = id.replace(/[-_.:]+/g, ' ').trim();
  return { label: words.charAt(0).toUpperCase() + words.slice(1) || id, href: productPath + '?id=' + encodeURIComponent(id) };
}

export function groupChaptersByAudience(chapters: Chapter[]) {
  return ['user', 'owner', 'developer'].map(audience => ({
    audience, chapters: chapters.filter(c => c.audience === audience),
  })).filter(group => group.chapters.length);
}

export function exportReadiness(chapters: Chapter[], locale: string, audience: string) {
  const selected = chapters.filter(c => c.locale === locale && (audience === 'all' || c.audience === audience));
  const targetAudiences = audience === 'all' ? [...new Set(selected.map(c => c.audience))] : [audience];
  const approved = selected.filter(c => c.status === 'approved');
  const blockingAudiences = targetAudiences.filter(a => !approved.some(c => c.audience === a));
  return {
    canExport: targetAudiences.length > 0 && !blockingAudiences.length,
    approvedCount: approved.length, omittedCount: selected.length - approved.length, targetAudiences, blockingAudiences,
  };
}
