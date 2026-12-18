function countOf(count: number, noun: string, plural = `${noun}s`): string {
  return `${count} ${count === 1 ? noun : plural}`;
}

/** Hub heading detail: "4 diagrams in 3 projects", or "2 name sessions" without projects. */
export function hubCountLabel(
  count: number,
  noun: string,
  projectCount?: number,
  plural?: string,
): string {
  const items = countOf(count, noun, plural);
  return projectCount === undefined ? items : `${items} in ${countOf(projectCount, 'project')}`;
}

export function distinctProjectCount(items: Array<{ project: { id: string } }>): number {
  return new Set(items.map((item) => item.project.id)).size;
}
