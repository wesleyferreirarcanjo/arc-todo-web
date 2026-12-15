import { useEffect, useRef, useState } from 'react';
import { nodeToCss, nodeToSvg } from '../../lib/design/inspect';
import type { DesignNode } from '../../types/design';
import { Button } from '../Button';

const MAX_NODES = 10;
const COPIED_MS = 1500;

export interface InspectItem {
  node: DesignNode;
  parent: DesignNode | null;
}

function CodeBlock({ title, code }: { title: string; code: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(false), COPIED_MS);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section className="design-section" aria-label={title}>
      <div className="design-section-head">
        <h3>{title}</h3>
        <Button size="sm" variant="secondary" onClick={() => void copy()} aria-label={`Copy ${title}`}>
          {copied ? 'Copied' : 'Copy'}
        </Button>
      </div>
      <pre className="design-code" tabIndex={0}>
        {code}
      </pre>
    </section>
  );
}

export function InspectTab({ items }: { items: InspectItem[] }) {
  if (items.length === 0) {
    return <p className="design-panel-empty">Select an element to inspect it.</p>;
  }
  if (items.length > MAX_NODES) {
    return <p className="design-panel-empty">Select fewer layers to inspect them.</p>;
  }
  return (
    <div className="design-props-body">
      {items.map(({ node, parent }) => {
        const svg = nodeToSvg(node);
        return (
          <div key={node.id} className="design-inspect-node">
            {items.length > 1 && (
              <p className="design-inspect-name">
                {node.name} <span>{node.type}</span>
              </p>
            )}
            <CodeBlock title="Code" code={nodeToCss(node, parent) || '/* no styles */'} />
            {svg && <CodeBlock title="SVG" code={svg} />}
          </div>
        );
      })}
    </div>
  );
}
