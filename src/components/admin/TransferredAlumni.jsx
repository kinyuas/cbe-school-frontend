// src/components/admin/TransferredAlumni.jsx
import React, { useState, useEffect, useCallback } from 'react';
import Layout from '../common/Layout';
import api from '../../services/api';
import toast from 'react-hot-toast';
import { Link } from 'react-router-dom';
import {
  FiSearch, FiRefreshCw, FiArrowLeft, FiTrash2, FiRotateCcw,
  FiAward, FiEye, FiX, FiUsers, FiTrendingUp, FiCalendar,
  FiClock, FiCheckCircle, FiAlertCircle, FiUserCheck, FiUserX,
  FiInfo, FiUserPlus, FiRepeat, FiArrowRight, FiWifiOff, FiBookOpen, FiPhone, FiUser
} from 'react-icons/fi';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../context/AuthContext';
// Shared hook: only its network info (slow 2G check) is used here; the
// local useDeviceDetection below still drives the layout.
import { useDeviceDetection as useNetworkInfo } from '../../hooks/useDeviceDetection';

/* ============================================================
   Cache settings (same React Query approach as the other pages)
   ============================================================ */
const STALE_TIME = 60_000;               // data counts as fresh for 1 minute
const CACHE_TIME = 24 * 60 * 60 * 1000;  // keep the last good copy in memory for 24 hours
const EMPTY_LIST = [];

const adminKey = (scope, ...parts) => ['admin', scope, ...parts];
const useCacheScope = () => {
  const { user } = useAuth();
  return String(user?._id || user?.id || user?.email || 'guest');
};

const cacheOptions = (slowNet) => ({
  staleTime: slowNet ? Infinity : STALE_TIME,
  gcTime: CACHE_TIME,
  refetchOnWindowFocus: !slowNet,
});

const isOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false;
const isTransient = (e) => !e?.response || e.response.status >= 500;

const fmtSavedAt = (ts) =>
  ts ? new Date(ts).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '';

const oldest = (...stamps) => {
  const s = stamps.filter(Boolean);
  return s.length ? Math.min(...s) : 0;
};

/* ---------- Fetchers ---------- */
const fetchTransferredList = async () => {
  try {
    const response = await api.get('/transferred');
    return response.data?.success ? (response.data.data || []) : [];
  } catch (error) {
    console.error('Error fetching transferred learners:', error);
    throw error;
  }
};

const fetchAlumniList = async () => {
  try {
    const response = await api.get('/alumni');
    if (!response.data?.success) return [];
    // De-dupe by _id
    return (response.data.data || []).reduce((acc, current) => {
      const exists = acc.find((item) => item._id === current._id);
      return exists ? acc : acc.concat([current]);
    }, []);
  } catch (error) {
    console.error('Error loading alumni:', error);
    throw error;
  }
};

const fetchPupilSkills = async (pupilId) => {
  try {
    const res = await api.get(`/skills/pupil/${pupilId}`);
    return res.data?.success ? (res.data.data || []) : [];
  } catch (e) {
    if (isTransient(e)) throw e;
    return [];
  }
};

/* ---------- Reusable UI ---------- */
const SavedDataNotice = ({ offline, savedAt }) => (
  <div className="bg-amber-50 border border-amber-200 text-amber-800 rounded-xl px-4 py-3 text-sm flex items-start gap-3 mb-6 shadow-sm">
    <FiWifiOff className="w-5 h-5 flex-shrink-0 mt-0.5" />
    <span>
      {`${offline ? "You're offline." : "Couldn't reach the server."} Showing saved data${savedAt ? ` from ${fmtSavedAt(savedAt)}` : ''}. The latest changes may not be included.`}
    </span>
  </div>
);

const LoadProblem = ({ offline, what, onRetry }) => (
  <div className="bg-white rounded-2xl shadow-sm border border-gray-100 text-center py-16 px-6 max-w-lg mx-auto">
    {offline
      ? <FiWifiOff className="w-16 h-16 mx-auto text-amber-500 mb-4" />
      : <FiAlertCircle className="w-16 h-16 mx-auto text-red-500 mb-4" />}
    <h3 className="font-bold text-xl text-gray-800 mb-2">{offline ? "You're offline" : `Could not load ${what}`}</h3>
    <p className="text-sm text-gray-500 mb-6">
      {offline
        ? `There is no saved copy of the ${what} yet. Connect to the internet, then try again.`
        : 'Check your internet connection, then try again.'}
    </p>
    <button onClick={onRetry} className="bg-green-600 hover:bg-green-700 text-white px-6 py-2.5 rounded-lg text-sm font-semibold shadow-sm transition">
      Try again
    </button>
  </div>
);

