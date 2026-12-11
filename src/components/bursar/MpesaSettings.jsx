// src/components/bursar/MpesaSettings.jsx
import React, { useState, useEffect, useRef } from 'react';
import api from '../../services/api';
import toast from 'react-hot-toast';
import { FiSave, FiCheckCircle, FiAlertCircle, FiRefreshCw, FiShield, FiWifiOff } from 'react-icons/fi';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useDeviceDetection } from '../../hooks/useDeviceDetection';

/* ============================================================
   Cache settings (same React Query approach as the other bursar pages)
   ============================================================ */
const STALE_TIME = 60_000;               // data counts as fresh for 1 minute
const CACHE_TIME = 24 * 60 * 60 * 1000;  // keep the last good copy in memory for 24 hours
const VALIDATING_POLL_MS = 5_000;        // re-check status while Safaricom validation runs
const TX_POLL_MS = 60_000;               // pick up new M-PESA payments without a refresh
const TX_LIMIT = 20;
const EMPTY_LIST = [];

// Query keys. The Consumer Key / Secret / Passkey typed into this form live
// only in component state; they are never put in the cache.
const QK = {
  config: ['bursar', 'mpesa-config'],
  transactions: ['bursar', 'mpesa-transactions', TX_LIMIT],
};

// On very slow (2G) connections: load once, then refetch only on Refresh
// or after a change, instead of on every visit / window focus.
const cacheOptions = (slowNet) => ({
  staleTime: slowNet ? Infinity : STALE_TIME,
  gcTime: CACHE_TIME,
  refetchOnWindowFocus: !slowNet,
});

const isOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false;

const fmtSavedAt = (ts) =>
  ts ? new Date(ts).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '';

const requestErrorMessage = (err, fallback) =>
  err?.response
    ? err.response.data?.message || fallback
    : 'No response from the server. Tap Refresh to check the current status before trying again.';

// Non-secret fields that load() used to copy from the saved config into the form
const EDITABLE_FIELDS = ['paybill', 'shortcode', 'settlementBank'];
const editableFrom = (cfg) => ({
  paybill: cfg.paybill || '',
  shortcode: cfg.shortcode || '',
  settlementBank: cfg.settlementBank || '',
});

/* ============================================================
   Fetchers — throw on failure, so React Query keeps the last good
   copy instead of showing "Not configured" by mistake.
   ============================================================ */
const fetchMpesaConfig = async () => {
  const res = await api.get('/bursar/mpesa/config');
  if (res.data?.success === false) {
    throw new Error(res.data?.message || 'Failed to load M-PESA configuration');
  }
  return res.data?.data ?? null; // null = not configured yet
};

const fetchTransactions = async () => {
  const res = await api.get(`/bursar/mpesa/transactions?limit=${TX_LIMIT}`);
  if (res.data?.success === false) throw new Error(res.data?.message || 'Failed to load transactions');
  return res.data?.data || [];
};

/* ============================================================
   Small status UI
   ============================================================ */
const SavedDataNotice = ({ offline, savedAt }) => (
  <div className="bg-amber-50 border border-amber-200 text-amber-800 rounded-lg px-4 py-2 text-sm flex items-center gap-2">
    <FiWifiOff className="w-4 h-4 flex-shrink-0" />
    <span>
      {offline ? "You're offline." : "Couldn't reach the server."} Showing saved data
      {savedAt ? ` from ${fmtSavedAt(savedAt)}` : ''}. The latest changes may not be included.
    </span>
  </div>
);

const LoadProblem = ({ offline, what, onRetry }) => (
  <div className="text-center py-16 px-4">
    {offline ? (
      <FiWifiOff className="w-14 h-14 mx-auto text-amber-500 mb-3" />
    ) : (
      <FiAlertCircle className="w-14 h-14 mx-auto text-red-500 mb-3" />
    )}
    <h3 className="font-bold text-gray-800 mb-1">
      {offline ? "You're offline" : `Could not load ${what}`}
    </h3>
    <p className="text-sm text-gray-500 mb-4">
      {offline
        ? `There is no saved copy of the ${what} yet. Connect to the internet, then try again.`
        : 'Check your internet connection, then try again.'}
    </p>
    <button
      onClick={onRetry}
      className="bg-green-600 hover:bg-green-700 text-white px-4 py-2 rounded-lg text-sm font-semibold"
    >
      Try again
    </button>
  </div>
);

