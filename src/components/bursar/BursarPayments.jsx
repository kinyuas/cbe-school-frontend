// src/components/bursar/BursarPayments.jsx
import React, { useState, useEffect, useMemo } from 'react';
import api from '../../services/api';
import toast from 'react-hot-toast';
import {
  FiSearch, FiPlus, FiX, FiEye, FiUser, FiCalendar, FiCheckCircle, FiTrendingUp,
  FiMessageSquare, FiSend, FiDollarSign, FiRefreshCw, FiAlertCircle, FiUsers, FiWifiOff,
} from 'react-icons/fi';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useDeviceDetection } from '../../hooks/useDeviceDetection';

const fmtMoney = (v) => `KSh ${Number(v || 0).toLocaleString()}`;
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString() : '-');
const fmtTime = (d) => (d ? new Date(d).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '-');

const CLASS_ORDER = [
  'Play Group', 'Pre-Primary 1', 'Pre-Primary 2',
  'Grade 1', 'Grade 2', 'Grade 3', 'Grade 4', 'Grade 5', 'Grade 6',
  'Grade 7', 'Grade 8', 'Grade 9', 'Grade 10', 'Grade 11', 'Grade 12'
];
const classOrder = (n) => {
  const i = CLASS_ORDER.indexOf(n);
  return i === -1 ? 999 : i;
};

const TERMS = ['Term 1', 'Term 2', 'Term 3'];
const TERM_IDX = { 'Term 1': 0, 'Term 2': 1, 'Term 3': 2 };

/* ============================================================
   Cache settings (same React Query approach as TeacherDashboard)
   ============================================================ */
const STALE_TIME = 60_000;               // data counts as fresh for 1 minute
const CACHE_TIME = 24 * 60 * 60 * 1000;  // keep the last good copy in memory for 24 hours
const SMS_POLL_MS = 60_000;              // M-Pesa top-ups land within ~1 min
const EMPTY_LIST = [];
const EMPTY_MAP = {};

// Query keys. 'school-classes' is shared with BursarClassFees (same fetcher,
// same shape). 'fee-stats' belongs to BursarDashboard and is invalidated here
// after a payment so the dashboard totals are current next time it opens.
const QK = {
  classes: ['bursar', 'school-classes'],
  pupils: ['bursar', 'pupils'],
  feesLedger: (year) => ['bursar', 'fees-ledger', year],
  allFeesLedgers: ['bursar', 'fees-ledger'],
  allFeeStats: ['bursar', 'fee-stats'],
  sms: ['bursar', 'sms-account-info'],
};

// On very slow (2G) connections: load once, then refetch only on Refresh
// or after a change, instead of on every visit / window focus.
const cacheOptions = (slowNet) => ({
  staleTime: slowNet ? Infinity : STALE_TIME,
  gcTime: CACHE_TIME,
  refetchOnWindowFocus: !slowNet,
});

const ledgerYears = (currentYear) => [currentYear - 2, currentYear - 1, currentYear, currentYear + 1];

const isOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false;

const fmtSavedAt = (ts) =>
  ts ? new Date(ts).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '';

const oldest = (...stamps) => {
  const s = stamps.filter(Boolean);
  return s.length ? Math.min(...s) : 0;
};

const saveErrorMessage = (err, fallback) =>
  err?.response
    ? err.response.data?.message || fallback
    : 'No response from the server. Tap Refresh to check whether it was saved before trying again.';

/* ============================================================
   Fetchers — throw on failure, so React Query keeps the last good
   copy on screen instead of replacing it with empty lists.
   ============================================================ */
const fetchSchoolClasses = async () => {
  const res = await api.get('/school/settings');
  if (!res.data?.success) throw new Error(res.data?.message || 'Failed to load classes');
  return (res.data.data?.classes || [])
    .filter(c => c.isActive !== false)
    .map(c => c.name)
    .sort((a, b) => classOrder(a) - classOrder(b));
};

const fetchPupils = async () => {
  const res = await api.get('/pupils');
  if (res.data?.success === false) throw new Error(res.data?.message || 'Failed to load students');
  return res.data?.data || [];
};

// Same logic as the old loadData(): all four years in parallel, grouped by student.
const fetchFeeMap = async (years) => {
  const responses = await Promise.all(years.map(y => api.get(`/fees?year=${y}`)));

  const feeMap = {};
  responses.forEach(res => {
    if (res.data?.success) {
      (res.data.data || []).forEach(f => {
        const sid = f.studentId?._id || f.studentId;
        if (!sid) return;
        if (!feeMap[sid]) feeMap[sid] = [];
        feeMap[sid].push(f);
      });
    }
  });
  return feeMap;
};

const fetchSmsAccountInfo = async () => {
  const res = await api.get('/sms/account-info');
  if (!res.data?.success) throw new Error(res.data?.message || 'Failed to load SMS balance');
  return res.data.data ?? null;
};

