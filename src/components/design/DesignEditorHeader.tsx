import type { ComponentProps } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../Button';
import { RedoIcon, UndoIcon } from '../icons';
import { ModeSwitch, ViewModeSwitch, ZoomControls } from './DesignViewer';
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
  /** View only: names the open page and board under the title. */
  location?: { page: string; board: string | null };
}

/**
 * View header (Design viewer board), inside the work area: design title over a "page / board" line,
 * then View/Edit, agent status, Preview and Fit in one row. Sign-off and Present sit on the board label
 * row (`ViewLabelActions`), so the header stays one row tall like the board.
 */
function ViewHeader(props: DesignEditorHeaderProps & { location: { page: string; board: string | null } }) {
  const { readOnly, location } = props;
  return (
    <header className="design-view-head">
      <div className="page-header">
        <h1>{props.title}</h1>
        <p className="page-subtitle">
          <span className="design-view-crumb-page">{location.page}{location.board && ' / '}</span>
          {location.board}
        </p>
      </div>
      <div className="design-view-actions">
        <div className="design-view-row">
          {!readOnly && <ViewModeSwitch onEdit={() => props.onMode('edit')} />}
          <AgentStatus review={props.review} />
          <Button size="sm" variant="secondary" disabled={!props.canPreview} onClick={props.onPreview}>Preview</Button>
          <Button size="sm" variant="quiet" className="design-view-fit" onClick={() => props.canvas.current?.fit()}
            title="Zoom to fit (Shift+1)">Fit</Button>
        </div>
      </div>
    </header>
  );
}

/** View's sign-off and Present, shown on the board label row next to the zoom. */
export function ViewLabelActions({ currentPage, onSignOff, onPresent, compact }: {
  currentPage: DesignEditorHeaderProps['currentPage']; onSignOff: DesignEditorHeaderProps['onSignOff'];
  onPresent: () => void; compact: boolean;
}) {
  return (
    <>
      {currentPage && <ReviewStatus page={currentPage} onChange={onSignOff} compact={compact} />}
      <Button size="sm" variant="quiet" onClick={onPresent}>Present</Button>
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
