import { useEffect, useRef, useState, type MouseEvent, type ReactNode, type RefObject } from 'react';
import { Button } from '../Button';
import { ChoiceGroup } from '../ChoiceGroup';
import type { CanvasHandle } from './Canvas';
import type { DesignMode } from './useDesignLocation';
import { CloseIcon, MenuIcon } from '../icons';
import { SHELL_MOBILE_QUERY, useMediaQuery } from '../../hooks/useMediaQuery';

const TRAY_KEY = 'arc.design.tray';

/** Tray open state, remembered across visits. */
export function useTrayOpen() {
  const [open, setOpen] = useState(() => localStorage.getItem(TRAY_KEY) !== 'closed');
  return [open, (next: boolean) => {
    localStorage.setItem(TRAY_KEY, next ? 'open' : 'closed');
    setOpen(next);
  }] as const;
}

let refocusSwitch = false;
const MODES = [{ value: 'view', label: 'View' }, { value: 'edit', label: 'Edit' }];

/** View/Edit switch in the Design header; rendered only where Edit is allowed (1024px and up). */
export function ModeSwitch({ value, onChange }: { value: DesignMode; onChange: (mode: DesignMode) => void }) {
  // Switching remounts the header (View and Edit lay out differently); keep focus on the switch.
  useEffect(() => {
    if (!refocusSwitch) return;
    refocusSwitch = false;
    document.querySelector<HTMLInputElement>('input[name="design-mode"]:checked')?.focus();
  }, []);
  return <ChoiceGroup name="design-mode" label="Mode" value={value} options={MODES}
    onChange={(next) => {
      refocusSwitch = true;
      onChange(next === 'edit' ? 'edit' : 'view');
    }} />;
}

/** Zoom out, current zoom (click for 100%), zoom in and fit; shared by View and Edit. */
export function ZoomControls({ canvas, zoom }: { canvas: RefObject<CanvasHandle | null>; zoom: number }) {
  return (
    <div className="design-header-group" role="group" aria-label="Zoom">
      <Button size="sm" variant="secondary" onClick={() => canvas.current?.zoomBy(1 / 1.25)}>
        −<span className="sr-only">Zoom out</span>
      </Button>
      <button type="button" className="design-zoom-value" onClick={() => canvas.current?.zoomTo100()} title="Zoom to 100% (Shift+0)">
        {Math.round(zoom * 100)}%
      </button>
      <Button size="sm" variant="secondary" onClick={() => canvas.current?.zoomBy(1.25)}>
        +<span className="sr-only">Zoom in</span>
      </Button>
      <Button size="sm" variant="secondary" onClick={() => canvas.current?.fit()} title="Zoom to fit (Shift+1)">
        Fit
      </Button>
    </div>
  );
}

/** View's View/Edit switch (Design viewer board): two buttons in a group, the current one pressed. */
export function ViewModeSwitch({ onEdit }: { onEdit: () => void }) {
  // Coming back from Edit remounts this header; keep focus on the switch.
  useEffect(() => {
    if (!refocusSwitch) return;
    refocusSwitch = false;
    document.querySelector<HTMLButtonElement>('.design-view-mode [aria-pressed="true"]')?.focus();
  }, []);
  return (
    <div className="design-view-mode" role="group" aria-label="Mode">
      <Button size="sm" variant="quiet" aria-pressed="true">View</Button>
      <Button size="sm" variant="quiet" aria-pressed="false" onClick={() => {
        refocusSwitch = true;
        onEdit();
      }}>Edit</Button>
    </div>
  );
}

/**
 * View layout (Design viewer board): the pages rail sits on the navy frame; the work-area card holds
 * the header, change banner, board label row, canvas and the Ask AI tray card. Below 1024px the rail
 * is a drawer and the tray a bottom sheet inside the work area.
 */
export function DesignViewer({ header, banner, rail, canvas, tray, trayOpen, onTrayOpen, label, labelActions, zoom, canvasRef }: {
  header: ReactNode; banner?: ReactNode; rail: ReactNode; canvas: ReactNode; tray: ReactNode;
  trayOpen: boolean; onTrayOpen: (open: boolean) => void;
  /** Board (or page) the canvas shows, named on the label row above it. */
  label: string; zoom: number; canvasRef: RefObject<CanvasHandle | null>;
  /** Sign-off and Present, on the label row before the zoom. */
  labelActions?: ReactNode;
}) {
  const small = useMediaQuery(SHELL_MOBILE_QUERY);
  const drawer = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  // Picking a page or board, or clicking the backdrop, closes the drawer; focus returns to the Pages button.
  const closeOnPick = (e: MouseEvent<HTMLDialogElement>) => {
    const target = e.target as HTMLElement;
    // Page rows in the browser are `.design-page-main` without aria-expanded (folders toggle instead).
    if (target === e.currentTarget || target.closest('[data-rail-pick], .design-page-main:not([aria-expanded])')) drawer.current?.close();
  };
  return (
    <div className={`design-viewer${trayOpen && tray ? '' : ' is-tray-closed'}`}>
      {small ? (
        <dialog ref={drawer} className="design-viewer-drawer" aria-label="Pages" onClick={closeOnPick}
          onClose={() => opener.current?.focus()}>
          <button type="button" className="icon-btn icon-btn-quiet design-viewer-drawer-close" aria-label="Close pages"
            onClick={() => drawer.current?.close()}>
            <CloseIcon className="icon-btn-glyph" />
          </button>
          {rail}
        </dialog>
      ) : (
        <nav className="design-viewer-rail" aria-label="Pages">{rail}</nav>
      )}
      <div className="design-viewer-work">
        <div className="design-viewer-main">
          <div className="design-viewer-top">
            {header}
            {small && (
              <button ref={opener} type="button" className="icon-btn" aria-label="Pages" onClick={() => drawer.current?.showModal()}>
                <MenuIcon className="icon-btn-glyph" />
              </button>
            )}
          </div>
          {banner}
          <div className="group-label design-viewer-label">
            <span>{label}</span>
            {labelActions && <span className="design-viewer-label-actions">{labelActions}</span>}
            <span className="group-label-count">
              <button type="button" className="design-zoom-value" onClick={() => canvasRef.current?.zoomTo100()}
                title="Zoom to 100% (Shift+0)">
                {Math.round(zoom * 100)}%
              </button>
            </span>
          </div>
          <main className="design-viewer-canvas">{canvas}</main>
        </div>
        {/* The tray stays mounted so it can slide out; closed it is inert and hidden by CSS. */}
        {tray && <aside className="design-viewer-tray" data-state={trayOpen ? 'open' : 'closed'} inert={!trayOpen}>{tray}</aside>}
        {tray && !trayOpen && (
          <Button size="sm" variant="secondary" className="design-viewer-tray-open" onClick={() => onTrayOpen(true)}>Ask AI</Button>
        )}
      </div>
    </div>
  );
}
