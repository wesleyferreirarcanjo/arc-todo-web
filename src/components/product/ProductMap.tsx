import type { ProductIndexItem, ProductKind } from '../../types/product';

export const KIND_LABELS: Record<ProductKind, string> = {
  concept: 'Concept',
  module: 'Module',
  feature: 'Feature',
  technical_concept: 'Technical concept',
  implementation: 'Implementation',
  rule: 'Business rule',
  okf: 'OKF',
  glossary: 'Glossary',
  image: 'Image',
};

/** Kinds that form the readable hierarchy; the rest support it through links. */
const STRUCTURE_KINDS = new Set<ProductKind>([
  'concept',
  'module',
  'feature',
  'technical_concept',
  'implementation',
]);

const LINK_VERBS: Record<string, string> = {
  depends_on: 'Depends on',
  uses: 'Uses',
  explains: 'Explains',
  implements: 'Implements',
  related: 'Related to',
};

export function childrenOf(records: ProductIndexItem[], parentId: string | null) {
  return records.filter((r) => r.parentId === parentId && STRUCTURE_KINDS.has(r.kind));
}

export function pathOf(records: Map<string, ProductIndexItem>, id: string): ProductIndexItem[] {
  const path: ProductIndexItem[] = [];
  const seen = new Set<string>();
  let current = records.get(id);
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    path.unshift(current);
    current = current.parentId ? records.get(current.parentId) : undefined;
  }
  return path;
}

function Connections({
  item,
  byId,
  onOpen,
}: {
  item: ProductIndexItem;
  byId: Map<string, ProductIndexItem>;
  onOpen: (id: string) => void;
}) {
  const links = item.links.filter((link) => LINK_VERBS[link.type] && byId.has(link.to));
  if (links.length === 0) return null;
  return (
    <ul className="product-connections" aria-label={`${item.title} connections`}>
      {links.map((link) => (
        <li key={`${link.type}-${link.to}`}>
          <span className="product-meta">{LINK_VERBS[link.type]}</span>{' '}
          <button
            type="button"
            className="text-link"
            data-record-id={link.to}
            onClick={() => onOpen(link.to)}
          >
            {byId.get(link.to)!.title}
          </button>
          <span className="product-meta"> · {link.reason}</span>
        </li>
      ))}
    </ul>
  );
}

export function ProductMap({
  records,
  byId,
  onOpen,
}: {
  records: ProductIndexItem[];
  byId: Map<string, ProductIndexItem>;
  onOpen: (id: string) => void;
}) {
  const roots = childrenOf(records, null);
  return (
    <div className="product-map">
      {roots.map((root) => {
        const groups = childrenOf(records, root.id);
        return (
          <section key={root.id} className="product-map-group" aria-labelledby={`map-${root.id}`}>
            <header className="product-map-head">
              <span className="product-kind">{KIND_LABELS[root.kind]}</span>
              <h2 id={`map-${root.id}`}>
                <button
                  type="button"
                  className="product-map-title"
                  data-record-id={root.id}
                  onClick={() => onOpen(root.id)}
                >
                  {root.title}
                </button>
              </h2>
              {root.summary ? <p className="product-summary">{root.summary}</p> : null}
              <Connections item={root} byId={byId} onOpen={onOpen} />
            </header>
            {groups.length > 0 ? (
              <ul className="product-map-nodes">
                {groups.map((node) => {
                  const leaves = childrenOf(records, node.id);
                  return (
                    <li key={node.id} className="product-map-node">
                      <span className="product-kind">{KIND_LABELS[node.kind]}</span>
                      <button
                        type="button"
                        className="product-node-title"
                        data-record-id={node.id}
                        onClick={() => onOpen(node.id)}
                      >
                        {node.title}
                      </button>
                      {node.summary ? <p className="product-summary">{node.summary}</p> : null}
                      {leaves.length > 0 ? (
                        <ul className="product-map-leaves" aria-label={`${node.title} contents`}>
                          {leaves.map((leaf) => (
                            <li key={leaf.id}>
                              <button
                                type="button"
                                className="text-link"
                                data-record-id={leaf.id}
                                onClick={() => onOpen(leaf.id)}
                              >
                                {leaf.title}
                              </button>
                            </li>
                          ))}
                        </ul>
                      ) : null}
                      <Connections item={node} byId={byId} onOpen={onOpen} />
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}

export function ProductList({
  items,
  byId,
  onOpen,
}: {
  items: ProductIndexItem[];
  byId: Map<string, ProductIndexItem>;
  onOpen: (id: string) => void;
}) {
  const rows = items
    .map((item) => ({ item, path: pathOf(byId, item.id) }))
    .sort((a, b) =>
      a.path.map((p) => p.title).join(' / ').localeCompare(b.path.map((p) => p.title).join(' / ')),
    );
  return (
    <ul className="product-list">
      {rows.map(({ item, path }) => (
        <li key={item.id} className="product-list-row">
          <button
            type="button"
            className="product-node-title"
            data-record-id={item.id}
            onClick={() => onOpen(item.id)}
          >
            {item.title}
          </button>
          <span className="product-kind">{KIND_LABELS[item.kind]}</span>
          {path.length > 1 ? (
            <span className="product-meta">
              {path
                .slice(0, -1)
                .map((p) => p.title)
                .join(' / ')}
            </span>
          ) : null}
          {item.summary ? <p className="product-summary">{item.summary}</p> : null}
        </li>
      ))}
    </ul>
  );
}
