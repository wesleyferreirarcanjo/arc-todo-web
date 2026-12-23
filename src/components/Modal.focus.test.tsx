import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConfirmDialog } from './ConfirmDialog';
import { Modal } from './Modal';

function stubMatchMedia() {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Modal focus management (#arc-765)', () => {
  it('closes on Escape and returns focus to the trigger', async () => {
    stubMatchMedia();
    const onClose = vi.fn();
    function Host({ open }: { open: boolean }) {
      return (
        <>
          <button type="button" data-testid="trigger">
            Open
          </button>
          <Modal open={open} onClose={onClose} title="Test dialog">
            <button type="button" data-autofocus>
              Inside
            </button>
          </Modal>
        </>
      );
    }
    const { rerender } = render(<Host open={false} />);
    const trigger = screen.getByTestId('trigger');
    trigger.focus();

    rerender(<Host open={true} />);
    expect(screen.getByRole('button', { name: 'Inside' })).toHaveFocus();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledOnce();

    rerender(<Host open={false} />);
    await waitFor(() => expect(document.activeElement).toBe(trigger));
    await waitFor(() => expect(screen.queryByText('Inside')).toBeNull());
  });

  it('opens as a native modal, which keeps Tab out of the page behind', () => {
    stubMatchMedia();
    const showModal = vi.spyOn(HTMLDialogElement.prototype, 'showModal');
    render(
      <Modal open onClose={() => undefined} title="Test dialog">
        <button type="button">First</button>
      </Modal>,
    );
    expect(showModal).toHaveBeenCalledOnce();
    expect(screen.getByRole('dialog', { name: 'Test dialog' })).toBeVisible();
  });

  it('keeps clicks inside from reaching the card that opened it', () => {
    stubMatchMedia();
    const onCard = vi.fn();
    render(
      <div onClick={onCard}>
        <Modal open onClose={() => undefined} title="Test dialog">
          <button type="button">Inside</button>
        </Modal>
      </div>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Inside' }));
    expect(onCard).not.toHaveBeenCalled();
  });

  it('focuses Cancel first in a destructive ConfirmDialog', () => {
    stubMatchMedia();
    render(
      <ConfirmDialog
        open
        variant="danger"
        title="Delete diagram"
        description="Delete this diagram? This cannot be undone."
        confirmLabel="Delete"
        onConfirm={() => undefined}
        onCancel={() => undefined}
      />,
    );
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
  });
});
