// src/components/bursar/BursarClassFees.jsx
import React, { useState, useMemo } from 'react';
import api from '../../services/api';
import toast from 'react-hot-toast';
import {
  FiEdit2,
  FiSave,
  FiX,
  FiBookOpen,
  FiCalendar,
  FiPlus,
  FiDollarSign,
  FiRefreshCw,
  FiWifiOff,
  FiAlertCircle,
} from 'react-icons/fi';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useDeviceDetection } from '../../hooks/useDeviceDetection';

const fmtMoney = (v) => `KSh ${Number(v || 0).toLocaleString()}`;

// Standard CBE Class Order for sorting
const CLASS_ORDER = [
  'Play Group', 'Pre-Primary 1', 'Pre-Primary 2',
  'Grade 1', 'Grade 2', 'Grade 3', 'Grade 4', 'Grade 5', 'Grade 6',
  'Grade 7', 'Grade 8', 'Grade 9', 'Grade 10', 'Grade 11', 'Grade 12'
];

const classOrder = (name) => {
  const i = CLASS_ORDER.indexOf(name);
  return i === -1 ? 999 : i;
};

/* ============================================================
   Cache settings (same React Query approach as TeacherDashboard)
   ============================================================ */
const STALE_TIME = 60_000;               // data counts as fresh for 1 minute
const CACHE_TIME = 24 * 60 * 60 * 1000;  // keep the last good copy in memory for 24 hours
const EMPTY_LIST = [];

