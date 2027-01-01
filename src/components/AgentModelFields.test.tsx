import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  fetchAgentModels,
  saveAgentModels,
  type AgentModelSettings,
  type AgentModelsPatch,
} from '../lib/api/agentModels';
import { AgentModelFields } from './AgentModelFields';

vi.mock('../lib/api/agentModels', async (actual) => ({
  ...(await actual<typeof import('../lib/api/agentModels')>()),
  fetchAgentModels: vi.fn(),
  saveAgentModels: vi.fn(),
}));

const defaults: AgentModelSettings['effective'] = {
  claude_code: { model: 'sonnet', effort: 'medium' },
  codex: { model: 'gpt-6.3-astra', effort: 'medium' },
};
const answer = (own: AgentModelsPatch): AgentModelSettings => ({
  own,
  effective: { claude_code: own.claude_code ?? defaults.claude_code, codex: own.codex ?? defaults.codex },
});
const claude = () => screen.getByRole('region', { name: 'Claude' });
const model = () => within(claude()).getByRole('combobox', { name: /^Model/ });
const pick = async (control: HTMLElement, option: string) => {
  await userEvent.click(control);
  const list = document.getElementById(control.getAttribute('aria-controls')!)!;
  await userEvent.click(within(list).getByRole('option', { name: option, hidden: true }));
};

beforeEach(() => {
  vi.mocked(fetchAgentModels).mockResolvedValue(answer({}));
  vi.mocked(saveAgentModels).mockImplementation(async (patch) => answer(patch));
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('AgentModelFields', () => {
  it('shows the defaults, saves a choice at once and goes back to the default', async () => {
    render(<AgentModelFields />);
    expect(await screen.findByRole('region', { name: 'Claude' })).toHaveTextContent('Default');
    expect(model()).toHaveTextContent('Sonnet 5.6');
    expect(screen.getByRole('region', { name: 'Codex' })).toHaveTextContent('6.3 Astra');
    expect(screen.queryByRole('button', { name: 'Use the default' })).not.toBeInTheDocument();

    await pick(model(), 'Opus 5.6');
    expect(saveAgentModels).toHaveBeenLastCalledWith({ claude_code: { model: 'opus', effort: 'medium' } }, undefined);
    expect(await within(claude()).findByText('Saved')).toBeInTheDocument();
    expect(claude()).toHaveTextContent('Your choice');

    await userEvent.click(within(claude()).getByRole('button', { name: 'Use the default' }));
    expect(saveAgentModels).toHaveBeenLastCalledWith({ claude_code: null }, undefined);
    expect(await within(claude()).findByText('Default')).toBeInTheDocument();
    expect(model()).toHaveTextContent('Sonnet 5.6');
    expect(model()).toHaveFocus();
  });

  it('edits a project, starting at Same as everywhere', async () => {
    render(<AgentModelFields project={{ organizationId: 'o1', projectId: 'p1' }} heading="h3" />);
    expect(await screen.findByRole('region', { name: 'Claude' })).toHaveTextContent('Same as everywhere');
    await pick(within(claude()).getByRole('combobox', { name: /^Effort/ }), 'Extra high');
    expect(saveAgentModels).toHaveBeenCalledWith(
      { claude_code: { model: 'sonnet', effort: 'xhigh' } },
      { organizationId: 'o1', projectId: 'p1' },
    );
    expect(await within(claude()).findByText('Only in this project')).toBeInTheDocument();
    expect(within(claude()).getByRole('button', { name: 'Same as everywhere' })).toBeInTheDocument();
  });

  it('puts the previous value back and says so when a save fails', async () => {
    vi.spyOn(console, 'error').mockImplementationOnce(() => undefined);
    vi.mocked(saveAgentModels).mockRejectedValue(new Error('The server is busy.'));
    render(<AgentModelFields />);
    await screen.findByRole('region', { name: 'Claude' });
    await pick(model(), 'Haiku 5.5');
    expect(await screen.findByText('The server is busy.')).toBeInTheDocument();
    expect(model()).toHaveTextContent('Sonnet 5.6');
    expect(claude()).toHaveTextContent('Default');
  });

  it('takes a typed name only when it is a valid one', async () => {
    render(<AgentModelFields />);
    await screen.findByRole('region', { name: 'Claude' });
    await pick(model(), 'Another name');
    const name = within(claude()).getByLabelText('Model name');
    await userEvent.type(name, 'no spaces{Enter}');
    expect(screen.getByText('Use letters, numbers, dots, dashes or underscores.')).toBeInTheDocument();
    expect(saveAgentModels).not.toHaveBeenCalled();
    await userEvent.clear(name);
    await userEvent.type(name, 'claude-next_1.0{Enter}');
    expect(saveAgentModels).toHaveBeenCalledWith(
      { claude_code: { model: 'claude-next_1.0', effort: 'medium' } },
      undefined,
    );
    expect(await within(claude()).findByText('Saved')).toBeInTheDocument();
    expect(model()).toHaveTextContent('claude-next_1.0');
  });

  it('offers to load again after a failed load', async () => {
    vi.spyOn(console, 'error').mockImplementationOnce(() => undefined);
    vi.mocked(fetchAgentModels).mockRejectedValueOnce(new Error('No connection.'));
    render(<AgentModelFields />);
    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('region', { name: 'Codex' })).toBeInTheDocument();
  });
});
