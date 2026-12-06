// 1_frontend/src/config.ts
export const DEV_MODE_STORAGE_KEY = 'mlp_tcg_dev_mode';

const PROD_API_URL = 'https://mlp-tcg-engine.onrender.com';
const PROD_WS_URL = 'wss://mlp-tcg-engine.onrender.com';

const LOCAL_API_URL = 'http://localhost:3001';
const LOCAL_WS_URL = 'ws://localhost:3001';

function isLocalHostname(): boolean {
  if (typeof window === 'undefined') return false;
  return window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
}

export function isDevMode(): boolean {
  if (typeof window !== 'undefined') {
    try {
      const stored = window.localStorage.getItem(DEV_MODE_STORAGE_KEY);
      if (stored === 'true') return true;
      if (stored === 'false') return false;
    } catch {
      // Ignore storage access errors
    }
  }
  return String(import.meta.env.VITE_DEFAULT_DEV_MODE || '').toLowerCase() === 'true';
}

export function setDevMode(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(DEV_MODE_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage write errors
  }
}

export function getApiBaseUrl(devMode: boolean = isDevMode()): string {
  if (devMode) {
    return (
      import.meta.env.VITE_DEV_API_BASE_URL ||
      import.meta.env.VITE_DEV_API_URL ||
      (isLocalHostname() ? LOCAL_API_URL : PROD_API_URL)
    );
  }

  return (
    import.meta.env.VITE_API_BASE_URL ||
    import.meta.env.VITE_API_URL ||
    (isLocalHostname() ? LOCAL_API_URL : PROD_API_URL)
  );
}

export function getWsBaseUrl(devMode: boolean = isDevMode()): string {
  if (devMode) {
    return (
      import.meta.env.VITE_DEV_WS_URL ||
      getApiBaseUrl(true).replace(/^https:/i, 'wss:').replace(/^http:/i, 'ws:')
    );
  }

  return (
    import.meta.env.VITE_WS_URL ||
    getApiBaseUrl(false).replace(/^https:/i, 'wss:').replace(/^http:/i, 'ws:')
  );
}

export const API_BASE_URL = getApiBaseUrl();
export const WS_BASE_URL = getWsBaseUrl();

const config = {
  get API_BASE_URL() {
    return getApiBaseUrl();
  },
  get WS_BASE_URL() {
    return getWsBaseUrl();
  },
  DEV_MODE_STORAGE_KEY,
  isDevMode,
  setDevMode,
  getApiBaseUrl,
  getWsBaseUrl,
};

export default config;