import { userMessage, WEB_ERROR } from '../lib/errors/messages';
import { useCallback, useEffect, useState } from 'react';
import {
  getPushPreferences,
  updatePushPreferences,
} from '../lib/api/push';
import { subscribeUser, unsubscribeUser } from '../lib/pwa/pushSubscribe';

export function usePushNotifications() {
  const [optedIn, setOptedIn] = useState(false);
  const [needsYou, setNeedsYou] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    void getPushPreferences()
      .then((prefs) => {
        if (!cancelled) {
          setOptedIn(prefs.optedIn);
          setNeedsYou(prefs.notifyNeedsYou);
          setError(null);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setOptedIn(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const enable = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      await subscribeUser();
      const prefs = await updatePushPreferences({ optedIn: true });
      setOptedIn(prefs.optedIn);
    } catch (err) {
      const message =
        userMessage(err, WEB_ERROR.SAVE, { thing: 'notifications' });
      setError(message);
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const disable = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      await unsubscribeUser();
      const prefs = await updatePushPreferences({ optedIn: false });
      setOptedIn(prefs.optedIn);
    } catch (err) {
      const message =
        userMessage(err, WEB_ERROR.SAVE, { thing: 'notifications' });
      setError(message);
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  /** Shows the new value at once, and puts the old one back when the save fails. */
  const changeNeedsYou = useCallback(async (value: boolean) => {
    setError(null);
    setNeedsYou(value);
    try {
      await updatePushPreferences({ notifyNeedsYou: value });
    } catch (err) {
      console.error('Could not save the needs-you preference', err);
      setNeedsYou(!value);
      setError(userMessage(err, WEB_ERROR.SAVE, { thing: 'notifications' }));
    }
  }, []);

  return {
    needsYou,
    changeNeedsYou,
    optedIn,
    enable,
    disable,
    loading,
    error,
  };
}
