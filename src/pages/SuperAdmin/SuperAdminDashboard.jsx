// src/pages/SuperAdmin/SuperAdminDashboard.jsx
import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../../services/api';
import Layout from '../../components/common/Layout';
import toast from 'react-hot-toast';
import {
  FiUsers, FiPlus, FiRefreshCw, FiPower, FiHome,
  FiDollarSign, FiAlertCircle,
  FiSearch, FiX, FiFilter, FiBookOpen, FiTrendingUp, FiCheckCircle,
  FiSlash, FiMail, FiChevronDown, FiDatabase, FiCreditCard, FiMessageSquare, FiWifiOff
} from 'react-icons/fi';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useDeviceDetection as useNetworkInfo } from '../../hooks/useDeviceDetection';

// ============================================================
// CACHE SETTINGS (same React Query approach as the school pages)
// ============================================================
const STALE_TIME = 60_000;               // data counts as fresh for 1 minute
const CACHE_TIME = 24 * 60 * 60 * 1000;  // keep the last good copy in memory for 24 hours
const EMPTY_LIST = [];
const DEFAULT_PLATFORM_STATS = {
  platformBalance: 0,
  totalAllocated: 0,
  totalPurchased: 0,
  recentPurchases: []
};

// Super admin cache entries live under 'superadmin'. They are cleared on
// logout and when a new super admin logs in.
const saKey = (...parts) => ['superadmin', ...parts];

// On very slow (2G) connections: load once, then refetch only on Reload
// or after a change, instead of on every visit / window focus.
const cacheOptions = (slowNet) => ({
  staleTime: slowNet ? Infinity : STALE_TIME,
  gcTime: CACHE_TIME,
  refetchOnWindowFocus: !slowNet,
  retry: retryTransient,
});

const isOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false;
const isTransient = (e) => !e?.response || e.response.status >= 500;
// Retry only lost connections / server errors (never 401 or other refusals)
function retryTransient(failureCount, error) {
  return isTransient(error) && failureCount < 3;
}

const fmtSavedAt = (ts) =>
  ts ? new Date(ts).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '';

const oldest = (...stamps) => {
  const s = stamps.filter(Boolean);
  return s.length ? Math.min(...s) : 0;
};

// ============================================================
// FETCHERS — same requests as before. They throw on failure,
// so React Query keeps the last good copy.
// ============================================================
const fetchSchoolsList = async ({ search, status, sort }) => {
  const res = await api.get('/administrator/schools', {
    params: { search, status, sort },
  });
  return { schools: res.data?.schools || [], summary: res.data?.summary || null };
};

const fetchPlatformStats = async () => {
  try {
    const res = await api.get('/sms/platform-stats');
    if (!res.data?.success) throw new Error(res.data?.message || 'Platform stats unavailable');
    return { ...DEFAULT_PLATFORM_STATS, ...(res.data.data || {}) };
  } catch (e) {
    console.warn('Failed to load platform stats.', e);
    throw e;
  }
};

const fetchPendingPayments = async () => {
  try {
    const res = await api.get('/sms/pending-payments');
    if (!res.data?.success) throw new Error(res.data?.message || 'Pending payments unavailable');
    return res.data.data || [];
  } catch (e) {
    console.error('Failed to fetch pending payments', e);
    throw e;
  }
};

// ============================================================
// STATUS UI
// ============================================================
const SavedDataNotice = ({ offline, savedAt }) => (
  <div className="mb-5 bg-amber-900/30 border border-amber-700/50 text-amber-200 rounded-xl px-4 py-2.5 text-xs flex items-center gap-2">
    <FiWifiOff className="w-4 h-4 flex-shrink-0" />
    <span>
      {`${offline ? "You're offline." : "Couldn't reach the server."} Showing saved data${savedAt ? ` from ${fmtSavedAt(savedAt)}` : ''}. The latest changes may not be included.`}
    </span>
  </div>
);

const LoadProblem = ({ offline, message, onRetry }) => (
  <div className="text-center py-16 bg-gray-800/50 rounded-xl border border-gray-700/60">
    {offline
      ? <FiWifiOff className="w-10 h-10 text-amber-400 mx-auto mb-3" />
      : <FiAlertCircle className="w-10 h-10 text-red-400 mx-auto mb-3" />}
    <h3 className="text-base font-semibold text-gray-300">
      {offline ? "You're offline" : 'Could not load schools'}
    </h3>
    <p className="text-gray-500 mt-1 text-sm">
      {offline
        ? 'This list has not been saved on this device yet. Connect to the internet, then try again.'
        : (message || 'Check your internet connection, then try again.')}
    </p>
    <button
      onClick={onRetry}
      className="mt-4 text-xs bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 rounded-lg"
    >
      Try again
    </button>
  </div>
);

// ============================================================
// COMPONENTS
// ============================================================
const StatTile = ({ icon: Icon, label, value, accent }) => (
  <div className="bg-gray-800/70 border border-gray-700/70 rounded-xl px-4 py-3 flex items-center gap-3">
    <div className={`w-9 h-9 rounded-lg flex items-center justify-center ${accent}`}>
      <Icon className="w-4 h-4" />
    </div>
    <div className="min-w-0">
      <p className="text-[11px] uppercase tracking-wider text-gray-500">{label}</p>
      <p className="text-lg font-bold text-white leading-tight">{value}</p>
    </div>
  </div>
);