const StatCard = ({ icon: Icon, value, label, color = 'blue' }) => {
  const palette = {
    blue: { bg: 'bg-blue-50', text: 'text-blue-600', ring: 'ring-blue-100' },
    green: { bg: 'bg-green-50', text: 'text-green-600', ring: 'ring-green-100' },
    red: { bg: 'bg-red-50', text: 'text-red-600', ring: 'ring-red-100' },
    purple: { bg: 'bg-purple-50', text: 'text-purple-600', ring: 'ring-purple-100' },
    orange: { bg: 'bg-orange-50', text: 'text-orange-600', ring: 'ring-orange-100' },
  }[color];
  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 flex items-center gap-3 hover:shadow-md transition-shadow">
      <div className={`${palette.bg} ${palette.text} rounded-lg p-2.5 ring-4 ${palette.ring}`}>
        <Icon className="w-5 h-5" />
      </div>
      <div className="min-w-0">
        <p className={`text-2xl font-bold ${palette.text} leading-tight`}>{value}</p>
        <p className="text-xs text-gray-500 uppercase tracking-wider font-semibold truncate">{label}</p>
      </div>
    </div>
  );
};

// ===== AI Device Detection Hook =====
const useDeviceDetection = () => {
  const [deviceInfo, setDeviceInfo] = useState({
    type: 'desktop', isMobile: false, isTablet: false, isDesktop: true,
    viewportWidth: 0, viewportHeight: 0, pixelRatio: 1, isTouchDevice: false,
  });

  useEffect(() => {
    const detectDevice = () => {
      const ua = navigator.userAgent;
      const width = window.innerWidth;
      const height = window.innerHeight;
      const pixelRatio = window.devicePixelRatio || 1;

      const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua) || width < 768;
      const isTablet = /iPad|Android(?!.*Mobile)|Tablet/i.test(ua) || (width >= 768 && width < 1024);
      const isDesktop = !isMobile && !isTablet;
      const isTouchDevice = 'ontouchstart' in window || navigator.maxTouchPoints > 0;

      let type = 'desktop';
      if (isMobile) type = 'mobile';
      else if (isTablet) type = 'tablet';

      setDeviceInfo({ type, isMobile, isTablet, isDesktop, viewportWidth: width, viewportHeight: height, pixelRatio, isTouchDevice });
    };

    detectDevice();
    window.addEventListener('resize', detectDevice);
    return () => window.removeEventListener('resize', detectDevice);
  }, []);

  return deviceInfo;
};

