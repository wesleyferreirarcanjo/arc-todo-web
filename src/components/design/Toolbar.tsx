import { useRef } from 'react';
import { Button, IconButton, Input, type IconName } from 'arc-frontend/react';
import type { DesignBoolOp } from '../../types/design';
import type { DesignTool } from './Canvas';

const IMAGE_ACCEPT = 'image/png,image/jpeg,image/webp,image/gif';

const TOOLS: { tool: DesignTool; label: string; key: string; icon: IconName }[] = [
  { tool: 'select', label: 'Select', key: 'V', icon: 'pointer' },
  { tool: 'board', label: 'Board', key: 'B', icon: 'tool-board' },
  { tool: 'rect', label: 'Rectangle', key: 'R', icon: 'tool-rect' },
  { tool: 'ellipse', label: 'Ellipse', key: 'E', icon: 'tool-ellipse' },
  { tool: 'text', label: 'Text', key: 'T', icon: 'type' },
  { tool: 'pen', label: 'Pen', key: 'P', icon: 'design' },
];

const BOOL_ACTIONS: { op: DesignBoolOp; label: string; key: string; icon: IconName }[] = [
  { op: 'union', label: 'Union', key: 'U', icon: 'bool-union' },
  { op: 'difference', label: 'Difference', key: 'D', icon: 'bool-difference' },
  { op: 'intersection', label: 'Intersection', key: 'I', icon: 'bool-intersection' },
  { op: 'exclude', label: 'Exclude', key: 'E', icon: 'bool-exclude' },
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
      {TOOLS.map(({ tool: t, label, key, icon }) => (
        <IconButton
          key={t}
          variant="quiet"
          icon={icon}
          label={label}
          title={`${label} (${key})`}
          aria-keyshortcuts={key}
          pressed={tool === t && !commentsMode}
          disabled={commentsMode}
          onClick={() => onToolChange(t)}
        />
      ))}
      <IconButton
        variant="quiet"
        icon="image"
        label="Image"
        title="Image (K)"
        aria-keyshortcuts="K"
        disabled={commentsMode}
        onClick={() => input.current?.click()}
      />
      <Input
        ref={input}
        type="file"
        accept={IMAGE_ACCEPT}
        style={{ display: 'none' }}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) onImageFile(file);
        }}
      />
      <span className="design-toolbar-sep" aria-hidden="true" />
      <IconButton
        variant="quiet"
        icon="states"
        label="Group"
        title="Group (Ctrl+G)"
        aria-keyshortcuts="Control+G"
        disabled={!canGroup || commentsMode}
        onClick={onGroup}
      />
      {BOOL_ACTIONS.map(({ op, label, key, icon }) => (
        <IconButton
          key={op}
          variant="quiet"
          icon={icon}
          label={label}
          title={`${label} (Ctrl+Alt+${key})`}
          aria-keyshortcuts={`Control+Alt+${key}`}
          disabled={!canBoolean}
          onClick={() => onBoolean(op)}
        />
      ))}
      <span className="design-toolbar-sep" aria-hidden="true" />
      <Button variant="quiet" pressed={commentsMode} aria-keyshortcuts="C" title="Comments (C)" onClick={onToggleComments}>
        Comments
      </Button>
      <Button variant="quiet" pressed={historyOpen} onClick={onToggleHistory}>
        History
      </Button>
      <Button variant="quiet" pressed={reviewOpen} title="Review proposals" onClick={onToggleReview}>
        Review
      </Button>
      <p className="design-toolbar-message" role="status" aria-live="polite">
        {message}
      </p>
    </div>
  );
}
