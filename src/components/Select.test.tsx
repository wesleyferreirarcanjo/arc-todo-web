import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { Select } from './Select';

afterEach(cleanup);

it('closes after a choice when a label wraps it', () => {
  const onChange = vi.fn();
  render(
    <label>
      Status
      <Select
        value="todo"
        onChange={onChange}
        aria-label="Status"
        options={[
          { value: 'todo', label: 'To do' },
          { value: 'done', label: 'Done' },
        ]}
      />
    </label>,
  );
  const trigger = screen.getByRole('combobox', { name: 'Status' });
  fireEvent.click(trigger);
  expect(trigger).toHaveAttribute('aria-expanded', 'true');
  fireEvent.click(screen.getByRole('option', { name: 'Done' }));
  expect(onChange).toHaveBeenCalledExactlyOnceWith('done');
  expect(trigger).toHaveAttribute('aria-expanded', 'false');
});
