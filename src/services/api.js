// src/services/api.js
import axios from 'axios';

// ============================================================
// 🌐 API URL RESOLUTION
// ------------------------------------------------------------
// Priority:
//   1. REACT_APP_API_URL from .env (inlined by CRA at build)
//   2. Runtime detection fallback (Capacitor / localhost / prod)
//
// Why both? CRA inlines env vars at build time. If a Capacitor
// build fails to pick up .env (the bug that started all this),
// REACT_APP_API_URL will be `undefined` in the bundle — and the
// runtime check below guarantees the phone still gets prod.
// If .env IS present, it wins — so your env-based workflow is
// fully preserved.
//
// Capacitor ALWAYS forces prod unless you explicitly override
// via `localStorage.useLocalApi = '1'` — a phone can never reach
// your PC's localhost, so this is a hard requirement.
// ============================================================

const PROD_API_URL  = 'https://cbe-school-backend.vercel.app/api';
const LOCAL_API_URL = 'http://localhost:5000/api';

// 1. Env var (build-time, from .env / .env.production / .env.development)
const ENV_API_URL = (process.env.REACT_APP_API_URL || '').trim();

// 2. Runtime signals
const isCapacitor =
  typeof window !== 'undefined' &&
  (!!window.Capacitor ||
   window.location.protocol === 'capacitor:' ||
   window.location.protocol === 'ionic:');

const isLocalHostBrowser =
  !isCapacitor &&
  typeof window !== 'undefined' &&
  (window.location.hostname === 'localhost' ||
   window.location.hostname === '127.0.0.1');

// DevTools escape hatch (any browser, any host):
//   localStorage.setItem('useLocalApi', '1')   → force local
//   localStorage.removeItem('useLocalApi')     → back to default
const forceLocal =
  typeof localStorage !== 'undefined' &&
  localStorage.getItem('useLocalApi') === '1';

// ── Decide the base URL ─────────────────────────────────────
// Capacitor hard-overrides to prod (env vars are unreliable there).
// Everywhere else: env var first, then runtime detection.
let RAW_API_URL;

if (isCapacitor) {
  RAW_API_URL = forceLocal ? LOCAL_API_URL : PROD_API_URL;
} else if (forceLocal) {
  RAW_API_URL = LOCAL_API_URL;
} else if (ENV_API_URL) {
  // .env wins when present — preserves your existing workflow
  RAW_API_URL = ENV_API_URL;
} else if (isLocalHostBrowser) {
  RAW_API_URL = LOCAL_API_URL;
} else {
  RAW_API_URL = PROD_API_URL;
}

const API_URL = RAW_API_URL.replace(/\/+$/, '');

console.log(
  '🔧 Active API URL:', API_URL,
  `(env=${ENV_API_URL || '—'}, capacitor=${isCapacitor}, ` +
  `localBrowser=${isLocalHostBrowser}, forceLocal=${forceLocal}, ` +
  `mode=${process.env.REACT_APP_ENV || process.env.NODE_ENV || '—'})`
);

// Routes that legitimately take longer (cold start, email send, DB connect, etc.)
const SLOW_ROUTES = [
  '/auth/login',
  '/auth/admin/login',
  '/auth/admin/resend-code',
  '/auth/admin/verify',
  '/auth/verify-code',
  '/auth/send-verification',
  '/auth/signup',
  '/school/bursar/login',
  '/school/bursar/login-verify',
  '/school/lookup/',
  '/administrator/login-request',
  '/administrator/login-verify',
  '/administrator/register-school',
];

const isSlowRoute = (url = '') => SLOW_ROUTES.some((r) => url.includes(r));

const DB_ERROR_REGEX = /ECONNREFUSED|ENOTFOUND|MongoServerSelectionError|querySrv|MongoNetworkError/i;

const api = axios.create({
  baseURL: API_URL,
  headers: { 'Content-Type': 'application/json' },
  timeout: 45000,
  // ⚠️ withCredentials is intentionally OFF.
  // - You authenticate via `Authorization: Bearer <token>` (see interceptor below).
  // - Credentialed CORS (`withCredentials: true`) requires the backend to echo
  //   an exact origin; on Capacitor WebViews this frequently causes an instant
  //   preflight abort that Axios reports as `ECONNABORTED` in <1 s.
  // - Removing it eliminates that entire failure class with zero downside.
  withCredentials: false,
});

