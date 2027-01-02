import type { IconName } from 'arc-frontend/icons';

export type NavLinkEntry = {
  kind: 'link';
  to: string;
  label: string;
  icon: IconName;
  end?: boolean;
  adminOnly?: boolean;
  isolated?: boolean;
  active?: (pathname: string) => boolean;
};

export type NavGroupId = 'make' | 'devices' | 'operate';

export type NavGroupEntry = {
  kind: 'group';
  id: NavGroupId;
  label: string;
  icon: IconName;
  adminOnly?: boolean;
  children: NavLinkEntry[];
};

export type PrimaryNavEntry = NavLinkEntry | NavGroupEntry;

function projectHub(segment: string, pathname: string): boolean {
  return new RegExp(`/projects/[^/]+/${segment}(?:/|$)`).test(pathname);
}

const PROJECT_MAKE_HUB =
  /\/projects\/[^/]+\/(?:diagrams|wireframes|design|videos|names|seo|product|documentation|workflows)(?:\/|$)/;

function link(
  entry: Omit<NavLinkEntry, 'kind'>,
): NavLinkEntry {
  return { kind: 'link', ...entry };
}

export const primaryNav: PrimaryNavEntry[] = [
  link({
    to: '/board',
    label: 'All tasks',
    icon: 'tasks',
    isolated: true,
  }),
  link({
    to: '/goals',
    label: 'Goals',
    icon: 'tool-board',
    adminOnly: true,
  }),
  link({ to: '/ideas', label: 'Ideas', icon: 'idea' }),
  link({
    to: '/organizations',
    label: 'Organizations',
    icon: 'organizations',
    // Every /organizations/* page (projects, activity, a project board) except the
    // project Make hubs, which mark their own Make item.
    active: (pathname) =>
      pathname === '/organizations' ||
      (pathname.startsWith('/organizations/') && !PROJECT_MAKE_HUB.test(pathname)),
  }),
  link({ to: '/news', label: 'News', icon: 'news' }),
  {
    kind: 'group',
    id: 'make',
    label: 'Make',
    icon: 'make',
    children: [
      link({
        to: '/diagrams',
        label: 'Diagrams',
        icon: 'diagrams',
        active: (pathname) =>
          pathname === '/diagrams' || projectHub('diagrams', pathname),
      }),
      link({
        to: '/wireframes',
        label: 'Wireframes',
        icon: 'wireframes',
        active: (pathname) =>
          pathname === '/wireframes' || projectHub('wireframes', pathname),
      }),
      link({
        to: '/designs',
        label: 'Design',
        icon: 'design',
        active: (pathname) =>
          pathname === '/designs' || projectHub('design', pathname),
      }),
      link({
        to: '/videos',
        label: 'Videos',
        icon: 'videos',
        active: (pathname) =>
          pathname === '/videos' || projectHub('videos', pathname),
      }),
      link({
        to: '/names',
        label: 'Names',
        icon: 'names',
        active: (pathname) =>
          pathname === '/names' ||
          pathname.startsWith('/names/') ||
          projectHub('names', pathname),
      }),
      link({
        to: '/seo',
        label: 'SEO',
        icon: 'seo',
        active: (pathname) => pathname === '/seo' || projectHub('seo', pathname),
      }),
      link({
        to: '/product',
        label: 'Product',
        icon: 'product',
        active: (pathname) => pathname === '/product' || projectHub('product', pathname),
      }),
      link({
        to: '/documentation',
        label: 'Documentation',
        icon: 'document',
        active: (pathname) => pathname === '/documentation' || projectHub('documentation', pathname),
      }),
      link({
        to: '/workflows',
        label: 'Workflows',
        icon: 'workflows',
        active: (pathname) => pathname === '/workflows' || projectHub('workflows', pathname),
      }),
      link({ to: '/skill-library', label: 'Skill library', icon: 'book' }),
    ],
  },
  {
    kind: 'group',
    id: 'devices',
    label: 'Devices',
    icon: 'devices',
    children: [
      link({ to: '/computer-chats', label: 'Computer chats', icon: 'chat' }),
      link({ to: '/devices', label: 'Devices', icon: 'devices' }),
      link({ to: '/download', label: 'Download', icon: 'download' }),
    ],
  },
  {
    kind: 'group',
    id: 'operate',
    label: 'Operate',
    icon: 'operate',
    adminOnly: true,
    children: [
      link({ to: '/analytics', label: 'Analytics', icon: 'analytics' }),
      link({ to: '/metrics', label: 'Metrics', icon: 'metrics' }),
      link({ to: '/cloud', label: 'Cloud', icon: 'deploys' }),
      link({ to: '/logs', label: 'Logs', icon: 'logs' }),
      link({ to: '/admin/users', label: 'Users', icon: 'users' }),
    ],
  },
];

export function isLinkActive(entry: NavLinkEntry, pathname: string): boolean {
  if (entry.active) return entry.active(pathname);
  if (entry.end) return pathname === entry.to;
  return pathname === entry.to || pathname.startsWith(`${entry.to}/`);
}

/** With a project on goals, Goals takes the place of the board, for everyone. */
export function visibleNav(isAdmin: boolean, hasGoals = false): PrimaryNavEntry[] {
  const entries = hasGoals
    ? primaryNav
        .filter((entry) => !(entry.kind === 'link' && entry.to === '/board'))
        .map((entry) =>
          entry.kind === 'link' && entry.to === '/goals' ? { ...entry, adminOnly: false, isolated: true } : entry,
        )
    : primaryNav;
  return entries.flatMap((entry): PrimaryNavEntry[] => {
    if (entry.adminOnly && !isAdmin) return [];
    if (entry.kind === 'link') return [entry];
    return [
      {
        ...entry,
        children: entry.children.filter((child) => !child.adminOnly || isAdmin),
      },
    ];
  });
}
