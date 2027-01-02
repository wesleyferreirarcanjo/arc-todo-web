import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../../lib/api/ideas';
import { copyTextToClipboard } from '../../lib/taskCopy';
import * as start from '../../lib/goals/start';
import { TalkWindow } from './TalkWindow';

vi.mock('../../lib/api/ideas', () => ({ fetchTalkText: vi.fn() }));
vi.mock('../../lib/goals/start', async (actual) => ({
  ...(await actual<typeof start>()),
  copyStartText: vi.fn(),
}));
vi.mock('../../hooks/useProjectStates', () => {
  const rows = [
    { projectId: 'p1', organizationId: 'o1', name: 'Arc Todo' },
    { projectId: 'p2', organizationId: 'o2', name: 'Post Infinito' },
  ];
  return { useProjectStates: () => rows, loadProjectStates: () => Promise.resolve(rows) };
});

const fetchTalkText = vi.mocked(api.fetchTalkText);
const copy = vi.mocked(start.copyStartText);
const close = vi.fn();
const press = () => userEvent.click(screen.getByRole('button', { name: 'Copy the text' }));
const theme = () => screen.getByRole('textbox', { name: 'What is it about?' });

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  fetchTalkText.mockResolvedValue({ text: 'the text' });
  copy.mockResolvedValue(true);
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.resetAllMocks();
  vi.restoreAllMocks();
});

describe('TalkWindow', () => {
  for (const [label, tool, paste] of [
    ['Claude Code', 'claude_code', 'Claude Code'],
    ['Codex', 'codex', 'Codex'],
    ['Other AI', 'other', 'your AI'],
  ]) {
    it(`copies the text for ${label}, with and without a theme`, async () => {
      render(<TalkWindow open onClose={close} />);
      await userEvent.click(screen.getByRole('radio', { name: label }));
      await press();
      expect(fetchTalkText).toHaveBeenLastCalledWith({ orgId: 'o1', projectId: 'p1' }, { tool });
      expect(copy).toHaveBeenLastCalledWith('the text');
      expect(await screen.findByText(`Copied. Paste it into ${paste}.`)).toBeVisible();
      await userEvent.type(theme(), ' Voice notes ');
      expect(screen.queryByText(/^Copied/)).toBeNull();
      await press();
      expect(fetchTalkText).toHaveBeenLastCalledWith({ orgId: 'o1', projectId: 'p1' }, { tool, theme: 'Voice notes' });
    });
  }

  it('preselects the project of the filter', async () => {
    render(<TalkWindow open onClose={close} projectId="p2" />);
    expect(screen.getByRole('combobox', { name: 'Project' })).toHaveTextContent('Post Infinito');
    expect(theme()).toHaveFocus();
    await press();
    expect(fetchTalkText).toHaveBeenCalledWith({ orgId: 'o2', projectId: 'p2' }, { tool: 'claude_code' });
  });

  it('sends one request for a double press', async () => {
    let answer: (value: { text: string }) => void = () => undefined;
    fetchTalkText.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    render(<TalkWindow open onClose={close} />);
    await userEvent.dblClick(screen.getByRole('button', { name: 'Copy the text' }));
    await userEvent.type(theme(), '{Control>}a{/Control}');
    await press();
    expect(fetchTalkText).toHaveBeenCalledTimes(1);
    answer({ text: 'the text' });
    await waitFor(() => expect(copy).toHaveBeenCalledTimes(1));
  });

  it('keeps what was typed when the API fails', async () => {
    fetchTalkText.mockRejectedValueOnce(new TypeError('offline'));
    render(<TalkWindow open onClose={close} />);
    await userEvent.type(theme(), 'Voice notes');
    await press();
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't reach Arc Todo right now.");
    expect(theme()).toHaveValue('Voice notes');
    expect(copy).not.toHaveBeenCalled();
    await press();
    expect(await screen.findByText('Copied. Paste it into Claude Code.')).toBeVisible();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows the text to copy by hand when the browser refuses', async () => {
    copy.mockResolvedValue(false);
    render(<TalkWindow open onClose={close} />);
    await press();
    const text = await screen.findByRole('textbox', { name: 'Text to start' });
    expect(text).toHaveValue('the text');
    expect(text).toHaveAttribute('readonly');
    expect(screen.queryByText(/^Copied\./)).toBeNull();
  });

  it('copies from inside the window when the browser has no clipboard access', async () => {
    let from: Element | null = null;
    document.execCommand = vi.fn(() => {
      from = document.querySelector('textarea[readonly]')?.closest('dialog') ?? null;
      return true;
    });
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
    render(<TalkWindow open onClose={close} />);
    theme().focus();
    await copyTextToClipboard('the text');
    expect(from).toBe(screen.getByRole('dialog'));
    expect(theme()).toHaveFocus();
  });

  it('asks a second AI about one idea', async () => {
    render(<TalkWindow open onClose={close} idea={{ id: 'i9', title: 'Walk', orgId: 'o2', projectId: 'p2' }} />);
    expect(screen.getByRole('dialog', { name: 'Ask a second AI' })).toHaveAccessibleDescription(
      'It looks for what is wrong with “Walk”.',
    );
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
    await press();
    expect(fetchTalkText).toHaveBeenCalledWith({ orgId: 'o2', projectId: 'p2' }, { tool: 'claude_code', idea_id: 'i9' });
  });

  it('starts empty when it opens again', async () => {
    const view = render(<TalkWindow open onClose={close} />);
    await userEvent.type(theme(), 'Voice notes');
    await press();
    view.rerender(<TalkWindow open={false} onClose={close} />);
    view.rerender(<TalkWindow open onClose={close} />);
    expect(theme()).toHaveValue('');
    expect(screen.queryByText(/^Copied/)).toBeNull();
  });
});
