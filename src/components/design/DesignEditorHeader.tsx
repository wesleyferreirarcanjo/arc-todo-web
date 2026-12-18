import type { ComponentProps } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../Button';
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
}

/** Design page header: title, mode switch, sign-off, agent status and canvas actions. */
export function DesignEditorHeader(props: DesignEditorHeaderProps) {
  const { edit, readOnly, currentPage } = props;
  return (
    <header className="design-editor-header">
      <div className="design-editor-title">
        <Link to="/designs" className="text-link">Back to designs</Link>
        <h1>{props.title}</h1>
      </div>
      {props.ready && (
        <div className="design-editor-actions">
          {!readOnly && <ModeSwitch value={edit ? 'edit' : 'view'} onChange={props.onMode} />}
          {!edit && currentPage && <ReviewStatus page={currentPage} onChange={props.onSignOff} compact={readOnly} />}
          {!edit && <AgentStatus review={props.review} />}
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
