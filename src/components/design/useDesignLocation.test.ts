import { createElement, type ReactNode } from 'react';
import { act, renderHook } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { useDesignLocation } from './useDesignLocation';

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