// Query keys. 'school-classes' is shared with BursarPayments (same fetcher,
// same shape), so whichever page loads first fills it for the other.
// 'fees-ledger' (BursarPayments) and 'fee-stats' (BursarDashboard) are
// invalidated here because a fee structure change feeds both.
const QK = {
  classes: ['bursar', 'school-classes'],
  classFees: (year) => ['bursar', 'class-fees', year],
  allClassFees: ['bursar', 'class-fees'],
  allFeesLedgers: ['bursar', 'fees-ledger'],
  allFeeStats: ['bursar', 'fee-stats'],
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
   copy instead of replacing it with an empty list.
   ============================================================ */
const fetchSchoolClasses = async () => {
  const res = await api.get('/school/settings');
  if (!res.data?.success) throw new Error(res.data?.message || 'Failed to load classes');
  return (res.data.data?.classes || [])
    .filter(c => c.isActive !== false)
    .map(c => c.name)
    .sort((a, b) => classOrder(a) - classOrder(b));
};

const fetchClassFees = async (year) => {
  const res = await api.get(`/fees/class-fee?year=${year}`);
  if (!res.data?.success) throw new Error(res.data?.message || 'Failed to load fee data');
  return res.data.data || [];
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
  <div className="text-center py-12 px-4">
    {offline ? (
      <FiWifiOff className="w-12 h-12 mx-auto text-amber-500 mb-3" />
    ) : (
      <FiAlertCircle className="w-12 h-12 mx-auto text-red-500 mb-3" />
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

const BursarClassFees = () => {
  const currentYear = new Date().getFullYear();
  // Generate years: Current - 2 up to Current + 1
  const YEARS = [currentYear - 2, currentYear - 1, currentYear, currentYear + 1];
  const queryClient = useQueryClient();

  const [selectedYear, setSelectedYear] = useState(currentYear);

  const [showModal, setShowModal] = useState(false);
  const [editForm, setEditForm] = useState({
    id: null,
    class: '',
    year: currentYear,
    term1: '',
    term2: '',
    term3: ''
  });

  /* ---------- Slow-network gate ---------- */
  const { isLowEnd, networkType } = useDeviceDetection();
  const slowNet = isLowEnd && ['slow-2g', '2g'].includes(networkType);

  // ============================================================
  // LOAD DATA (cached)
  // ============================================================
  const classesQuery = useQuery({
    queryKey: QK.classes,
    queryFn: fetchSchoolClasses,
    ...cacheOptions(slowNet),
    placeholderData: (prev) => prev,
  });

  // No placeholderData here on purpose: showing last year's fees while the
  // new year loads would let "Edit" open last year's record under the new year.
  // A year already visited opens instantly from cache; a new one shows the spinner.
  const feesQuery = useQuery({
    queryKey: QK.classFees(selectedYear),
    queryFn: () => fetchClassFees(selectedYear),
    ...cacheOptions(slowNet),
  });

  const schoolClasses = classesQuery.data ?? EMPTY_LIST;
  const fees = feesQuery.data ?? EMPTY_LIST;

  const loading = classesQuery.isLoading || feesQuery.isLoading;
  const isFetching = classesQuery.isFetching || feesQuery.isFetching;
  // Never draw the table without fee data: every class would read "Not set"
  // and "Set Fee" could create a duplicate structure.
  const missingData = classesQuery.data === undefined || feesQuery.data === undefined;
  const offline = classesQuery.isPaused || feesQuery.isPaused || isOffline();
  const showSavedNotice =
    !missingData &&
    (classesQuery.isError || feesQuery.isError || classesQuery.isPaused || feesQuery.isPaused);
  const savedAt = oldest(classesQuery.dataUpdatedAt, feesQuery.dataUpdatedAt);

  // Map fees to classes for easy rendering
  const feeMap = useMemo(() => {
    const map = {};
    fees.forEach(f => { map[f.class] = f; });
    return map;
  }, [fees]);

  // ============================================================
  // SAVE (create / update) — refreshes every page that uses fees
  // ============================================================
  const saveFee = useMutation({
    mutationFn: ({ id, payload }) =>
      id ? api.put(`/fees/class-fee/${id}`, payload) : api.post('/fees/class-fee', payload),
    // Fail straight away when offline instead of queueing the change silently.
    networkMode: 'always',
    // Returning the promise keeps the Save button busy until the table has the
    // new figures, so the bursar can't click "Set Fee" twice on stale data.
    onSuccess: (_res, { id }) => {
      toast.success(id ? 'Fee structure updated' : 'Fee structure created and applied to students');
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: QK.allClassFees }),
        queryClient.invalidateQueries({ queryKey: QK.allFeesLedgers }),
        queryClient.invalidateQueries({ queryKey: QK.allFeeStats }),
      ]);
    },
  });

  // ============================================================
  // HANDLERS
  // ============================================================
  const handleOpenModal = (className, existingFee) => {
    if (existingFee) {
      setEditForm({
        id: existingFee._id,
        class: className,
        year: selectedYear,
        term1: existingFee.term1 || '',
        term2: existingFee.term2 || '',
        term3: existingFee.term3 || ''
      });
    } else {
      setEditForm({
        id: null,
        class: className,
        year: selectedYear,
        term1: '',
        term2: '',
        term3: ''
      });
    }
    setShowModal(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();

    if (!editForm.term1 && !editForm.term2 && !editForm.term3) {
      return toast.error('Please enter at least one term fee');
    }
    if (isOffline()) {
      return toast.error("You're offline — fee structure NOT saved. Reconnect and try again.");
    }

    const payload = {
      class: editForm.class,
      year: selectedYear,
      term1: parseFloat(editForm.term1) || 0,
      term2: parseFloat(editForm.term2) || 0,
      term3: parseFloat(editForm.term3) || 0,
    };

    try {
      await saveFee.mutateAsync({ id: editForm.id, payload });
      setShowModal(false);
    } catch (err) {
      toast.error(saveErrorMessage(err, 'Failed to save fee structure'));
    }
  };

  const handleRefresh = async () => {
    if (isOffline()) return toast.error("You're offline — showing saved data");
    const results = await Promise.all([classesQuery.refetch(), feesQuery.refetch()]);
    if (results.some(r => r.isError)) toast.error('Could not refresh — showing last saved data');
    else toast.success('Refreshed');
  };

  const handleRetry = () => {
    classesQuery.refetch();
    feesQuery.refetch();
  };

  // ============================================================
  // RENDER
  // ============================================================
  return (
    <div className="space-y-6 max-w-6xl mx-auto">

      {/* Header & Filter */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-white p-6 rounded-xl shadow-sm border border-gray-200">
        <div>
          <h1 className="text-2xl font-bold text-gray-800 flex items-center gap-2">
            <FiBookOpen className="text-blue-600" /> Class Fee Structures
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            Manage termly fee structures for all active classes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-3 bg-gray-50 px-4 py-2 rounded-lg border border-gray-200">
            <FiCalendar className="text-gray-500" />
            <span className="text-sm font-medium text-gray-700">Select Year:</span>
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(parseInt(e.target.value))}
              className="bg-white border border-gray-300 text-gray-800 text-sm rounded-lg focus:ring-blue-500 focus:border-blue-500 block p-2 font-bold outline-none cursor-pointer"
            >
              {YEARS.map(y => (
                <option key={y} value={y}>
                  {y} {y === currentYear ? '(Current)' : y === currentYear + 1 ? '(Next Year)' : ''}
                </option>
              ))}
            </select>
          </div>

          <button
            onClick={handleRefresh}
            disabled={isFetching}
            className="bg-white border border-gray-300 text-gray-700 px-3 py-2 rounded-lg text-sm font-semibold hover:bg-gray-50 transition-colors flex items-center gap-1.5 disabled:opacity-50"
          >
            <FiRefreshCw className={`w-4 h-4 ${isFetching ? 'animate-spin' : ''}`} />
            {isFetching ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>
      </div>

      {/* Offline / server unreachable: we are showing the cached copy */}
      {showSavedNotice && <SavedDataNotice offline={offline} savedAt={savedAt} />}

      {/* Fees Table */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
        {loading ? (
          <div className="p-12 flex justify-center">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
          </div>
        ) : missingData ? (
          <LoadProblem offline={offline} what="fee structures" onRetry={handleRetry} />
        ) : schoolClasses.length === 0 ? (
          <div className="p-12 text-center text-gray-500">
            No active classes found. Please configure classes in School Settings.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-gray-50 text-gray-600 border-b">
                <tr>
                  <th className="px-6 py-4 font-semibold">Class Name</th>
                  <th className="px-6 py-4 font-semibold text-right">Term 1</th>
                  <th className="px-6 py-4 font-semibold text-right">Term 2</th>
                  <th className="px-6 py-4 font-semibold text-right">Term 3</th>
                  <th className="px-6 py-4 font-semibold text-right bg-blue-50/50">Total Annual</th>
                  <th className="px-6 py-4 font-semibold text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {schoolClasses.map(className => {
                  const fee = feeMap[className];
                  const total = fee ? (fee.term1 || 0) + (fee.term2 || 0) + (fee.term3 || 0) : 0;

                  return (
                    <tr key={className} className="hover:bg-gray-50 transition-colors">
                      <td className="px-6 py-4 font-bold text-gray-800">
                        {className}
                      </td>

                      {fee ? (
                        <>
                          <td className="px-6 py-4 text-right text-gray-700">{fmtMoney(fee.term1)}</td>
                          <td className="px-6 py-4 text-right text-gray-700">{fmtMoney(fee.term2)}</td>
                          <td className="px-6 py-4 text-right text-gray-700">{fmtMoney(fee.term3)}</td>
                          <td className="px-6 py-4 text-right font-bold text-blue-700 bg-blue-50/50">
                            {fmtMoney(total)}
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="px-6 py-4 text-right text-gray-400 italic">Not set</td>
                          <td className="px-6 py-4 text-right text-gray-400 italic">Not set</td>
                          <td className="px-6 py-4 text-right text-gray-400 italic">Not set</td>
                          <td className="px-6 py-4 text-right font-bold text-gray-400 bg-gray-50">-</td>
                        </>
                      )}

                      <td className="px-6 py-4 text-center">
                        <button
                          onClick={() => handleOpenModal(className, fee)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                            fee
                              ? 'text-blue-600 bg-blue-50 hover:bg-blue-100'
                              : 'text-white bg-blue-600 hover:bg-blue-700'
                          }`}
                        >
                          {fee ? <><FiEdit2 className="w-3.5 h-3.5" /> Edit</> : <><FiPlus className="w-3.5 h-3.5" /> Set Fee</>}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Info Alert */}
      <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 text-sm text-blue-700 flex gap-3">
        <FiDollarSign className="w-5 h-5 flex-shrink-0 mt-0.5" />
        <p>
          <strong>Note:</strong> Updating a fee structure applies it to all active students in that class.
          When setting fees for next year (e.g., {currentYear + 1}), you can do so during Term 3 of the current year to prepare for the upcoming academic year.
        </p>
      </div>

      {/* Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl overflow-hidden animate-fade-in">

            {/* Modal Header */}
            <div className="bg-gray-900 px-6 py-4 flex justify-between items-center text-white">
              <div>
                <h2 className="text-lg font-bold">{editForm.id ? 'Edit' : 'Set'} Class Fee</h2>
                <p className="text-xs text-gray-400 mt-0.5">{editForm.class} • {selectedYear}</p>
              </div>
              <button
                onClick={() => setShowModal(false)}
                className="text-gray-400 hover:text-white transition-colors bg-white/10 p-1.5 rounded-lg"
              >
                <FiX className="w-5 h-5"/>
              </button>
            </div>

            {/* Modal Body */}
            <form onSubmit={handleSave} className="p-6 space-y-5">

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Class Name</label>
                <input
                  type="text"
                  disabled
                  value={editForm.class}
                  className="w-full p-2.5 border border-gray-200 rounded-lg bg-gray-100 text-gray-600 font-bold cursor-not-allowed"
                />
              </div>

              <div className="grid grid-cols-3 gap-4">
                {['term1', 'term2', 'term3'].map((t, i) => (
                  <div key={t}>
                    <label className="block text-xs font-semibold text-gray-600 mb-1 uppercase tracking-wide">
                      Term {i+1}
                    </label>
                    <div className="relative">
                      <span className="absolute left-2.5 top-2.5 text-gray-400 text-xs font-bold">KSh</span>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        value={editForm[t]}
                        onChange={e => setEditForm({...editForm, [t]: e.target.value})}
                        className="w-full pl-9 pr-2 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 font-medium"
                        placeholder="0"
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="bg-gray-50 p-3 rounded-lg border border-gray-200 flex justify-between items-center">
                <span className="text-sm font-semibold text-gray-600">Total Annual Fee:</span>
                <span className="text-lg font-bold text-blue-700">
                  {fmtMoney(
                    (parseFloat(editForm.term1) || 0) +
                    (parseFloat(editForm.term2) || 0) +
                    (parseFloat(editForm.term3) || 0)
                  )}
                </span>
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={saveFee.isPending}
                  className="w-full bg-blue-600 text-white font-bold py-3 rounded-lg hover:bg-blue-700 transition-colors shadow-md flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  {saveFee.isPending
                    ? <><FiRefreshCw className="animate-spin" /> Saving...</>
                    : <><FiSave /> Save Fee Structure</>}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default BursarClassFees;