// ============================================================
// Ledger calculation (moved to module scope so filteredStudents
// useMemo can call it without re-creating it on every render)
// ============================================================
const calculateStudentLedger = (docs, focusYear) => {
  if (!docs || docs.length === 0) {
    return { totalExpected: 0, totalPaid: 0, balance: 0, priorCredit: 0, termRows: [], payments: [] };
  }

  let priorArrears = 0;
  let priorCredit = 0;

  docs.filter(d => d.year < focusYear).forEach(doc => {
    const startIdx = TERM_IDX[doc.termJoined || 'Term 1'];
    const t1 = startIdx <= 0 ? (doc.feeStructure?.term1 || 0) : 0;
    const t2 = startIdx <= 1 ? (doc.feeStructure?.term2 || 0) : 0;
    const t3 = startIdx <= 2 ? (doc.feeStructure?.term3 || 0) : 0;

    const expected = t1 + t2 + t3;
    const paid = (doc.payments || []).reduce((s, p) => s + (Number(p.amount) || 0), 0);
    const balance = expected - paid;

    if (balance > 0) priorArrears += balance;
    else if (balance < 0) priorCredit += Math.abs(balance);
  });

  const focusDoc = docs.find(d => d.year === focusYear);
  const startIdx = TERM_IDX[focusDoc?.termJoined || 'Term 1'];

  const t1 = startIdx <= 0 ? (focusDoc?.feeStructure?.term1 || 0) : 0;
  const t2 = startIdx <= 1 ? (focusDoc?.feeStructure?.term2 || 0) : 0;
  const t3 = startIdx <= 2 ? (focusDoc?.feeStructure?.term3 || 0) : 0;
  const focusExpected = t1 + t2 + t3;

  const focusPayments = (focusDoc?.payments || []).filter(p => Number(p.year) === focusYear);

  const seen = new Set();
  const uniquePayments = [];
  focusPayments.forEach(p => {
    const key = `${p.receiptNumber}__${p.date}__${p.amount}`;
    if (!seen.has(key)) {
      seen.add(key);
      uniquePayments.push(p);
    }
  });

  uniquePayments.sort((a, b) => new Date(a.date) - new Date(b.date));
  const focusPaid = uniquePayments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);

  let pool = focusPaid + priorCredit;
  let currentArrears = priorArrears;
  const termRows = [];

  if (currentArrears > 0) {
    const applied = Math.min(pool, currentArrears);
    pool -= applied;
    currentArrears -= applied;
    termRows.push({
      term: `Arrears (Year < ${focusYear})`,
      expected: priorArrears,
      applied,
      status: currentArrears === 0 ? 'Cleared' : (applied > 0 ? 'Partial' : 'Pending'),
      isPrior: true
    });
  } else if (priorCredit > 0) {
    termRows.push({
      term: `Prior Credit (Year < ${focusYear})`,
      expected: 0,
      applied: 0,
      status: 'Credit Added',
      isPrior: true,
      creditAmount: priorCredit
    });
  }

  const termAmounts = [t1, t2, t3];
  for (let i = 0; i < 3; i++) {
    const expected = termAmounts[i];
    const applied = Math.min(pool, expected);
    pool -= applied;

    termRows.push({
      term: TERMS[i],
      expected,
      applied,
      status: applied >= expected && expected > 0 ? 'Cleared'
            : (applied > 0 ? 'Partial'
            : (expected === 0 ? (i < startIdx ? 'Not Joined' : 'Not Set') : 'Pending')),
      isPrior: false
    });
  }

  const totalExpected = priorArrears + focusExpected;
  const totalAvailable = focusPaid + priorCredit;
  const balance = totalExpected - totalAvailable;

  return {
    totalExpected,
    totalPaid: focusPaid,
    priorCredit,
    balance,
    termRows,
    payments: uniquePayments.reverse()
  };
};

/* ============================================================
   Small status UI
   ============================================================ */
