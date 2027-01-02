import { cleanup, render } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { Icon, type IconName } from 'arc-frontend/react';
import { isLinkActive, primaryNav, visibleNav } from './primaryNav';

function geometry(name: IconName): string {
  const { container } = render(createElement(Icon, { name }));
  return [...container.querySelectorAll('path, rect, circle, ellipse')]
    .map((el) => el.outerHTML)
    .join('');
}

function linkByTo(to: string) {
  for (const entry of primaryNav) {
    if (entry.kind === 'link' && entry.to === to) return entry;
    if (entry.kind === 'group') {
      const child = entry.children.find((item) => item.to === to);
      if (child) return child;
    }
  }
  return undefined;
}

afterEach(cleanup);

describe('primaryNav destination glyphs', () => {
  it('keeps All tasks as board columns and Make as a different mark', () => {
    const allTasks = linkByTo('/board');
    const make = primaryNav.find((entry) => entry.kind === 'group' && entry.id === 'make');
    expect(allTasks?.icon).toBe('tasks');
    expect(make && make.kind === 'group' ? make.icon : undefined).toBe('make');

    const tasksGeom = geometry('tasks');
    const makeGeom = geometry('make');
    expect(tasksGeom).toContain('M3 3v10M8 3v6M13 3v8');
    expect(tasksGeom).not.toEqual(makeGeom);
    expect(makeGeom).not.toContain('<rect');
  });

  it('keeps Analytics as rising bars and Metrics as a different mark', () => {
    const analytics = linkByTo('/analytics');
    const metrics = linkByTo('/metrics');
    expect(analytics?.icon).toBe('analytics');
    expect(metrics?.icon).toBe('metrics');

    const analyticsGeom = geometry('analytics');
    const metricsGeom = geometry('metrics');
    expect(analyticsGeom).toContain('M4.4 14.2');
    expect(analyticsGeom).not.toEqual(metricsGeom);
    expect(metricsGeom).not.toContain('M4.4 14.2');
  });
});

describe('Goals in the place of the board', () => {
  const links = (isAdmin: boolean, hasGoals: boolean) =>
    visibleNav(isAdmin, hasGoals).flatMap((entry) => (entry.kind === 'link' ? [entry.to] : []));

  it('keeps the board until a project of the person is on goals', () => {
    expect(links(false, false)).toEqual(['/board', '/ideas', '/organizations', '/news']);
    expect(links(true, false)).toEqual(['/board', '/goals', '/ideas', '/organizations', '/news']);
  });

  it('then shows Goals instead, also to a person who is not an admin', () => {
    expect(links(false, true)).toEqual(['/goals', '/ideas', '/organizations', '/news']);
    expect(links(true, true)).toEqual(['/goals', '/ideas', '/organizations', '/news']);
  });
});

describe('Organizations current page', () => {
  it('keeps Skill library current on list and detail routes', () => {
    const library = linkByTo('/skill-library')!;
    expect(library.label).toBe('Skill library');
    expect(isLinkActive(library, '/skill-library')).toBe(true);
    expect(isLinkActive(library, '/skill-library/entry-id')).toBe(true);
    expect(isLinkActive(library, '/skill-library-other')).toBe(false);
  });

  it('keeps Workflows available globally and current on project workflows', () => {
    const workflows = linkByTo('/workflows')!;
    expect(workflows.label).toBe('Workflows');
    const path = '/organizations/org-1/projects/proj-1/workflows';
    expect(isLinkActive(workflows, '/workflows')).toBe(true);
    expect(isLinkActive(workflows, path)).toBe(true);
    expect(isLinkActive(linkByTo('/organizations')!, path)).toBe(false);
  });

  it('marks Organizations on org and project pages but not on project Make hubs', () => {
    const organizations = linkByTo('/organizations')!;
    for (const path of [
      '/organizations',
      '/organizations/org-1',
      '/organizations/org-1/activity',
      '/organizations/org-1/projects/proj-1',
      '/organizations/org-1/projects/proj-1/qa-info',
    ]) {
      expect(isLinkActive(organizations, path)).toBe(true);
    }
    expect(isLinkActive(organizations, '/organizations/org-1/projects/proj-1/diagrams')).toBe(false);
    expect(isLinkActive(organizations, '/board')).toBe(false);
  });
});

it('lists Computer chats directly above Devices', () => {
  const devices = visibleNav(false).find((entry) => entry.kind === 'group' && entry.id === 'devices');
  expect(devices?.kind === 'group' && devices.children.map((child) => child.label).slice(0, 2)).toEqual([
    'Computer chats',
    'Devices',
  ]);
});
