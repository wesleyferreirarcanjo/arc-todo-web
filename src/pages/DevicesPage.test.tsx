import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Navigate, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AdminRoute } from '../components/AdminRoute';
import type { DeviceRow } from '../lib/api/devices';
import {
  DEVICES_EMPTY,
  DevicesPage,
  revokeDescription,
} from './DevicesPage';

const authState = vi.hoisted(() => ({
  isAdmin: false,
  user: { id: 'u-owner', username: 'owner', isAdmin: false },
}));

const api = vi.hoisted(() => ({
  listDevices: vi.fn(),
  listDeviceSessions: vi.fn(),
  listDeviceAudit: vi.fn(),
  revokeDevice: vi.fn(),
}));

const machinesApi = vi.hoisted(() => ({ setMachineRemote: vi.fn(), renameMachine: vi.fn() }));

vi.mock('../lib/api/machines', async () => {
  const actual = await vi.importActual<typeof import('../lib/api/machines')>(
    '../lib/api/machines',
  );
  return { ...actual, ...machinesApi };
});

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: authState.user,
    isAuthenticated: true,
    isAdmin: authState.isAdmin,
    logout: () => undefined,
  }),
}));

vi.mock('../lib/api/devices', async () => {
  const actual = await vi.importActual<typeof import('../lib/api/devices')>(
    '../lib/api/devices',
  );
  return { ...actual, ...api };
});

const browser: DeviceRow = {
  id: 'br-1',
  kind: 'browser',
  name: 'Office Chrome',
  ownerUserId: 'u-owner',
  status: 'online',
  consentMode: 'ask',
  remoteEnabled: false,
  paused: false,
  lastSeenAt: '2026-10-21T12:00:00Z',
  revokedAt: null,
};

const pc: DeviceRow = {
  id: 'pc-1',
  kind: 'windows',
  name: 'Office PC',
  ownerUserId: 'u-owner',
  status: 'offline',
  consentMode: 'always',
  remoteEnabled: false,
  paused: false,
  lastSeenAt: null,
  revokedAt: null,
};

const ide: DeviceRow = {
  id: 'ide-1',
  kind: 'ide',
  name: 'Studio',
  ownerUserId: 'u-admin',
  status: 'online',
  consentMode: 'always',
  remoteEnabled: true,
  paused: false,
  lastSeenAt: '2026-10-21T12:00:00Z',
  revokedAt: null,
};

function renderPage() {
  return render(
    <MemoryRouter>
      <DevicesPage />
    </MemoryRouter>,
  );
}

