import { apiRequest } from './client';
import type {
  ProductBody,
  ProductIndexItem,
  ProductIndexPage,
  ProductMapSummary,
} from '../../types/product';

function productPath(
  orgId: string,
  projectId: string,
  mapId: string,
  params: Record<string, string>,
): string {
  const query = new URLSearchParams(params).toString();
  return `/organizations/${orgId}/projects/${projectId}/products/${encodeURIComponent(mapId)}${
    query ? `?${query}` : ''
  }`;
}

/** Every Product map of one project (one per product it ships). */
export async function fetchProductMaps(orgId: string, projectId: string): Promise<ProductMapSummary[]> {
  const data = await apiRequest<{ items: ProductMapSummary[] }>(
    `/organizations/${orgId}/projects/${projectId}/products`,
  );
  return data.items;
}

// ponytail: the map needs every index row, so the page walks all pages (bodies excluded);
// past ~20 pages (4000 records) switch the map to per-parent loading via parentId.
const MAX_INDEX_PAGES = 20;

export async function fetchProductIndex(
  orgId: string,
  projectId: string,
  mapId: string,
  signal?: AbortSignal,
): Promise<{ revision: number; name: string | null; items: ProductIndexItem[] }> {
  const items: ProductIndexItem[] = [];
  let cursor: string | null = null;
  let revision = 0;
  let name: string | null = null;
  for (let page = 0; page < MAX_INDEX_PAGES; page += 1) {
    const params: Record<string, string> = { limit: '200' };
    if (cursor) params.cursor = cursor;
    const data: ProductIndexPage = await apiRequest<ProductIndexPage>(
      productPath(orgId, projectId, mapId, params),
      { signal },
    );
    revision = data.revision;
    name = data.name;
    items.push(...data.items);
    cursor = data.next;
    if (!cursor) break;
  }
  return { revision, name, items };
}

/** Server-side search over titles, terms, rules, cases and limitations; ids only. */
export async function searchProduct(
  orgId: string,
  projectId: string,
  mapId: string,
  q: string,
  signal?: AbortSignal,
): Promise<string[]> {
  const data = await apiRequest<ProductIndexPage>(
    productPath(orgId, projectId, mapId, { q, fields: 'id', limit: '200' }),
    { signal },
  );
  return data.items.map((item) => item.id);
}

export async function fetchProductBodies(
  orgId: string,
  projectId: string,
  mapId: string,
  ids: string[],
): Promise<Record<string, ProductBody>> {
  if (ids.length === 0) return {};
  const data = await apiRequest<{ items: Array<{ id: string; body: ProductBody }> }>(
    productPath(orgId, projectId, mapId, { ids: ids.slice(0, 50).join(','), fields: 'id,body' }),
  );
  return Object.fromEntries(data.items.map((item) => [item.id, item.body]));
}
