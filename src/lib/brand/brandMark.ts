import { brandTileSvg } from 'arc-frontend/brand';

/** Favicon: the Arc Todo tile in the project's color. */
export function brandMarkFaviconHref(fill: string): string {
  return `data:image/svg+xml,${encodeURIComponent(brandTileSvg('todo', { fill }))}`;
}
