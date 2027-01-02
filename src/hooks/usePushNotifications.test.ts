import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../lib/api/push';
import { usePushNotifications } from './usePushNotifications';

vi.mock('../lib/api/push');

const on = { optedIn: true, notifyNeedsYou: true } as api.PushPreferences;
const device = { endpoint: 'https://push.test/this-device', unsubscribe: vi.fn().mockResolvedValue(true) };

function stubDevice(subscription: typeof device | null, permission = 'granted') {
  const registration = { pushManager: { getSubscription: vi.fn().mockResolvedValue(subscription) } };
  vi.stubGlobal('Notification', { permission });
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: { ready: Promise.resolve(registration), getRegistration: vi.fn().mockResolvedValue(registration) },
  });
}

beforeEach(() => {
  vi.mocked(api.getPushPreferences).mockResolvedValue(on);
  vi.mocked(api.deletePushSubscription).mockResolvedValue({ ok: true });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  Reflect.deleteProperty(navigator, 'serviceWorker');
});

async function settled() {
  const view = renderHook(() => usePushNotifications());
  await waitFor(() => expect(api.getPushPreferences).toHaveBeenCalled());
  await act(async () => {});
  return view.result;
}

describe('usePushNotifications', () => {
  it('is off on a device that is not registered, also when another device is', async () => {
    stubDevice(null);
    expect((await settled()).current.optedIn).toBe(false);
  });

  it('is off when the browser blocks notifications', async () => {
    stubDevice(device, 'denied');
    expect((await settled()).current.optedIn).toBe(false);
  });

  it('is on for a registered device, and turning it off leaves the other devices alone', async () => {
    stubDevice(device);
    const result = await settled();
    expect(result.current.optedIn).toBe(true);
    await act(() => result.current.disable());
    expect(result.current.optedIn).toBe(false);
    expect(api.deletePushSubscription).toHaveBeenCalledWith(device.endpoint);
    expect(api.updatePushPreferences).not.toHaveBeenCalled();
  });
});
