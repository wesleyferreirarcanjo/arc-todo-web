import { Button, Checkbox, Field, Input, Notice } from 'arc-frontend/react';
import { Modal } from '../Modal';
import type { NamingReviewRow } from '../../lib/names/smartCopy';
import { GENERATE_MAX, selectedReviewNames } from '../../lib/names/smartCopy';

export function NamesPasteDialog(props: {
  open: boolean;
  text: string;
  onChange: (value: string) => void;
  onReview: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal
      open={props.open}
      onClose={props.onCancel}
      title="Paste AI response"
    >
      <p className="names-disclaimer">
        Paste JSON, a NAMES list, or a numbered list. Nothing is added until you review
        and confirm.
      </p>
      <Field
        label="AI response"
        as="textarea"
        rows={10}
        value={props.text}
        onChange={(event) => props.onChange(event.target.value)}
      />
      <div className="names-review-actions">
        <Button variant="primary" onClick={props.onReview}>
          Review names
        </Button>
        <Button onClick={props.onCancel}>
          Cancel
        </Button>
      </div>
    </Modal>
  );
}

export function CandidateReviewDialog(props: {
  open: boolean;
  rows: NamingReviewRow[];
  error?: string | null;
  busy: boolean;
  onRowChange: (id: string, patch: Partial<Pick<NamingReviewRow, 'name' | 'rationale' | 'selected'>>) => void;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const selected = selectedReviewNames(props.rows);
  const overflowSelected = props.rows.filter((row) => row.selected && row.overflow).length;
  const tooMany = selected.length > GENERATE_MAX;

  return (
    <Modal
      open={props.open}
      onClose={props.onCancel}
      title="Review suggested names"
      className="names-review-modal"
    >
      <p className="names-disclaimer">
        These are suggestions only. They are not domain, trademark, language, or search
        clearance.
      </p>
      {props.error ? (
        <Notice tone="danger" title={props.error} />
      ) : null}
      {tooMany || overflowSelected ? (
        <Notice
          tone="warning"
          title={`Select at most ${GENERATE_MAX} new names. Deselect extras before adding them.`}
        />
      ) : null}
      <div className="names-review-table-wrap">
        <table className="names-review-table">
          <thead>
            <tr>
              <th>Add</th>
              <th>Name</th>
              <th>Why it might fit</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {props.rows.map((row) => {
              const blocked = Boolean(row.invalidReason || row.duplicateOf);
              return (
                <tr key={row.id} className={row.overflow ? 'is-overflow' : undefined}>
                  <td>
                    <Checkbox
                      label={`Add ${row.name || 'this name'}`}
                      hideLabel
                      checked={row.selected}
                      disabled={blocked}
                      onChange={(event) =>
                        props.onRowChange(row.id, { selected: event.target.checked })
                      }
                    />
                  </td>
                  <td>
                    <Input
                      value={row.name}
                      aria-label={`Name for ${row.name || 'this row'}`}
                      onChange={(event) =>
                        props.onRowChange(row.id, { name: event.target.value })
                      }
                    />
                  </td>
                  <td>
                    <Input
                      value={row.rationale}
                      aria-label={`Rationale for ${row.name || 'this row'}`}
                      onChange={(event) =>
                        props.onRowChange(row.id, { rationale: event.target.value })
                      }
                    />
                  </td>
                  <td>
                    {row.duplicateOf
                      ? `Already in this session as ${row.duplicateOf}`
                      : row.invalidReason
                        ? row.invalidReason
                        : row.overflow
                          ? `Over the ${GENERATE_MAX}-name add limit`
                          : 'New'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="names-review-actions">
        <Button
          variant="primary"
          disabled={props.busy || selected.length === 0 || tooMany}
          onClick={props.onConfirm}
        >
          Add selected names
        </Button>
        <Button onClick={props.onCancel}>
          Cancel
        </Button>
      </div>
    </Modal>
  );
}
