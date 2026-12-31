import { useEffect, useRef, useState } from 'react';
import { Button, Select } from 'arc-frontend/react';
import { apiRequest } from '../../lib/api/client';

type Computer = { id: string; name: string };
type Job = {
  jobId: string;
  status: 'queued' | 'running' | 'succeeded' | 'partial' | 'failed';
  errorCode?: string;
  unavailableSources: string[];
};

export function RefreshControl({ onRefresh }: { onRefresh: () => void }) {
  const [devices, setDevices] = useState<Computer[]>();
  const [deviceId, setDeviceId] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [retry, setRetry] = useState(false);
  const active = useRef<AbortController | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const timeout = useRef<number | undefined>(undefined);

  function stop() {
    active.current?.abort();
    window.clearTimeout(timer.current);
    window.clearTimeout(timeout.current);
    active.current = null;
  }

  function fail(reason: string) {
    stop();
    setMessage(reason);
    setBusy(false);
    setRetry(true);
  }

  function computers() {
    const controller = new AbortController();
    active.current = controller;
    apiRequest<Computer[]>('/skill-library/refresh/devices', { signal: controller.signal }).then(rows => {
      if (controller.signal.aborted) return;
      setDevices(rows);
      setDeviceId(rows.length === 1 ? rows[0].id : '');
      active.current = null;
    }).catch(() => {
      if (!controller.signal.aborted) setDevices([]);
      if (active.current === controller) active.current = null;
    });
  }

  useEffect(() => {
    computers();
    return stop;
  }, []);

  function start() {
    if (active.current) return;
    if (!devices?.length) {
      fail('Connect a paired computer and check that it’s online.');
      computers();
      return;
    }
    if (!deviceId) {
      setMessage('Choose a computer.');
      return;
    }
    const controller = new AbortController();
    active.current = controller;
    const { signal } = controller;
    const requestId = crypto.randomUUID();
    setBusy(true);
    setRetry(false);
    setMessage('Requesting refresh…');
    timeout.current = window.setTimeout(() => fail('Refresh timed out.'), 125000);
    let delay = 750;
    async function poll(id?: string) {
      try {
        const job = id
          ? await apiRequest<Job>(`/skill-library/refresh/${encodeURIComponent(id)}`, { signal })
          : await apiRequest<Job>('/skill-library/refresh', { method: 'POST', body: { deviceId, requestId }, signal });
        if (signal.aborted) return;
        if (job.status === 'failed') {
          fail(job.errorCode === 'publisher' ? 'Check the inventory publisher on your computer.' : 'Check your computer connection.');
          return;
        }
        if (job.status === 'queued' || job.status === 'running') {
          setMessage(job.status === 'queued' ? 'Waiting for your computer…' : 'Updating library…');
          timer.current = window.setTimeout(() => poll(job.jobId), delay);
          delay = Math.min(delay * 2, 5000);
          return;
        }
        stop();
        setBusy(false);
        setRetry(job.status === 'partial');
        setMessage(job.status === 'partial' ? 'Unavailable sources · ' + job.unavailableSources.join(', ') : 'Library updated');
        onRefresh();
      } catch {
        if (!signal.aborted) {
          fail('Refresh failed. Check your connection.');
          computers();
        }
      }
    }
    void poll();
  }

  return <>
    {devices && devices.length > 1 && <Select label="Computer" className="library-picker"
      value={deviceId} disabled={busy} placeholder="Choose a computer" onSelect={setDeviceId}
      options={devices.map(device => ({ label: device.name, value: device.id }))} />}
    <Button disabled={busy || !devices} onClick={start}>{retry ? 'Retry' : 'Refresh'}</Button>
    <span role="status" className="library-refresh-status">{message && <span key={message}>{message}</span>}</span>
  </>;
}
