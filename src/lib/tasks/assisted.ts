export const noHumanReview = '[arc:human-review=none:v1]';

export function humanStep(label: string) {
  const parts = label.match(/^(.+?)\s+(?:→|Esperado:|Expected:)\s+(.+)$/i);
  return { action: parts?.[1] ?? label, expected: parts?.[2] };
}

function uniquePage(text: string): URL | null | undefined {
  if (/[\\\x00-\x09\x0b\x0c\x0e-\x1f\x7f]/.test(text)) return null;
  const links = [...text.matchAll(/(?:\b[a-z][a-z\d+.-]*:(?=\S)|\/\/)[^\s<>"\x60)]*/gi)];
  if (!links.length) return /\b(?:https?|javascript|data|file):|www\.|\]\(/i.test(text) ? null : undefined;
  const pages = new Set(links.map(match => {
    const end = match.index! + match[0].length;
    return text[end] === ')' && text.slice(0, match.index).endsWith('](')
      ? match[0] : match[0].replace(/[.,;!]+$/, '');
  }));
  if (pages.size !== 1) return null;
  const [link] = pages;
  if (!/^https?:\/\/[^/@?#\s]+(?:[/?#]|$)/i.test(link) ||
      /%(?![\da-f]{2})|%(?:0[\da-f]|1[\da-f]|7f|5c)/i.test(link)) return null;
  try {
    const page = new URL(link);
    if (page.username || page.password) return null;
    if (page.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(page.hostname)) return null;
    return page;
  } catch {
    return null;
  }
}

export function stepPage(label: string, description: string): URL | null {
  const current = uniquePage(label);
  if (current !== undefined) return current;
  const before = description.replace(/\r\n/g, '\n').split(/^\s*(?:#{1,6}\s*)?(?:\*\*)?O que verificar\b/im);
  if (before.length < 2) return null;
  const sections = before[0]!.split(/^(?= *(?:#{1,6} +|(?:\*\*)?Onde testar\b))/im);
  const where = sections.filter(section => /^ *(?:#{1,6} +)?(?:\*\*)?Onde testar\b/i.test(section));
  const setup = where.length ? where.join('\n') : sections[0]!;
  return uniquePage(setup) ?? null;
}

export function approvedPage(page: URL | null, environments?: string[]): URL | null {
  if (!page || !environments) return null;
  if (!environments.length) return page.protocol === 'https:' ? page : null;
  return environments.some(url => uniquePage(url)?.origin === page.origin) ? page : null;
}
