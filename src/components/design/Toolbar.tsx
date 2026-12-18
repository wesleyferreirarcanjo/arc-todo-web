import { useRef, type ComponentType } from 'react';
import type { ArcIconProps } from '../icons';
import {
  ToolBoardIcon,
  ToolEllipseIcon,
  ToolGroupIcon,
  BoolDifferenceIcon,
  BoolExcludeIcon,
  BoolIntersectionIcon,
  BoolUnionIcon,
  ToolImageIcon,
  ToolPenIcon,
  ToolRectIcon,
  ToolSelectIcon,
  ToolTextIcon,
} from '../icons';
import type { DesignBoolOp } from '../../types/design';
import type { DesignTool } from './Canvas';

const IMAGE_ACCEPT = 'image/png,image/jpeg,image/webp,image/gif';

const TOOLS: { tool: DesignTool; label: string; key: string; Icon: ComponentType<ArcIconProps> }[] = [
  { tool: 'select', label: 'Select', key: 'V', Icon: ToolSelectIcon },
  { tool: 'board', label: 'Board', key: 'B', Icon: ToolBoardIcon },
  { tool: 'rect', label: 'Rectangle', key: 'R', Icon: ToolRectIcon },
  { tool: 'ellipse', label: 'Ellipse', key: 'E', Icon: ToolEllipseIcon },
  { tool: 'text', label: 'Text', key: 'T', Icon: ToolTextIcon },
  { tool: 'pen', label: 'Pen', key: 'P', Icon: ToolPenIcon },
];

const BOOL_ACTIONS: { op: DesignBoolOp; label: string; key: string; Icon: ComponentType<ArcIconProps> }[] = [
  { op: 'union', label: 'Union', key: 'U', Icon: BoolUnionIcon },
  { op: 'difference', label: 'Difference', key: 'D', Icon: BoolDifferenceIcon },
  { op: 'intersection', label: 'Intersection', key: 'I', Icon: BoolIntersectionIcon },
  { op: 'exclude', label: 'Exclude', key: 'E', Icon: BoolExcludeIcon },
];

interface ToolbarProps {
  tool: DesignTool;
  onToolChange: (tool: DesignTool) => void;
  onImageFile: (file: File) => void;
  onGroup: () => void;
  canGroup: boolean;
  onBoolean: (op: DesignBoolOp) => void;
  /** Two or more shapes are selected. */
  canBoolean: boolean;
  commentsMode: boolean;
  historyOpen: boolean;
  onToggleComments: () => void;
  onToggleHistory: () => void;
  reviewOpen: boolean;
  onToggleReview: () => void;
  message: string | null;
  /** Lets the K shortcut open the same picker. */
  pickerRef: React.MutableRefObject<(() => void) | null>;
}

export function Toolbar({
  tool,
  onToolChange,
  onImageFile,
  onGroup,
  canGroup,
  onBoolean,
  canBoolean,
  commentsMode,
  historyOpen,
  onToggleComments,
  onToggleHistory,
  reviewOpen,
  onToggleReview,
  message,
  pickerRef,
}: ToolbarProps) {
  const input = useRef<HTMLInputElement>(null);
  pickerRef.current = () => input.current?.click();

  return (
    <div className="design-toolbar" role="toolbar" aria-label="Tools">
      {TOOLS.map(({ tool: t, label, key, Icon }) => (
        <button
          key={t}
          type="button"
          className={`design-tool${tool === t ? ' is-active' : ''}`}
          aria-pressed={tool === t && !commentsMode}
          disabled={commentsMode}
          aria-keyshortcuts={key}
          title={`${label} (${key})`}
          onClick={() => onToolChange(t)}
        >
          <Icon className="arc-icon" />
          <span className="sr-only">{label}</span>
        </button>
      ))}
      <button
        type="button"
        className="design-tool"
        aria-keyshortcuts="K"
        disabled={commentsMode}
        title="Image (K)"
        onClick={() => input.current?.click()}
      >
        <ToolImageIcon className="arc-icon" />
        <span className="sr-only">Image</span>
      </button>
      <input
        ref={input}
        type="file"
        accept={IMAGE_ACCEPT}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) onImageFile(file);
        }}
      />
      <span className="design-toolbar-sep" aria-hidden="true" />
      <button
        type="button"
        className="design-tool"
        disabled={!canGroup || commentsMode}
        aria-keyshortcuts="Control+G"
        title="Group (Ctrl+G)"
        onClick={onGroup}
      >
        <ToolGroupIcon className="arc-icon" />
        <span className="sr-only">Group</span>
      </button>
      {BOOL_ACTIONS.map(({ op, label, key, Icon }) => (
        <button
          key={op}
          type="button"
          className="design-tool"
          disabled={!canBoolean}
          aria-keyshortcuts={`Control+Alt+${key}`}
          title={`${label} (Ctrl+Alt+${key})`}
          onClick={() => onBoolean(op)}
        >
          <Icon className="arc-icon" />
          <span className="sr-only">{label}</span>
        </button>
      ))}
      <span className="design-toolbar-sep" aria-hidden="true" />
      <button
        type="button"
        className={`design-tool design-tool-text${commentsMode ? ' is-active' : ''}`}
        aria-pressed={commentsMode}
        aria-keyshortcuts="C"
        title="Comments (C)"
        onClick={onToggleComments}
      >
        Comments
      </button>
      <button
        type="button"
        className={`design-tool design-tool-text${historyOpen ? ' is-active' : ''}`}
        aria-pressed={historyOpen}
        title="History"
        onClick={onToggleHistory}
      >
        History
      </button>
      <button
        type="button"
        className={`design-tool design-tool-text${reviewOpen ? ' is-active' : ''}`}
        aria-pressed={reviewOpen}
        title="Review proposals"
        onClick={onToggleReview}
      >
        Review
      </button>
      <p className="design-toolbar-message" role="status" aria-live="polite">
        {message}
      </p>
    </div>
  );
}
