import { useRef, type ComponentType } from 'react';
import type { ArcIconProps } from '../icons';
import {
  ToolBoardIcon,
  ToolEllipseIcon,
  ToolGroupIcon,
  ToolImageIcon,
  ToolRectIcon,
  ToolSelectIcon,
  ToolTextIcon,
} from '../icons';
import type { DesignTool } from './Canvas';

const IMAGE_ACCEPT = 'image/png,image/jpeg,image/webp,image/gif';

const TOOLS: { tool: DesignTool; label: string; key: string; Icon: ComponentType<ArcIconProps> }[] = [
  { tool: 'select', label: 'Select', key: 'V', Icon: ToolSelectIcon },
  { tool: 'board', label: 'Board', key: 'B', Icon: ToolBoardIcon },
  { tool: 'rect', label: 'Rectangle', key: 'R', Icon: ToolRectIcon },
  { tool: 'ellipse', label: 'Ellipse', key: 'E', Icon: ToolEllipseIcon },
  { tool: 'text', label: 'Text', key: 'T', Icon: ToolTextIcon },
];

interface ToolbarProps {
  tool: DesignTool;
  onToolChange: (tool: DesignTool) => void;
  onImageFile: (file: File) => void;
  onGroup: () => void;
  canGroup: boolean;
  message: string | null;
  /** Lets the K shortcut open the same picker. */
  pickerRef: React.MutableRefObject<(() => void) | null>;
}

export function Toolbar({ tool, onToolChange, onImageFile, onGroup, canGroup, message, pickerRef }: ToolbarProps) {
  const input = useRef<HTMLInputElement>(null);
  pickerRef.current = () => input.current?.click();

  return (
    <div className="design-toolbar" role="toolbar" aria-label="Tools">
      {TOOLS.map(({ tool: t, label, key, Icon }) => (
        <button
          key={t}
          type="button"
          className={`design-tool${tool === t ? ' is-active' : ''}`}
          aria-pressed={tool === t}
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
        disabled={!canGroup}
        aria-keyshortcuts="Control+G"
        title="Group (Ctrl+G)"
        onClick={onGroup}
      >
        <ToolGroupIcon className="arc-icon" />
        <span className="sr-only">Group</span>
      </button>
      <p className="design-toolbar-message" role="status" aria-live="polite">
        {message}
      </p>
    </div>
  );
}
