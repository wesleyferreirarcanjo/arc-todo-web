import type { ComponentProps } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../Button';
import { Monitor, Play } from '@phosphor-icons/react';
import { RedoIcon, UndoIcon } from '../icons';
import { ModeSwitch, ZoomControls } from './DesignViewer';
import { CopyId } from './PagesPanel';
import { AgentStatus } from './ReviewTray';
import { ReviewStatus } from './ReviewStatus';
import { SaveIndicator } from './SaveIndicator';

type ReviewStatusProps = ComponentProps<typeof ReviewStatus>;

export interface DesignEditorHeaderProps {
  title: string;
  designId?: string;
  ready: boolean;
  readOnly: boolean;
  edit: boolean;
  onMode: ComponentProps<typeof ModeSwitch>['onChange'];
  currentPage?: ReviewStatusProps['page'] | null;
  onSignOff: ReviewStatusProps['onChange'];
  review: ComponentProps<typeof AgentStatus>['review'];
  /** Scope for the live "AI working" badge. */
  orgId?: string;
  projectId?: string;
  canPreview: boolean;
  onPreview: () => void;
  onPresent: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  canvas: ComponentProps<typeof ZoomControls>['canvas'];
  zoom: number;
  saveStatus: ComponentProps<typeof SaveIndicator>['status'];
  /** View only: where the open page lives (folder names, root first), shown under the title. */
  location?: { page: string; path: string[] };
}

/**
 * View header (Design viewer board), inside the work area: design title over the open page's folder
 * path, then agent status and the View/Edit switch. Board actions live on the stage toolbar
 * (`ViewLabelActions`).
 */
function ViewHeader(props: DesignEditorHeaderProps & { location: { page: string; path: string[] } }) {
  const { readOnly, location } = props;
  return (
    <header className="design-view-head">
      <div className="page-header">
        <h1>{props.title}</h1>
        <p className="page-subtitle">{[...location.path, location.page].join(' / ')}</p>
      </div>
      <div className="design-view-actions">
        <AgentStatus review={props.review} orgId={props.orgId} projectId={props.projectId} />
        {!readOnly && <ModeSwitch value="view" onChange={props.onMode} />}
      </div>
    </header>
  );
}

/** Sign-off, Preview and Present, on the right of the stage toolbar. */
export function ViewLabelActions({ currentPage, onSignOff, onPresent, onPreview, canPreview, compact }: {
  currentPage: DesignEditorHeaderProps['currentPage']; onSignOff: DesignEditorHeaderProps['onSignOff'];
  onPresent: () => void; onPreview: () => void; canPreview: boolean; compact: boolean;
}) {
  return (
    <>
      {currentPage && <ReviewStatus page={currentPage} onChange={onSignOff} compact={compact} />}
      <span className="design-viewer-divider" aria-hidden />
      <span className="design-viewer-tools">
        <button type="button" className="icon-btn" aria-label="Preview" title="Preview" disabled={!canPreview} onClick={onPreview}>
          <Play aria-hidden className="icon-btn-glyph" />
        </button>
        <button type="button" className="icon-btn" aria-label="Present" title="Present" onClick={onPresent}>
          <Monitor aria-hidden className="icon-btn-glyph" />
        </button>
      </span>
    </>
  );
}

/** Design page header: title, mode switch, sign-off, agent status and canvas actions. */
export function DesignEditorHeader(props: DesignEditorHeaderProps) {
  const { edit, readOnly } = props;
  if (!edit && props.ready && props.location) return <ViewHeader {...props} location={props.location} />;
  return (
    <header className="design-editor-header">
      <div className="design-editor-title">
        <Link to="/designs" className="text-link">Back to designs</Link>
        <h1>{props.title}</h1>
      </div>
      {props.ready && (
        <div className="design-editor-actions">
          {!readOnly && <ModeSwitch value={edit ? 'edit' : 'view'} onChange={props.onMode} />}
          {props.designId && <CopyId id={props.designId} label="Copy design ID" />}
          <Button size="sm" variant="secondary" disabled={!props.canPreview} onClick={props.onPreview}>Preview</Button>
          <Button size="sm" variant="secondary" onClick={props.onPresent}>Present</Button>
          {edit && (
            <div className="design-header-group" role="group" aria-label="History">
              <Button size="sm" variant="secondary" disabled={!props.canUndo} onClick={props.onUndo} title="Undo (Ctrl+Z)">
                <UndoIcon className="arc-icon" />
                <span className="sr-only">Undo</span>
              </Button>
              <Button size="sm" variant="secondary" disabled={!props.canRedo} onClick={props.onRedo} title="Redo (Ctrl+Shift+Z)">
                <RedoIcon className="arc-icon" />
                <span className="sr-only">Redo</span>
              </Button>
            </div>
          )}
          <ZoomControls canvas={props.canvas} zoom={props.zoom} />
          {edit && <SaveIndicator status={props.saveStatus} />}
        </div>
      )}
    </header>
  );
}
