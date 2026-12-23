import type { ComponentProps } from 'react';
import { Link } from 'react-router-dom';
import { Icon, IconButton, PageHeading } from 'arc-frontend/react';
import { ModeSwitch, ZoomControls } from './DesignViewer';
import { CopyIdButton } from './CopyId';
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
      <PageHeading size="sm" title={props.title} detail={[...location.path, location.page].join(' / ')}
        actions={<>
          <AgentStatus review={props.review} orgId={props.orgId} projectId={props.projectId} />
          {!readOnly && <ModeSwitch value="view" onChange={props.onMode} />}
        </>} />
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
        <IconButton icon="play" label="Preview" disabled={!canPreview} onClick={onPreview} />
        <IconButton icon="present" label="Present" onClick={onPresent} />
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
      <Link to="/designs" className="arc-btn" data-variant="quiet"><Icon name="arrow-left" />Back to designs</Link>
      <h1>{props.title}</h1>
      {props.ready && (
        <div className="design-editor-actions">
          {!readOnly && <ModeSwitch value={edit ? 'edit' : 'view'} onChange={props.onMode} />}
          <div className="design-header-group">
            {props.designId && <CopyIdButton id={props.designId} label="Copy design ID" />}
            <IconButton variant="quiet" icon="play" label="Preview" disabled={!props.canPreview} onClick={props.onPreview} />
            <IconButton variant="quiet" icon="present" label="Present" onClick={props.onPresent} />
          </div>
          {edit && (
            <div className="design-header-group" role="group" aria-label="History">
              <IconButton variant="quiet" icon="undo" label="Undo" title="Undo (Ctrl+Z)" disabled={!props.canUndo} onClick={props.onUndo} />
              <IconButton variant="quiet" icon="redo" label="Redo" title="Redo (Ctrl+Shift+Z)" disabled={!props.canRedo} onClick={props.onRedo} />
            </div>
          )}
          <ZoomControls canvas={props.canvas} zoom={props.zoom} />
          {edit && <SaveIndicator status={props.saveStatus} />}
        </div>
      )}
    </header>
  );
}