// ============================================================
// MAIN COMPONENT
// ============================================================
const TransferredAlumni = () => {
  const deviceInfo = useDeviceDetection();

  const [activeTab, setActiveTab] = useState('transferred'); // 'transferred' | 'alumni'

  // Transferred learners + alumni (cached)
  const queryClient = useQueryClient();
  const scope = useCacheScope();
  const { isLowEnd, networkType } = useNetworkInfo();
  const slowNet = isLowEnd && ['slow-2g', '2g'].includes(networkType);
  
  const transferredQuery = useQuery({
    queryKey: adminKey(scope, 'transferred'),
    queryFn: fetchTransferredList,
    ...cacheOptions(slowNet),
    placeholderData: (prev) => prev,
  });
  const alumniQuery = useQuery({
    queryKey: adminKey(scope, 'alumni'),
    queryFn: fetchAlumniList,
    ...cacheOptions(slowNet),
    placeholderData: (prev) => prev,
  });
  
  const transferredLearners = transferredQuery.data ?? EMPTY_LIST;
  const alumni = alumniQuery.data ?? EMPTY_LIST;

  const listQueries = [transferredQuery, alumniQuery];
  const refreshing = listQueries.some((q) => q.isFetching);
  const offline = listQueries.some((q) => q.isPaused) || isOffline();
  const transferredUnavailable = transferredQuery.data === undefined && (transferredQuery.isError || transferredQuery.isPaused);
  const alumniUnavailable = alumniQuery.data === undefined && (alumniQuery.isError || alumniQuery.isPaused);
  const showSavedNotice = listQueries.some((q) => q.data !== undefined && (q.isError || q.isPaused));
  const savedAt = oldest(...listQueries.map((q) => q.dataUpdatedAt));

  // ---------- TRANSFERRED STATE ----------
  const [filteredLearners, setFilteredLearners] = useState(transferredLearners);
  const [searchTerm, setSearchTerm] = useState('');
  const [skillsPreviewStudent, setSkillsPreviewStudent] = useState(null);
  const [skillsPreviewList, setSkillsPreviewList] = useState([]);
  const [loadingSkillsPreview, setLoadingSkillsPreview] = useState(false);

  // ---------- ALUMNI STATE ----------
  const [selectedAlumnus, setSelectedAlumnus] = useState(null);
  const [showReturnModal, setShowReturnModal] = useState(false);
  const [returnYear, setReturnYear] = useState('');
  const [returnClass, setReturnClass] = useState('');
  const [availableClasses, setAvailableClasses] = useState([]);
  const [schoolInfo, setSchoolInfo] = useState({ classes: [] });
  const [returnReason, setReturnReason] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [highestClass, setHighestClass] = useState('');

  // ============================================================
  // LOAD SCHOOL INFO (shared)
  // ============================================================
  const loadSchoolInfo = useCallback(() => {
    try {
      const storedSchool = localStorage.getItem('schoolInfo');
      if (storedSchool) {
        const school = JSON.parse(storedSchool);
        setSchoolInfo(school);
        const activeClasses = (school.classes || [])
          .filter((c) => c.isActive !== false)
          .map((c) => c.name);
        setAvailableClasses(activeClasses);
        if (activeClasses.length > 0) {
          setHighestClass(activeClasses[activeClasses.length - 1]);
        }
      } else {
        const fallback = [
          'Play Group', 'Pre-Primary 1', 'Pre-Primary 2',
          'Grade 1', 'Grade 2', 'Grade 3', 'Grade 4',
          'Grade 5', 'Grade 6', 'Grade 7', 'Grade 8', 'Grade 9',
        ];
        setAvailableClasses(fallback);
        setHighestClass(fallback[fallback.length - 1]);
      }
    } catch (error) {
      console.error('Error loading school info:', error);
    }
  }, []);

  // ============================================================
  // LISTS: loaded by the cached queries above. After a change, reload
  // the affected list and mark the Students list and dashboard out of date.
  // ============================================================
  const refreshAfterChange = (which) => Promise.all([
    queryClient.invalidateQueries({ queryKey: adminKey(scope, which) }),
    queryClient.invalidateQueries({ queryKey: adminKey(scope, 'pupils') }),
    queryClient.invalidateQueries({ queryKey: adminKey(scope, 'dashboard') }),
  ]);

  const blockedOffline = (what) => {
    if (!isOffline()) return false;
    toast.error(`You're offline — ${what}. Reconnect and try again.`);
    return true;
  };

  const loadWithSavedCopy = async (queryKey, queryFn) => {
    const savedCopy = () => {
      const state = queryClient.getQueryState(queryKey);
      return state?.data !== undefined ? { data: state.data, savedAt: state.dataUpdatedAt } : null;
    };
    if (!isOffline()) {
      try {
        const data = await queryClient.fetchQuery({
          queryKey, queryFn, staleTime: STALE_TIME, gcTime: CACHE_TIME, networkMode: 'always',
        });
        return { data, savedAt: null };
      } catch (err) {
        const saved = savedCopy();
        if (saved) return saved;
        throw err;
      }
    }
    const saved = savedCopy();
    if (saved) return saved;
    const err = new Error('No saved records on this device');
    err.code = 'NO_SAVED_DATA';
    throw err;
  };

  useEffect(() => {
    loadSchoolInfo();
  }, [loadSchoolInfo]);

  // Filter transferred learners by search
  useEffect(() => {
    if (!searchTerm) {
      setFilteredLearners(transferredLearners);
    } else {
      const q = searchTerm.toLowerCase();
      setFilteredLearners(
        transferredLearners.filter(
          (learner) =>
            learner.name?.toLowerCase().includes(q) ||
            learner.admNo?.toLowerCase().includes(q) ||
            learner.transferDetails?.destinationSchool?.toLowerCase().includes(q)
        )
      );
    }
  }, [searchTerm, transferredLearners]);

  const handleRefreshAll = async () => {
    if (isOffline()) {
      toast.error("You're offline — showing saved data");
      return;
    }
    const outcomes = await Promise.all(listQueries.map((q) => q.refetch()));
    if (outcomes.some((r) => r.isError)) toast.error('Could not refresh — showing last saved data');
    else toast.success('Refreshed');
  };

  // ============================================================
  // TRANSFERRED ACTIONS
  // ============================================================
  const handleRestore = async (id) => {
    if (!window.confirm('Restore this student back to active students?')) return;
    if (blockedOffline('student NOT restored')) return;
    try {
      const response = await api.put(`/transferred/${id}/restore`);
      if (response.data.success) {
        toast.success('Student restored successfully');
        refreshAfterChange('transferred');
      } else {
        toast.error(response.data.message || 'Error restoring student');
      }
    } catch (error) {
      console.error('Error restoring student:', error);
      toast.error('Error restoring student');
    }
  };

  const handlePermanentDelete = async (id) => {
    if (!window.confirm('Permanently delete this student? This action cannot be undone.')) return;
    if (blockedOffline('student NOT deleted')) return;
    try {
      const response = await api.delete(`/transferred/${id}/permanent`);
      if (response.data.success) {
        toast.success('Student permanently deleted');
        refreshAfterChange('transferred');
      } else {
        toast.error(response.data.message || 'Error deleting student');
      }
    } catch (error) {
      console.error('Error deleting student:', error);
      toast.error('Error deleting student');
    }
  };

  const hasSkillsProfile = (learner) => {
    if (typeof learner.hasSkillsProfile === 'boolean') return learner.hasSkillsProfile;
    if (typeof learner.skillsCount === 'number') return learner.skillsCount > 0;
    if (Array.isArray(learner.archivedSkills)) return learner.archivedSkills.length > 0;
    return false;
  };

  const getSkillsCount = (learner) => {
    if (typeof learner.skillsCount === 'number') return learner.skillsCount;
    if (Array.isArray(learner.archivedSkills)) return learner.archivedSkills.length;
    return 0;
  };

  const handleViewSkills = async (learner) => {
    setSkillsPreviewStudent(learner);
    setSkillsPreviewList([]);
    setLoadingSkillsPreview(true);

    if (Array.isArray(learner.archivedSkills) && learner.archivedSkills.length > 0) {
      setSkillsPreviewList(learner.archivedSkills);
      setLoadingSkillsPreview(false);
      return;
    }

    try {
      const { data, savedAt: skillsSavedAt } = await loadWithSavedCopy(
        adminKey(scope, 'pupil-skills', learner._id),
        () => fetchPupilSkills(learner._id)
      );
      setSkillsPreviewList(data || []);
      if (skillsSavedAt) toast(`Showing saved skills from ${fmtSavedAt(skillsSavedAt)}`);
    } catch (err) {
      console.warn('Could not fetch archived skills:', err.message);
      setSkillsPreviewList([]);
      if (err?.code === 'NO_SAVED_DATA') {
        toast.error("You're offline and this learner's skills haven't been loaded on this device yet.");
      }
    } finally {
      setLoadingSkillsPreview(false);
    }
  };

  // ============================================================
  // ALUMNI ACTIONS
  // ============================================================
  const getHighestClass = () => highestClass || availableClasses[availableClasses.length - 1] || '';

  const handleReturnAlumni = (alumnus) => {
    setSelectedAlumnus(alumnus);
    setReturnYear(new Date().getFullYear().toString());
    setReturnClass(getHighestClass());
    setReturnReason('');
    setShowReturnModal(true);
  };

  const confirmReturn = async () => {
    if (!selectedAlumnus) return;
    if (!returnYear || !returnClass) {
      toast.error('Please select both year and class for re-admission');
      return;
    }
    if (blockedOffline('student NOT re-admitted')) return;
    setIsProcessing(true);
    try {
      const returnData = {
        year: returnYear,
        className: returnClass,
        reason: returnReason || 'Re-admitted after graduation',
        previousStatus: 'alumni',
        returnedAt: new Date().toISOString(),
        previousClass: selectedAlumnus.graduationClass || selectedAlumnus.class,
        actionType: 'readmission',
      };

      const response = await api.put(`/pupils/${selectedAlumnus._id}`, {
        status: 'active',
        class: returnClass,
        graduatedAt: null,
        graduationClass: '',
        returnHistory: [...(selectedAlumnus.returnHistory || []), returnData],
        statusHistory: [
          ...(selectedAlumnus.statusHistory || []),
          {
            from: 'alumni',
            to: 'active',
            reason: `Re-admitted to ${returnClass} (${returnYear}) - Returning student`,
            date: new Date().toISOString(),
            returnData,
            action: 'readmission',
          },
        ],
      });

      if (response.data.success) {
        toast.success(`${selectedAlumnus.name} re-admitted to ${returnClass} (${returnYear})`);
        setShowReturnModal(false);
        setSelectedAlumnus(null);
        await refreshAfterChange('alumni');
      } else {
        toast.error('Failed to re-admit alumni');
      }
    } catch (error) {
      console.error('Error re-admitting alumni:', error);
      toast.error(error.response?.data?.message || 'Failed to re-admit alumni');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleRemoveAlumni = async (alumnus) => {
    if (!window.confirm(`Remove ${alumnus.name} from alumni?`)) return;
    if (blockedOffline('nothing changed')) return;
    try {
      const response = await api.put(`/pupils/${alumnus._id}`, {
        status: 'active',
        graduatedAt: null,
        graduationClass: '',
      });
      if (response.data.success) {
        toast.success(`${alumnus.name} removed from alumni`);
        await refreshAfterChange('alumni');
      } else {
        toast.error('Failed to remove alumni');
      }
    } catch (error) {
      console.error('Error removing alumni:', error);
      toast.error('Failed to remove alumni');
    }
  };

  // ============================================================
  // DERIVED
  // ============================================================
  const alumniStats = {
    total: alumni.length,
    graduates: alumni.filter((a) => {
      const gradClass = a.graduationClass || a.class;
      const lastClass = availableClasses[availableClasses.length - 1];
      return gradClass === lastClass;
    }).length,
    yearsTracked: [...new Set(alumni.map((a) => new Date(a.graduatedAt || a.createdAt).getFullYear()))].length,
  };

  const loading = transferredQuery.isLoading && alumniQuery.isLoading;

  if (loading) {
    return (
      <Layout title="Transferred / Alumni" subtitle="Manage transferred learners and alumni">
        <div className="flex flex-col justify-center items-center h-64 gap-4">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-green-600"></div>
          <p className="text-sm text-gray-500">Loading directory…</p>
        </div>
      </Layout>
    );
  }

  const TABS = [
    { key: 'transferred', label: 'Transferred Learners', icon: FiRepeat, count: transferredLearners.length },
    { key: 'alumni', label: 'Alumni', icon: FiAward, count: alumni.length },
  ];

  // ============================================================
  // RENDER
  // ============================================================
  return (
    <Layout
      title="Transferred / Alumni"
      subtitle="Manage transferred learners and alumni in one place"
    >
      {/* Tabs */}
      <div className="flex overflow-x-auto bg-white rounded-xl shadow-sm border border-gray-200 mb-6 p-1.5">
        {TABS.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold whitespace-nowrap transition-all ${
              activeTab === tab.key
                ? 'bg-green-600 text-white shadow-md'
                : 'text-gray-600 hover:bg-gray-50'
            }`}
          >
            <tab.icon className="w-4 h-4" />
            {tab.label}
            <span
              className={`text-xs px-2 py-0.5 rounded-full ${
                activeTab === tab.key ? 'bg-white/20' : 'bg-gray-100 text-gray-600'
              }`}
            >
              {tab.count}
            </span>
          </button>
        ))}
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap justify-between items-center gap-3 mb-5">
        <div className="w-full lg:w-96 relative">
          {activeTab === 'transferred' && (
            <>
              <FiSearch className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                placeholder="Search by name, adm no, destination..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-10 pr-4 py-2.5 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-green-500 text-sm"
              />
            </>
          )}
        </div>
        <button
          onClick={handleRefreshAll}
          disabled={refreshing}
          className="bg-white border border-gray-200 hover:bg-gray-50 text-gray-700 rounded-lg flex items-center gap-2 px-4 py-2.5 text-sm font-medium disabled:opacity-50 transition"
        >
          <FiRefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
          {refreshing ? 'Refreshing…' : 'Refresh All'}
        </button>
      </div>

      {showSavedNotice && <SavedDataNotice offline={offline} savedAt={savedAt} />}

      {/* ============ TRANSFERRED TAB ============ */}
      {activeTab === 'transferred' && transferredUnavailable && (
        <LoadProblem offline={offline} what="transferred learners" onRetry={() => transferredQuery.refetch()} />
      )}
      {activeTab === 'transferred' && !transferredUnavailable && (
        <div>
          {/* Stats */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-6">
            <StatCard icon={FiRepeat} value={filteredLearners.length} label="Transferred Out" color="orange" />
          </div>

          {/* Card Grid */}
          {filteredLearners.length === 0 ? (
            <div className="bg-white rounded-2xl shadow-sm border border-gray-100 py-16 text-center">
              <FiRepeat className="w-16 h-16 text-gray-300 mx-auto mb-4" />
              <h3 className="text-xl font-semibold text-gray-800 mb-2">
                {searchTerm ? 'No matching learners' : 'No transferred learners'}
              </h3>
              <p className="text-gray-500 max-w-md mx-auto mb-6">
                {searchTerm
                  ? 'Try adjusting your search terms.'
                  : 'Learners who transfer out will appear here.'}
              </p>
              <Link
                to="/admin/pupils"
                className="text-blue-600 hover:text-blue-800 text-sm font-semibold flex items-center justify-center gap-1"
              >
                <FiArrowLeft className="w-4 h-4" /> Back to All Students
              </Link>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {filteredLearners.map((learner) => {
                const attached = hasSkillsProfile(learner);
                const skillsCount = getSkillsCount(learner);

                return (
                  <div key={learner._id} className="group bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden hover:shadow-lg transition-all">
                    <div className="h-1 w-full bg-gradient-to-r from-orange-400 to-red-500" />
                    
                    <div className="p-5">
                      {/* Header */}
                      <div className="flex items-start justify-between gap-2 mb-3">
                        <div className="min-w-0">
                          <h3 className="text-base font-bold text-gray-800 leading-snug truncate">{learner.name}</h3>
                          <p className="text-xs text-gray-500 mt-0.5">Adm: {learner.admNo}</p>
                        </div>
                        <span className="px-2.5 py-1 text-[11px] font-semibold rounded-full bg-yellow-100 text-yellow-800 border border-yellow-200 whitespace-nowrap">
                          Transferred
                        </span>
                      </div>

                      {/* Info chips */}
                      <div className="flex flex-wrap gap-2 mt-3">
                        <span className="inline-flex items-center gap-1 text-xs bg-gray-50 text-gray-600 border border-gray-100 px-2.5 py-1 rounded-full">
                          <FiBookOpen className="w-3 h-3" />
                          {learner.previousClass || learner.class}
                          {learner.stream ? ` • ${learner.stream}` : ''}
                        </span>
                        {learner.parentPhone && (
                          <span className="inline-flex items-center gap-1 text-xs bg-gray-50 text-gray-600 border border-gray-100 px-2.5 py-1 rounded-full">
                            <FiPhone className="w-3 h-3" />
                            {learner.parentPhone}
                          </span>
                        )}
                      </div>

                      {/* Transfer Details */}
                      <div className="bg-gray-50 rounded-lg p-3 mt-4 border border-gray-100">
                        <p className="text-[10px] uppercase font-bold text-gray-400 tracking-wider mb-1">Transfer Destination</p>
                        <p className="text-sm font-medium text-gray-800 truncate">
                          {learner.transferDetails?.destinationSchool || 'Unknown'}
                        </p>
                        <div className="flex items-center justify-between mt-2 text-xs text-gray-500">
                          <span>Reason: {learner.transferDetails?.reason || 'N/A'}</span>
                          <span>
                            {learner.transferDetails?.transferDate
                              ? new Date(learner.transferDetails.transferDate).toLocaleDateString()
                              : 'N/A'}
                          </span>
                        </div>
                      </div>

                      {/* Skills Profile */}
                      <div className="flex items-center justify-between mt-3 pt-3 border-t border-gray-100">
                        <div>
                          {attached ? (
                            <span className="inline-flex items-center gap-1.5 text-green-700 font-medium text-sm">
                              <FiAward className="w-4 h-4" /> 
                              Skills: {skillsCount > 0 ? skillsCount : 'Yes'}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 text-gray-400 text-sm">
                              <FiAward className="w-4 h-4" /> 
                              No skills
                            </span>
                          )}
                        </div>
                        {attached && (
                          <button
                            onClick={() => handleViewSkills(learner)}
                            className="text-blue-600 hover:bg-blue-50 px-2 py-1 rounded text-xs font-semibold flex items-center gap-1 transition-colors"
                          >
                            <FiEye className="w-3.5 h-3.5" /> View
                          </button>
                        )}
                      </div>

                      {/* Actions */}
                      <div className="flex items-center justify-between gap-2 mt-4 pt-3 border-t border-gray-100">
                        <button
                          onClick={() => handleRestore(learner._id)}
                          className="flex-1 bg-green-50 hover:bg-green-100 text-green-700 px-3 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition"
                        >
                          <FiRotateCcw className="w-3.5 h-3.5" /> Restore
                        </button>
                        <button
                          onClick={() => handlePermanentDelete(learner._id)}
                          className="flex-1 bg-red-50 hover:bg-red-100 text-red-700 px-3 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition"
                        >
                          <FiTrash2 className="w-3.5 h-3.5" /> Delete
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ============ ALUMNI TAB ============ */}
      {activeTab === 'alumni' && alumniUnavailable && (
        <LoadProblem offline={offline} what="alumni" onRetry={() => alumniQuery.refetch()} />
      )}
      {activeTab === 'alumni' && !alumniUnavailable && (
        <div>
          {/* Stats Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
            <StatCard icon={FiUsers} value={alumniStats.total} label="Total Alumni" color="blue" />
            <StatCard icon={FiAward} value={alumniStats.graduates} label="Graduates" color="green" />
            <StatCard icon={FiCalendar} value={alumniStats.yearsTracked} label="Years Tracked" color="purple" />
          </div>

          {/* Alumni List */}
          {alumni.length === 0 ? (
            <div className="bg-white rounded-2xl shadow-sm border border-gray-100 py-16 text-center">
              <FiAward className="w-16 h-16 text-gray-300 mx-auto mb-4" />
              <h3 className="text-xl font-semibold text-gray-800 mb-2">No Alumni Records</h3>
              <p className="text-gray-500 max-w-md mx-auto">
                Graduated learners will appear here.
              </p>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {alumni.map((alumnus) => {
                const graduationYear = new Date(alumnus.graduatedAt || alumnus.createdAt).getFullYear();
                const gradClass = alumnus.graduationClass || alumnus.class;
                const lastClass = availableClasses[availableClasses.length - 1];
                const isGraduate = gradClass === lastClass;

                return (
                  <div key={alumnus._id} className="group bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden hover:shadow-lg transition-all">
                    <div className="h-1 w-full bg-gradient-to-r from-blue-400 to-indigo-500" />
                    
                    <div className="p-5">
                      {/* Header */}
                      <div className="flex items-start justify-between gap-2 mb-3">
                        <div className="min-w-0">
                          <h3 className="text-base font-bold text-gray-800 leading-snug truncate">{alumnus.name}</h3>
                          <div className="flex flex-wrap items-center gap-1.5 mt-1">
                            <span className="text-xs text-gray-500">{gradClass}</span>
                            {isGraduate && (
                              <span className="bg-green-100 text-green-700 text-[10px] px-2 py-0.5 rounded-full font-semibold border border-green-200">
                                Graduate
                              </span>
                            )}
                          </div>
                        </div>
                        <FiCheckCircle className="text-green-500 w-5 h-5 flex-shrink-0" />
                      </div>

                      {/* Info */}
                      <div className="space-y-2 mt-4 text-sm bg-gray-50 rounded-lg p-3 border border-gray-100">
                        <p className="text-gray-600 flex items-center gap-2">
                          <FiCalendar className="w-4 h-4 text-gray-400" /> 
                          Graduated: <span className="font-medium text-gray-800">{graduationYear}</span>
                        </p>
                        <p className="text-gray-600 flex items-center gap-2">
                          <FiClock className="w-4 h-4 text-gray-400" /> 
                          Alumni since: <span className="font-medium text-gray-800">{new Date(alumnus.graduatedAt || alumnus.updatedAt).toLocaleDateString()}</span>
                        </p>
                        {alumnus.parentName && (
                          <p className="text-gray-600 flex items-center gap-2 truncate">
                            <FiUser className="w-4 h-4 text-gray-400" /> 
                            Parent: <span className="font-medium text-gray-800 truncate">{alumnus.parentName}</span>
                          </p>
                        )}
                      </div>

                      {/* Actions */}
                      <div className="flex gap-2 mt-4 pt-3 border-t border-gray-100">
                        <button
                          onClick={() => handleReturnAlumni(alumnus)}
                          className="flex-1 bg-blue-50 hover:bg-blue-100 text-blue-700 px-3 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition"
                          title="Re-admit to school"
                        >
                          <FiUserPlus className="w-3.5 h-3.5" /> Re-admit
                        </button>
                        <button
                          onClick={() => handleRemoveAlumni(alumnus)}
                          className="flex-1 bg-red-50 hover:bg-red-100 text-red-700 px-3 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition"
                          title="Remove from alumni"
                        >
                          <FiUserX className="w-3.5 h-3.5" /> Remove
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ============ SKILLS PREVIEW MODAL ============ */}
      {skillsPreviewStudent && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl w-full max-w-2xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b bg-gradient-to-r from-gray-50 to-white flex justify-between items-center">
              <div>
                <h2 className="text-xl font-bold text-gray-800 flex items-center gap-2">
                  <FiAward className="text-orange-500" /> Skills & Talents Profile
                </h2>
                <p className="text-sm text-gray-500 mt-0.5">
                  {skillsPreviewStudent.name} • Adm: {skillsPreviewStudent.admNo}
                </p>
              </div>
              <button
                onClick={() => {
                  setSkillsPreviewStudent(null);
                  setSkillsPreviewList([]);
                }}
                className="text-gray-400 hover:text-gray-700 hover:bg-gray-100 p-2 rounded-full transition"
              >
                <FiX className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto flex-1 bg-gray-50">
              {loadingSkillsPreview ? (
                <div className="flex justify-center py-12">
                  <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-orange-500"></div>
                </div>
              ) : skillsPreviewList.length === 0 ? (
                <div className="text-center py-16 bg-white rounded-xl border border-gray-100">
                  <FiAward className="w-12 h-12 text-gray-300 mx-auto mb-3" />
                  <p className="text-gray-500 font-medium">No archived skills found for this learner.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {skillsPreviewList.map((skill, idx) => (
                    <div key={skill._id || idx} className="bg-white border border-gray-100 rounded-xl p-4 shadow-sm hover:shadow-md transition-shadow">
                      <div className="flex flex-wrap items-center gap-2 mb-2">
                        <span className="text-[11px] bg-orange-50 text-orange-700 border border-orange-100 px-2.5 py-0.5 rounded-full font-semibold">
                          {skill.category}
                        </span>
                        <span className="text-[11px] bg-blue-50 text-blue-700 border border-blue-100 px-2.5 py-0.5 rounded-full font-semibold uppercase tracking-wide">
                          {skill.proficiency}
                        </span>
                      </div>
                      <p className="font-bold text-gray-800 text-base">{skill.skillName}</p>
                      {skill.notes && (
                        <p className="text-sm text-gray-600 mt-1.5 italic border-l-2 border-gray-200 pl-2">"{skill.notes}"</p>
                      )}
                      <p className="text-[11px] font-medium text-gray-400 mt-3 uppercase tracking-wider">
                        {skill.term && `${skill.term} • `}{skill.year}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="px-6 py-4 border-t bg-white flex justify-end">
              <button
                onClick={() => {
                  setSkillsPreviewStudent(null);
                  setSkillsPreviewList([]);
                }}
                className="bg-gray-100 hover:bg-gray-200 text-gray-800 font-medium px-5 py-2.5 rounded-lg text-sm transition"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============ ALUMNI RE-ADMIT MODAL ============ */}
      {showReturnModal && selectedAlumnus && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl w-full max-w-lg max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b bg-gradient-to-r from-gray-50 to-white flex justify-between items-center">
              <h2 className="text-xl font-bold text-gray-800 flex items-center gap-2">
                <FiUserPlus className="text-blue-600" /> Re-admit from Alumni
              </h2>
              <button
                onClick={() => setShowReturnModal(false)}
                className="text-gray-400 hover:text-gray-700 hover:bg-gray-100 p-2 rounded-full transition"
              >
                <FiX className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto flex-1 space-y-5">
              <div className="p-4 bg-blue-50 rounded-xl flex items-start gap-3 border border-blue-100">
                <FiInfo className="w-5 h-5 text-blue-600 flex-shrink-0 mt-0.5" />
                <div className="text-sm text-blue-900">
                  <p className="font-bold text-base">{selectedAlumnus.name}</p>
                  <p className="mt-1">Current Status: Alumni ({selectedAlumnus.graduationClass || selectedAlumnus.class})</p>
                  <p>Graduated: {new Date(selectedAlumnus.graduatedAt || selectedAlumnus.createdAt).toLocaleDateString()}</p>
                  <p className="text-xs text-blue-700 mt-2 font-medium bg-blue-100/50 p-2 rounded">
                    <strong>Note:</strong> This student will be re-admitted to the highest class: <strong>{getHighestClass()}</strong>
                  </p>
                </div>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-gray-700 font-medium text-sm mb-1.5">Re-admission Year *</label>
                  <select
                    value={returnYear}
                    onChange={(e) => setReturnYear(e.target.value)}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="">Select Year</option>
                    {(() => {
                      const graduationYear = new Date(selectedAlumnus.graduatedAt || selectedAlumnus.createdAt).getFullYear();
                      const currentYear = new Date().getFullYear();
                      const years = [];
                      for (let y = graduationYear; y <= currentYear; y++) years.push(y);
                      return years.map((y) => (
                        <option key={y} value={y}>{y}</option>
                      ));
                    })()}
                  </select>
                </div>

                <div>
                  <label className="block text-gray-700 font-medium text-sm mb-1.5">Re-admit to Class *</label>
                  <select
                    value={returnClass}
                    onChange={(e) => setReturnClass(e.target.value)}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="">Select Class</option>
                    <option value={getHighestClass()} className="font-semibold text-blue-600">
                      {getHighestClass()} (Highest Class - Recommended)
                    </option>
                    {availableClasses
                      .filter((cls) => cls !== getHighestClass())
                      .map((cls) => (
                        <option key={cls} value={cls}>{cls}</option>
                      ))}
                  </select>
                  <p className="text-xs text-blue-600 mt-1.5 flex items-center gap-1 font-medium">
                    <FiInfo /> Returning students typically re-join the highest class: {getHighestClass()}
                  </p>
                </div>

                <div>
                  <label className="block text-gray-700 font-medium text-sm mb-1.5">
                    Reason for Re-admission (Optional)
                  </label>
                  <textarea
                    value={returnReason}
                    onChange={(e) => setReturnReason(e.target.value)}
                    placeholder="Why is this student returning after graduation?"
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
                    rows="3"
                  />
                </div>

                <div className="p-4 bg-green-50 rounded-xl border border-green-100">
                  <p className="text-sm text-green-900 font-bold mb-2">What happens next?</p>
                  <ul className="text-xs text-green-800 list-disc list-inside space-y-1.5">
                    <li>Removed from the alumni list</li>
                    <li>Reactivated as a current student</li>
                    <li>Placed in {returnClass || getHighestClass()}</li>
                    <li>Retains all academic history</li>
                    <li>A record of this re-admission is kept</li>
                  </ul>
                </div>
              </div>
            </div>

            <div className="px-6 py-4 border-t bg-gray-50 flex flex-col sm:flex-row gap-3">
              <button
                onClick={() => setShowReturnModal(false)}
                className="flex-1 bg-white border border-gray-300 hover:bg-gray-100 text-gray-700 px-4 py-2.5 rounded-lg font-medium transition order-2 sm:order-1"
              >
                Cancel
              </button>
              <button
                onClick={confirmReturn}
                disabled={isProcessing || !returnYear || !returnClass}
                className="flex-1 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2.5 rounded-lg font-medium flex items-center justify-center gap-2 disabled:opacity-50 transition order-1 sm:order-2"
              >
                {isProcessing ? (
                  <>
                    <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                    Processing…
                  </>
                ) : (
                  <>
                    <FiUserPlus className="w-4 h-4" /> Re-admit Student
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </Layout>
  );
};

export default TransferredAlumni;