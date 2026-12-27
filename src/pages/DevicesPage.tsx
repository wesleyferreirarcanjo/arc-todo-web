import { useCallback, useEffect, useState } from 'react';
import { Button, Checkbox, ConfirmDialog, EmptyState, Field, Notice } from 'arc-frontend/react';
import { AnalyticsTable } from '../components/AnalyticsTable';
import { useAuth } from '../context/AuthContext';
import { SHELL_MOBILE_QUERY, useMediaQuery } from '../hooks/useMediaQuery';
import {
  deviceStatusLabel,
  listDeviceAudit,
  listDeviceSessions,
  listDevices,
  revokeDevice,
  type DeviceAuditRow,
  type DeviceKind,
  type DeviceRow,
  type DeviceSessionRow,
} from '../lib/api/devices';
import { renameMachine, setMachineRemote } from '../lib/api/machines';
import { userMessage, WEB_ERROR } from '../lib/errors/messages';
import { focusAfterDelete } from '../lib/ui/focusAfterDelete';

export const DEVICES_EMPTY = 'No devices yet.';
export const SESSIONS_EMPTY = 'No sessions yet.';
export const REVOKE_CONFIRM_LABEL = 'Revoke';

const MEMBER_KINDS: DeviceKind[] = ['browser', 'windows'];

export function visibleForRole(device: DeviceRow, isAdmin: boolean): boolean {
  return isAdmin || MEMBER_KINDS.includes(device.kind);
}

export function kindLabel(kind: DeviceKind): string {
  if (kind === 'browser') return 'Browser';
  if (kind === 'windows') return 'PC';
  return 'IDE';
}

export function revokeTitle(kind: DeviceKind): string {
  if (kind === 'browser') return 'Revoke this browser';
  if (kind === 'windows') return 'Revoke this PC';
  return 'Revoke this machine';
}

export function revokeDescription(kind: DeviceKind, name: string): string {
  if (kind === 'browser') {
    return `Revoking disconnects ${name} immediately. Live AI sessions end, and it must sign in and enable agent mode again to come back.`;
  }
  if (kind === 'windows') {
    return `Revoking disconnects ${name} immediately. It can no longer be controlled or report usage.`;
  }
  return `Revoking disconnects ${name} immediately. It must pair again to come back.`;
}

function formatTime(iso: string | null): string {
  if (!iso) return 'Never';
  const stamp = new Date(iso);
  if (Number.isNaN(stamp.getTime())) return 'Never';
  return stamp.toLocaleString();
}

function formatMs(ms: number | null): string {
  if (ms == null || !Number.isFinite(ms)) return '—';
  return `${ms} ms`;
}

function consentLabel(mode: string): string {
  if (mode === 'always') return 'Always';
  if (mode === 'ask') return 'Ask';
  if (mode === 'off') return 'Off';
  return mode || '—';
}

function stopRowClick(event: { stopPropagation: () => void }) {
  event.stopPropagation();
}

type SessionView = {
  id: string;
  opened: string;
  lastActivity: string;
  status: string;
  reason: string;
  calls: DeviceAuditRow[];
};

function sessionViews(
  sessions: DeviceSessionRow[],
  audit: DeviceAuditRow[],
): SessionView[] {
  const sessionIds = new Set(sessions.map((row) => row.id));
  const views: SessionView[] = sessions.map((row) => ({
    id: row.id,
    opened: formatTime(row.openedAt),
    lastActivity: formatTime(row.lastActivityAt),
    status: row.closedAt ? 'Closed' : 'Active',
    reason: row.closeReason || '—',
    calls: audit.filter((call) => call.sessionId === row.id),
  }));
  const orphans = audit.filter((call) => !sessionIds.has(call.sessionId));
  if (orphans.length > 0) {
    views.push({
      id: 'no-session',
      opened: 'No session',
      lastActivity: '—',
      status: '—',
      reason: '—',
      calls: orphans,
    });
  }
  return views;
}

function ToolCallsCell({ calls }: { calls: DeviceAuditRow[] }) {
  return (
    <details>
      <summary>{calls.length}</summary>
      {calls.length === 0 ? (
        <p className="status-message">No tool calls.</p>
      ) : (
        <AnalyticsTable
          rows={calls}
          rowKey={(call) => call.id}
          columns={[
            {
              id: 'time',
              header: 'Time',
              cell: (call) => formatTime(call.createdAt),
            },
            { id: 'tool', header: 'Tool', cell: (call) => call.tool },
            {
              id: 'result',
              header: 'Result',
              cell: (call) => (call.success ? 'Ok' : 'Failed'),
            },
            {
              id: 'duration',
              header: 'Duration',
              cell: (call) => formatMs(call.durationMs),
            },
            {
              id: 'error',
              header: 'Error',
              cell: (call) => call.error || '—',
            },
          ]}
        />
      )}
    </details>
  );
}

