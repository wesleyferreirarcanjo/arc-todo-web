import type { DesignBoard, DesignSystem } from '../../types/designSystem';

export interface ComposeOptions {
  width: number;
  prototype: boolean;
}

const MAX_DEPTH = 5;

type VariantMap = Map<string, string>;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function readVariants(html: string): VariantMap {
  const holder = document.createElement('div');
  holder.innerHTML = html;
  const variants: VariantMap = new Map();
  holder.querySelectorAll('template[data-variant]').forEach((template) => {
    const name = template.getAttribute('data-variant') ?? '';
    if (!variants.has(name)) {
      variants.set(name, (template as HTMLTemplateElement).innerHTML);
    }
  });
  return variants;
}

function placeholder(text: string): string {
  return `<div class="arc-c-missing" style="outline:2px solid #d00;color:#d00;padding:4px">${escapeHtml(text)}</div>`;
}

function expand(
  html: string,
  library: Map<string, VariantMap>,
  depth: number,
): string {
  const holder = document.createElement('div');
  holder.innerHTML = html;
  holder.querySelectorAll('arc-c').forEach((node) => {
    // Nested arc-c inside an already replaced node are detached; skip them.
    if (!holder.contains(node)) return;
    const name = node.getAttribute('name') ?? '';
    const variant = node.getAttribute('variant');
    const wrapper = document.createElement('div');
    wrapper.style.display = 'contents';
    if (depth >= MAX_DEPTH) {
      wrapper.innerHTML = placeholder('Component nesting too deep');
    } else {
      const variants = library.get(name);
      const template = variants
        ? variant
          ? variants.get(variant)
          : variants.values().next().value
        : undefined;
      wrapper.innerHTML =
        template === undefined
          ? placeholder(`Missing component: ${name}/${variant ?? ''}`)
          : expand(template, library, depth + 1);
    }
    node.replaceWith(wrapper);
  });
  return holder.innerHTML;
}

function scripts(board: DesignBoard, opts: ComposeOptions): string {
  const meta = JSON.stringify({ boardId: board.id, width: opts.width });
  const height = `(function(){var m=${meta};function s(){parent.postMessage({type:'arc-ds-height',boardId:m.boardId,width:m.width,height:Math.ceil(document.documentElement.scrollHeight)},'*')}window.addEventListener('load',s);if(window.ResizeObserver)new ResizeObserver(s).observe(document.documentElement);s()})();`;
  const navigate = opts.prototype
    ? `document.addEventListener('click',function(e){var a=e.target&&e.target.closest&&e.target.closest('a[href]');if(!a)return;var h=a.getAttribute('href')||'';if(h.indexOf('#page-')===0){e.preventDefault();parent.postMessage({type:'arc-ds-navigate',slug:h.slice(6)},'*')}});`
    : '';
  return `<script>${height}${navigate}</script>`;
}

export function composeBoard(
  design: DesignSystem,
  board: DesignBoard,
  components: DesignBoard[],
  opts: ComposeOptions,
): string {
  const library = new Map<string, VariantMap>();
  for (const component of components) {
    if (component.kind === 'component') {
      library.set(component.slug, readVariants(component.html));
    }
  }

  let body: string;
  if (board.kind === 'component') {
    const variants = readVariants(board.html);
    body = [...variants.entries()]
      .map(
        ([name, markup]) =>
          `<section class="arc-ds-variant" data-variant="${escapeHtml(name)}"><p class="arc-ds-variant-label" style="font:12px/1.4 system-ui,sans-serif;color:#666;margin:8px">${escapeHtml(name)}</p>${expand(markup, library, 1)}</section>`,
      )
      .join('');
  } else {
    body = expand(board.html, library, 0);
  }

  const css = `${design.tokens_css}\n${design.base_css}`.replace(
    /<\/style/gi,
    '<\\/style',
  );
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=${opts.width}"><style>${css}</style></head><body>${body}${scripts(board, opts)}</body></html>`;
}