api.interceptors.request.use(
  (config) => {
    // ── Diagnostic: what are we actually sending? ─────────────────
    // Remove these two lines once the mobile login is confirmed working.
    config.metadata = { start: Date.now() };
    console.log(
      `[api REQ] ${config.method?.toUpperCase()} ${config.url} ` +
      `(baseURL=${config.baseURL}, timeout=${config.timeout}, ` +
      `creds=${config.withCredentials}, origin=${window.location.origin})`
    );

    const token =
      localStorage.getItem('token') || localStorage.getItem('superAdminToken');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    // Strip a duplicate /api if a caller passes it manually
    if (config.url && config.url.startsWith('/api/')) {
      config.url = config.url.slice(4);
    }
    if (isSlowRoute(config.url)) {
      config.timeout = 75000;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

let didBounceForAuth = false;

api.interceptors.response.use(
  (response) => {
    didBounceForAuth = false;
    return response;
  },
  (error) => {
    const url = error.config?.url || '';

    // ── Diagnostic: what actually happened? ─────────────────────
    // Remove once mobile login is confirmed working.
    console.log('[api ERR]', {
      url,
      code: error.code,
      message: error.message,
      status: error.response?.status,
      hasResponse: !!error.response,
      hasRequest: !!error.request,
      readyState: error.request?.readyState,
      elapsedMs: error.config?.metadata?.start
        ? Date.now() - error.config.metadata.start
        : 'n/a',
    });

    // ---- 1. Network-layer failures: never bounce -----------------
    if (
      error.code === 'ECONNABORTED' ||
      error.code === 'ERR_NETWORK' ||
      error.code === 'ERR_FAILED' ||
      error.message === 'Network Error' ||
      (!error.response && error.request)
    ) {
      console.warn(
        `[api] Network issue on ${url} (${error.code || error.message}) — keeping session`
      );
      return Promise.reject(error);
    }

    const status  = error.response?.status;
    const data    = error.response?.data || {};
    const code    = data.code;
    const message = data.message || '';

    // ---- 2. Explicit offline guard --------------------------------
    const isOffline =
      typeof navigator !== 'undefined' && navigator.onLine === false;

    // ---- 3. Server / DB failures: never bounce --------------------
    const isServerFailure = typeof status === 'number' && status >= 500;
    const isDbFailure =
      code === 'DB_ERROR' ||
      code === 'SERVER_ERROR' ||
      DB_ERROR_REGEX.test(message);

    if (isOffline || isServerFailure || isDbFailure) {
      console.warn(
        `[api] Suppressed auth bounce for ${url} ` +
          `(offline=${isOffline}, status=${status}, code=${code}) — keeping session`
      );
      return Promise.reject(error);
    }

    const isLoginPage =
      window.location.pathname === '/login' ||
      window.location.pathname === '/' ||
      window.location.pathname === '/sys-admin-login';
    const isVerificationPage = window.location.pathname.includes('verify');
    const isAuthRoute =
      url.includes('/auth/') ||
      url.includes('/school/bursar/login') ||
      url.includes('/administrator/login-');

    // ---- 4. Genuine 2-device revocation ---------------------------
    if (status === 401 && code === 'SESSION_REVOKED' && !isLoginPage) {
      if (!didBounceForAuth) {
        didBounceForAuth = true;
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        window.dispatchEvent(new CustomEvent('session-revoked'));
      }
      return Promise.reject(error);
    }

    // ---- 5. Normal 401 (expired token / bad credentials) ----------
    if (status === 401 && !isLoginPage && !isVerificationPage && !isAuthRoute) {
      if (!didBounceForAuth) {
        didBounceForAuth = true;
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        localStorage.removeItem('superAdminToken');
        window.location.href = '/login';
      }
    }

    return Promise.reject(error);
  }
);

export default api;