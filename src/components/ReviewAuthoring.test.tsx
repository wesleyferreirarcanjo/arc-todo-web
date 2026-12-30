import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { usePlanDraft } from './BoardVerification';
import type { Project } from '../types/project';

vi.mock('../lib/api/client', () => ({ apiRequest: vi.fn(async () => ({
  mode: 'assisted', available: true, stopped: false, epoch: 1, affectedRunCount: 0,
})) }));

const legacy = '## O que verificar\n- Priority [proof](https://demo.test/proof)\n- Discovery';
const project = { id: 'demo', organizationId: 'sandbox', acronym: 'demo' } as Project;
function Fixture() {
  const plan = usePlanDraft(project, legacy);
  return <>{plan.fields}<output data-testid="payload">{JSON.stringify(plan.input)}</output></>;
}
afterEach(() => { cleanup(); vi.unstubAllEnvs(); });

it('keeps legacy evidence and unverified coverage when declining a human decision', async () => {
  vi.stubEnv('VITE_VERIFICATION_REHEARSAL', '1');
  render(<Fixture />);
  fireEvent.click(await screen.findByRole('button', { name: 'Review options' }));
  const fill = (label: string, value: string) =>
    fireEvent.change(screen.getByLabelText(label, { exact: false }), { target: { value } });
  fill('Expected outcome', 'Next page');
  fill('What must never happen', 'Duplicate records');
  fill('Manual fallback', 'Read the next page');
  fireEvent.click(screen.getByLabelText('No human review required'));
  const body = JSON.parse(screen.getByTestId('payload').textContent!);
  expect(body.testDescription).toBe(legacy);
  expect(body.qaChecklistState).toBeUndefined();
  expect(body.verificationOutcomes[0].reviewIntent).toEqual({ mode: 'none' });
  expect(screen.getByText(/Automated coverage unverified/)).toBeInTheDocument();
});

it('opens from the keyboard and previews only the question for each Inbox decision', async () => {
  vi.stubEnv('VITE_VERIFICATION_REHEARSAL', '1');
  const user = userEvent.setup();
  render(<Fixture />);
  const button = await screen.findByRole('button', { name: 'Review options' });
  button.focus();
  await user.keyboard('{Enter}');
  expect(button).toHaveAttribute('aria-expanded', 'true');
  expect(button).toHaveFocus();
  const questions = ['Which message looks most urgent?', 'Where would you look for automated replies?'];
  for (const [index, question] of questions.entries()) {
    if (index) await user.click(screen.getByText('Add outcome'));
    const fill = (label: string, value: string) =>
      fireEvent.change(screen.getAllByLabelText(label, { exact: false })[index], { target: { value } });
    fill('Expected outcome', 'Private answer');
    fill('What must never happen', 'Hidden controls');
    fill('Manual fallback', 'Inspect the Inbox');
    await user.click(screen.getAllByLabelText('Ask a question')[index]);
    fill('Review question', 'First? Second?');
    expect(JSON.parse(screen.getByTestId('payload').textContent!)).toEqual({});
    fill('Review question', question);
    if (index) {
      await user.click(screen.getAllByText('Observe')[index]);
      await user.click(screen.getAllByText('Find without hints')[index]);
    }
    expect(screen.getByText(question, { selector: 'p' })).toBeInTheDocument();
  }
  expect(screen.queryByText('Private answer')).toBeNull();
  const body = JSON.parse(screen.getByTestId('payload').textContent!);
  expect(body.verificationOutcomes.map((row: { reviewIntent: unknown }) => row.reviewIntent)).toEqual([
    { mode: 'observe', prompt: questions[0] }, { mode: 'interact', prompt: questions[1] },
  ]);
});

it('keeps review drafting out of ordinary Assisted projects', () => {
  vi.stubEnv('VITE_VERIFICATION_REHEARSAL', '');
  render(<Fixture />);
  expect(screen.queryByText('Review options')).toBeNull();
});