const MpesaSettings = () => {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    paybill: '', shortcode: '', settlementBank: '',
    consumerKey: '', consumerSecret: '', passkey: '',
  });

  /* ---------- Slow-network gate ---------- */
  const { isLowEnd, networkType } = useDeviceDetection();
  const slowNet = isLowEnd && ['slow-2g', '2g'].includes(networkType);

  /* ---------- Saved configuration (cached — replaces load()) ---------- */
  const configQuery = useQuery({
    queryKey: QK.config,
    queryFn: fetchMpesaConfig,
    ...cacheOptions(slowNet),
    placeholderData: (prev) => prev,
    // While Safaricom validation is running, check the status every few seconds
    refetchInterval: (query) => (query.state.data?.status === 'validating' ? VALIDATING_POLL_MS : false),
  });
  const cfg = configQuery.data; // undefined = not loaded yet, null = not configured
  const offline = configQuery.isPaused || isOffline();

  // Copy the saved PayBill / shortcode / bank into the form, as load() did,
  // but never overwrite something the bursar has typed since the last copy
  // (a background refresh must not wipe a half-edited field).
  const syncedRef = useRef(null);
  useEffect(() => {
    if (!cfg) return;
    const next = editableFrom(cfg);
    const prev = syncedRef.current;
    syncedRef.current = next;
    setForm((f) => {
      const merged = { ...f };
      EDITABLE_FIELDS.forEach((k) => {
        if (!prev || f[k] === prev[k]) merged[k] = next[k];
      });
      return merged;
    });
  }, [cfg]);

  // Returning this from a mutation callback keeps the button busy until
  // the status on screen has been reloaded.
  const reloadConfig = () => queryClient.invalidateQueries({ queryKey: QK.config });

  /* ---------- Save / validate / disable ---------- */
  // networkMode 'always': fail straight away when offline instead of
  // queueing the request and sending it later without the bursar knowing.
  const saveMutation = useMutation({
    mutationFn: (body) => api.post('/bursar/mpesa/config', body),
    networkMode: 'always',
    onSuccess: (res) => {
      toast.success(res.data?.message || 'Saved');
      setForm((f) => ({ ...f, consumerKey: '', consumerSecret: '', passkey: '' })); // clear for security
      return reloadConfig();
    },
  });

  const validateMutation = useMutation({
    mutationFn: () => api.post('/bursar/mpesa/validate'),
    networkMode: 'always',
    onSuccess: (res) => toast.success(res.data?.message || 'Validated'),
    onError: (e) => toast.error(requestErrorMessage(e, 'Validation failed'), { duration: 8000 }),
    // Reload after success *and* failure: status and lastValidationError change either way
    onSettled: () => reloadConfig(),
  });

  const disableMutation = useMutation({
    mutationFn: () => api.post('/bursar/mpesa/disable'),
    networkMode: 'always',
    onSuccess: () => {
      toast.success('Disabled');
      return reloadConfig();
    },
  });

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.paybill || !form.consumerKey || !form.consumerSecret || !form.passkey) {
      return toast.error('PayBill, Consumer Key, Consumer Secret and Passkey are all required');
    }
    if (isOffline()) {
      return toast.error("You're offline — settings NOT saved. Reconnect and try again.");
    }
    try {
      // Force production environment
      await saveMutation.mutateAsync({ ...form, environment: 'production' });
    } catch (err) {
      toast.error(requestErrorMessage(err, 'Save failed'));
    }
  };

  const handleValidate = () => {
    if (isOffline()) {
      return toast.error("You're offline — can't reach Safaricom. Reconnect and try again.");
    }
    validateMutation.mutate();
  };

  const handleDisable = async () => {
    if (!window.confirm('Disable M-PESA for this school?')) return;
    if (isOffline()) {
      return toast.error("You're offline — M-PESA NOT disabled. Reconnect and try again.");
    }
    try {
      await disableMutation.mutateAsync();
    } catch (err) {
      toast.error(requestErrorMessage(err, 'Failed to disable'));
    }
  };

  const handleRefresh = async () => {
    if (isOffline()) return toast.error("You're offline — showing saved data");
    queryClient.invalidateQueries({ queryKey: QK.transactions });
    const result = await configQuery.refetch();
    if (result.isError) toast.error('Could not refresh — showing last saved data');
    else toast.success('Refreshed');
  };

  /* ---------- Loading / error ---------- */
  if (configQuery.isLoading) return <div className="p-8 text-center text-gray-500">Loading…</div>;

  // Error screen only when nothing is cached. With a saved copy we render it.
  if (cfg === undefined) {
    return (
      <div className="max-w-3xl mx-auto bg-white rounded-xl shadow-sm border border-gray-200">
        <LoadProblem offline={offline} what="M-PESA settings" onRetry={() => configQuery.refetch()} />
      </div>
    );
  }

  const saving = saveMutation.isPending;
  const validating = validateMutation.isPending;
  const disabling = disableMutation.isPending;
  const showSavedNotice = configQuery.isError || configQuery.isPaused;

  const statusBadge = () => {
    if (!cfg) return <span className="bg-gray-100 text-gray-600 px-2 py-1 rounded text-xs">Not configured</span>;
    const map = {
      pending: ['bg-yellow-100 text-yellow-800', 'Pending'],
      validating: ['bg-blue-100 text-blue-800', 'Validating…'],
      validated: ['bg-emerald-100 text-emerald-800', 'Validated'],
      active: ['bg-emerald-100 text-emerald-800', 'Active'],
      disabled: ['bg-gray-200 text-gray-700', 'Disabled'],
      failed: ['bg-red-100 text-red-800', 'Failed'],
    };
    const [cls, label] = map[cfg.status] || ['bg-gray-100', cfg.status];
    return <span className={`${cls} px-2 py-1 rounded text-xs font-semibold`}>{label}</span>;
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
        <div className="flex items-start justify-between gap-3">
          <h1 className="text-xl font-bold text-gray-800 flex items-center gap-2">
            <FiShield className="text-emerald-600" /> M-PESA Payment Settings
          </h1>
          <button
            onClick={handleRefresh}
            disabled={configQuery.isFetching}
            className="bg-white border border-gray-300 text-gray-700 px-3 py-1.5 rounded-lg text-sm font-semibold hover:bg-gray-50 flex items-center gap-1.5 flex-shrink-0 disabled:opacity-50"
          >
            <FiRefreshCw className={`w-4 h-4 ${configQuery.isFetching ? 'animate-spin' : ''}`} />
            {configQuery.isFetching ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>
        <p className="text-sm text-gray-500 mt-1">
          Enter the credentials Safaricom sent you after your PayBill was approved.
          The system will validate them with Daraja before activating payments.
        </p>

        <div className="mt-4 flex items-center gap-3">
          <span className="text-xs text-gray-500">Status:</span>
          {statusBadge()}
          {cfg?.lastValidationError && (
            <span className="text-xs text-red-600 flex items-center gap-1">
              <FiAlertCircle /> {cfg.lastValidationError}
            </span>
          )}
        </div>
      </div>

      {/* Offline / server unreachable: the status above is the saved copy */}
      {showSavedNotice && <SavedDataNotice offline={offline} savedAt={configQuery.dataUpdatedAt} />}

      {/* Step 1 */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
        <h2 className="font-bold text-gray-800 mb-3">1. PayBill & Settlement</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-1">Dedicated PayBill Number *</label>
            <input
              type="text" value={form.paybill}
              onChange={(e) => setForm({ ...form, paybill: e.target.value.replace(/\D/g, '') })}
              placeholder="e.g. 654321"
              className="w-full p-3 border rounded-lg font-mono"
              maxLength={7}
            />
          </div>
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-1">Shortcode</label>
            <input
              type="text" value={form.shortcode}
              onChange={(e) => setForm({ ...form, shortcode: e.target.value.replace(/\D/g, '') })}
              placeholder="Usually same as PayBill"
              className="w-full p-3 border rounded-lg font-mono"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-sm font-semibold text-gray-700 mb-1">Settlement Bank</label>
            <input
              type="text" value={form.settlementBank}
              onChange={(e) => setForm({ ...form, settlementBank: e.target.value })}
              placeholder="e.g. I&M Bank"
              className="w-full p-3 border rounded-lg"
            />
          </div>
        </div>
      </div>

      {/* Step 2 */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
        <h2 className="font-bold text-gray-800 mb-1">2. Safaricom Credentials</h2>
        <p className="text-xs text-gray-500 mb-3">
          These are the exact credentials Safaricom issued for this PayBill. They're encrypted before storage.
        </p>
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-1">Consumer Key *</label>
            <input
              type="password" value={form.consumerKey}
              onChange={(e) => setForm({ ...form, consumerKey: e.target.value })}
              placeholder={cfg?.hasConsumerKey ? '•••• saved — re-enter to replace' : 'Paste from Safaricom email'}
              className="w-full p-3 border rounded-lg font-mono text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-1">Consumer Secret *</label>
            <input
              type="password" value={form.consumerSecret}
              onChange={(e) => setForm({ ...form, consumerSecret: e.target.value })}
              placeholder={cfg?.hasConsumerSecret ? '•••• saved — re-enter to replace' : 'Paste from Safaricom email'}
              className="w-full p-3 border rounded-lg font-mono text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-1">STK Push Passkey *</label>
            <input
              type="password" value={form.passkey}
              onChange={(e) => setForm({ ...form, passkey: e.target.value })}
              placeholder={cfg?.hasPasskey ? '•••• saved — re-enter to replace' : 'Paste from Safaricom email'}
              className="w-full p-3 border rounded-lg font-mono text-sm"
            />
          </div>
        </div>
      </div>

      {/* Step 3 */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
        <h2 className="font-bold text-gray-800 mb-3">3. Save & Validate</h2>
        <div className="flex flex-wrap gap-3">
          <button
            onClick={handleSave} disabled={saving}
            className="bg-emerald-600 text-white px-4 py-2 rounded-lg font-semibold flex items-center gap-2 disabled:opacity-50"
          >
            {saving ? <><FiRefreshCw className="animate-spin" /> Saving…</> : <><FiSave /> Save Configuration</>}
          </button>
          <button
            onClick={handleValidate} disabled={validating || !cfg}
            className="bg-blue-600 text-white px-4 py-2 rounded-lg font-semibold flex items-center gap-2 disabled:opacity-50"
          >
            {validating ? <><FiRefreshCw className="animate-spin" /> Validating…</> : <><FiCheckCircle /> Validate with Safaricom</>}
          </button>
          {cfg?.status === 'active' && (
            <button
              onClick={handleDisable} disabled={disabling}
              className="bg-red-600 text-white px-4 py-2 rounded-lg font-semibold flex items-center gap-2 disabled:opacity-50"
            >
              {disabling ? <><FiRefreshCw className="animate-spin" /> Disabling…</> : 'Disable M-PESA'}
            </button>
          )}
        </div>
        {cfg?.lastValidatedAt && (
          <p className="text-xs text-gray-500 mt-3">
            Last validated: {new Date(cfg.lastValidatedAt).toLocaleString()}
          </p>
        )}
      </div>

      {/* Recent transactions */}
      <RecentTransactions slowNet={slowNet} />
    </div>
  );
};

// Cached and polled every minute (like the teacher dashboard's unread count),
// so new payments appear on their own and the last list stays visible offline.
const RecentTransactions = ({ slowNet = false }) => {
  const { data: txs = EMPTY_LIST } = useQuery({
    queryKey: QK.transactions,
    queryFn: fetchTransactions,
    ...cacheOptions(slowNet),
    refetchInterval: slowNet ? false : TX_POLL_MS,
    placeholderData: (prev) => prev,
  });

  if (txs.length === 0) return null;

  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
      <h2 className="font-bold text-gray-800 mb-3">Recent M-PESA Transactions</h2>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-gray-600">
            <tr>
              <th className="px-3 py-2 text-left">Date</th>
              <th className="px-3 py-2 text-left">Receipt</th>
              <th className="px-3 py-2 text-left">Account</th>
              <th className="px-3 py-2 text-right">Amount</th>
              <th className="px-3 py-2 text-center">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {txs.map((t) => (
              <tr key={t._id}>
                <td className="px-3 py-2 text-xs">{new Date(t.createdAt).toLocaleString()}</td>
                <td className="px-3 py-2 font-mono text-xs">{t.mpesaReceiptNumber || '—'}</td>
                <td className="px-3 py-2 font-mono text-xs">{t.billRefNumber || '—'}</td>
                <td className="px-3 py-2 text-right font-semibold">KSh {Number(t.amount || 0).toLocaleString()}</td>
                <td className="px-3 py-2 text-center">
                  <span className={`px-2 py-0.5 rounded text-xs font-semibold ${
                    t.status === 'success' ? 'bg-green-100 text-green-700'
                    : t.status === 'pending' ? 'bg-yellow-100 text-yellow-700'
                    : 'bg-red-100 text-red-700'
                  }`}>{t.status}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default MpesaSettings;