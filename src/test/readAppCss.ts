import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const INDEX_CSS = resolve(dirname(fileURLToPath(import.meta.url)), '../index.css');
const require = createRequire(import.meta.url);

/** Concatenate a stylesheet's @import files in cascade order, package files included. */
export function readAppCss(file = INDEX_CSS): string {
  const css = readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
  const imports = [...css.matchAll(/@import\s+['"]([^'"]+)['"]/g)].map((match) => match[1]);
  if (imports.length === 0) return css;
  return imports
    .map((path) => readAppCss(path.startsWith('.') ? resolve(dirname(file), path) : require.resolve(path)))
    .join('\n');
}