export function DevicesPage() {
  const { user, isAdmin } = useAuth();
  const isPhone = useMediaQuery(SHELL_MOBILE_QUERY);
  const [devices, setDevices] = useState<DeviceRow[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [sessions, setSessions] = useState<DeviceSessionRow[]>([]);
  const [audit, setAudit] = useState<DeviceAuditRow[]>([]);
  const [revoking, setRevoking] = useState<DeviceRow | null>(null);
  const [remoteBusyId, setRemoteBusyId] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const [savingName, setSavingName] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [showRevoked, setShowRevoked] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const rows = (await listDevices()).filter((row) =>
        visibleForRole(row, isAdmin),
      );
      setDevices(rows);
      setSelected((current) =>
        current && rows.some((row) => row.id === current)
          ? current
          : rows.find((row) => !row.revokedAt)?.id ?? rows[0]?.id ?? null,
      );
    } catch (err) {
      setDevices([]);
      setError(userMessage(err, WEB_ERROR.LOAD, { thing: 'devices' }));
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    void load();
  }, [load]);

  const revokedCount = devices.filter((row) => Boolean(row.revokedAt)).length;
  const visible = showRevoked
    ? devices
    : devices.filter((row) => !row.revokedAt);
  const selectedDevice = visible.find((row) => row.id === selected) ?? null;
  const ownsSelected =
    selectedDevice != null && selectedDevice.ownerUserId === user?.id;

  useEffect(() => {
    if (!ownsSelected || !selected) {
      setSessions([]);
      setAudit([]);
      return;
    }
    void listDeviceSessions(selected)
      .then(setSessions)
      .catch((err) => {
        setSessions([]);
        setError(userMessage(err, WEB_ERROR.LOAD, { thing: 'sessions' }));
      });
    void listDeviceAudit(selected)
      .then(setAudit)
      .catch((err) => {
        setAudit([]);
        setError(userMessage(err, WEB_ERROR.LOAD, { thing: 'audit' }));
      });
  }, [ownsSelected, selected]);

  // Windows devices are machine rows; PATCH /machines/:id also pushes the
  // flag to the live agent through the relay.
  async function toggleRemote(device: DeviceRow) {
    setRemoteBusyId(device.id);
    try {
      const updated = await setMachineRemote(device.id, !device.remoteEnabled);
      setDevices((rows) =>
        rows.map((row) =>
          row.id === device.id
            ? { ...row, remoteEnabled: updated.remoteEnabled }
            : row,
        ),
      );
    } catch (err) {
      setError(userMessage(err, WEB_ERROR.SAVE, { thing: 'remote control' }));
    } finally {
      setRemoteBusyId(null);
    }
  }

  async function saveName() {
    const name = editing?.name.trim();
    if (!name || !editing || savingName) return;
    setSavingName(true);
    setError(null);
    try {
      const saved = await renameMachine(editing.id, name);
      setDevices((rows) => rows.map((row) =>
        row.id === editing.id ? { ...row, name: saved.name } : row,
      ));
      setEditing(null);
    } catch (err) {
      setError(userMessage(err, WEB_ERROR.SAVE, { thing: 'the PC name' }));
    } finally {
      setSavingName(false);
    }
  }

  async function confirmRevoke() {
    if (!revoking) return;
    setBusy(true);
    try {
      await revokeDevice(revoking.id);
      setRevoking(null);
      await load();
    } catch (err) {
      setError(userMessage(err, WEB_ERROR.DELETE, { thing: 'the device' }));
    } finally {
      setBusy(false);
    }
  }

  const remoteControl = (device: DeviceRow, label?: string) =>
    device.kind === 'windows' && device.ownerUserId === user?.id && !device.revokedAt ? (
      // The press must not also select the row.
      <span onClick={stopRowClick}>
        <Checkbox
          label={label ?? `Remote control for ${device.name}`}
          hideLabel={!label}
          aria-label={`Remote control for ${device.name}`}
          checked={device.remoteEnabled}
          disabled={remoteBusyId === device.id}
          onChange={() => void toggleRemote(device)}
        />
      </span>
    ) : null;

  const revokeButton = (device: DeviceRow) =>
    !device.revokedAt ? (
      <Button
        variant="quiet-danger"
        onClick={(event) => {
          stopRowClick(event);
          setRevoking(device);
        }}
      >
        Revoke
      </Button>
    ) : null;

  const nameCell = (device: DeviceRow) => {
    if (device.kind !== 'windows' || device.revokedAt || device.ownerUserId !== user?.id) {
      return device.name;
    }
    if (editing?.id !== device.id) {
      return (
        <Button variant="link" aria-label={`Rename ${device.name}`} disabled={savingName}
          onClick={(event) => {
            stopRowClick(event);
            setEditing({ id: device.id, name: device.name });
          }}>
          {device.name}
        </Button>
      );
    }
    return (
      <form onClick={stopRowClick} onSubmit={(event) => {
        event.preventDefault();
        void saveName();
      }}>
        <Field label="PC name" autoFocus autoComplete="off" maxLength={120}
          value={editing.name} disabled={savingName}
          onChange={(event) => setEditing({ id: device.id, name: event.target.value })} />
        <div className="arc-actions">
          <Button type="submit" busy={savingName} disabled={!editing.name.trim() || editing.name.trim() === device.name}>Save</Button>
          <Button type="button" disabled={savingName} onClick={() => setEditing(null)}>Cancel</Button>
        </div>
      </form>
    );
  };

  const sessionRows = sessionViews(sessions, audit);

  return (
    <div className="page-shell devices-page">
      <header className="page-header">
        <h1>Devices</h1>
        <p className="page-subtitle">
          Browsers, PCs, and IDE hosts. Revoke disconnects a device immediately.
        </p>
      </header>

      {error ? <Notice tone="danger" title={error} /> : null}
      {loading ? (
        <p className="status-message" role="status">
          Loading devices...
        </p>
      ) : null}

      {!loading && devices.length === 0 && !error ? (
        <EmptyState icon="devices" title={DEVICES_EMPTY} />
      ) : null}

      {visible.length > 0 && isPhone ? (
        <ul className="phone-cards">
          {visible.map((device) => (
            <li key={device.id} className="entity-card management-card">
              <h2 className="hub-card-title">
                <span
                  className={`hub-card-dot is-${deviceStatusLabel(device)}`}
                  aria-hidden="true"
                />
                {editing?.id === device.id ? device.name : nameCell(device)}
              </h2>
              {editing?.id === device.id ? nameCell(device) : null}
              <p className="entity-meta">
                {kindLabel(device.kind)} ·{' '}
                <span className="devices-status">{deviceStatusLabel(device)}</span> · Consent:{' '}
                {consentLabel(device.consentMode)} · Seen: {formatTime(device.lastSeenAt)}
              </p>
              {remoteControl(device, 'Remote control')}
              <div className="devices-card-actions">
                {device.ownerUserId === user?.id ? (
                  <Button
                    variant="link"
                    aria-label={`Show sessions: ${device.name}`}
                    aria-expanded={selected === device.id}
                    onClick={() => setSelected(device.id)}
                  >
                    Show sessions
                  </Button>
                ) : null}
                {revokeButton(device)}
              </div>
            </li>
          ))}
        </ul>
      ) : null}

      {visible.length > 0 && !isPhone ? (
        <AnalyticsTable
          rows={visible}
          rowKey={(device) => device.id}
          selectedKey={selected}
          onRowClick={(device) => setSelected(device.id)}
          columns={[
            {
              id: 'kind',
              header: 'Kind',
              cell: (device) => kindLabel(device.kind),
            },
            {
              id: 'name',
              header: 'Name',
              cell: nameCell,
              cellClassName: 'is-primary',
            },
            {
              id: 'status',
              header: 'Status',
              cell: (device) => (
                <span className={`devices-status is-${deviceStatusLabel(device)}`}>
                  {deviceStatusLabel(device)}
                </span>
              ),
            },
            {
              id: 'consent',
              header: 'Consent',
              cell: (device) => consentLabel(device.consentMode),
            },
            {
              id: 'lastSeen',
              header: 'Last seen',
              cell: (device) => formatTime(device.lastSeenAt),
            },
            {
              id: 'remote',
              header: 'Remote control',
              cell: (device) => remoteControl(device),
            },
            {
              id: 'actions',
              header: 'Actions',
              cell: (device) => revokeButton(device),
            },
          ]}
        />
      ) : null}

      {revokedCount > 0 ? (
        <div>
          <Button
            aria-expanded={showRevoked}
            onClick={() => setShowRevoked((current) => !current)}
          >
            {showRevoked ? 'Hide revoked' : `Show revoked (${revokedCount})`}
          </Button>
        </div>
      ) : null}

      {ownsSelected ? (
        <section className="devices-sessions" aria-labelledby="sessions-heading">
          <h2 id="sessions-heading">Sessions</h2>
          {sessionRows.length === 0 ? (
            <p className="status-message">{SESSIONS_EMPTY}</p>
          ) : (
            <AnalyticsTable
              rows={sessionRows}
              rowKey={(row) => row.id}
              columns={[
                { id: 'opened', header: 'Opened', cell: (row) => row.opened },
                {
                  id: 'lastActivity',
                  header: 'Last activity',
                  cell: (row) => row.lastActivity,
                },
                { id: 'status', header: 'Status', cell: (row) => row.status },
                { id: 'reason', header: 'Reason', cell: (row) => row.reason },
                {
                  id: 'toolCalls',
                  header: 'Tool calls',
                  cell: (row) => <ToolCallsCell calls={row.calls} />,
                },
              ]}
            />
          )}
        </section>
      ) : null}

      <ConfirmDialog
        open={revoking != null}
        title={revoking ? revokeTitle(revoking.kind) : 'Revoke'}
        description={
          revoking
            ? revokeDescription(revoking.kind, revoking.name)
            : ''
        }
        confirmLabel={REVOKE_CONFIRM_LABEL}
        danger
        returnFocus={focusAfterDelete}
        busy={busy}
        onConfirm={() => void confirmRevoke()}
        onCancel={() => setRevoking(null)}
      />
    </div>
  );
}