// Small heading that starts each block of the page (Overview, SMS Credits, Schools)
const SectionTitle = ({ children, action }) => (
  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
    <h2 className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">{children}</h2>
    {action}
  </div>
);

const SchoolCard = ({ school, onToggleStatus, onTogglePortal, onRefreshStats }) => {
  const initials = school.name
    .split(' ')
    .map((w) => w[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <div
      className={`group relative bg-gray-800/80 rounded-xl border transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg hover:shadow-black/30 ${
        school.isActive
          ? 'border-gray-700/70 hover:border-indigo-500/50'
          : 'border-red-900/40 opacity-80'
      }`}
    >
      {/* Header */}
      <div className="flex items-start gap-3 p-4 pb-3">
        <div
          className={`w-10 h-10 rounded-lg flex items-center justify-center text-sm font-bold flex-shrink-0 ${
            school.isActive
              ? 'bg-indigo-600/20 text-indigo-300 ring-1 ring-indigo-500/30'
              : 'bg-red-900/30 text-red-300 ring-1 ring-red-700/40'
          }`}
        >
          {initials || <FiHome />}
        </div>

        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-bold text-white truncate" title={school.name}>
            {school.name}
          </h3>
          <p className="text-[11px] text-indigo-400 font-mono mt-0.5">
            #{school.schoolCode}
          </p>
        </div>

        <span
          className={`text-[10px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap ${
            school.isActive
              ? 'bg-green-900/40 text-green-400 ring-1 ring-green-800/50'
              : 'bg-red-900/40 text-red-400 ring-1 ring-red-800/50'
          }`}
        >
          {school.isActive ? 'Active' : 'Suspended'}
        </span>
      </div>

      {/* Admin email & Cluster Info */}
      <div className="px-4 space-y-1 text-[11px] text-gray-400">
        <div className="flex items-center gap-1.5 truncate">
          <FiMail className="w-3 h-3 flex-shrink-0 text-gray-500" />
          <span className="truncate" title={school.adminEmail}>{school.adminEmail}</span>
        </div>
        
        {school.clusterName && (
          <div className="flex items-center gap-1.5 truncate">
            <FiDatabase className="w-3 h-3 flex-shrink-0 text-indigo-400" />
            <span className="truncate text-indigo-300" title={school.clusterName}>
              {school.clusterName}
            </span>
          </div>
        )}
      </div>

      {/* Compact stats row */}
      <div className="grid grid-cols-3 gap-2 px-4 py-3 mt-1">
        <div className="bg-gray-900/60 rounded-lg px-2 py-1.5 text-center">
          <p className="text-[10px] text-gray-500 uppercase tracking-wide">Students</p>
          <p className="text-sm font-bold text-white">{school.stats?.students ?? 0}</p>
        </div>
        <div className="bg-gray-900/60 rounded-lg px-2 py-1.5 text-center">
          <p className="text-[10px] text-gray-500 uppercase tracking-wide">Teachers</p>
          <p className="text-sm font-bold text-white">{school.stats?.teachers ?? 0}</p>
        </div>
        <div className="bg-gray-900/60 rounded-lg px-2 py-1.5 text-center">
          <p className="text-[10px] text-gray-500 uppercase tracking-wide">Bursar</p>
          <p className={`text-sm font-bold ${school.stats?.bursars > 0 ? 'text-green-400' : 'text-gray-500'}`}>
            {school.stats?.bursars > 0 ? 'Yes' : 'No'}
          </p>
        </div>
      </div>

      {/* Actions */}
      <div className="px-4 pb-4 flex items-center gap-1.5">
        <button
          onClick={() => onToggleStatus(school.schoolCode, school.isActive)}
          className={`flex-1 py-1.5 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors ${
            school.isActive
              ? 'bg-red-900/25 text-red-400 hover:bg-red-900/40'
              : 'bg-green-900/25 text-green-400 hover:bg-green-900/40'
          }`}
        >
          <FiPower className="w-3 h-3" />
          {school.isActive ? 'Suspend' : 'Activate'}
        </button>

        <button
          onClick={() => onTogglePortal(school.schoolCode, school.allowParentPupilPortal)}
          className={`flex-1 py-1.5 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors ${
            school.allowParentPupilPortal
              ? 'bg-purple-900/25 text-purple-400 hover:bg-purple-900/40'
              : 'bg-gray-700/50 text-gray-400 hover:bg-gray-700'
          }`}
          title="Parent / Pupil portal"
        >
          {school.allowParentPupilPortal ? 'Portal ON' : 'Portal OFF'}
        </button>

        <button
          onClick={() => onRefreshStats(school.schoolCode)}
          className="p-1.5 rounded-lg bg-gray-700/50 hover:bg-gray-700 text-gray-300 transition-colors"
          title="Recount stats from school DB"
        >
          <FiRefreshCw className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};

// ============================================================
// MAIN COMPONENT
// ============================================================
const SuperAdminDashboard = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { isLowEnd, networkType } = useNetworkInfo();
  const slowNet = isLowEnd && ['slow-2g', '2g'].includes(networkType);
  const [refreshingAll, setRefreshingAll] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [formData, setFormData] = useState({ name: '', adminEmail: '' });
  const [registering, setRegistering] = useState(false);

  // 🆕 Platform SMS State (stats load through platformQuery below)
  const [toppingUp, setToppingUp] = useState(false);
  const [showTopupModal, setShowTopupModal] = useState(false);
  const [topupUnits, setTopupUnits] = useState('');
  
  // 🆕 Pending Payments (load through pendingQuery below); the request being approved/rejected
  const [approvingId, setApprovingId] = useState(null);

  // Filters
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortBy, setSortBy] = useState('recent');

  const token = localStorage.getItem('superAdminToken');

  // Debounce search
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(t);
  }, [search]);

  // ============================================================
  // DATA (cached — replaces fetchSchools / fetchPlatformStats /
  // fetchPendingPayments). Each filter combination is saved separately,
  // so one filter's schools never show under another.
  // ============================================================
  const schoolsQuery = useQuery({
    queryKey: saKey('schools', debouncedSearch, statusFilter, sortBy),
    queryFn: () => fetchSchoolsList({ search: debouncedSearch, status: statusFilter, sort: sortBy }),
    ...cacheOptions(slowNet),
    enabled: !!token,
  });
  const platformQuery = useQuery({
    queryKey: saKey('platform-stats'),
    queryFn: fetchPlatformStats,
    ...cacheOptions(slowNet),
    enabled: !!token,
    placeholderData: (prev) => prev,
  });
  const pendingQuery = useQuery({
    queryKey: saKey('pending-payments'),
    queryFn: fetchPendingPayments,
    ...cacheOptions(slowNet),
    enabled: !!token,
    placeholderData: (prev) => prev,
  });

  const schools = schoolsQuery.data?.schools ?? EMPTY_LIST;
  const loading = schoolsQuery.isLoading;
  const platformStats = platformQuery.data ?? DEFAULT_PLATFORM_STATS;
  const pendingPayments = pendingQuery.data ?? EMPTY_LIST;

  // Summary tiles keep their last figures while another filter loads (as before)
  const [lastSummary, setLastSummary] = useState(null);
  useEffect(() => {
    if (schoolsQuery.data !== undefined) setLastSummary(schoolsQuery.data.summary);
  }, [schoolsQuery.data]);
  const summary = schoolsQuery.data !== undefined ? schoolsQuery.data.summary : lastSummary;

  const allQueries = [schoolsQuery, platformQuery, pendingQuery];
  const offline = allQueries.some((q) => q.isPaused) || isOffline();
  const schoolsUnavailable = schoolsQuery.data === undefined && (schoolsQuery.isError || schoolsQuery.isPaused);
  const statsUnavailable = platformQuery.data === undefined && (platformQuery.isError || platformQuery.isPaused);
  const pendingUnavailable = pendingQuery.data === undefined && (pendingQuery.isError || pendingQuery.isPaused);
  const showSavedNotice = allQueries.some((q) => q.data !== undefined && (q.isError || q.isPaused));
  const savedAt = oldest(...allQueries.map((q) => q.dataUpdatedAt));
  const reloading = allQueries.some((q) => q.isFetching);

  useEffect(() => {
    if (!token) navigate('/sys-admin-login');
  }, [token, navigate]);

  // Same session-expiry handling as before
  const sessionExpired = schoolsQuery.error?.response?.status === 401;
  useEffect(() => {
    if (!sessionExpired) return;
    toast.error('Session expired. Please log in again.');
    localStorage.removeItem('superAdminToken');
    queryClient.removeQueries({ queryKey: saKey() });
    navigate('/sys-admin-login');
  }, [sessionExpired, queryClient, navigate]);

  // After a change: reload what it affects (every saved filter of the list)
  const refreshSchools = () => queryClient.invalidateQueries({ queryKey: saKey('schools') });
  const refreshPlatformStats = () => queryClient.invalidateQueries({ queryKey: saKey('platform-stats') });
  const refreshPending = () => queryClient.invalidateQueries({ queryKey: saKey('pending-payments') });

  const handleReload = async () => {
    if (isOffline()) {
      toast.error("You're offline — showing saved data");
      return;
    }
    const outcomes = await Promise.all(allQueries.map((q) => q.refetch()));
    const failed = outcomes.find((r) => r.isError);
    if (failed) toast.error(failed.error?.response?.data?.message || 'Could not reload — showing last saved data');
  };

  // Changes need the server: refuse clearly instead of failing halfway
  const blockedOffline = (what) => {
    if (!isOffline()) return false;
    toast.error(`You're offline — ${what}. Reconnect and try again.`);
    return true;
  };

  const handleRegisterSchool = async (e) => {
    e.preventDefault();
    if (blockedOffline('school NOT registered')) return;
    setRegistering(true);
    try {
      const res = await api.post('/administrator/register-school', formData);
      toast.success(`School Registered! Code: ${res.data.schoolCode}`);
      setShowModal(false);
      setFormData({ name: '', adminEmail: '' });
      refreshSchools();
    } catch (error) {
      const msg = error.response?.data?.message || 'Failed to register school';
      if (msg.includes('cluster') || msg.includes('Configuration')) {
        toast.error(msg, { duration: 8000 }); 
      } else {
        toast.error(msg);
      }
    } finally {
      setRegistering(false);
    }
  };

  const handleTopup = async (e) => {
    e.preventDefault();
    if (toppingUp) return;
    if (blockedOffline('balance NOT updated')) return;
    setToppingUp(true);
    try {
      await api.post('/sms/platform-topup', { units: Number(topupUnits) });
      toast.success('Platform balance updated!');
      setShowTopupModal(false);
      setTopupUnits('');
      refreshPlatformStats();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Top-up failed');
    } finally {
      setToppingUp(false);
    }
  };

  const toggleSchoolStatus = async (schoolCode, currentStatus) => {
    if (blockedOffline('school status NOT changed')) return;
    try {
      await api.put(`/administrator/school/${schoolCode}/status`, {
        isActive: !currentStatus,
      });
      toast.success(`School ${!currentStatus ? 'Activated' : 'Suspended'}`);
      refreshSchools();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to update school status');
    }
  };

  const toggleParentPupilPortal = async (schoolCode, currentAllow) => {
    if (blockedOffline('portal access NOT changed')) return;
    try {
      await api.patch(`/administrator/school/${schoolCode}/parent-pupil-portal`, {
        allow: !currentAllow,
      });
      toast.success(`Parent/Pupil portal ${!currentAllow ? 'Enabled' : 'Disabled'}`);
      refreshSchools();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to update portal access');
    }
  };

  const refreshSingleStats = async (schoolCode) => {
    if (blockedOffline('stats NOT refreshed')) return;
    try {
      await api.post(`/administrator/school/${schoolCode}/refresh-stats`);
      toast.success(`Stats refreshed for ${schoolCode}`);
      refreshSchools();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to refresh stats');
    }
  };

  const refreshAllStats = async () => {
    if (blockedOffline('stats NOT refreshed')) return;
    if (!window.confirm('Recount stats for ALL schools? This may take a moment.')) return;
    setRefreshingAll(true);
    try {
      const res = await api.post('/administrator/schools/refresh-all-stats');
      toast.success(`Refreshed ${res.data.refreshed} schools${res.data.failed ? `, ${res.data.failed} failed` : ''}`);
      refreshSchools();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Bulk refresh failed');
    } finally {
      setRefreshingAll(false);
    }
  };

  // 🆕 Approve/Reject Payment Handler
  const handleApprove = async (requestId, action) => {
    if (approvingId) return; // one request at a time — never approve twice
    if (blockedOffline(action === 'approve' ? 'payment NOT approved' : 'payment NOT rejected')) return;

    const confirmMsg = action === 'approve'
      ? 'Confirm you have verified this M-Pesa code in your bank statement? This will instantly credit the school.'
      : 'Are you sure you want to REJECT this payment request?';

    if (!window.confirm(confirmMsg)) return;

    setApprovingId(requestId);
    try {
      const res = await api.post('/sms/approve-payment', { requestId, action });
      toast.success(res.data.message);
      // Buttons stay busy until the pending list has reloaded without this request
      await Promise.all([
        refreshPending(),
        refreshPlatformStats(),
        refreshSchools(), // refresh school stats to show updated counts if needed
      ]);
    } catch (e) {
      toast.error(e.response?.data?.message || 'Action failed');
    } finally {
      setApprovingId(null);
    }
  };

  // Approve / Reject pair, used by both the phone cards and the desktop table
  const paymentButtons = (p, extra = '') => (
    <>
      <button
        onClick={() => handleApprove(p._id, 'approve')}
        disabled={!!approvingId}
        className={`bg-green-600 hover:bg-green-500 text-white px-3 py-1.5 rounded-lg font-semibold transition-colors shadow-lg shadow-green-900/30 flex items-center gap-1 disabled:opacity-50 ${extra}`}
      >
        <FiCheckCircle className="w-3 h-3" /> {approvingId === p._id ? 'Working…' : 'Approve'}
      </button>
      <button
        onClick={() => handleApprove(p._id, 'reject')}
        disabled={!!approvingId}
        className={`bg-red-600 hover:bg-red-500 text-white px-3 py-1.5 rounded-lg font-semibold transition-colors shadow-lg shadow-red-900/30 flex items-center gap-1 disabled:opacity-50 ${extra}`}
      >
        <FiX className="w-3 h-3" /> Reject
      </button>
    </>
  );

  const hasActiveFilters = search || statusFilter !== 'all' || sortBy !== 'recent';
  const clearFilters = () => {
    setSearch('');
    setStatusFilter('all');
    setSortBy('recent');
  };

  const isLowBalance = platformQuery.data !== undefined && platformStats.platformBalance < 1000;

  return (
    <Layout title="Super Admin Dashboard" subtitle="Manage all CBE System Schools">
      <div className="min-h-screen bg-gray-900 text-white pb-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">

          {/* The greeting and page title are in the header above (Header.jsx), and Scholarships and Sign out are in
              the sidebar (Sidebar.jsx), so none of them is repeated on this page. */}

          {showSavedNotice && <SavedDataNotice offline={offline} savedAt={savedAt} />}

          {/* Pending payments could not be checked (nothing saved yet) */}
          {pendingUnavailable && (
            <div className="mb-6 bg-amber-900/20 border border-amber-700/40 rounded-xl px-4 py-3 text-xs text-amber-200 flex items-center gap-2">
              <FiAlertCircle className="w-4 h-4 flex-shrink-0" />
              {offline
                ? "You're offline — pending M-Pesa payments haven't been checked yet."
                : "Couldn't check pending M-Pesa payments. Use Reload data to try again."}
            </div>
          )}

          {/* ============ 1. PENDING M-PESA PAYMENTS (needs an answer, so it comes first) ============ */}
          {pendingPayments.length > 0 && (
            <section className="mb-8 bg-gradient-to-r from-amber-900/40 to-gray-900 border border-amber-600/50 rounded-2xl p-4 sm:p-5 shadow-2xl">
              <h3 className="text-sm font-bold text-amber-400 mb-4 flex items-center gap-2">
                <FiAlertCircle className="w-4 h-4" /> Action Required: Pending M-Pesa Payments
                <span className="ml-1 text-[11px] font-semibold bg-amber-500/20 text-amber-300 px-2 py-0.5 rounded-full">
                  {pendingPayments.length}
                </span>
              </h3>

              {/* Phone: one card per payment, buttons under the details */}
              <div className="space-y-3 md:hidden">
                {pendingPayments.map((p) => (
                  <div key={p._id} className="rounded-xl border border-amber-700/30 bg-gray-800/60 p-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white truncate">{p.schoolName}</p>
                        <p className="text-[11px] text-gray-400 mt-0.5">
                          <span className="text-indigo-400">({p.schoolCode})</span> • {new Date(p.createdAt).toLocaleDateString()}
                        </p>
                      </div>
                      <p className="text-sm font-bold text-green-400 whitespace-nowrap">KSH {p.amountKes.toLocaleString()}</p>
                    </div>
                    <div className="mt-2 flex items-center justify-between text-xs">
                      <span className="font-mono font-bold text-amber-200">{p.mpesaCode}</span>
                      <span className="font-bold text-white">{p.unitsRequested} SMS</span>
                    </div>
                    <div className="mt-3 flex gap-2">
                      {paymentButtons(p, 'flex-1 justify-center py-2')}
                    </div>
                  </div>
                ))}
              </div>

              {/* Tablet and desktop: table */}
              <div className="hidden md:block overflow-x-auto rounded-lg border border-amber-700/30">
                <table className="w-full text-xs text-left text-gray-300">
                  <thead className="bg-black/40 text-gray-400 uppercase tracking-wider text-[10px]">
                    <tr>
                      <th className="px-4 py-3 rounded-tl-lg">Date</th>
                      <th className="px-4 py-3">School</th>
                      <th className="px-4 py-3">M-Pesa Code</th>
                      <th className="px-4 py-3 text-right">Amount Paid</th>
                      <th className="px-4 py-3 text-right">SMS Requested</th>
                      <th className="px-4 py-3 text-center rounded-tr-lg">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-700/50 bg-gray-800/40">
                    {pendingPayments.map((p) => (
                      <tr key={p._id} className="hover:bg-amber-900/10 transition-colors">
                        <td className="px-4 py-3 whitespace-nowrap">{new Date(p.createdAt).toLocaleDateString()}</td>
                        <td className="px-4 py-3">
                          <span className="font-semibold text-white">{p.schoolName}</span>
                          <span className="text-indigo-400 text-[10px] ml-1 bg-indigo-900/30 px-1.5 py-0.5 rounded">({p.schoolCode})</span>
                        </td>
                        <td className="px-4 py-3 font-mono text-amber-200 font-bold">{p.mpesaCode}</td>
                        <td className="px-4 py-3 text-right text-green-400 font-bold">KSH {p.amountKes.toLocaleString()}</td>
                        <td className="px-4 py-3 text-right font-bold text-white">{p.unitsRequested} SMS</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-center gap-2">
                            {paymentButtons(p)}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* ============ 2. OVERVIEW: the numbers, and the two buttons that refresh them ============ */}
          <section className="mb-8">
            <SectionTitle
              action={
                <div className="flex gap-2 flex-wrap">
                  <button
                    onClick={handleReload}
                    disabled={reloading}
                    className="bg-gray-800 hover:bg-gray-700 px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 text-gray-300 disabled:opacity-50"
                    title="Reload schools, balance and pending payments"
                  >
                    <FiRefreshCw className={`w-3.5 h-3.5 ${reloading ? 'animate-spin' : ''}`} />
                    {reloading ? 'Reloading…' : 'Reload data'}
                  </button>
                  <button
                    onClick={refreshAllStats}
                    disabled={refreshingAll}
                    className="bg-gray-800 hover:bg-gray-700 px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 text-gray-300 disabled:opacity-50"
                    title="Recount stats for every school"
                  >
                    <FiDatabase className={`w-3.5 h-3.5 ${refreshingAll ? 'animate-pulse' : ''}`} />
                    {refreshingAll ? 'Refreshing…' : 'Refresh Stats'}
                  </button>
                </div>
              }
            >
              Overview
            </SectionTitle>

            {summary && (
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2.5">
                <StatTile icon={FiHome} label="Schools" value={summary.total} accent="bg-indigo-600/20 text-indigo-400" />
                <StatTile icon={FiCheckCircle} label="Active" value={summary.active} accent="bg-green-600/20 text-green-400" />
                <StatTile icon={FiSlash} label="Suspended" value={summary.suspended} accent="bg-red-600/20 text-red-400" />
                <StatTile icon={FiUsers} label="Students" value={summary.totalStudents} accent="bg-blue-600/20 text-blue-400" />
                <StatTile icon={FiBookOpen} label="Teachers" value={summary.totalTeachers} accent="bg-purple-600/20 text-purple-400" />
                <StatTile icon={FiDollarSign} label="Bursars" value={summary.totalBursars} accent="bg-amber-600/20 text-amber-400" />
              </div>
            )}
          </section>

          {/* ============ 3. PLATFORM SMS BALANCE, TOP-UP AND RECENT PURCHASES ============ */}
          <section className="mb-8">
            <SectionTitle>SMS Credits</SectionTitle>

            <div className={`mb-4 rounded-2xl border p-4 sm:p-6 shadow-2xl transition-all ${isLowBalance ? 'bg-gradient-to-br from-red-900/40 to-gray-900 border-red-700/50' : 'bg-gradient-to-br from-indigo-900/40 to-gray-900 border-indigo-700/50'}`}>
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">

                {/* Balance Display */}
                <div className="min-w-0">
                  <p className="text-xs uppercase font-bold text-gray-400 flex items-center gap-2 mb-1">
                    <FiMessageSquare className={isLowBalance ? 'text-red-400' : 'text-indigo-400'} /> Platform SMS Balance
                  </p>
                  <div className="flex items-end gap-3">
                    <p className={`text-4xl sm:text-5xl font-extrabold ${isLowBalance ? 'text-red-400' : 'text-white'}`}>
                      {platformQuery.data !== undefined
                        ? (platformStats.platformBalance ?? 0).toLocaleString()
                        : (statsUnavailable ? '—' : '…')} <span className="text-lg sm:text-xl text-gray-400 font-medium">SMS</span>
                    </p>
                  </div>
                  {isLowBalance ? (
                    <span className="inline-flex mt-2 bg-red-500/20 text-red-300 text-xs px-2.5 py-1 rounded-md border border-red-500/30 items-center gap-1 font-semibold">
                      <FiAlertCircle /> Low Balance Alert Sent to Phone & Email
                    </span>
                  ) : statsUnavailable ? (
                    <p className="text-[11px] text-amber-300 mt-2 flex items-center gap-1">
                      <FiWifiOff /> {offline ? "You're offline — balance not loaded yet" : "Couldn't load the platform balance"}
                    </p>
                  ) : (
                    <p className="text-[11px] text-gray-400 mt-2">
                      Total Allocated: <strong className="text-gray-200">{platformStats.totalAllocated}</strong> | Total Purchased: <strong className="text-gray-200">{platformStats.totalPurchased}</strong>
                    </p>
                  )}
                </div>

                <button
                  onClick={() => setShowTopupModal(true)}
                  className="w-full sm:w-auto flex-shrink-0 bg-indigo-600 hover:bg-indigo-500 text-white px-5 py-2.5 rounded-lg text-sm font-semibold flex items-center justify-center gap-2 shadow-lg shadow-indigo-900/50 transition-all"
                >
                  <FiPlus /> Update Platform Balance
                </button>
              </div>

              {/* Instructions for Top-Up: one tap to open, so the balance stays the first thing you see */}
              <details className="mt-4">
                <summary className="cursor-pointer select-none text-xs font-medium text-indigo-300 hover:text-indigo-200">
                  How to Top-Up Africa's Talking
                </summary>
                <div className="mt-3 bg-black/30 p-4 rounded-xl text-[11px] text-gray-300 border border-gray-700/50 max-w-xl">
                  <p className="font-bold text-white mb-2 flex items-center gap-1.5 text-sm">
                    <FiCreditCard /> How to Top-Up Africa's Talking
                  </p>
                  <ol className="list-decimal pl-4 space-y-1.5">
                    <li>Log in to <a href="https://account.africastalking.com" target="_blank" rel="noreferrer" className="text-indigo-400 hover:underline">Africa's Talking Dashboard</a>.</li>
                    <li>Go to <strong>Billing &gt; Buy Airtime</strong>.</li>
                    <li>Pay via M-Pesa to AT Paybill <strong className="text-white">525900</strong>.</li>
                    <li>Once AT confirms the receipt, click <strong>Update Platform Balance</strong> to log your purchase here.</li>
                  </ol>
                </div>
              </details>
            </div>

            {/* Recent SMS purchases by schools */}
            {platformStats.recentPurchases?.length > 0 && (
              <div className="bg-gray-800/40 border border-gray-700 rounded-2xl p-4 sm:p-5">
                <h3 className="text-sm font-bold text-white mb-4 flex items-center gap-2">
                  <FiTrendingUp className="text-green-400" /> Recent School SMS Purchases
                </h3>
                {/* Phone: one card per purchase */}
                <div className="space-y-2 md:hidden">
                  {platformStats.recentPurchases.map((p) => (
                    <div key={p._id} className="rounded-xl border border-gray-700/60 bg-gray-900/40 p-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-white truncate">{p.schoolName}</p>
                          <p className="text-[11px] text-gray-400 mt-0.5">
                            <span className="text-indigo-400">({p.schoolCode})</span> • {new Date(p.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
                          </p>
                        </div>
                        <p className="text-sm font-bold text-green-400 whitespace-nowrap">+{p.unitsAllocated} SMS</p>
                      </div>
                      <div className="mt-2 flex items-center justify-between text-xs">
                        <span className="font-mono text-gray-400">{p.mpesaCode}</span>
                        <span className="font-medium text-gray-200">KSH {p.amountKes.toLocaleString()}</span>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Tablet and desktop: table */}
                <div className="hidden md:block overflow-x-auto rounded-lg border border-gray-700/50">
                  <table className="w-full text-left text-xs text-gray-300">
                    <thead className="bg-gray-900/80 text-gray-400 uppercase tracking-wider text-[10px]">
                      <tr>
                        <th className="px-4 py-3 rounded-tl-lg">Date</th>
                        <th className="px-4 py-3">School</th>
                        <th className="px-4 py-3 text-right">SMS Bought</th>
                        <th className="px-4 py-3 text-right">Amount Paid</th>
                        <th className="px-4 py-3 font-mono rounded-tr-lg">M-Pesa Code</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-700/50 bg-gray-800/20">
                      {platformStats.recentPurchases.map((p) => (
                        <tr key={p._id} className="hover:bg-gray-700/30 transition-colors">
                          <td className="px-4 py-3 whitespace-nowrap">{new Date(p.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</td>
                          <td className="px-4 py-3">
                            <span className="font-semibold text-white">{p.schoolName}</span>
                            <span className="text-indigo-400 text-[10px] ml-1 bg-indigo-900/30 px-1.5 py-0.5 rounded">({p.schoolCode})</span>
                          </td>
                          <td className="px-4 py-3 text-right text-green-400 font-bold">+{p.unitsAllocated}</td>
                          <td className="px-4 py-3 text-right font-medium text-gray-200">KSH {p.amountKes.toLocaleString()}</td>
                          <td className="px-4 py-3 font-mono text-gray-400">{p.mpesaCode}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>

          {/* ============ 4. SCHOOLS: find, add and manage ============ */}
          <section>
            <SectionTitle>Schools</SectionTitle>

            {/* Toolbar */}
            <div className="bg-gray-800/60 border border-gray-700/60 rounded-xl p-3 mb-4 flex flex-wrap gap-2 items-center">
              {/* Search */}
              <div className="relative basis-full sm:basis-auto sm:flex-1 sm:min-w-[200px]">
                <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-500 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search by name, code or admin email…"
                  className="w-full bg-gray-900/70 border border-gray-700 text-sm text-white pl-9 pr-8 py-2 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent outline-none transition-all"
                />
                {search && (
                  <button
                    onClick={() => setSearch('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-500 hover:text-white"
                  >
                    <FiX className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Status filter */}
              <div className="relative flex-1 sm:flex-none min-w-[140px]">
                <FiFilter className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3 h-3 text-gray-500 pointer-events-none" />
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="w-full sm:w-auto appearance-none bg-gray-900/70 border border-gray-700 text-sm text-white pl-8 pr-8 py-2 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none cursor-pointer"
                >
                  <option value="all">All status</option>
                  <option value="active">Active only</option>
                  <option value="suspended">Suspended only</option>
                </select>
                <FiChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3 h-3 text-gray-500 pointer-events-none" />
              </div>

              {/* Sort */}
              <div className="relative flex-1 sm:flex-none min-w-[140px]">
                <FiTrendingUp className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3 h-3 text-gray-500 pointer-events-none" />
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                  className="w-full sm:w-auto appearance-none bg-gray-900/70 border border-gray-700 text-sm text-white pl-8 pr-8 py-2 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none cursor-pointer"
                >
                  <option value="recent">Newest first</option>
                  <option value="oldest">Oldest first</option>
                  <option value="name">Name (A–Z)</option>
                  <option value="code">Code (low→high)</option>
                  <option value="students">Most students</option>
                </select>
                <FiChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3 h-3 text-gray-500 pointer-events-none" />
              </div>

              {hasActiveFilters && (
                <button
                  onClick={clearFilters}
                  className="text-xs text-gray-400 hover:text-white px-2 py-1.5 flex items-center gap-1"
                >
                  <FiX className="w-3 h-3" /> Clear
                </button>
              )}

              <button
                onClick={() => setShowModal(true)}
                className="w-full sm:w-auto sm:ml-auto justify-center bg-indigo-600 hover:bg-indigo-500 px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-lg shadow-indigo-900/30"
              >
                <FiPlus className="w-3.5 h-3.5" /> New School
              </button>
            </div>

            {/* Results count */}
            <p className="text-xs text-gray-400 mb-3">
              {loading ? 'Loading…' : schoolsUnavailable ? 'List not available' : `${schools.length} school${schools.length !== 1 ? 's' : ''} shown`}
            </p>

            {/* Grid */}
            {loading ? (
              <div className="flex items-center justify-center py-20">
                <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-indigo-500"></div>
              </div>
            ) : schoolsUnavailable ? (
              <LoadProblem
                offline={offline}
                message={schoolsQuery.error?.response?.data?.message}
                onRetry={() => schoolsQuery.refetch()}
              />
            ) : schools.length === 0 ? (
              <div className="text-center py-16 bg-gray-800/50 rounded-xl border border-gray-700/60">
                <FiHome className="w-10 h-10 text-gray-600 mx-auto mb-3" />
                <h3 className="text-base font-semibold text-gray-300">
                  {hasActiveFilters ? 'No schools match your filters' : 'No Schools Registered'}
                </h3>
                <p className="text-gray-500 mt-1 text-sm">
                  {hasActiveFilters ? 'Try adjusting your search or filters.' : 'Click "New School" to get started.'}
                </p>
                {hasActiveFilters && (
                  <button
                    onClick={clearFilters}
                    className="mt-4 text-xs bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 rounded-lg"
                  >
                    Clear filters
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                {schools.map((school) => (
                  <SchoolCard
                    key={school._id}
                    school={school}
                    onToggleStatus={toggleSchoolStatus}
                    onTogglePortal={toggleParentPupilPortal}
                    onRefreshStats={refreshSingleStats}
                  />
                ))}
              </div>
            )}
          </section>
        </div>

        {/* ============ REGISTER MODAL ============ */}
        {showModal && (
          <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50 transition-opacity">
            <div className="bg-gray-800 rounded-2xl p-6 w-full max-w-md border border-gray-700 shadow-2xl">
              <h2 className="text-xl font-bold mb-4 text-white">Register New School</h2>

              <form onSubmit={handleRegisterSchool} className="space-y-4">
                <div>
                  <label className="block text-sm text-gray-400 mb-1">School Name</label>
                  <input
                    type="text"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    className="w-full bg-gray-700 text-white px-4 py-2.5 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none transition-all"
                    placeholder="e.g. Kianjiru High School"
                    required
                  />
                </div>
                <div>
                  <label className="block text-sm text-gray-400 mb-1">Admin Email</label>
                  <input
                    type="email"
                    value={formData.adminEmail}
                    onChange={(e) => setFormData({ ...formData, adminEmail: e.target.value })}
                    className="w-full bg-gray-700 text-white px-4 py-2.5 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none transition-all"
                    placeholder="admin@school.com"
                    required
                  />
                </div>

                <div className="bg-amber-900/20 border border-amber-700/50 p-3 rounded-lg flex gap-3 text-amber-200 text-xs">
                  <FiAlertCircle className="w-5 h-5 flex-shrink-0" />
                  <p>
                    Registering a school will automatically assign the next available 4-digit code and connect it to an idle database.
                  </p>
                </div>

                <div className="flex gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowModal(false)}
                    className="flex-1 bg-gray-700 hover:bg-gray-600 text-white py-2.5 rounded-lg font-medium transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={registering}
                    className="flex-1 bg-indigo-600 hover:bg-indigo-500 text-white py-2.5 rounded-lg font-medium disabled:opacity-50 transition-colors"
                  >
                    {registering ? 'Registering...' : 'Register School'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ============ 🆕 MANUAL TOP-UP MODAL ============ */}
        {showTopupModal && (
          <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50 transition-opacity">
            <div className="bg-gray-800 rounded-2xl p-6 w-full max-w-md border border-gray-700 shadow-2xl">
              <h2 className="text-xl font-bold mb-2 text-white">Update Platform Balance</h2>
              <p className="text-xs text-gray-400 mb-4">
                Enter the number of SMS you just purchased from Africa's Talking. This will increase your platform balance so schools can continue buying.
              </p>

              <form onSubmit={handleTopup} className="space-y-4">
                <div>
                  <label className="block text-sm text-gray-400 mb-1">SMS Amount Bought</label>
                  <input
                    type="number"
                    required
                    min="1"
                    value={topupUnits}
                    onChange={(e) => setTopupUnits(e.target.value)}
                    className="w-full bg-gray-700 text-white px-4 py-3 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none text-lg font-bold transition-all"
                    placeholder="e.g. 5000"
                  />
                </div>

                <div className="flex gap-3 pt-2">
                  <button type="button" onClick={() => setShowTopupModal(false)} className="flex-1 bg-gray-700 hover:bg-gray-600 text-white py-2.5 rounded-lg font-medium transition-colors">
                    Cancel
                  </button>
                  <button type="submit" disabled={toppingUp} className="flex-1 bg-green-600 hover:bg-green-500 text-white py-2.5 rounded-lg font-medium transition-colors shadow-lg shadow-green-900/30 disabled:opacity-50">
                    {toppingUp ? 'Adding…' : 'Add to Balance'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </Layout>
  );
};

export default SuperAdminDashboard;