const SavedDataNotice = ({ offline, savedAt }) => (
  <div className="bg-amber-50 border border-amber-200 text-amber-800 rounded-lg px-4 py-2 text-sm flex items-center gap-2">
    <FiWifiOff className="w-4 h-4 flex-shrink-0" />
    <span>
      {offline ? "You're offline." : "Couldn't reach the server."} Showing saved data
      {savedAt ? ` from ${fmtSavedAt(savedAt)}` : ''}. Recent payments may not be included.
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

// ============================================================
// 🆕 SMS BALANCE BANNER (Matches Admin Portal Style)
// Cached like the rest of the page and polled every minute (like the
// teacher dashboard's unread-messages count), so M-Pesa top-ups appear
// without a refresh and the last known balance stays visible offline.
// ============================================================
const SmsBalanceBanner = ({ slowNet = false }) => {
  const { data: accountInfo } = useQuery({
    queryKey: QK.sms,
    queryFn: fetchSmsAccountInfo,
    ...cacheOptions(slowNet),
    refetchInterval: slowNet ? false : SMS_POLL_MS,
    placeholderData: (prev) => prev,
  });

  if (!accountInfo) return null;

  const sellPrice = accountInfo.sellPrice || 1.20;
  const paybill = accountInfo.provider?.paybill || accountInfo.provider?.tillNumber || '525900';
  const accountNumber = accountInfo.provider?.accountNumber || '';
  const low = accountInfo.creditBalance < 50;

  return (
    <div className={`border rounded-xl p-4 transition-colors ${low ? 'bg-red-50 border-red-200' : 'bg-gradient-to-r from-emerald-50 to-blue-50 border-emerald-200'}`}>
      <div className="flex flex-col md:flex-row justify-between gap-4">
        <div>
          <p className={`text-xs uppercase font-semibold ${low ? 'text-red-500' : 'text-gray-500'}`}>SMS Credits Balance</p>
          <p className={`text-2xl font-bold ${low ? 'text-red-700' : 'text-emerald-700'}`}>
            {accountInfo.creditBalance} SMS
          </p>
          <p className="text-[10px] text-gray-500 mt-1">
            Sell price: <strong>KSH {sellPrice}</strong>/SMS · Provider: {accountInfo.provider?.name || 'Africa\'s Talking'}
          </p>
        </div>
        <div className="text-xs text-gray-600 space-y-1 md:text-right">
          <p className="font-semibold text-gray-800">Buy more SMS via M-Pesa</p>
          <p>Paybill: <strong className="text-emerald-700 text-sm">{paybill}</strong></p>
          {accountNumber && (
            <p>Account: <strong className="text-emerald-700 font-mono text-sm">{accountNumber}</strong></p>
          )}
          <p className="text-[10px] text-gray-400">→ Credits appear automatically within ~1 min</p>
        </div>
      </div>
      <p className="text-[10px] text-gray-500 mt-2 italic border-t border-black/5 pt-2">
        Account Number MUST be your exact school code — that's how the system knows which school to credit.
      </p>
    </div>
  );
};

// ============================================================
// SINGLE PUPIL SMS MODAL — BURSAR (uses /fees/sms/*)
// ============================================================
const SingleSmsModal = ({ student, filterYear, onClose, onSent }) => {
  const [template, setTemplate] = useState(
    `Dear {name}, fee balance for {admNo} ({class}) is {balance}. Kindly clear to avoid penalties.`
  );
  const [estimate, setEstimate] = useState(null);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!template.trim()) { setEstimate(null); return; }
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await api.post('/fees/sms/estimate', {
          mode: 'pupils',
          pupilIds: [student._id],
          template,
        });
        if (res.data?.success) setEstimate(res.data.data);
      } catch (e) {
        setEstimate(null);
        if (e.response?.status !== 400) {
          console.warn('estimate error:', e.response?.data?.message || e.message);
        }
      } finally {
        setLoading(false);
      }
    }, 400);
    return () => clearTimeout(t);
  }, [template, student._id]);

  const handleSend = async () => {
    if (!template.trim()) return toast.error('Enter a message');
    if (!estimate) return toast.error('Wait for cost estimate');
    if (!window.confirm(
      `Send SMS to parent of ${student.name}? Cost ≈ KSH ${estimate.totalCost.toFixed(2)}`
    )) return;

    setSending(true);
    try {
      const res = await api.post('/fees/sms/send', {
        mode: 'pupils',
        pupilIds: [student._id],
        template,
      });
      if (res.data?.success) {
        toast.success(res.data.message);
        onSent?.(res.data?.data?.creditBalance);
        onClose();
      } else {
        toast.error(res.data?.message || 'Send failed');
      }
    } catch (e) {
      if (e.response?.data?.code === 'INSUFFICIENT_CREDIT') {
        toast.error(e.response.data.message, { duration: 7000 });
      } else {
        toast.error(e.response?.data?.message || 'Send failed');
      }
    } finally {
      setSending(false);
    }
  };

  const previewMsg = estimate?.preview?.[0]?.message;

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden">
        <div className="bg-gray-900 px-6 py-4 flex justify-between items-center text-white">
          <div>
            <h2 className="text-lg font-bold flex items-center gap-2">
              <FiMessageSquare /> Send Fee SMS to Parent
            </h2>
            <p className="text-xs text-gray-400">
              {student.name} · {student.admNo} · {student.class} · Fees {filterYear}
            </p>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-white">
            <FiX className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 text-xs text-blue-800">
            <strong>Tokens you can use:</strong>
            <code className="mx-1 px-1 bg-white rounded">{"{name}"}</code>
            <code className="mx-1 px-1 bg-white rounded">{"{admNo}"}</code>
            <code className="mx-1 px-1 bg-white rounded">{"{class}"}</code>
            <code className="mx-1 px-1 bg-white rounded">{"{stream}"}</code>
            <code className="mx-1 px-1 bg-white rounded">{"{balance}"}</code>
            <code className="mx-1 px-1 bg-white rounded">{"{parentName}"}</code>
            <p className="mt-1">School name is added automatically.</p>
          </div>

          <textarea
            value={template}
            onChange={(e) => setTemplate(e.target.value)}
            rows={4}
            className="w-full border rounded-lg px-3 py-2 text-sm"
            maxLength={400}
          />

          {loading && <p className="text-xs text-gray-400">Calculating...</p>}

          {estimate && (
            <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-3 text-xs">
              <p className="font-bold text-yellow-800 mb-1 flex items-center gap-1">
                <FiDollarSign /> Cost Estimate
              </p>
              <div className="grid grid-cols-2 gap-1 text-yellow-900">
                <div>Recipients: <strong>{estimate.recipients}</strong></div>
                <div>SMS parts: <strong>{estimate.totalSmsParts}</strong></div>
                <div>Cost/SMS: <strong>KSH {estimate.costPerSms}</strong></div>
                <div>Total: <strong>KSH {estimate.totalCost.toFixed(2)}</strong></div>
              </div>
              <div className="mt-1 text-[11px] text-gray-600">
                Credit balance after: <strong>{estimate.creditBalance - estimate.totalSmsParts}</strong>
              </div>
              {estimate.skipped > 0 && (
                <p className="text-red-600 mt-1 flex items-center gap-1">
                  <FiAlertCircle /> {estimate.skipped} skipped (no valid phone)
                </p>
              )}
              {!estimate.canAfford && (
                <p className="text-red-600 mt-1 flex items-center gap-1 font-semibold">
                  <FiAlertCircle /> Insufficient credits — top up via M-Pesa first
                </p>
              )}
              {previewMsg && (
                <div className="mt-2 bg-white border border-yellow-100 rounded p-2 text-[11px] text-gray-700 break-words">
                  <strong>Preview:</strong> {previewMsg}
                </div>
              )}
            </div>
          )}

          <button
            onClick={handleSend}
            disabled={sending || !estimate || estimate.recipients === 0 || !estimate.canAfford}
            className="w-full py-3 rounded-lg bg-gradient-to-r from-green-600 to-blue-600 text-white font-bold text-sm disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {sending
              ? <><FiRefreshCw className="animate-spin" /> Sending...</>
              : <><FiSend /> Send SMS</>}
          </button>
        </div>
      </div>
    </div>
  );
};

