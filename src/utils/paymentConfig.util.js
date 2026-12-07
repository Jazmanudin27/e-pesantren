import { useState, useEffect } from 'react';
import axios from 'axios';

const STORAGE_KEY = 'epesantren_midtrans_enabled';
const EVENT_NAME = 'epesantren_payment_config_changed';

let cachedValue = null;
let inflightPromise = null;

const readStored = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === '1') return true;
    if (raw === '0') return false;
  } catch (_) {}
  return false; // Default hidden!
};

export const notifyPaymentConfigChanged = (midtransEnabled) => {
  const boolVal = Boolean(midtransEnabled);
  cachedValue = boolVal;
  try {
    localStorage.setItem(STORAGE_KEY, boolVal ? '1' : '0');
  } catch (_) {}
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: { midtrans_enabled: boolVal } }));
  }
};

export const fetchMidtransEnabledOnce = async (force = false) => {
  if (!force && cachedValue !== null) return cachedValue;
  if (!force && inflightPromise) return inflightPromise;

  inflightPromise = axios
    .get('/api/keuangan/transfer-manual/config?active_only=1')
    .then((res) => {
      const enabled = Boolean(res.data?.data?.midtrans_enabled);
      cachedValue = enabled;
      try {
        localStorage.setItem(STORAGE_KEY, enabled ? '1' : '0');
      } catch (_) {}
      return enabled;
    })
    .catch(() => readStored())
    .finally(() => {
      inflightPromise = null;
    });

  return inflightPromise;
};

export function useMidtransEnabled() {
  const [midtransEnabled, setMidtransEnabled] = useState(() =>
    cachedValue !== null ? cachedValue : readStored()
  );

  useEffect(() => {
    let active = true;
    fetchMidtransEnabledOnce().then((val) => {
      if (active) setMidtransEnabled(val);
    });
    const handler = (ev) => {
      if (active && ev?.detail && typeof ev.detail.midtrans_enabled === 'boolean') {
        setMidtransEnabled(ev.detail.midtrans_enabled);
      }
    };
    window.addEventListener(EVENT_NAME, handler);
    return () => {
      active = false;
      window.removeEventListener(EVENT_NAME, handler);
    };
  }, []);

  return midtransEnabled;
}
