import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { catalogMessage, WEB_ERROR } from '../lib/errors/messages';
import { ConnectMachinePage, machineCallbackTarget } from './ConnectMachinePage';

const authorizeMachineConnect = vi.hoisted(() => vi.fn());
const getMachineConnectStatus = vi.hoisted(() => vi.fn());

vi.mock('../lib/api/machines', () => ({
  authorizeMachineConnect,
  getMachineConnectStatus,
}));

const state = 'state-value-0123456789';
const challenge = 'a'.repeat(43);

describe('ConnectMachinePage', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    cleanup();
    authorizeMachineConnect.mockReset();
    getMachineConnectStatus.mockReset();
  });

  it('rejects a callback that carries a credential', () => {
    expect(() =>
      machineCallbackTarget(
        'arc-windows://connect/callback?code=abc&state=state-value-0123456789&machineToken=secret',
      ),
    ).toThrow(/unexpected/);
    expect(() =>
      machineCallbackTarget(
        'https://example.com/callback?code=abc&state=state-value-0123456789',
      ),
    ).toThrow(/expected link/);
  });

  it('exposes a main landmark, names the view, and focuses Connect', () => {
    render(
      <MemoryRouter
        initialEntries={[
          `/connect-machine?state=${state}&code_challenge=${challenge}`,
        ]}
      >
        <ConnectMachinePage />
      </MemoryRouter>,
    );

    expect(screen.getByRole('main')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Connect this machine' }),
    ).toBeInTheDocument();
    expect(document.title).toBe('Connect this machine · Arc Todo');
    expect(
      screen.getByRole('button', { name: 'Connect this machine' }),
    ).toHaveFocus();
  });

  it('asks before handing off only the callback', async () => {
    const user = userEvent.setup();
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, assign });
    authorizeMachineConnect.mockResolvedValue({
      callbackUrl: `arc-windows://connect/callback?code=one-time-code&state=${state}`,
      sessionId: 'sess-1',
    });
    getMachineConnectStatus.mockResolvedValue({
      status: 'pending',
      machineId: null,
      name: 'Office PC',
      online: false,
      remoteEnabled: false,
      relinked: false,
    });

    render(
      <MemoryRouter
        initialEntries={[
          `/connect-machine?state=${state}&code_challenge=${challenge}&name=Office%20PC`,
        ]}
      >
        <ConnectMachinePage />
      </MemoryRouter>,
    );

    expect(screen.getByText('Office PC').tagName).toBe('STRONG');
    expect(
      screen.getByText('Reconnects this PC if it was connected before.'),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole('button', { name: 'Connect this machine' }),
    );
    expect(authorizeMachineConnect).toHaveBeenCalledWith({
      state,
      codeChallenge: challenge,
      name: 'Office PC',
    });
    expect(assign).toHaveBeenCalledWith(
      `arc-windows://connect/callback?code=one-time-code&state=${state}`,
    );
  });

  it('forwards install_id query parameter as installId when present', async () => {
    const user = userEvent.setup();
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, assign });
    authorizeMachineConnect.mockResolvedValue({
      callbackUrl: `arc-windows://connect/callback?code=one-time-code&state=${state}`,
      sessionId: 'sess-install',
    });
    getMachineConnectStatus.mockResolvedValue({
      status: 'pending',
      machineId: null,
      name: 'Office PC',
      online: false,
      remoteEnabled: false,
      relinked: false,
    });

    const installId = '11111111-2222-4333-8444-555555555555';
    render(
      <MemoryRouter
        initialEntries={[
          `/connect-machine?state=${state}&code_challenge=${challenge}&name=Office%20PC&install_id=${installId}`,
        ]}
      >
        <ConnectMachinePage />
      </MemoryRouter>,
    );

    await user.click(
      screen.getByRole('button', { name: 'Connect this machine' }),
    );
    expect(authorizeMachineConnect).toHaveBeenCalledWith({
      state,
      codeChallenge: challenge,
      name: 'Office PC',
      installId,
    });
  });

  it('polls after handoff and confirms when the PC connects', async () => {
    vi.useFakeTimers();
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, assign });
    authorizeMachineConnect.mockResolvedValue({
      callbackUrl: `arc-windows://connect/callback?code=one-time-code&state=${state}`,
      sessionId: 'sess-42',
    });
    getMachineConnectStatus
      .mockResolvedValueOnce({
        status: 'pending',
        machineId: null,
        name: 'WESLEY',
        online: false,
        remoteEnabled: false,
        relinked: false,
      })
      .mockResolvedValueOnce({
        status: 'connected',
        machineId: 'machine-1',
        name: 'WESLEY',
        online: false,
        remoteEnabled: false,
        relinked: false,
      })
      .mockResolvedValueOnce({
        status: 'connected',
        machineId: 'machine-1',
        name: 'WESLEY',
        online: true,
        remoteEnabled: false,
        relinked: false,
      });

    render(
      <MemoryRouter
        initialEntries={[
          `/connect-machine?state=${state}&code_challenge=${challenge}&name=WESLEY`,
        ]}
      >
        <ConnectMachinePage />
      </MemoryRouter>,
    );

    expect(screen.getByText('WESLEY').tagName).toBe('STRONG');

    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: 'Connect this machine' }),
      );
      await Promise.resolve();
    });

    const waiting = screen.getByText('Waiting for WESLEY to finish connecting…');
    expect(waiting).toBeInTheDocument();
    expect(waiting.closest('[aria-live]')).toHaveAttribute(
      'aria-live',
      'polite',
    );
    expect(waiting.closest('[aria-busy]')).toHaveAttribute('aria-busy', 'true');

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
    });
    expect(getMachineConnectStatus).toHaveBeenCalledTimes(1);
    expect(getMachineConnectStatus).toHaveBeenCalledWith('sess-42');
    expect(
      screen.getByText('Waiting for WESLEY to finish connecting…'),
    ).toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
    });
    expect(screen.getByText(/is linked. Waiting for Arc Windows/)).toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
    });
    expect(screen.getByText('WESLEY is connected')).toBeInTheDocument();
    expect(screen.getByText('Remote control is off')).toBeInTheDocument();
    const devicesLink = screen.getByRole('link', { name: 'Open Devices' });
    expect(devicesLink).toHaveAttribute('href', '/devices');
  });

  it('tells the user to turn remote control on in Devices when relinked off', async () => {
    vi.useFakeTimers();
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, assign });
    authorizeMachineConnect.mockResolvedValue({
      callbackUrl: `arc-windows://connect/callback?code=one-time-code&state=${state}`,
      sessionId: 'sess-relink',
    });
    getMachineConnectStatus.mockResolvedValueOnce({
      status: 'connected',
      machineId: 'machine-1',
      name: 'WESLEY',
      online: true,
      remoteEnabled: false,
      relinked: true,
    });

    render(
      <MemoryRouter
        initialEntries={[
          `/connect-machine?state=${state}&code_challenge=${challenge}&name=WESLEY`,
        ]}
      >
        <ConnectMachinePage />
      </MemoryRouter>,
    );

    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: 'Connect this machine' }),
      );
      await Promise.resolve();
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2_000);
    });
    expect(screen.getByText('WESLEY is connected')).toBeInTheDocument();
    expect(
      screen.getByText('Remote control is off. Turn it on in Devices.'),
    ).toBeInTheDocument();
  });

  it('shows a timeout message and restores the button after 60 s', async () => {
    vi.useFakeTimers();
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, assign });
    authorizeMachineConnect.mockResolvedValue({
      callbackUrl: `arc-windows://connect/callback?code=one-time-code&state=${state}`,
      sessionId: 'sess-timeout',
    });
    getMachineConnectStatus.mockResolvedValue({
      status: 'pending',
      machineId: null,
      name: 'WESLEY',
      online: false,
      remoteEnabled: false,
      relinked: false,
    });

    render(
      <MemoryRouter
        initialEntries={[
          `/connect-machine?state=${state}&code_challenge=${challenge}&name=WESLEY`,
        ]}
      >
        <ConnectMachinePage />
      </MemoryRouter>,
    );

    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: 'Connect this machine' }),
      );
      await Promise.resolve();
    });

    expect(
      screen.getByText('Waiting for WESLEY to finish connecting…'),
    ).toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(
      'WESLEY did not finish connecting. Open the Arc Windows tray and choose Connect this machine… again.',
    );
    expect(
      screen.getByRole('button', { name: 'Connect this machine' }),
    ).toBeEnabled();
  });

  it('does not offer connect when the link is incomplete', () => {
    render(
      <MemoryRouter initialEntries={['/connect-machine']}>
        <ConnectMachinePage />
      </MemoryRouter>,
    );
    expect(
      screen.getByRole('button', { name: 'Connect this machine' }),
    ).toBeDisabled();
    expect(screen.getByText(/incomplete/)).toBeInTheDocument();
  });

  it('shows catalog load copy instead of a raw handoff error', async () => {
    const user = userEvent.setup();
    let rejectAuth: (reason: unknown) => void = () => {};
    authorizeMachineConnect.mockImplementation(
      () =>
        new Promise((_resolve, reject) => {
          rejectAuth = reject;
        }),
    );

    render(
      <MemoryRouter
        initialEntries={[
          `/connect-machine?state=${state}&code_challenge=${challenge}`,
        ]}
      >
        <ConnectMachinePage />
      </MemoryRouter>,
    );

    await user.click(
      screen.getByRole('button', { name: 'Connect this machine' }),
    );

    const status = document.querySelector('.status-message');
    expect(status).toHaveAttribute('aria-live', 'polite');
    expect(status).toHaveTextContent('Connecting…');

    rejectAuth(new Error('ENOENT secret'));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(
      catalogMessage(WEB_ERROR.LOAD, { thing: 'this machine' }),
    );
    expect(alert).toHaveAttribute('data-error-code', WEB_ERROR.LOAD);
    expect(screen.queryByText('ENOENT secret')).not.toBeInTheDocument();
  });
});