// ============================================================
// BULK SMS MODAL — BURSAR (uses /fees/sms/*)
// ============================================================
const BulkSmsModal = ({ students, filterYear, onClose, onSent }) => {
  const [template, setTemplate] = useState(
    `Dear {name}, fee balance for {admNo} ({class}) is {balance}. Kindly clear to avoid penalties.`
  );
  const [estimate, setEstimate] = useState(null);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);

  const pupilIds = useMemo(() => students.map((s) => s._id), [students]);

  useEffect(() => {
    if (!template.trim() || pupilIds.length === 0) { setEstimate(null); return; }
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await api.post('/fees/sms/estimate', {
          mode: 'pupils',
          pupilIds,
          template,
        });
        if (res.data?.success) setEstimate(res.data.data);
      } catch (e) {
        setEstimate(null);
        if (e.response?.status !== 400) {
          console.warn('estimate error:', e.response?.data?.message || e.message);
        }
      } finally {
        setLoading(false);
      }
    }, 500);
    return () => clearTimeout(t);
  }, [template, pupilIds]);

  const handleSend = async () => {
    if (!template.trim()) return toast.error('Enter a message');
    if (!estimate) return toast.error('Wait for estimate');
    if (!estimate.canAfford) {
      return toast.error('Insufficient SMS credits — top up via M-Pesa first');
    }
    if (!window.confirm(
      `Send SMS to ${estimate.recipients} parents for KSH ${estimate.totalCost.toFixed(2)}?`
    )) return;

    setSending(true);
    try {
      const res = await api.post('/fees/sms/send', {
        mode: 'pupils',
        pupilIds,
        template,
      });
      if (res.data?.success) {
        toast.success(res.data.message);
        onSent?.(res.data?.data?.creditBalance);
        onClose();
      } else {
        toast.error(res.data?.message || 'Send failed');
      }
    } catch (e) {
      if (e.response?.data?.code === 'INSUFFICIENT_CREDIT') {
        toast.error(e.response.data.message, { duration: 7000 });
      } else {
        toast.error(e.response?.data?.message || 'Send failed');
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl w-full max-w-xl shadow-2xl overflow-hidden">
        <div className="bg-gray-900 px-6 py-4 flex justify-between items-center text-white">
          <div>
            <h2 className="text-lg font-bold flex items-center gap-2">
              <FiUsers /> Bulk Fee SMS — {students.length} students
            </h2>
            <p className="text-xs text-gray-400">
              One personalised SMS per parent · Fees year {filterYear}
            </p>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-white">
            <FiX className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 text-xs text-blue-800">
            <strong>Tokens:</strong>
            <code className="mx-1 px-1 bg-white rounded">{"{name}"}</code>
            <code className="mx-1 px-1 bg-white rounded">{"{admNo}"}</code>
            <code className="mx-1 px-1 bg-white rounded">{"{class}"}</code>
            <code className="mx-1 px-1 bg-white rounded">{"{balance}"}</code>
          </div>

          <textarea
            value={template}
            onChange={(e) => setTemplate(e.target.value)}
            rows={4}
            className="w-full border rounded-lg px-3 py-2 text-sm"
            maxLength={400}
          />

          {loading && <p className="text-xs text-gray-400">Calculating...</p>}

          {estimate && (
            <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-3 text-xs">
              <p className="font-bold text-yellow-800 mb-1 flex items-center gap-1">
                <FiDollarSign /> Cost Estimate
              </p>
              <div className="grid grid-cols-2 gap-1 text-yellow-900">
                <div>Recipients: <strong>{estimate.recipients}</strong></div>
                <div>Skipped: <strong>{estimate.skipped}</strong></div>
                <div>Total SMS: <strong>{estimate.totalSmsParts}</strong></div>
                <div>Total: <strong>KSH {estimate.totalCost.toFixed(2)}</strong></div>
              </div>
              <div className="mt-1 text-[11px] text-gray-600">
                Credit balance after: <strong>{estimate.creditBalance - estimate.totalSmsParts}</strong>
              </div>
              {!estimate.canAfford && (
                <p className="text-red-600 mt-1 flex items-center gap-1 font-semibold">
                  <FiAlertCircle /> Insufficient credits — top up via M-Pesa first
                </p>
              )}
            </div>
          )}

          <button
            onClick={handleSend}
            disabled={sending || !estimate || estimate.recipients === 0 || !estimate.canAfford}
            className="w-full py-3 rounded-lg bg-gradient-to-r from-green-600 to-blue-600 text-white font-bold text-sm disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {sending
              ? <><FiRefreshCw className="animate-spin" /> Sending...</>
              : <><FiSend /> Send Bulk SMS</>}
          </button>
        </div>
      </div>
    </div>
  );
};

