import { useState, useEffect } from 'react';
import axios from 'axios';

const STORAGE_KEY = 'epesantren_midtrans_enabled';
const EVENT_NAME = 'epesantren_payment_config_changed';

const SNAP_PROD_URL = 'https://app.midtrans.com/snap/snap.js';
const SNAP_SANDBOX_URL = 'https://app.sandbox.midtrans.com/snap/snap.js';

let cachedValue = null;
let inflightPromise = null;
let cachedSnapMeta = { isProd: null, clientKey: '', snapScriptUrl: '' };
let activeScriptUrl = '';
let scriptLoadPromise = null;

const readStored = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === '1') return true;
    if (raw === '0') return false;
  } catch (_) {}
  return false; // Default hidden!
};

export async function ensureMidtransSnapLoaded({
  paymentUrl = '',
  isProd = null,
  clientKey = '',
  snapScriptUrl = ''
} = {}) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return null;

  const urlStr = String(paymentUrl || '').toLowerCase();
  let targetIsProd = null;
  if (urlStr.includes('sandbox.midtrans.com')) {
    targetIsProd = false;
  } else if (urlStr.includes('app.midtrans.com')) {
    targetIsProd = true;
  } else if (typeof isProd === 'boolean') {
    targetIsProd = isProd;
  } else {
    if (cachedSnapMeta.isProd === null) {
      await fetchMidtransEnabledOnce();
    }
    targetIsProd = Boolean(cachedSnapMeta.isProd);
  }

  const defaultScriptUrl = targetIsProd ? SNAP_PROD_URL : SNAP_SANDBOX_URL;
  const customMatchesEnv =
    snapScriptUrl &&
    ((targetIsProd && snapScriptUrl.includes('app.midtrans.com')) ||
      (!targetIsProd && snapScriptUrl.includes('sandbox.midtrans.com')));
  const targetUrl = customMatchesEnv ? snapScriptUrl : defaultScriptUrl;
  const targetKey = clientKey || cachedSnapMeta.clientKey || '';

  if (activeScriptUrl === targetUrl && window.snap && typeof window.snap.pay === 'function') {
    return window.snap;
  }
  if (scriptLoadPromise && activeScriptUrl === targetUrl) {
    return scriptLoadPromise;
  }

  // Hapus script snap.js mode lain agar tidak bentrok Sandbox vs Production
  const existingScripts = document.querySelectorAll('script[src*="midtrans.com/snap/snap.js"]');
  existingScripts.forEach((sc) => {
    if (sc.getAttribute('src') !== targetUrl && sc.src !== targetUrl) {
      sc.remove();
    }
  });
  if (activeScriptUrl && activeScriptUrl !== targetUrl) {
    try {
      delete window.snap;
    } catch (_) {
      window.snap = undefined;
    }
  }

  activeScriptUrl = targetUrl;
  scriptLoadPromise = new Promise((resolve) => {
    let settled = false;
    const finish = (val) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };

    const existingSame = document.querySelector(`script[src="${targetUrl}"]`);
    if (existingSame) {
      if (window.snap && typeof window.snap.pay === 'function') {
        finish(window.snap);
        return;
      }
      existingSame.addEventListener('load', () => finish(window.snap || null), { once: true });
      existingSame.addEventListener('error', () => finish(null), { once: true });
      setTimeout(() => finish(window.snap || null), 8000);
      return;
    }

    const script = document.createElement('script');
    script.type = 'text/javascript';
    script.src = targetUrl;
    script.async = true;
    if (targetKey) {
      script.setAttribute('data-client-key', targetKey);
    }
    script.setAttribute('data-nwf-midtrans-snap', '1');
    script.onload = () => finish(window.snap || null);
    script.onerror = () => finish(null);
    document.head.appendChild(script);
    setTimeout(() => finish(window.snap || null), 8000);
  }).finally(() => {
    scriptLoadPromise = null;
  });

  return scriptLoadPromise;
}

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
      const cfg = res.data?.data || {};
      const enabled = Boolean(cfg.midtrans_enabled);
      cachedValue = enabled;
      if (typeof cfg.midtrans_is_production === 'boolean') {
        cachedSnapMeta = {
          isProd: cfg.midtrans_is_production,
          clientKey: cfg.midtrans_client_key || '',
          snapScriptUrl: cfg.midtrans_snap_script_url || ''
        };
      }
      if (enabled) {
        ensureMidtransSnapLoaded({
          isProd: cachedSnapMeta.isProd,
          clientKey: cachedSnapMeta.clientKey,
          snapScriptUrl: cachedSnapMeta.snapScriptUrl
        }).catch(() => {});
      }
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
