import type { DesignNode, DesignNodeType, DesignText } from '../../types/design';

export const FONT_FAMILIES = [
  { value: 'Figtree', label: 'Figtree', stack: "'Figtree', system-ui, sans-serif" },
  { value: 'Newsreader', label: 'Newsreader', stack: "'Newsreader', Georgia, serif" },
  { value: 'Switzer', label: 'Switzer', stack: "'Switzer', system-ui, sans-serif" },
  { value: 'IBM Plex Mono', label: 'IBM Plex Mono', stack: "'IBM Plex Mono', Consolas, monospace" },
  { value: 'System UI', label: 'System UI', stack: 'system-ui, sans-serif' },
  { value: 'Serif', label: 'Serif', stack: 'Georgia, serif' },
  { value: 'Monospace', label: 'Monospace', stack: 'ui-monospace, Consolas, monospace' },
] as const;

const plainName = (family: string) => family.replace(/["'\\;{}]/g, '');

/** Project fonts are registered under this name, apart from the fonts of the app itself. */
export const designFamily = (family: string) => `design ${plainName(family)}`;

/** The project's own file first, then a font of this app or this computer, then Figtree. */
export function fontStack(family: string): string {
  const known = FONT_FAMILIES.find((f) => f.value === family)?.stack;
  return `'${designFamily(family)}', ${known ?? `'${plainName(family)}', ${FONT_FAMILIES[0].stack}`}`;
}

export const BOARD_PRESETS = [375, 768, 1280, 1440] as const;
export const DEFAULT_BOARD = { w: 1440, h: 1024 };

let counter = 0;

export function newId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  counter += 1;
  return `n${Date.now().toString(36)}${counter}`;
}

export const DEFAULT_TEXT: DesignText = {
  content: '',
  fontFamily: 'Figtree',
  fontSize: 16,
  fontWeight: 400,
  lineHeight: 1.4,
  letterSpacing: 0,
  align: 'left',
  color: '#1B2230',
  autoSize: 'width',
};

const NAMES: Record<DesignNodeType, string> = {
  board: 'Board',
  rect: 'Rectangle',
  ellipse: 'Ellipse',
  text: 'Text',
  image: 'Image',
  group: 'Group',
  path: 'Path',
  bool: 'Boolean',
  instance: 'Copy',
};

/** Fresh node with sensible defaults; `overrides` win. */
export function createNode(
  type: DesignNodeType,
  overrides: Partial<DesignNode> = {},
): DesignNode {
  const base: DesignNode = {
    id: newId(),
    type,
    name: NAMES[type],
    x: 0,
    y: 0,
    w: 100,
    h: 100,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    fill: null,
    stroke: null,
    radius: 0,
  };
  if (type === 'board') {
    Object.assign(base, {
      w: DEFAULT_BOARD.w,
      h: DEFAULT_BOARD.h,
      fill: { color: '#FFFFFF', opacity: 1 },
      clip: true,
      children: [],
    });
  } else if (type === 'rect' || type === 'ellipse') {
    base.fill = { color: '#B7BECC', opacity: 1 };
  } else if (type === 'text') {
    base.text = { ...DEFAULT_TEXT };
    base.w = 10;
    base.h = 22;
  } else if (type === 'group' || type === 'bool') {
    base.children = [];
  }
  return { ...base, ...overrides };
}
