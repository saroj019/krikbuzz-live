'use client';

import React, { useEffect, useState } from 'react';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';

export const WICKET_ALERTS_KEY = 'krikbuzz-wicket-alerts';

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  const buffer = new ArrayBuffer(raw.length);
  const output = new Uint8Array(buffer);
  for (let i = 0; i < raw.length; i += 1) {
    output[i] = raw.charCodeAt(i);
  }
  return output;
}

export function WicketAlertsButton({ matchId }: { matchId: string }) {
  const { token } = useAuth();
  const [supported, setSupported] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [hint, setHint] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const ok = 'Notification' in window;
    setSupported(ok);
    if (ok && Notification.permission === 'granted') {
      setEnabled(window.localStorage.getItem(WICKET_ALERTS_KEY) === '1');
    }
  }, []);

  if (!supported) return null;

  const toggleAlerts = async () => {
    setHint(null);
    setBusy(true);
    try {
      if (enabled) {
        setEnabled(false);
        window.localStorage.removeItem(WICKET_ALERTS_KEY);
        if ('serviceWorker' in navigator) {
          const reg = await navigator.serviceWorker.getRegistration('/sw.js');
          const sub = await reg?.pushManager?.getSubscription();
          if (sub) {
            await apiRequest('/api/push/unsubscribe', {
              method: 'POST',
              body: JSON.stringify({ endpoint: sub.endpoint })
            }).catch(() => {});
            await sub.unsubscribe().catch(() => {});
          }
        }
        setHint('Wicket alerts paused');
        return;
      }

      const perm = await Notification.requestPermission();
      if (perm !== 'granted') {
        setHint('Notifications blocked by browser');
        return;
      }

      window.localStorage.setItem(WICKET_ALERTS_KEY, '1');
      setEnabled(true);

      // Register Web Push subscription with backend if VAPID keys are configured
      if ('serviceWorker' in navigator && 'PushManager' in window) {
        const vapid = await apiRequest<{ enabled: boolean; publicKey: string | null }>(
          '/api/push/vapid-key'
        ).catch(() => ({ enabled: false, publicKey: null }));

        if (vapid.enabled && vapid.publicKey) {
          const reg = await navigator.serviceWorker.ready;
          const existing = await reg.pushManager.getSubscription();
          const sub =
            existing ||
            (await reg.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: urlBase64ToUint8Array(vapid.publicKey)
            }));

          await apiRequest('/api/push/subscribe', {
            method: 'POST',
            token,
            body: JSON.stringify({ matchId, subscription: sub.toJSON() })
          });
          setHint('Push alerts active');
          return;
        }
      }

      setHint('In-tab wicket alerts on');
    } catch {
      setHint('Could not toggle alerts');
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      className="hero-chip"
      style={{
        cursor: 'pointer',
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        color: 'var(--hero-text)'
      }}
      onClick={toggleAlerts}
      disabled={busy}
      aria-pressed={enabled}
      title={hint || 'Toggle wicket push alerts'}
    >
      <span aria-hidden="true">{enabled ? '🔔' : '🔕'}</span>
      <span>{enabled ? 'Alerts On' : 'Wicket Alerts'}</span>
    </button>
  );
}
