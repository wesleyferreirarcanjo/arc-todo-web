import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { TaskForm } from './TaskForm';
import type { Project } from '../types/project';

vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ isAdmin: false }) }));
afterEach(cleanup);

it('submits the pinned workflow and its two decision prompts from the create form', async () => {
  const submit = vi.fn(async () => {});
  render(<TaskForm projectId="lab" project={{ id: 'lab', inboxWorkflow: true } as Project} onSubmit={submit} />);
  fireEvent.change(screen.getByLabelText(/Title/), { target: { value: 'Review' } });
  fireEvent.click(screen.getByText('None', { selector: '.arc-select-value' }));
  fireEvent.click(await screen.findByText('Inbox with fictional data'));
  fireEvent.change(screen.getAllByLabelText(/Human decision/)[0], { target: { value: 'Ready?' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add task' }));
  expect(submit).toHaveBeenCalledWith(expect.objectContaining({ metadata: { reviewWorkflow: expect.objectContaining({
    workflowId: 'fictional-inbox', revision: 'postinfinito-inbox-v1',
    steps: [expect.objectContaining({ id: 'priority', humanDecision: 'Ready?' }), expect.objectContaining({ id: 'discovery' })],
  }) } }));
});