// ============================================================
// MAIN COMPONENT
// ============================================================
const BursarPayments = () => {
  const currentYear = new Date().getFullYear();
  const YEARS = ledgerYears(currentYear);
  const queryClient = useQueryClient();

  // Filters
  const [search, setSearch] = useState('');
  const [filterClass, setFilterClass] = useState('');
  const [filterYear, setFilterYear] = useState(currentYear);
  // 🆕 Fee-status filter: 'all' | 'with_balance' | 'cleared'
  const [filterFeeStatus, setFilterFeeStatus] = useState('all');

  // Modals
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [showViewModal, setShowViewModal] = useState(false);
  const [selectedStudent, setSelectedStudent] = useState(null);

  // SMS Modals
  const [showSmsModal, setShowSmsModal] = useState(false);
  const [smsTargetStudent, setSmsTargetStudent] = useState(null);
  const [showBulkSmsModal, setShowBulkSmsModal] = useState(false);

  // Forms
  const [form, setForm] = useState({
    amount: '', term: 'Term 1', method: 'Cash', receipt: ''
  });

  /* ---------- Slow-network gate ---------- */
  const { isLowEnd, networkType } = useDeviceDetection();
  const slowNet = isLowEnd && ['slow-2g', '2g'].includes(networkType);

  // ============================================================
  // LOAD DATA (cached — replaces the old loadData())
  // ============================================================
  const classesQuery = useQuery({
    queryKey: QK.classes,
    queryFn: fetchSchoolClasses,
    ...cacheOptions(slowNet),
    placeholderData: (prev) => prev,
  });

  const pupilsQuery = useQuery({
    queryKey: QK.pupils,
    queryFn: fetchPupils,
    ...cacheOptions(slowNet),
    placeholderData: (prev) => prev,
  });

  // All four ledger years in one entry, so switching the Year filter is instant.
  // No placeholderData: the key holds the year range.
  const feesQuery = useQuery({
    queryKey: QK.feesLedger(currentYear),
    queryFn: () => fetchFeeMap(YEARS),
    ...cacheOptions(slowNet),
  });

  const schoolClasses = classesQuery.data ?? EMPTY_LIST;
  const students = pupilsQuery.data ?? EMPTY_LIST;
  const allStudentFees = feesQuery.data ?? EMPTY_MAP;

  const allQueries = [classesQuery, pupilsQuery, feesQuery];
  const loading = pupilsQuery.isLoading || feesQuery.isLoading;
  const isFetching = allQueries.some(q => q.isFetching);
  // Students without their fee records would all read as "cleared",
  // so both must be present before the table is drawn.
  const missingCoreData = pupilsQuery.data === undefined || feesQuery.data === undefined;
  const anyPaused = allQueries.some(q => q.isPaused);
  const offline = anyPaused || isOffline();
  const showSavedNotice =
    !missingCoreData && (anyPaused || pupilsQuery.isError || feesQuery.isError || classesQuery.isError);
  const savedAt = oldest(pupilsQuery.dataUpdatedAt, feesQuery.dataUpdatedAt);

  // ============================================================
  // HELPERS
  // ============================================================
  // 🆕 filterFeeStatus-aware filtered list
  const filteredStudents = useMemo(() => {
    return students.filter(s => {
      const matchSearch =
        s.name.toLowerCase().includes(search.toLowerCase()) || s.admNo.includes(search);
      const matchClass = !filterClass || s.class === filterClass;

      if (!matchSearch || !matchClass) return false;

      if (filterFeeStatus === 'all') return true;

      const docs = allStudentFees[s._id] || [];
      const ledger = calculateStudentLedger(docs, filterYear);
      if (filterFeeStatus === 'with_balance') return ledger.balance > 0;
      if (filterFeeStatus === 'cleared') return ledger.balance <= 0;
      return true;
    });
  }, [students, search, filterClass, filterFeeStatus, allStudentFees, filterYear]);

  const tableData = useMemo(() => {
    const map = {};
    filteredStudents.forEach(student => {
      const docs = allStudentFees[student._id] || [];
      map[student._id] = calculateStudentLedger(docs, filterYear);
    });
    return map;
  }, [filteredStudents, allStudentFees, filterYear]);

  const viewData = useMemo(() => {
    if (!selectedStudent) return null;
    const docs = allStudentFees[selectedStudent._id] || [];
    return calculateStudentLedger(docs, filterYear);
  }, [selectedStudent, allStudentFees, filterYear]);

  // ============================================================
  // RECORD PAYMENT
  // ============================================================
  const recordPayment = useMutation({
    mutationFn: (body) => api.post('/fees/payment', body),
    // Fail straight away when offline instead of queueing the payment and
    // posting it later without the bursar knowing (risk of double entry).
    networkMode: 'always',
    // Returning the promise keeps the button busy until the table shows the
    // new balance, so the same payment isn't recorded twice by mistake.
    onSuccess: () => {
      toast.success('Payment recorded successfully!');
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: QK.allFeesLedgers }),
        queryClient.invalidateQueries({ queryKey: QK.allFeeStats }),
      ]);
    },
  });

  const handleRecordClick = (student) => {
    setSelectedStudent(student);
    setForm({ amount: '', term: 'Term 1', method: 'Cash', receipt: '' });
    setShowPaymentModal(true);
  };

  const handlePaymentSubmit = async (e) => {
    e.preventDefault();
    if (!form.amount || Number(form.amount) <= 0) return toast.error('Enter a valid amount');
    if (isOffline()) {
      return toast.error("You're offline — payment NOT recorded. Reconnect and try again.");
    }

    try {
      await recordPayment.mutateAsync({
        studentId: selectedStudent._id,
        amount: Number(form.amount),
        term: form.term,
        year: filterYear,
        paymentMethod: form.method,
        receiptNumber: form.receipt || `REC-${Date.now().toString().slice(-6)}`
      });
      setShowPaymentModal(false);
    } catch (err) {
      toast.error(saveErrorMessage(err, 'Failed to record payment'));
    }
  };

  // ============================================================
  // REFRESH / RETRY
  // ============================================================
  const handleRefresh = async () => {
    if (isOffline()) return toast.error("You're offline — showing saved data");
    queryClient.invalidateQueries({ queryKey: QK.sms });
    const results = await Promise.all(allQueries.map(q => q.refetch()));
    if (results.some(r => r.isError)) toast.error('Could not refresh — showing last saved data');
    else toast.success('Refreshed');
  };

  const handleRetry = () => {
    allQueries.forEach(q => q.refetch());
  };

  // SMS handlers
  const handleSmsClick = (student) => {
    setSmsTargetStudent(student);
    setShowSmsModal(true);
  };

  const handleBulkSmsClick = () => {
    if (filteredStudents.length === 0) return toast.error('No students in current filter');
    setShowBulkSmsModal(true);
  };

  // After-send callback — show the new balance straight away (if the server
  // returned it), then refetch the banner to confirm.
  const handleSmsSent = (creditBalance) => {
    if (typeof creditBalance === 'number') {
      queryClient.setQueryData(QK.sms, (old) => (old ? { ...old, creditBalance } : old));
    }
    queryClient.invalidateQueries({ queryKey: QK.sms });
  };

  // ============================================================
  // RENDER
  // ============================================================
  if (loading) return <div className="p-8 text-center text-gray-500">Loading students...</div>;

  // Error screen only when nothing is cached. With a saved copy we render it.
  if (missingCoreData) {
    return (
      <div className="max-w-7xl mx-auto bg-white rounded-xl shadow-sm border border-gray-200">
        <LoadProblem offline={offline} what="student payments" onRetry={handleRetry} />
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto">

      {/* Header */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-white p-6 rounded-xl shadow-sm border border-gray-200">
        <div>
          <h1 className="text-2xl font-bold text-gray-800 flex items-center gap-2">
            <FiUser className="text-blue-600" /> Student Payments
          </h1>
          <p className="text-sm text-gray-500 mt-1">Record, view, and manage student fee payments.</p>
          {/* 🆕 Filter count hint */}
          <p className="text-xs text-gray-500 mt-1">
            Filtered: <strong>{filteredStudents.length}</strong> students
            {filterFeeStatus === 'with_balance' && ' (with balance)'}
            {filterFeeStatus === 'cleared' && ' (cleared)'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleRefresh}
            disabled={isFetching}
            className="bg-white border border-gray-300 text-gray-700 hover:bg-gray-50 rounded-lg px-4 py-2 text-sm font-semibold flex items-center gap-2 disabled:opacity-50"
          >
            <FiRefreshCw className={isFetching ? 'animate-spin' : ''} />
            {isFetching ? 'Refreshing...' : 'Refresh'}
          </button>
          <button
            onClick={handleBulkSmsClick}
            disabled={filteredStudents.length === 0}
            className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg px-4 py-2 text-sm font-semibold flex items-center gap-2 disabled:opacity-50"
          >
            <FiUsers /> Bulk SMS to {filteredStudents.length} parents
          </button>
        </div>
      </div>

      {/* Offline / server unreachable: we are showing the cached copy */}
      {showSavedNotice && <SavedDataNotice offline={offline} savedAt={savedAt} />}

      {/* SMS Balance Banner (Matches Admin Portal Style) */}
      <SmsBalanceBanner slowNet={slowNet} />

      {/* Filters — 4 columns now (search / class / year / fee status) */}
      <div className="bg-white p-4 rounded-xl shadow-sm border border-gray-200 grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="relative">
          <FiSearch className="absolute left-3 top-3 text-gray-400" />
          <input
            type="text"
            placeholder="Search by name or adm no..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
          />
        </div>

        <select
          value={filterClass}
          onChange={e => setFilterClass(e.target.value)}
          className="w-full px-4 py-2 border border-gray-300 rounded-lg outline-none bg-white"
        >
          <option value="">All Classes</option>
          {schoolClasses.map(c => <option key={c} value={c}>{c}</option>)}
        </select>

        <select
          value={filterYear}
          onChange={e => setFilterYear(parseInt(e.target.value))}
          className="w-full px-4 py-2 border border-gray-300 rounded-lg outline-none bg-white font-semibold"
        >
          {YEARS.map(y => <option key={y} value={y}>{y} {y === currentYear ? '(Current)' : ''}</option>)}
        </select>

        {/* 🆕 Fee status filter */}
        <select
          value={filterFeeStatus}
          onChange={e => setFilterFeeStatus(e.target.value)}
          className="w-full px-4 py-2 border border-gray-300 rounded-lg outline-none bg-white font-semibold"
        >
          <option value="all">All Students</option>
          <option value="with_balance">Students with Balances</option>
          <option value="cleared">Students Who Cleared Fees</option>
        </select>
      </div>

      {/* Students Table */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-gray-50 text-gray-600 border-b">
              <tr>
                <th className="px-6 py-4">Student</th>
                <th className="px-6 py-4">Class</th>
                <th className="px-6 py-4 text-right">Expected ({filterYear})</th>
                <th className="px-6 py-4 text-right">Paid ({filterYear})</th>
                <th className="px-6 py-4 text-right">Balance Due</th>
                <th className="px-6 py-4 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filteredStudents.length === 0 ? (
                <tr>
                  <td colSpan="6" className="px-6 py-12 text-center text-gray-500">No students found.</td>
                </tr>
              ) : filteredStudents.map(student => {
                const data = tableData[student._id];
                const balance = data?.balance || 0;

                return (
                  <tr key={student._id} className="hover:bg-gray-50">
                    <td className="px-6 py-4">
                      <p className="font-bold text-gray-800">{student.name}</p>
                      <p className="text-xs text-gray-500">{student.admNo}</p>
                    </td>
                    <td className="px-6 py-4">{student.class}</td>
                    <td className="px-6 py-4 text-right font-medium">{fmtMoney(data?.totalExpected)}</td>
                    <td className="px-6 py-4 text-right font-medium text-green-600">{fmtMoney(data?.totalPaid)}</td>
                    <td className="px-6 py-4 text-right font-bold">
                      <span className={balance > 0 ? 'text-red-600' : balance < 0 ? 'text-green-600' : 'text-gray-600'}>
                        {balance < 0 ? `-${fmtMoney(Math.abs(balance))}` : fmtMoney(balance)}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center justify-center gap-2">
                        <button
                          onClick={() => { setSelectedStudent(student); setShowViewModal(true); }}
                          className="bg-gray-100 text-gray-700 px-3 py-1.5 rounded-lg text-xs font-medium hover:bg-gray-200 flex items-center gap-1"
                        >
                          <FiEye /> View
                        </button>
                        <button
                          onClick={() => handleRecordClick(student)}
                          className="bg-blue-600 text-white px-3 py-1.5 rounded-lg text-xs font-medium hover:bg-blue-700 flex items-center gap-1"
                        >
                          <FiPlus /> Record
                        </button>
                        <button
                          onClick={() => handleSmsClick(student)}
                          className="bg-emerald-600 text-white px-3 py-1.5 rounded-lg text-xs font-medium hover:bg-emerald-700 flex items-center gap-1"
                          title="Send SMS to this parent"
                        >
                          <FiMessageSquare /> SMS
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* ============================================================ */}
      {/* RECORD PAYMENT MODAL */}
      {/* ============================================================ */}
      {showPaymentModal && selectedStudent && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl overflow-hidden">
            <div className="bg-gray-900 px-6 py-4 flex justify-between items-center text-white">
              <div>
                <h2 className="text-lg font-bold">Record Payment</h2>
                <p className="text-xs text-gray-400">{selectedStudent.name} • {filterYear}</p>
              </div>
              <button onClick={() => setShowPaymentModal(false)} className="text-gray-400 hover:text-white"><FiX className="w-5 h-5"/></button>
            </div>

            <form onSubmit={handlePaymentSubmit} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Amount (KSh)</label>
                <input
                  type="number" required min="1"
                  value={form.amount} onChange={e => setForm({...form, amount: e.target.value})}
                  className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 font-bold text-lg"
                  placeholder="0"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">Term</label>
                  <select value={form.term} onChange={e => setForm({...form, term: e.target.value})} className="w-full p-2.5 border border-gray-300 rounded-lg bg-white">
                    {TERMS.map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">Method</label>
                  <select value={form.method} onChange={e => setForm({...form, method: e.target.value})} className="w-full p-2.5 border border-gray-300 rounded-lg bg-white">
                    <option>Cash</option><option>M-Pesa</option><option>Bank</option><option>Cheque</option>
                  </select>
                </div>
              </div>
              <button
                type="submit"
                disabled={recordPayment.isPending}
                className="w-full bg-green-600 text-white font-bold py-3 rounded-lg hover:bg-green-700 mt-4 flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {recordPayment.isPending
                  ? <><FiRefreshCw className="animate-spin" /> Saving...</>
                  : 'Confirm Payment'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* VIEW HISTORY MODAL */}
      {/* ============================================================ */}
      {showViewModal && selectedStudent && viewData && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl w-full max-w-3xl max-h-[90vh] overflow-y-auto shadow-2xl">

            <div className="bg-gray-900 px-6 py-4 flex justify-between items-center text-white sticky top-0 z-10">
              <div>
                <h2 className="text-lg font-bold">Payment History</h2>
                <p className="text-xs text-gray-400">{selectedStudent.name} • {selectedStudent.class} • {filterYear}</p>
              </div>
              <button onClick={() => setShowViewModal(false)} className="text-gray-400 hover:text-white"><FiX className="w-5 h-5"/></button>
            </div>

            <div className="p-6 space-y-6">

              <div className="grid grid-cols-3 gap-4">
                <div className="bg-blue-50 border border-blue-100 p-4 rounded-xl text-center">
                  <p className="text-xs text-blue-600 font-semibold uppercase">Total Due ({filterYear})</p>
                  <p className="text-xl font-bold text-blue-800 mt-1">{fmtMoney(viewData.totalExpected)}</p>
                  {viewData.priorCredit > 0 && (
                    <p className="text-[10px] text-blue-500 mt-1">Includes prior arrears</p>
                  )}
                </div>
                <div className="bg-green-50 border border-green-100 p-4 rounded-xl text-center">
                  <p className="text-xs text-green-600 font-semibold uppercase">Paid ({filterYear})</p>
                  <p className="text-xl font-bold text-green-800 mt-1">{fmtMoney(viewData.totalPaid)}</p>
                </div>
                <div className={`border p-4 rounded-xl text-center ${viewData.balance > 0 ? 'bg-red-50 border-red-100' : 'bg-teal-50 border-teal-100'}`}>
                  <p className={`text-xs font-semibold uppercase ${viewData.balance > 0 ? 'text-red-600' : 'text-teal-600'}`}>
                    {viewData.balance < 0 ? 'Overpayment (Credit)' : 'Balance Due'}
                  </p>
                  <p className={`text-xl font-bold mt-1 ${viewData.balance > 0 ? 'text-red-800' : 'text-teal-800'}`}>
                    {viewData.balance < 0 ? `-${fmtMoney(Math.abs(viewData.balance))}` : fmtMoney(viewData.balance)}
                  </p>
                </div>
              </div>

              <div>
                <h3 className="text-sm font-bold text-gray-800 mb-3 flex items-center gap-2">
                  <FiCheckCircle className="text-blue-500" /> Fee Allocation Breakdown
                </h3>
                <div className="border rounded-xl overflow-hidden">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-gray-50 text-gray-600">
                      <tr>
                        <th className="px-4 py-3">Term / Description</th>
                        <th className="px-4 py-3 text-right">Expected</th>
                        <th className="px-4 py-3 text-right">Applied Payment</th>
                        <th className="px-4 py-3 text-center">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {viewData.termRows.map((row, i) => (
                        <tr key={i} className={`hover:bg-gray-50 ${row.isPrior ? 'bg-amber-50/30' : ''}`}>
                          <td className="px-4 py-3 font-semibold">
                            {row.term}
                            {row.isPrior && <span className="ml-2 text-[10px] bg-amber-200 text-amber-800 px-1.5 py-0.5 rounded uppercase">Carried Forward</span>}
                          </td>
                          <td className="px-4 py-3 text-right">{fmtMoney(row.expected)}</td>
                          <td className="px-4 py-3 text-right font-bold text-green-600">{fmtMoney(row.applied)}</td>
                          <td className="px-4 py-3 text-center">
                            {row.status === 'Cleared' ? (
                              <span className="bg-green-100 text-green-700 px-2 py-1 rounded text-xs font-bold">Cleared</span>
                            ) : row.status === 'Partial' ? (
                              <span className="bg-yellow-100 text-yellow-700 px-2 py-1 rounded text-xs font-bold">Partial</span>
                            ) : row.status === 'Not Joined' ? (
                              <span className="bg-gray-100 text-gray-400 px-2 py-1 rounded text-xs font-bold italic">Not Joined</span>
                            ) : row.status === 'Not Set' ? (
                              <span className="bg-gray-100 text-gray-600 px-2 py-1 rounded text-xs font-bold">Not Set</span>
                            ) : row.status === 'Credit Added' ? (
                              <span className="bg-blue-100 text-blue-700 px-2 py-1 rounded text-xs font-bold flex items-center justify-center gap-1">
                                <FiTrendingUp /> +{fmtMoney(row.creditAmount)}
                              </span>
                            ) : (
                              <span className="bg-red-100 text-red-700 px-2 py-1 rounded text-xs font-bold">Pending</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div>
                <h3 className="text-sm font-bold text-gray-800 mb-3 flex items-center gap-2">
                  <FiCalendar className="text-green-600" /> Payments Received ({filterYear})
                </h3>
                <div className="border rounded-xl overflow-hidden">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-gray-50 text-gray-600">
                      <tr>
                        <th className="px-4 py-3">Date</th>
                        <th className="px-4 py-3">Time</th>
                        <th className="px-4 py-3">Method</th>
                        <th className="px-4 py-3">Receipt #</th>
                        <th className="px-4 py-3 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {viewData.payments.length === 0 ? (
                        <tr><td colSpan="5" className="p-4 text-center text-gray-500">No payments recorded for {filterYear}.</td></tr>
                      ) : viewData.payments.map((p, i) => (
                        <tr key={i} className="hover:bg-gray-50">
                          <td className="px-4 py-3">{fmtDate(p.date)}</td>
                          <td className="px-4 py-3 text-gray-500">{fmtTime(p.date)}</td>
                          <td className="px-4 py-3">
                            <span className="bg-blue-50 text-blue-700 px-2 py-0.5 rounded text-xs font-semibold">{p.paymentMethod}</span>
                          </td>
                          <td className="px-4 py-3 font-mono text-xs">{p.receiptNumber}</td>
                          <td className="px-4 py-3 text-right font-bold text-green-600">{fmtMoney(p.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

            </div>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* SINGLE SMS MODAL */}
      {/* ============================================================ */}
      {showSmsModal && smsTargetStudent && (
        <SingleSmsModal
          student={smsTargetStudent}
          filterYear={filterYear}
          onClose={() => { setShowSmsModal(false); setSmsTargetStudent(null); }}
          onSent={handleSmsSent}
        />
      )}

      {/* ============================================================ */}
      {/* BULK SMS MODAL */}
      {/* ============================================================ */}
      {showBulkSmsModal && (
        <BulkSmsModal
          students={filteredStudents}
          filterYear={filterYear}
          onClose={() => setShowBulkSmsModal(false)}
          onSent={handleSmsSent}
        />
      )}

    </div>
  );
};

export default BursarPayments;