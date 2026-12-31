import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { ProjectQaInfoForm } from './ProjectQaInfoForm';
import { QA_INVALID_URL_MESSAGE } from '../lib/qaInfo/validate';

const fetchProjectQaInfo = vi.fn();
const updateProjectQaInfo = vi.fn();
const saveTestLogin = vi.fn();
const deleteTestLogin = vi.fn();
const readTestLogin = vi.fn();

vi.mock('../lib/api/qaInfo', () => ({
  fetchProjectQaInfo: (...args: unknown[]) => fetchProjectQaInfo(...args),
  updateProjectQaInfo: (...args: unknown[]) => updateProjectQaInfo(...args),
  saveTestLogin: (...args: unknown[]) => saveTestLogin(...args),
  deleteTestLogin: (...args: unknown[]) => deleteTestLogin(...args),
  readTestLogin: (...args: unknown[]) => readTestLogin(...args),
}));

const emptyProfile = {
  id: null,
  projectId: 'proj-1',
  environments: [],
  users: [],
  notes: null,
  updatedById: null,
  createdAt: null,
  updatedAt: null,
};

describe('ProjectQaInfoForm', () => {
  beforeEach(() => {
    fetchProjectQaInfo.mockReset();
    updateProjectQaInfo.mockReset();
    saveTestLogin.mockReset();
    deleteTestLogin.mockReset();
    readTestLogin.mockReset();
    readTestLogin.mockResolvedValue({ username: 'ana', password: 's3cret', url: 'https://example.com' });
    fetchProjectQaInfo.mockResolvedValue(emptyProfile);
    updateProjectQaInfo.mockResolvedValue(emptyProfile);
  });

  afterEach(() => {
    cleanup();
  });

  it('refuses a junk environment URL without saving', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <ProjectQaInfoForm organizationId="org-1" projectId="proj-1" />
      </MemoryRouter>,
    );

    await screen.findByRole('heading', { name: 'Addresses' });
    await user.click(screen.getByRole('button', { name: 'Add address' }));
    await user.type(screen.getByLabelText('Name'), 'URL ruim');
    await user.type(screen.getByLabelText('Address'), 'nao-e-um-site');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      QA_INVALID_URL_MESSAGE,
    );
    expect(updateProjectQaInfo).not.toHaveBeenCalled();
  });

  it(
    'saves environments, users, and notes',
    async () => {
    const user = userEvent.setup();
    updateProjectQaInfo.mockResolvedValue({
      ...emptyProfile,
      id: 'qa-1',
      environments: [
        { name: 'Ambiente de teste QA', url: 'https://example.com', notes: 'só para este teste' },
      ],
      users: [
        {
          label: 'Membro de teste',
          email: 'membro.teste@example.com',
          howToSignIn: 'botão Google',
        },
      ],
      notes: 'Menu lateral: All tasks.',
    });

    render(
      <MemoryRouter>
        <ProjectQaInfoForm organizationId="org-1" projectId="proj-1" />
      </MemoryRouter>,
    );

    await screen.findByRole('heading', { name: 'Notes' });
    await user.click(screen.getByRole('button', { name: 'Add address' }));
    const nameFields = screen.getAllByLabelText('Name');
    await user.type(nameFields[0], 'Ambiente de teste QA');
    await user.type(screen.getByLabelText('Address'), 'https://example.com');
    const envNotes = screen.getAllByLabelText('Notes');
    await user.type(envNotes[0], 'só para este teste');

    await user.click(screen.getByRole('button', { name: 'Add user' }));
    await user.type(screen.getByLabelText('Label'), 'Membro de teste');
    await user.type(screen.getByLabelText('User'), 'membro.teste@example.com');
    await user.type(screen.getByLabelText('How to sign in'), 'botão Google');

    const notesBoxes = screen.getAllByLabelText('Notes');
    await user.type(notesBoxes[notesBoxes.length - 1], 'Menu lateral: All tasks.');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(updateProjectQaInfo).toHaveBeenCalledTimes(1);
    });
    expect(updateProjectQaInfo).toHaveBeenCalledWith('org-1', 'proj-1', {
      environments: [
        {
          name: 'Ambiente de teste QA',
          url: 'https://example.com',
          notes: 'só para este teste',
          kind: 'live',
          observerApp: '',
        },
      ],
      users: [
        {
          label: 'Membro de teste',
          email: 'membro.teste@example.com',
          howToSignIn: 'botão Google',
          notes: undefined,
        },
      ],
      fakes: [],
      notes: 'Menu lateral: All tasks.',
      liveErrors: false,
    });
    expect(screen.queryByLabelText('Password')).not.toBeInTheDocument();
    expect(await screen.findByText('Saved.')).toHaveAttribute('role', 'status');
    },
    15_000,
  );

  it('keeps a removed environment row until confirm completes', async () => {
    const user = userEvent.setup();
    fetchProjectQaInfo.mockResolvedValue({
      ...emptyProfile,
      environments: [
        { name: 'Staging', url: 'https://example.com', notes: null },
      ],
    });
    render(
      <MemoryRouter>
        <ProjectQaInfoForm organizationId="org-1" projectId="proj-1" />
      </MemoryRouter>,
    );

    expect(await screen.findByDisplayValue('Staging')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Remove' }));

    expect(screen.getByDisplayValue('Staging')).toBeInTheDocument();
    const dialog = await screen.findByRole('dialog', { name: 'Remove address' });
    expect(dialog).toHaveTextContent(
      'Remove this address? This cannot be undone.',
    );

    await user.click(within(dialog).getByRole('button', { name: 'Remove' }));

    await waitFor(() => {
      expect(screen.queryByDisplayValue('Staging')).not.toBeInTheDocument();
    });
    expect(
      screen.queryByRole('dialog', { name: 'Remove address' }),
    ).not.toBeInTheDocument();
  });

  const savedProfile = {
    ...emptyProfile,
    id: 'qa-1',
    environments: [{ name: 'Staging', url: 'https://example.com', kind: 'test' }],
    users: [{ label: 'Admin', email: 'ana' }],
    fakes: [{ service: 'Payments', url: 'https://fake.example.com', covers: 'checkout' }],
    logins: [
      { id: 'login-1', environment: 'Staging', label: 'Admin', username: 'ana', hasPassword: true },
    ],
  };

  async function renderSaved() {
    fetchProjectQaInfo.mockResolvedValue(savedProfile);
    render(
      <MemoryRouter>
        <ProjectQaInfoForm organizationId="org-1" projectId="proj-1" />
      </MemoryRouter>,
    );
    return (await screen.findByLabelText('Password')) as HTMLInputElement;
  }

  it('shows dots for a saved login and reads it only once on "Show"', async () => {
    const user = userEvent.setup();
    const password = await renderSaved();

    expect(password).toHaveValue('');
    expect(password).toHaveAttribute('placeholder', '••••••••');
    expect(screen.getByText('Saved')).toBeInTheDocument();
    expect(screen.getByDisplayValue('checkout')).toBeInTheDocument();
    expect(readTestLogin).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Show password' }));
    await waitFor(() => expect(password).toHaveValue('s3cret'));
    expect(password).toHaveAttribute('type', 'text');
    await user.click(screen.getByRole('button', { name: 'Hide password' }));
    await user.click(screen.getByRole('button', { name: 'Show password' }));

    expect(readTestLogin).toHaveBeenCalledTimes(1);
    expect(readTestLogin).toHaveBeenCalledWith('org-1', 'proj-1', 'login-1');
  });

  it('hides the password on a live address and leaves the removal to the API', async () => {
    const user = userEvent.setup();
    updateProjectQaInfo.mockResolvedValue({ ...savedProfile, logins: [] });
    await renderSaved();

    await user.click(screen.getByRole('radio', { name: 'Live' }));
    expect(screen.queryByLabelText('Password')).not.toBeInTheDocument();
    expect(screen.getByText('Only test addresses keep a password')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Saved.')).toBeInTheDocument();
    expect(deleteTestLogin).not.toHaveBeenCalled();
    expect(saveTestLogin).not.toHaveBeenCalled();
  });

  it('deletes the login of a removed user on save', async () => {
    const user = userEvent.setup();
    updateProjectQaInfo.mockResolvedValue(savedProfile);
    await renderSaved();

    const removeButtons = screen.getAllByRole('button', { name: 'Remove' });
    await user.click(removeButtons[1]);
    const dialog = await screen.findByRole('dialog', { name: 'Remove user' });
    await user.click(within(dialog).getByRole('button', { name: 'Remove' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(deleteTestLogin).toHaveBeenCalledWith('org-1', 'proj-1', 'login-1'));
  });

  it('sends no password when it was left empty', async () => {
    const user = userEvent.setup();
    await renderSaved();

    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('Saved.')).toBeInTheDocument();
    expect(saveTestLogin).not.toHaveBeenCalled();
    expect(deleteTestLogin).not.toHaveBeenCalled();
  });

  it('saves a typed password after the profile and keeps it out of storage', async () => {
    const user = userEvent.setup();
    const password = await renderSaved();

    await user.type(password, 'new-pass');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() =>
      expect(saveTestLogin).toHaveBeenCalledWith('org-1', 'proj-1', {
        environment: 'Staging',
        label: 'Admin',
        username: 'ana',
        password: 'new-pass',
      }),
    );
    expect(JSON.stringify(updateProjectQaInfo.mock.calls)).not.toContain('new-pass');
    expect(JSON.stringify({ ...localStorage })).not.toContain('new-pass');
  });

  it('asks for the password again instead of losing it on a rename', async () => {
    const user = userEvent.setup();
    const password = await renderSaved();
    await user.click(screen.getByRole('button', { name: 'Show password' }));
    await waitFor(() => expect(password).toHaveValue('s3cret'));

    await user.type(screen.getByLabelText('Label'), ' two');
    expect(password).toHaveValue('');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Type the password again');
    expect(updateProjectQaInfo).not.toHaveBeenCalled();
  });

  it('keeps a login with no matching address until its user is removed', async () => {
    const user = userEvent.setup();
    const orphaned = {
      ...savedProfile,
      users: [],
      logins: [{ ...savedProfile.logins[0], environment: 'Old box' }],
    };
    fetchProjectQaInfo.mockResolvedValue(orphaned);
    updateProjectQaInfo.mockResolvedValue(orphaned);
    render(
      <MemoryRouter>
        <ProjectQaInfoForm organizationId="org-1" projectId="proj-1" />
      </MemoryRouter>,
    );
    expect(await screen.findByText(/No address is named Old box/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Password')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Saved.')).toBeInTheDocument();
    expect(deleteTestLogin).not.toHaveBeenCalled();

    await user.click(screen.getAllByRole('button', { name: 'Remove' })[1]);
    const dialog = await screen.findByRole('dialog', { name: 'Remove user' });
    await user.click(within(dialog).getByRole('button', { name: 'Remove' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(deleteTestLogin).toHaveBeenCalledWith('org-1', 'proj-1', 'login-1'));
  });

  it('says the rest was saved when the password could not be', async () => {
    const user = userEvent.setup();
    saveTestLogin.mockRejectedValue(new Error('Saved passwords are not set up on this server.'));
    const password = await renderSaved();

    await user.type(password, 'new-pass');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The rest was saved. Saved passwords are not set up on this server.',
    );
    expect(password).toHaveValue('new-pass');
  });

  it('offers only Retry after a failed load, and nothing can be saved', async () => {
    const user = userEvent.setup();
    fetchProjectQaInfo.mockRejectedValueOnce(new Error('Server is down.')).mockResolvedValue(savedProfile);
    render(
      <MemoryRouter>
        <ProjectQaInfoForm organizationId="org-1" projectId="proj-1" />
      </MemoryRouter>,
    );

    expect(await screen.findByRole('alert')).toHaveTextContent('Server is down.');
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Retry' }));

    expect(await screen.findByDisplayValue('Staging')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(updateProjectQaInfo).not.toHaveBeenCalled();
  });

  it('turns live errors into bugs with an app name for an address', async () => {
    const user = userEvent.setup();
    const address = { name: 'Live', url: 'https://shop.example.com', kind: 'live' };
    fetchProjectQaInfo.mockResolvedValue({ ...emptyProfile, environments: [address] });

    render(
      <MemoryRouter>
        <ProjectQaInfoForm organizationId="org-1" projectId="proj-1" />
      </MemoryRouter>,
    );

    const toggle = await screen.findByRole('switch', { name: /Turn live errors into bugs/ });
    expect(toggle).not.toBeChecked();
    await user.type(screen.getByLabelText('App name in Observer'), ' shop-api ');
    await user.click(toggle);
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(updateProjectQaInfo).toHaveBeenCalled());
    expect(updateProjectQaInfo.mock.calls[0][2]).toMatchObject({
      liveErrors: true,
      environments: [{ ...address, observerApp: 'shop-api' }],
    });
  });
});
