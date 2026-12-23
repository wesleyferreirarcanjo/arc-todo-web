import { useState } from 'react';
import { Button, IconButton } from 'arc-frontend/react';
import { useSmartCopyBasket } from '../context/SmartCopyBasketContext';

export function SmartCopyBasketTray() {
  const { items, removeTask, clear, copyBatch } = useSmartCopyBasket();
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'failed'>('idle');

  if (items.length === 0) {
    return null;
  }

  async function handleCopy() {
    try {
      await copyBatch();
      setCopyStatus('copied');
      window.setTimeout(() => setCopyStatus('idle'), 2000);
    } catch {
      setCopyStatus('failed');
      window.setTimeout(() => setCopyStatus('idle'), 2500);
    }
  }

  const copyLabel =
    copyStatus === 'copied'
      ? 'Copied'
      : copyStatus === 'failed'
        ? 'Copy failed'
        : 'Copy Smart Copy batch';

  return (
    <div className="smart-copy-basket-tray" role="region" aria-label="Smart Copy batch">
      <div className="smart-copy-basket-tray-main">
        <div className="smart-copy-basket-tray-header">
          <strong>Smart Copy batch ({items.length})</strong>
        </div>
        <ul className="smart-copy-basket-tray-list">
          {items.map((item) => (
            <li key={item.task.id} className="smart-copy-basket-tray-chip">
              <span title={item.task.title}>{item.task.displayId}</span>
              <IconButton
                icon="close"
                size="xs"
                variant="quiet"
                label={`Remove ${item.task.displayId} from Smart Copy batch`}
                onClick={() => removeTask(item.task.id)}
              />
            </li>
          ))}
        </ul>
      </div>
      <div className="smart-copy-basket-tray-actions">
        <Button
          variant="primary"
          size="sm"
          onClick={() => void handleCopy()}
        >
          {copyLabel}
        </Button>
        <Button size="sm" onClick={clear}>
          Clear
        </Button>
      </div>
    </div>
  );
}
