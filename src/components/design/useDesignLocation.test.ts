import { createElement, type ReactNode } from 'react';
import { act, renderHook } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { pageToOpen, useDesignLocation } from './useDesignLocation';

function setup(url: string) {
  const wrapper = ({ children }: { children: ReactNode }) => createElement(MemoryRouter, { initialEntries: [url] }, children);
  return renderHook(() => ({ loc: useDesignLocation(), search: useLocation().search }), { wrapper });
}

describe('useDesignLocation', () => {
  it('defaults to view with no page or board', () => {
    const { result } = setup('/x');
    expect(result.current.loc).toMatchObject({ page: null, board: null, mode: 'view' });
  });

  it('reads page, board and edit mode from the URL', () => {
    const { result } = setup('/x?mode=edit&page=p1&board=b1');
    expect(result.current.loc).toMatchObject({ page: 'p1', board: 'b1', mode: 'edit' });
  });

  it('treats an unknown mode as view', () => {
    expect(setup('/x?mode=anything-else').result.current.loc.mode).toBe('view');
  });

  it('clears the board on a page change and keeps it otherwise', () => {
    const { result } = setup('/x?mode=edit&page=p1&board=b1');
    act(() => result.current.loc.set({ page: 'p2' }));
    expect(result.current.loc).toMatchObject({ page: 'p2', board: null, mode: 'edit' });
    act(() => result.current.loc.set({ board: 'b2' }));
    expect(result.current.loc).toMatchObject({ page: 'p2', board: 'b2', mode: 'edit' });
  });

  it('never writes the default view mode', () => {
    const { result } = setup('/x?mode=edit&page=p1');
    act(() => result.current.loc.set({ mode: 'view' }));
    expect(result.current.loc.mode).toBe('view');
    expect(result.current.search).toBe('?page=p1');
  });
});

describe('pageToOpen', () => {
  const pages = [{ id: 'c', kind: 'components' }, { id: 's1', kind: 'screen' }, { id: 's2', kind: 'screen' }];

  it('falls back to the first screen when the URL names no page and nothing is open', () => {
    expect(pageToOpen(null, null, null, pages)).toEqual({ fallback: 's1' });
  });

  it('opens the page the URL names', () => {
    expect(pageToOpen('s2', null, null, pages)).toEqual({ open: 's2' });
  });

  it('does nothing while that page is open or opening, or before pages load', () => {
    expect(pageToOpen('s2', 's2', null, pages)).toBeNull();
    expect(pageToOpen('s2', null, 's2', pages)).toBeNull();
    expect(pageToOpen(null, null, null, [])).toBeNull();
  });

  it('falls back when the URL names a missing page', () => {
    expect(pageToOpen('gone', 's1', null, pages)).toEqual({ fallback: 's1' });
  });
});
