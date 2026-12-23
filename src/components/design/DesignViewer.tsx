import { useEffect, useRef, useState, type MouseEvent, type ReactNode, type RefObject } from 'react';
import { Button, IconButton, Segmented } from 'arc-frontend/react';
import type { CanvasHandle } from './Canvas';
import type { DesignMode } from './useDesignLocation';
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
    document.querySelector<HTMLInputElement>('[data-mode-switch] input:checked')?.focus();
  }, []);
  return <Segmented data-mode-switch label="Mode" value={value} options={MODES}
    onSelect={(next) => {
      refocusSwitch = true;
      onChange(next === 'edit' ? 'edit' : 'view');
    }} />;
}

/** Zoom out, current zoom (click for 100%), zoom in and fit; shared by View and Edit. */
export function ZoomControls({ canvas, zoom }: { canvas: RefObject<CanvasHandle | null>; zoom: number }) {
  return (
    <div className="design-header-group" role="group" aria-label="Zoom">
      <IconButton variant="quiet" icon="minus" label="Zoom out" onClick={() => canvas.current?.zoomBy(1 / 1.25)} />
      <ZoomValue canvas={canvas} zoom={zoom} />
      <IconButton variant="quiet" icon="plus" label="Zoom in" onClick={() => canvas.current?.zoomBy(1.25)} />
      <ZoomToFit canvas={canvas} />
    </div>
  );
}

function ZoomValue({ canvas, zoom }: { canvas: RefObject<CanvasHandle | null>; zoom: number }) {
  return (
    <Button variant="quiet" className="design-zoom-value" title="Zoom to 100% (Shift+0)" onClick={() => canvas.current?.zoomTo100()}>
      {Math.round(zoom * 100)}%
    </Button>
  );
}

function ZoomToFit({ canvas }: { canvas: RefObject<CanvasHandle | null> }) {
  return <IconButton variant="quiet" icon="fit" label="Zoom to fit" title="Zoom to fit (Shift+1)" onClick={() => canvas.current?.fit()} />;
}

/**
 * View layout (Design viewer board): the pages rail sits on the navy frame; the work-area card holds
 * the header, change banner, the framed stage (toolbar over canvas) and the Ask AI tray card. Below 1024px the rail
 * is a drawer and the tray a bottom sheet inside the work area.
 */
export function DesignViewer({ header, banner, rail, canvas, tray, trayOpen, onTrayOpen, label, labelActions, zoom, canvasRef }: {
  header: ReactNode; banner?: ReactNode; rail: ReactNode; canvas: ReactNode; tray: ReactNode;
  trayOpen: boolean; onTrayOpen: (open: boolean) => void;
  /** Board (or page) the canvas shows, named on the label row above it. */
  label: string; zoom: number; canvasRef: RefObject<CanvasHandle | null>;
  /** Sign-off, Preview and Present, on the right of the canvas toolbar. */
  labelActions?: ReactNode;
}) {
  const small = useMediaQuery(SHELL_MOBILE_QUERY);
  const drawer = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  // Picking a page or board, or clicking the backdrop, closes the drawer; focus returns to the Pages button.
  const closeOnPick = (e: MouseEvent<HTMLDialogElement>) => {
    const target = e.target as HTMLElement;
    // Page rows have no aria-expanded; folder rows do, and only fold.
    if (target === e.currentTarget || target.closest('[data-rail-pick], [data-page-key]:not([aria-expanded])')) drawer.current?.close();
  };
  return (
    <div className={`design-viewer${trayOpen && tray ? '' : ' is-tray-closed'}`}>
      {small ? (
        // arc-frontend-allow: a full-height navy drawer on the start edge, which Dialog has no variant for.
        <dialog ref={drawer} className="arc-frame design-viewer-drawer" aria-label="Pages" onClick={closeOnPick}
          onClose={() => opener.current?.focus()}>
          <IconButton variant="quiet" icon="close" label="Close pages" className="design-viewer-drawer-close"
            onClick={() => drawer.current?.close()} />
          {rail}
        </dialog>
      ) : (
        <nav className="design-viewer-rail" aria-label="Pages">{rail}</nav>
      )}
      <div className="arc-work-area design-viewer-work">
        <div className="design-viewer-main">
          <div className="design-viewer-top">
            {header}
            {small && (
              <IconButton ref={opener} icon="menu" label="Pages" onClick={() => drawer.current?.showModal()} />
            )}
          </div>
          {banner}
          {/* Framed stage (Design viewer board): the toolbar docks on top of the canvas it controls. */}
          <div className="design-viewer-stage">
            <div className="design-viewer-label" role="toolbar" aria-label="Board">
              <span className="design-viewer-name">{label}</span>
              <span className="design-viewer-divider" aria-hidden />
              <span className="design-viewer-zoom" role="group" aria-label="Zoom">
                <ZoomValue canvas={canvasRef} zoom={zoom} />
                <ZoomToFit canvas={canvasRef} />
              </span>
              {labelActions && <span className="design-viewer-label-actions">{labelActions}</span>}
            </div>
            <main className="design-viewer-canvas">{canvas}</main>
          </div>
        </div>
        {/* The tray stays mounted so it can slide out; closed it is inert and hidden by CSS. */}
        {tray && <aside className="design-viewer-tray" data-state={trayOpen ? 'open' : 'closed'} inert={!trayOpen}>{tray}</aside>}
        {tray && !trayOpen && (
          <Button className="design-viewer-tray-open" onClick={() => onTrayOpen(true)}>Ask AI</Button>
        )}
      </div>
    </div>
  );
}