describe('DevicesPage', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    authState.isAdmin = false;
    authState.user = { id: 'u-owner', username: 'owner', isAdmin: false };
    Object.values(api).forEach((fn) => fn.mockReset());
  });

  it('shows loading devices as visible status, not sr-only', () => {
    api.listDevices.mockReturnValue(new Promise(() => {}));
    renderPage();
    const loading = screen.getByText('Loading devices...');
    expect(loading).not.toHaveClass('sr-only');
    expect(loading).toHaveClass('status-message');
    expect(loading).toHaveAttribute('role', 'status');
  });

  it('shows an honest empty state', async () => {
    api.listDevices.mockResolvedValue([]);
    renderPage();
    expect(await screen.findByText(DEVICES_EMPTY)).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Devices' }),
    ).toBeInTheDocument();
    expect(document.querySelector('.arc-empty svg')).not.toBeNull();
  });

  it('renames the same PC and shows the server-confirmed name', async () => {
    const user = userEvent.setup();
    api.listDevices.mockResolvedValue([pc]);
    api.listDeviceSessions.mockResolvedValue([]);
    api.listDeviceAudit.mockResolvedValue([]);
    machinesApi.renameMachine.mockResolvedValue({ ...pc, name: 'Escritório' });
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Rename Office PC' }));
    const field = screen.getByRole('textbox', { name: 'PC name' });
    await user.clear(field);
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    await user.type(field, ' Escritório ');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(machinesApi.renameMachine).toHaveBeenCalledWith(pc.id, 'Escritório');
    expect(await screen.findByText('Escritório')).toBeInTheDocument();
  });

  it('shows device cards with sessions and revoke on phones', async () => {
    vi.stubGlobal('matchMedia', () => ({
      matches: true,
      addEventListener() {},
      removeEventListener() {},
    }));
    api.listDevices.mockResolvedValue([browser]);
    api.listDeviceSessions.mockResolvedValue([]);
    api.listDeviceAudit.mockResolvedValue([]);
    renderPage();
    const card = (await screen.findByRole('heading', { name: browser.name })).closest('li')!;
    expect(within(card).getByRole('button', { name: /^Show sessions/ })).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: /Revoke/ })).toBeInTheDocument();
  });

  it('alerts when sessions fail to load', async () => {
    api.listDevices.mockResolvedValue([browser]);
    api.listDeviceSessions.mockRejectedValue(new Error('Internal Server Error'));
    api.listDeviceAudit.mockResolvedValue([]);
    renderPage();
    expect(
      await screen.findByRole('alert'),
    ).toHaveTextContent("Couldn't load sessions. Check your connection and try again.");
  });

  it('alerts when audit fails to load', async () => {
    api.listDevices.mockResolvedValue([browser]);
    api.listDeviceSessions.mockResolvedValue([]);
    api.listDeviceAudit.mockRejectedValue(new Error('Internal Server Error'));
    renderPage();
    expect(
      await screen.findByRole('alert'),
    ).toHaveTextContent("Couldn't load audit. Check your connection and try again.");
  });

  it('lists own browsers and PCs and hides IDE hosts for a member', async () => {
    api.listDevices.mockResolvedValue([browser, pc, ide]);
    api.listDeviceSessions.mockResolvedValue([]);
    api.listDeviceAudit.mockResolvedValue([]);
    renderPage();
    expect(await screen.findByText('Office Chrome')).toBeInTheDocument();
    expect(screen.getByText('Office PC')).toBeInTheDocument();
    expect(screen.getByText('Browser')).toBeInTheDocument();
    expect(screen.getByText('PC')).toBeInTheDocument();
    expect(
      screen.getByRole('columnheader', { name: 'Actions' }),
    ).toBeInTheDocument();
    // New · Devices: table-row primitive, Kind first. Phones show cards instead.
    const table = screen.getByRole('table');
    expect(table).toHaveClass('data-table');
    expect(within(table).getAllByRole('columnheader')[0]).toHaveTextContent('Kind');
    expect(screen.getByText('Office Chrome')).toHaveClass('is-primary');
    expect(screen.queryByText('Studio')).not.toBeInTheDocument();
    expect(screen.queryByText('IDE')).not.toBeInTheDocument();
  });

  it('lets an admin see IDE hosts and revoke without Take over', async () => {
    authState.isAdmin = true;
    authState.user = { id: 'u-admin', username: 'admin', isAdmin: true };
    api.listDevices.mockResolvedValue([ide]);
    api.listDeviceSessions.mockResolvedValue([]);
    api.listDeviceAudit.mockResolvedValue([]);
    renderPage();
    expect(await screen.findByText('Studio')).toBeInTheDocument();
    expect(screen.getByText('IDE')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Revoke' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /take over/i })).not.toBeInTheDocument();
  });

  it("hides sessions on someone else's device", async () => {
    authState.isAdmin = true;
    api.listDevices.mockResolvedValue([{ ...pc, ownerUserId: 'u-other' }]);
    renderPage();
    expect(await screen.findByText('Office PC')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Revoke' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Sessions' })).not.toBeInTheDocument();
    expect(api.listDeviceSessions).not.toHaveBeenCalled();
    expect(api.listDeviceAudit).not.toHaveBeenCalled();
  });

  it('asks for confirmation with browser copy before revoking', async () => {
    api.listDevices.mockResolvedValue([browser]);
    api.listDeviceSessions.mockResolvedValue([]);
    api.listDeviceAudit.mockResolvedValue([]);
    api.revokeDevice.mockResolvedValue({ revoked: true });
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Revoke' }));
    expect(
      await screen.findByText(revokeDescription('browser', 'Office Chrome')),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Revoke this browser' })).toBeInTheDocument();
    expect(api.revokeDevice).not.toHaveBeenCalled();
    const dialog = screen.getByRole('dialog');
    expect(
      within(dialog).getByRole('button', { name: 'Cancel' }),
    ).toHaveFocus();
    await user.click(within(dialog).getByRole('button', { name: 'Revoke' }));
    expect(api.revokeDevice).toHaveBeenCalledWith('br-1');
  });

  it('asks for confirmation with PC copy before revoking', async () => {
    api.listDevices.mockResolvedValue([pc]);
    api.listDeviceSessions.mockResolvedValue([]);
    api.listDeviceAudit.mockResolvedValue([]);
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Revoke' }));
    expect(
      await screen.findByText(revokeDescription('windows', 'Office PC')),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Revoke this PC' })).toBeInTheDocument();
  });

  it('turns on remote control for an owned PC only', async () => {
    api.listDevices.mockResolvedValue([pc, browser]);
    api.listDeviceSessions.mockResolvedValue([]);
    api.listDeviceAudit.mockResolvedValue([]);
    machinesApi.setMachineRemote.mockResolvedValue({ ...pc, remoteEnabled: true });
    const user = userEvent.setup();
    renderPage();
    const box = await screen.findByRole('checkbox', {
      name: 'Remote control for Office PC',
    });
    expect(box).not.toBeChecked();
    expect(
      screen.queryByRole('checkbox', { name: 'Remote control for Office Chrome' }),
    ).toBeNull();
    await user.click(box);
    expect(machinesApi.setMachineRemote).toHaveBeenCalledWith('pc-1', true);
    expect(box).toBeChecked();
  });

  it('hides revoked devices by default and toggles them with Show revoked', async () => {
    const revokedPc: DeviceRow = {
      ...pc,
      id: 'pc-rev-1',
      name: 'Old Laptop',
      revokedAt: '2026-10-20T12:00:00Z',
    };
    const revokedBrowser: DeviceRow = {
      ...browser,
      id: 'br-rev-2',
      name: 'Old Chrome',
      revokedAt: '2026-10-19T12:00:00Z',
    };
    api.listDevices.mockResolvedValue([pc, revokedPc, revokedBrowser]);
    api.listDeviceSessions.mockResolvedValue([]);
    api.listDeviceAudit.mockResolvedValue([]);
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByText('Office PC')).toBeInTheDocument();
    expect(screen.queryByText('Old Laptop')).not.toBeInTheDocument();
    expect(screen.queryByText('Old Chrome')).not.toBeInTheDocument();

    const toggle = screen.getByRole('button', { name: 'Show revoked (2)' });
    await user.click(toggle);

    expect(screen.getByText('Old Laptop')).toBeInTheDocument();
    expect(screen.getByText('Old Chrome')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Hide revoked' }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Hide revoked' }));
    expect(screen.queryByText('Old Laptop')).not.toBeInTheDocument();
    expect(screen.queryByText('Old Chrome')).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Show revoked (2)' }),
    ).toBeInTheDocument();
  });

  it('hides the Show revoked button when no devices are revoked', async () => {
    api.listDevices.mockResolvedValue([pc]);
    api.listDeviceSessions.mockResolvedValue([]);
    api.listDeviceAudit.mockResolvedValue([]);
    renderPage();
    expect(await screen.findByText('Office PC')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /revoked/i }),
    ).not.toBeInTheDocument();
  });

  it('redirects /browsers and /connected-machines to /devices', async () => {
    api.listDevices.mockResolvedValue([]);
    render(
      <MemoryRouter initialEntries={['/browsers']}>
        <Routes>
          <Route path="/browsers" element={<Navigate to="/devices" replace />} />
          <Route
            path="/connected-machines"
            element={<Navigate to="/devices" replace />}
          />
          <Route path="/devices" element={<DevicesPage />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByRole('heading', { name: 'Devices' })).toBeInTheDocument();
  });

  it('sends a member from /admin/devices to All tasks', () => {
    render(
      <MemoryRouter initialEntries={['/admin/devices']}>
        <Routes>
          <Route element={<AdminRoute />}>
            <Route
              path="/admin/devices"
              element={<Navigate to="/devices" replace />}
            />
          </Route>
          <Route path="/board" element={<h1>All tasks</h1>} />
          <Route path="/devices" element={<h1>Devices</h1>} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { name: 'All tasks' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Devices' })).not.toBeInTheDocument();
  });
});
