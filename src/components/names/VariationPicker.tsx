import { Button } from 'arc-frontend/react';
import { Modal } from '../Modal';

export function VariationPicker(props: {
  open: boolean;
  sourceName: string;
  variations: string[];
  busy: boolean;
  onPick: (name: string) => void;
  onClose: () => void;
}) {
  return (
    <Modal
      open={props.open}
      onClose={props.busy ? () => undefined : props.onClose}
      title={`More like ${props.sourceName}`}
    >
      {props.variations.length === 0 ? (
        <p>No nearby variations for this name.</p>
      ) : (
        <ul className="names-variation-list">
          {props.variations.map((name) => (
            <li key={name}>
              <Button
                disabled={props.busy}
                onClick={() => props.onPick(name)}
              >
                {name}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
