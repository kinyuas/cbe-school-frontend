// src/components/admin/EventsExams.jsx
import React, { useState, useEffect } from 'react';
import Layout from '../common/Layout';
import api from '../../services/api';
import PublishEventModal from '../modals/PublishEventModal';
import ScholarshipsAndEventsWidget from '../ScholarshipsAndEventsWidget';
import toast from 'react-hot-toast';
import { useAuth } from '../../context/AuthContext';
import {
  FiCalendar, FiMapPin, FiTrash2, FiAlertCircle, FiPlus, FiEdit2,
  FiClock, FiRefreshCw, FiZap, FiAward, FiBookOpen, FiList, FiSend,
  FiWifiOff, FiUser, FiCheckCircle, FiXCircle, FiActivity, FiHash,
  FiTrendingUp, FiInbox, FiTag, FiChevronRight, FiPower, FiLayers, FiCheck
} from 'react-icons/fi';
import {
  EDUCATION_LEVELS, levelForClass, classSubjects,
} from '../../utils/curriculum';

// 🆕 SMS Composer
import SmsComposer from './SmsComposer';
import { useQuery, useQueryClient } from '@tanstack/react-query';
// Shared hook: only its network info (slow 2G check) is used here; the
// local useDeviceDetection below still drives the layout.
import { useDeviceDetection as useNetworkInfo } from '../../hooks/useDeviceDetection';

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

// ===== Helpers =====
const calculateTimeRemaining = (endDateTime) => {
  const diff = new Date(endDateTime) - new Date();
  if (diff <= 0) return { days: 0, hours: 0, minutes: 0, isExpired: true };
  return {
    days: Math.floor(diff / (1000 * 60 * 60 * 24)),
    hours: Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60)),
    minutes: Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60)),
    isExpired: false,
  };
};

const getExamPriority = (exam) => {
  if (!exam.isActive) return 3;
  const now = new Date();
  const start = new Date(exam.startDateTime);
  const end = new Date(exam.endDateTime);
  if (now >= start && now <= end) return 0;
  if (now < start) return 1;
  return 2;
};

const sortExamsByPriority = (list) => {
  return [...list].sort((a, b) => {
    const pa = getExamPriority(a);
    const pb = getExamPriority(b);
    if (pa !== pb) return pa - pb;
    const startA = new Date(a.startDateTime).getTime();
    const startB = new Date(b.startDateTime).getTime();
    const endA = new Date(a.endDateTime).getTime();
    const endB = new Date(b.endDateTime).getTime();
    if (pa === 0) return endA - endB;
    if (pa === 1) return startA - startB;
    if (pa === 2) return endB - endA;
    return startB - startA;
  });
};

// ============================================================
// Date-aware event status (mirrors exam status logic)
// ============================================================
const getEventStatus = (event) => {
  if (event?.isActive === false) {
    return {
      text: 'Inactive',
      color: 'gray',
      accent: 'bg-gray-300',
      icon: FiXCircle,
      priority: 4,
    };
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const eventDate = event?.date ? new Date(event.date) : null;
  if (!eventDate || isNaN(eventDate.getTime())) {
    return {
      text: 'Active',
      color: 'green',
      accent: 'bg-gradient-to-r from-purple-400 to-indigo-500',
      icon: FiCheckCircle,
      priority: 2,
    };
  }
  eventDate.setHours(0, 0, 0, 0);

  if (eventDate.getTime() === today.getTime()) {
    return {
      text: 'Today',
      color: 'orange',
      accent: 'bg-gradient-to-r from-amber-400 to-orange-500',
      icon: FiClock,
      priority: 0,
    };
  }
  if (eventDate < today) {
    return {
      text: 'Past',
      color: 'gray',
      accent: 'bg-gray-300',
      icon: FiXCircle,
      priority: 3,
    };
  }
  return {
    text: 'Upcoming',
    color: 'green',
    accent: 'bg-gradient-to-r from-purple-400 to-indigo-500',
    icon: FiCheckCircle,
    priority: 1,
  };
};

// Sort: Today → Upcoming (soonest first) → Past (most recent first) → Inactive
const sortEventsByStatus = (list) => {
  return [...list].sort((a, b) => {
    const sa = getEventStatus(a);
    const sb = getEventStatus(b);
    if (sa.priority !== sb.priority) return sa.priority - sb.priority;

    const da = a?.date ? new Date(a.date).getTime() : 0;
    const db = b?.date ? new Date(b.date).getTime() : 0;

    if (sa.text === 'Upcoming') return da - db;   // soonest first
    if (sa.text === 'Past') return db - da;       // most recent first
    return db - da;
  });
};

const formatDate = (d) => {
  if (!d) return 'Date TBA';
  try {
    const dt = new Date(d);
    if (isNaN(dt.getTime())) return d;
    return dt.toLocaleDateString('en-US', {
      weekday: 'short', year: 'numeric', month: 'short', day: 'numeric',
    });
  } catch { return d; }
};

const formatDateParts = (d) => {
  try {
    const dt = new Date(d);
    if (isNaN(dt.getTime())) return { day: '--', month: '---', year: '----', weekday: '' };
    return {
      day: dt.toLocaleDateString('en-US', { day: '2-digit' }),
      month: dt.toLocaleDateString('en-US', { month: 'short' }).toUpperCase(),
      year: dt.toLocaleDateString('en-US', { year: 'numeric' }),
      weekday: dt.toLocaleDateString('en-US', { weekday: 'short' }),
    };
  } catch {
    return { day: '--', month: '---', year: '----', weekday: '' };
  }
};

const EMPTY_EXAM_FORM = {
  title: '', type: 'End of Term', startDate: '', startTime: '',
  endDate: '', endTime: '', term: 'Term 1',
  year: new Date().getFullYear(), isActive: true,
  // 🆕 Who sits the exam and how marks are entered
  level: '', classes: [], subjectsMode: 'all', subjects: [], assessmentMode: 'single',
};

// yyyy-mm-dd in local time (toISOString() would give the UTC date, which is
// the previous day for exams starting before 3 a.m. in Kenya)
const pad2 = (n) => String(n).padStart(2, '0');
const localDateInput = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

const ASSESSMENT_MODES = {
  single: {
    label: 'Single Paper Mode',
    short: 'Single paper',
    text: 'One marks entry for every subject, out of 100. Subjects with several papers are treated as one paper for this exam.',
  },
  papers: {
    label: 'Configured Papers Mode',
    short: 'Configured papers',
    text: 'Uses the saved paper structures: subjects with several papers get one column per paper, and the final mark is worked out automatically.',
  },
};

/* ============================================================
   Cache settings (same React Query approach as the teacher and bursar pages)
   ============================================================ */
const STALE_TIME = 60_000;
const CACHE_TIME = 24 * 60 * 60 * 1000;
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

const fmtSavedAt = (ts) =>
  ts ? new Date(ts).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '';

const oldest = (...stamps) => {
  const s = stamps.filter(Boolean);
  return s.length ? Math.min(...s) : 0;
};

// ============================================================
// FETCHERS
// ============================================================
// Classes and subject set-up (shared cache with School Settings)
const fetchSchoolSettings = async () => {
  const res = await api.get('/school/settings');
  if (!(res.data?.success && res.data?.data)) throw new Error(res.data?.message || 'Failed to load school settings');
  return res.data.data;
};

const fetchEvents = async () => {
  try {
    const response = await api.get('/events');
    if (response.data?.success) return response.data.data || [];
    if (Array.isArray(response.data)) return response.data;
    if (Array.isArray(response.data?.data)) return response.data.data;
    return [];
  } catch (error) {
    console.error('Error fetching events:', error);
    if (error.response?.status === 403) {
      toast.error('No permission to view events', { id: 'events-403' });
      return [];
    }
    if (error.response?.status === 401) {
      toast.error('Please login to view events', { id: 'events-401' });
      return [];
    }
    throw error;
  }
};

const fetchExams = async () => {
  try {
    const response = await api.get('/exams');
    if (response.data?.success) return response.data.data || [];
    throw new Error(response.data?.message || 'Failed to load exams');
  } catch (error) {
    console.error('Error fetching exams:', error);
    if (error.response?.status === 403) {
      toast.error('No permission to view exams', { id: 'exams-403' });
      return [];
    }
    throw error;
  }
};

/* ---------- Small status UI ---------- */
const SavedDataNotice = ({ offline, savedAt }) => (
  <div className="bg-amber-50 border border-amber-200 text-amber-800 rounded-xl px-4 py-3 text-sm flex items-start gap-3 mb-6 shadow-sm">
    <FiWifiOff className="w-5 h-5 flex-shrink-0 mt-0.5" />
    <span>
      {`${offline ? "You're offline." : "Couldn't reach the server."} Showing saved data${savedAt ? ` from ${fmtSavedAt(savedAt)}` : ''}. The latest changes may not be included.`}
    </span>
  </div>
);

const LoadProblem = ({ offline, what, onRetry }) => (
  <div className="bg-white rounded-2xl shadow-md p-12 text-center max-w-lg mx-auto">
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

/* ---------- Reusable stat card ---------- */
const StatCard = ({ icon: Icon, value, label, color = 'blue' }) => {
  const palette = {
    blue: { bg: 'bg-blue-50', text: 'text-blue-600', ring: 'ring-blue-100' },
    green: { bg: 'bg-green-50', text: 'text-green-600', ring: 'ring-green-100' },
    red: { bg: 'bg-red-50', text: 'text-red-600', ring: 'ring-red-100' },
    purple: { bg: 'bg-purple-50', text: 'text-purple-600', ring: 'ring-purple-100' },
    orange: { bg: 'bg-orange-50', text: 'text-orange-600', ring: 'ring-orange-100' },
    gray: { bg: 'bg-gray-50', text: 'text-gray-600', ring: 'ring-gray-100' },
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

/* ---------- Badge ---------- */
const Badge = ({ children, color = 'gray', icon: Icon }) => {
  const palette = {
    green: 'bg-green-100 text-green-700',
    red: 'bg-red-100 text-red-700',
    blue: 'bg-blue-100 text-blue-700',
    orange: 'bg-orange-100 text-orange-700',
    purple: 'bg-purple-100 text-purple-700',
    yellow: 'bg-yellow-100 text-yellow-700',
    gray: 'bg-gray-100 text-gray-600',
  }[color];
  return (
    <span className={`inline-flex items-center gap-1 ${palette} text-xs px-2.5 py-0.5 rounded-full font-semibold whitespace-nowrap`}>
      {Icon && <Icon className="w-3 h-3" />}
      {children}
    </span>
  );
};

/* ---------- Empty state ---------- */
const EmptyState = ({ icon: Icon, title, description, action }) => (
  <div className="bg-white rounded-2xl shadow-sm border border-gray-100 py-16 px-6 text-center">
    <Icon className="w-16 h-16 text-gray-300 mx-auto mb-4" />
    <h3 className="text-xl font-semibold text-gray-800 mb-2">{title}</h3>
    <p className="text-gray-500 max-w-md mx-auto">{description}</p>
    {action && <div className="mt-5">{action}</div>}
  </div>
);

/* ---------- Exam form pieces ---------- */
const FormStep = ({ n, title, hint, children }) => (
  <section>
    <div className="flex items-start gap-3 mb-3">
      <span className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-green-600 text-xs font-bold text-white">{n}</span>
      <div>
        <h3 className="text-sm font-bold text-gray-800">{title}</h3>
        {hint && <p className="text-xs text-gray-500 mt-0.5">{hint}</p>}
      </div>
    </div>
    <div className="space-y-3 sm:pl-9">{children}</div>
  </section>
);

const ModeOption = ({ selected, onSelect, title, text }) => (
  <button
    type="button" role="radio" aria-checked={selected} onClick={onSelect}
    className={`w-full rounded-xl border-2 p-3 text-left transition ${selected ? 'border-green-600 bg-green-50' : 'border-gray-200 bg-white hover:border-gray-300'}`}
  >
    <div className="flex items-start gap-2.5">
      <span className={`mt-0.5 flex h-4 w-4 flex-shrink-0 items-center justify-center rounded-full border-2 ${selected ? 'border-green-600' : 'border-gray-300'}`}>
        {selected && <span className="h-2 w-2 rounded-full bg-green-600" />}
      </span>
      <div>
        <p className="text-sm font-semibold text-gray-900">{title}</p>
        <p className="text-xs text-gray-500 mt-0.5">{text}</p>
      </div>
    </div>
  </button>
);

// How teachers will enter marks, for one of the chosen classes
const MarksPreview = ({ settings, classes, chosenSubjects, mode }) => {
  const [previewClass, setPreviewClass] = useState(classes[0] || '');
  useEffect(() => {
    if (!classes.includes(previewClass)) setPreviewClass(classes[0] || '');
  }, [classes, previewClass]);

  if (!classes.length) {
    return <p className="text-xs italic text-gray-400">Pick a class to preview how marks will be entered.</p>;
  }
  let list = classSubjects(settings, previewClass);
  if (chosenSubjects) list = list.filter((s) => chosenSubjects.includes(s.name));

  return (
    <div className="rounded-xl border border-gray-200 overflow-hidden">
      <div className="flex items-center justify-between gap-2 border-b bg-gray-50 px-3 py-2">
        <p className="text-xs font-semibold text-gray-700">Marks entry preview</p>
        {classes.length > 1 ? (
          <select
            value={previewClass} onChange={(e) => setPreviewClass(e.target.value)} aria-label="Class to preview"
            className="rounded-md border border-gray-300 bg-white px-2 py-1 text-xs"
          >
            {classes.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        ) : <span className="text-xs text-gray-500">{previewClass}</span>}
      </div>
      {list.length === 0 ? (
        <p className="px-3 py-4 text-xs text-gray-500">
          No subjects are set up for {previewClass}. Add them in School Settings → Subjects &amp; papers.
        </p>
      ) : (
        <table className="w-full text-xs">
          <thead className="text-gray-500">
            <tr>
              <th className="px-3 py-2 text-left font-semibold">Subject</th>
              <th className="px-3 py-2 text-left font-semibold">Marks entry</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {list.map((s) => {
              const papers = mode === 'papers' && s.multiPaper && s.papers?.length >= 2 ? s.papers : null;
              return (
                <tr key={s.code || s.name}>
                  <td className="px-3 py-2 font-medium text-gray-800">{s.name}</td>
                  <td className="px-3 py-2 text-gray-600">
                    {papers ? (
                      <div className="flex flex-wrap gap-1">
                        {papers.map((p) => (
                          <span key={p.name} className="rounded bg-cyan-50 px-1.5 py-0.5 text-cyan-800">
                            {p.name} /{p.maxMarks} · {p.weight}%
                          </span>
                        ))}
                      </div>
                    ) : 'One mark /100'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
};

// ============================================================
// MAIN COMPONENT
// ============================================================
const EventsExams = () => {
  const deviceInfo = useDeviceDetection();
  const { user, isAdmin: isAdminFromContext, isAuthenticated } = useAuth();

  const userRole = (() => {
    if (user?.role) return user.role;
    try { return JSON.parse(localStorage.getItem('user') || '{}').role || null; }
    catch { return null; }
  })();
  const userName = user?.name || 'User';
  const isAdmin = !!isAdminFromContext || userRole === 'admin';
  const isBursar = userRole === 'bursar';
  const canSendSms = isAdmin || isBursar;

  const [activeTab, setActiveTab] = useState('events');

  // ---------- Cached data ----------
  const queryClient = useQueryClient();
  const scope = useCacheScope();

  const { isLowEnd, networkType } = useNetworkInfo();
  const slowNet = isLowEnd && ['slow-2g', '2g'].includes(networkType);

  const eventsKey = adminKey(scope, 'events');
  const examsKey = adminKey(scope, 'exams');
  const dashboardKey = adminKey(scope, 'dashboard');

  const eventsQuery = useQuery({
    queryKey: eventsKey,
    queryFn: fetchEvents,
    ...cacheOptions(slowNet),
    enabled: !!isAuthenticated,
    placeholderData: (prev) => prev,
  });

  const examsQuery = useQuery({
    queryKey: examsKey,
    queryFn: fetchExams,
    ...cacheOptions(slowNet),
    enabled: !!isAuthenticated,
    placeholderData: (prev) => prev,
  });

  // Classes + subject set-up, for scheduling exams (same cache as School Settings)
  const settingsQuery = useQuery({
    queryKey: adminKey(scope, 'school-settings'),
    queryFn: fetchSchoolSettings,
    staleTime: Infinity,
    gcTime: CACHE_TIME,
    enabled: !!isAuthenticated && isAdmin,
  });
  const settings = settingsQuery.data;

  const events = eventsQuery.data ?? EMPTY_LIST;
  const exams = examsQuery.data ?? EMPTY_LIST;
  const eventsLoading = eventsQuery.isLoading;
  const examsLoading = examsQuery.isLoading;
  const refreshing = eventsQuery.isFetching || examsQuery.isFetching;
  const offline = eventsQuery.isPaused || examsQuery.isPaused || isOffline();
  const eventsUnavailable = eventsQuery.data === undefined && (eventsQuery.isError || eventsQuery.isPaused);
  const examsUnavailable = examsQuery.data === undefined && (examsQuery.isError || examsQuery.isPaused);
  const showSavedNotice =
    (eventsQuery.data !== undefined && (eventsQuery.isError || eventsQuery.isPaused)) ||
    (examsQuery.data !== undefined && (examsQuery.isError || examsQuery.isPaused));
  const savedAt = oldest(eventsQuery.dataUpdatedAt, examsQuery.dataUpdatedAt);

  // ---------- Events UI state ----------
  const [isEventModalOpen, setIsEventModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState(null);

  // ---------- Exams UI state ----------
  const [isExamModalOpen, setIsExamModalOpen] = useState(false);
  const [editingExam, setEditingExam] = useState(null);
  const [examForm, setExamForm] = useState(EMPTY_EXAM_FORM);
  const [examTimers, setExamTimers] = useState({});
  const [savingExam, setSavingExam] = useState(false);

  // Exam countdowns
  useEffect(() => {
    const update = () => {
      const next = {};
      exams.forEach((e) => {
        if (e.endDateTime) next[e._id] = calculateTimeRemaining(e.endDateTime);
      });
      setExamTimers(next);
    };
    update();
    const interval = setInterval(update, 60000);
    return () => clearInterval(interval);
  }, [exams]);

  const refreshEvents = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: eventsKey }),
    queryClient.invalidateQueries({ queryKey: dashboardKey }),
  ]);
  const refreshExams = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: examsKey }),
    queryClient.invalidateQueries({ queryKey: dashboardKey }),
  ]);

  const handleRefresh = async () => {
    if (isOffline()) return toast.error("You're offline — showing saved data");
    const results = await Promise.all([eventsQuery.refetch(), examsQuery.refetch()]);
    if (results.some((r) => r.isError)) toast.error('Could not refresh — showing last saved data');
    else toast.success('Refreshed');
  };

  const handleRetry = () => {
    eventsQuery.refetch();
    examsQuery.refetch();
  };

  // ============================================================
  // EVENTS HANDLERS
  // ============================================================
  const openCreateEvent = () => {
    setEditingEvent(null);
    setIsEventModalOpen(true);
  };

  const openEditEvent = (event) => {
    setEditingEvent(event);
    setIsEventModalOpen(true);
  };

  const closeEventModal = () => {
    setIsEventModalOpen(false);
    setEditingEvent(null);
  };

  const handleSaveEvent = async (eventData) => {
    if (!isAdmin) return toast.error('Only administrators can publish events');
    if (isOffline()) return toast.error("You're offline — event NOT saved. Reconnect and try again.");

    const payload = {
      title: eventData.title.trim(),
      description: eventData.description.trim(),
      date: eventData.date || new Date().toISOString().split('T')[0],
      venue: eventData.venue || '',
      organizer: eventData.organizer || userName || 'School Administration',
      targetAudience: eventData.targetAudience || 'all',
      isActive: true,
    };

    try {
      if (editingEvent) {
        const response = await api.put(`/events/${editingEvent._id}`, payload);
        if (response.data.success) {
          toast.success('Event updated successfully');
          closeEventModal();
          await refreshEvents();
        } else {
          toast.error(response.data.message || 'Error updating event');
        }
      } else {
        const response = await api.post('/events', payload);
        if (response.data.success) {
          toast.success('Event published successfully');
          closeEventModal();
          await refreshEvents();
        } else {
          toast.error(response.data.message || 'Error publishing event');
        }
      }
    } catch (error) {
      console.error('Error saving event:', error);
      if (error.response?.status === 403) toast.error('Admin access required');
      else if (error.response?.status === 401) toast.error('Please login again');
      else toast.error(error.response?.data?.message || 'Failed to save event');
    }
  };

  const handleDeleteEvent = async (id) => {
    if (!isAdmin) return toast.error('Only administrators can delete events');
    if (!window.confirm('Delete this event?')) return;
    if (isOffline()) return toast.error("You're offline — event NOT deleted. Reconnect and try again.");
    try {
      const response = await api.delete(`/events/${id}`);
      if (response.data.success) {
        queryClient.setQueryData(eventsKey, (old) => (old || []).filter((e) => e._id !== id));
        queryClient.invalidateQueries({ queryKey: dashboardKey });
        toast.success('Event deleted');
      } else {
        toast.error(response.data.message || 'Error deleting event');
      }
    } catch (error) {
      if (error.response?.status === 403) toast.error('Admin access required');
      else toast.error('Error deleting event');
    }
  };

  // ============================================================
  // EXAM FORM: classes, subjects and assessment mode
  // ============================================================
  const activeClassNames = (settings?.classes || []).filter((c) => c.isActive !== false).map((c) => c.name);
  const classesInLevel = (levelKey) => {
    if (levelKey === 'all') return activeClassNames;
    if (levelKey === 'other') return activeClassNames.filter((n) => !levelForClass(settings, n));
    return activeClassNames.filter((n) => levelForClass(settings, n)?.key === levelKey);
  };
  const levelOptions = [
    ...EDUCATION_LEVELS.filter((l) => classesInLevel(l.key).length > 0),
    ...(classesInLevel('other').length ? [{ key: 'other', label: 'Other classes' }] : []),
  ];
  // Subjects offered by the chosen classes (union, in settings order)
  function subjectsForClasses(names) {
    const out = [];
    names.forEach((n) => classSubjects(settings, n).forEach((s) => { if (!out.includes(s.name)) out.push(s.name); }));
    return out;
  }

  const setExamLevel = (level) => {
    const inLevel = classesInLevel(level);
    setExamForm((f) => ({ ...f, level, classes: inLevel.length === 1 ? inLevel : [], subjects: [] }));
  };
  const toggleExamClass = (name) => setExamForm((f) => {
    const classes = f.classes.includes(name) ? f.classes.filter((c) => c !== name) : [...f.classes, name];
    const offered = subjectsForClasses(classes);
    return { ...f, classes, subjects: f.subjects.filter((x) => offered.includes(x)) };
  });
  const setAllExamClasses = (on) => setExamForm((f) => ({ ...f, classes: on ? classesInLevel(f.level) : [], subjects: on ? f.subjects : [] }));
  const toggleExamSubject = (name) => setExamForm((f) => ({
    ...f, subjects: f.subjects.includes(name) ? f.subjects.filter((x) => x !== name) : [...f.subjects, name],
  }));

  // ============================================================
  // EXAMS HANDLERS
  // ============================================================
  const handleExamSubmit = async () => {
    if (!isAdmin) return toast.error('Only administrators can schedule exams');
    if (!examForm.title || !examForm.startDate || !examForm.startTime || !examForm.endDate || !examForm.endTime) {
      return toast.error('Please fill in all required fields');
    }
    const startDateTime = new Date(`${examForm.startDate}T${examForm.startTime}`);
    const endDateTime = new Date(`${examForm.endDate}T${examForm.endTime}`);
    if (startDateTime >= endDateTime) return toast.error('End must be after start');

    // Older exams without classes apply to every class and may stay that way
    const legacyAllClasses = !!editingExam && !(editingExam.classes?.length) && examForm.classes.length === 0;
    if (!legacyAllClasses && examForm.classes.length === 0) return toast.error('Choose at least one class');
    const offered = subjectsForClasses(examForm.classes);
    const chosenSubjects = examForm.subjectsMode === 'selected'
      ? examForm.subjects.filter((x) => offered.includes(x))
      : [];
    if (examForm.subjectsMode === 'selected' && chosenSubjects.length === 0) {
      return toast.error('Choose at least one subject, or examine all configured subjects');
    }

    const payload = {
      title: examForm.title.trim(),
      type: examForm.type,
      term: examForm.term,
      year: parseInt(examForm.year),
      startDate: examForm.startDate,
      startTime: examForm.startTime,
      endDate: examForm.endDate,
      endTime: examForm.endTime,
      startDateTime: startDateTime.toISOString(),
      endDateTime: endDateTime.toISOString(),
      isActive: examForm.isActive,
      level: examForm.level,
      classes: examForm.classes,
      subjects: chosenSubjects, // empty = every configured subject
      assessmentMode: examForm.assessmentMode,
    };

    if (isOffline()) return toast.error("You're offline — exam NOT saved. Reconnect and try again.");

    setSavingExam(true);
    try {
      if (editingExam) {
        const r = await api.put(`/exams/${editingExam._id}`, payload);
        if (r.data.success) {
          toast.success('Exam updated');
          closeExamModal();
          refreshExams();
        }
      } else {
        const r = await api.post('/exams', payload);
        if (r.data.success) {
          toast.success('Exam scheduled');
          closeExamModal();
          refreshExams();
        }
      }
    } catch (error) {
      console.error('Error saving exam:', error);
      if (error.response?.status === 403) toast.error('Admin access required');
      else toast.error(error.response?.data?.message || 'Failed to save exam');
    } finally {
      setSavingExam(false);
    }
  };

  const handleExamEdit = (exam) => {
    if (!isAdmin) return toast.error('Admin access required');
    const s = new Date(exam.startDateTime);
    const e = new Date(exam.endDateTime);
    setEditingExam(exam);
    setExamForm({
      title: exam.title,
      type: exam.type || 'End of Term',
      term: exam.term || 'Term 1',
      year: exam.year || new Date().getFullYear(),
      startDate: localDateInput(s),
      startTime: s.toTimeString().slice(0, 5),
      endDate: localDateInput(e),
      endTime: e.toTimeString().slice(0, 5),
      isActive: exam.isActive !== undefined ? exam.isActive : true,
      level: exam.level || (exam.classes?.length ? (levelForClass(settings, exam.classes[0])?.key || 'all') : ''),
      classes: exam.classes || [],
      subjectsMode: exam.subjects?.length ? 'selected' : 'all',
      subjects: exam.subjects || [],
      assessmentMode: exam.assessmentMode === 'papers' ? 'papers' : 'single',
    });
    setIsExamModalOpen(true);
  };

  const handleExamDelete = async (id) => {
    if (!isAdmin) return toast.error('Admin access required');
    if (!window.confirm('Delete this exam?')) return;
    if (isOffline()) return toast.error("You're offline — exam NOT deleted. Reconnect and try again.");
    try {
      const r = await api.delete(`/exams/${id}`);
      if (r.data.success) {
        toast.success('Exam deleted');
        refreshExams();
      } else {
        toast.error(r.data.message || 'Failed to delete exam');
      }
    } catch (error) {
      if (error.response?.status === 403) toast.error('Admin access required');
      else toast.error('Failed to delete exam');
    }
  };

  const toggleExamStatus = async (examId, currentStatus) => {
    if (!isAdmin) return toast.error('Admin access required');
    if (isOffline()) return toast.error("You're offline — exam status NOT changed. Reconnect and try again.");
    try {
      const r = await api.put(`/exams/${examId}`, { isActive: !currentStatus });
      if (r.data.success) {
        toast.success(`Exam ${!currentStatus ? 'enabled' : 'disabled'}`);
        refreshExams();
      }
    } catch (error) {
      if (error.response?.status === 403) toast.error('Admin access required');
      else toast.error('Failed to update exam status');
    }
  };

  const closeExamModal = () => {
    setIsExamModalOpen(false);
    setEditingExam(null);
    setExamForm(EMPTY_EXAM_FORM);
  };

  // ============================================================
  // DERIVED
  // ============================================================
  const sortedExams = sortExamsByPriority(exams);
  const currentExamId = sortedExams.length > 0 && getExamPriority(sortedExams[0]) === 0
    ? sortedExams[0]._id : null;

  const sortedEvents = sortEventsByStatus(events);

  const isExamOngoing = (exam) => {
    const now = new Date();
    return now >= new Date(exam.startDateTime) && now <= new Date(exam.endDateTime);
  };
  const isExamExpired = (exam) => new Date() > new Date(exam.endDateTime);

  const getExamStatus = (exam) => {
    if (!exam.isActive) return { text: 'Inactive', color: 'bg-gray-200 text-gray-600', accent: 'bg-gray-300' };
    if (isExamExpired(exam)) return { text: 'Expired', color: 'bg-red-100 text-red-800', accent: 'bg-gradient-to-r from-red-400 to-rose-500' };
    if (isExamOngoing(exam)) return { text: 'Ongoing', color: 'bg-green-100 text-green-800', accent: 'bg-gradient-to-r from-green-400 to-emerald-500' };
    return { text: 'Upcoming', color: 'bg-blue-100 text-blue-800', accent: 'bg-gradient-to-r from-blue-400 to-indigo-500' };
  };

  const getTimeRemainingDisplay = (exam) => {
    const t = examTimers[exam._id];
    if (!t) return null;
    if (t.isExpired) return { text: 'Time Expired', color: 'text-red-600' };
    if (t.days > 0) return { text: `${t.days}d ${t.hours}h left`, color: t.days <= 2 ? 'text-orange-600' : 'text-green-600' };
    if (t.hours > 0) return { text: `${t.hours}h ${t.minutes}m left`, color: t.hours <= 2 ? 'text-red-600' : 'text-orange-600' };
    return { text: `${t.minutes}m left`, color: 'text-red-600 font-bold' };
  };

  // ============================================================
  // RENDER
  // ============================================================
  const loading = eventsLoading && examsLoading;

  if (loading) {
    return (
      <Layout title="Events & Exams" subtitle="Manage school events, exams, and opportunities">
        <div className="flex flex-col justify-center items-center h-64 gap-4">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-green-600"></div>
          <p className="text-sm text-gray-500">Loading events & exams…</p>
        </div>
      </Layout>
    );
  }

  const TABS = [
    { key: 'events', label: 'Events', icon: FiCalendar, count: events.length },
    { key: 'exams', label: 'Exams', icon: FiBookOpen, count: exams.length },
    { key: 'opportunities', label: 'Scholarships & Big Events', icon: FiAward, count: null },
    { key: 'sms', label: 'Send SMS', icon: FiSend, count: null },
  ];

  // Summary computations
  const ongoingExams = exams.filter(isExamOngoing).length;
  
  const upcomingExamsCount = exams.filter(
    e => e.isActive && !isExamExpired(e) && !isExamOngoing(e)
  ).length;
  
  const upcomingEventsCount = events.filter(
    e => getEventStatus(e).text === 'Upcoming' || getEventStatus(e).text === 'Today'
  ).length;

  const totalUpcomingCount = upcomingExamsCount + upcomingEventsCount;

  return (
    <Layout title="Events & Exams" subtitle="Manage school events, exams, and opportunities">

      {/* Permission Banner */}
      {!canSendSms && (
        <div className="bg-yellow-50 border-l-4 border-yellow-400 rounded-xl p-3 mb-6">
          <div className="flex items-start">
            <FiAlertCircle className="w-5 h-5 text-yellow-500 flex-shrink-0 mt-0.5" />
            <div className="ml-3 text-sm text-yellow-800">
              <p>You are viewing as <strong>{userRole || 'user'}</strong>. Only administrators can publish, edit, or delete items.</p>
            </div>
          </div>
        </div>
      )}

      {/* Summary strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-6">
        <StatCard icon={FiCalendar} value={events.length} label="Events" color="purple" />
        <StatCard icon={FiBookOpen} value={exams.length} label="Exams" color="blue" />
        <StatCard icon={FiActivity} value={ongoingExams} label="Ongoing Now" color="green" />
        <StatCard icon={FiClock} value={totalUpcomingCount} label="Upcoming Items" color="orange" />
      </div>

      {/* Tabs */}
      <div className="flex overflow-x-auto bg-white rounded-xl shadow-sm border border-gray-200 mb-5 p-1.5">
        {TABS.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold whitespace-nowrap transition-all ${
              activeTab === tab.key ? 'bg-green-600 text-white shadow-md' : 'text-gray-600 hover:bg-gray-50'
            }`}
          >
            <tab.icon className="w-4 h-4" />
            {tab.label}
            {tab.count != null && (
              <span className={`text-xs px-2 py-0.5 rounded-full ${
                activeTab === tab.key ? 'bg-white/20' : 'bg-gray-100 text-gray-600'
              }`}>
                {tab.count}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap justify-between items-center gap-3 mb-5">
        <div>
          {activeTab === 'events' && isAdmin && (
            <button
              onClick={openCreateEvent}
              className="bg-green-600 hover:bg-green-700 text-white rounded-lg flex items-center gap-2 px-4 py-2.5 text-sm font-semibold shadow-sm transition"
            >
              <FiPlus className="w-4 h-4" /> Publish New Event
            </button>
          )}
          {activeTab === 'exams' && isAdmin && (
            <button
              onClick={() => { setEditingExam(null); setExamForm(EMPTY_EXAM_FORM); setIsExamModalOpen(true); }}
              className="bg-green-600 hover:bg-green-700 text-white rounded-lg flex items-center gap-2 px-4 py-2.5 text-sm font-semibold shadow-sm transition"
            >
              <FiPlus className="w-4 h-4" /> Schedule Exam
            </button>
          )}
        </div>
        <button
          onClick={handleRefresh}
          disabled={refreshing}
          className="bg-white border border-gray-200 hover:bg-gray-50 text-gray-700 rounded-lg flex items-center gap-2 px-4 py-2.5 text-sm font-medium disabled:opacity-50 transition"
        >
          <FiRefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
          {refreshing ? 'Refreshing…' : 'Refresh All'}
        </button>
      </div>

      {showSavedNotice && <SavedDataNotice offline={offline} savedAt={savedAt} />}

      {/* ============ EVENTS TAB ============ */}
      {activeTab === 'events' && (
        <div>
          {eventsUnavailable ? (
            <LoadProblem offline={offline} what="events" onRetry={handleRetry} />
          ) : events.length === 0 ? (
            <EmptyState
              icon={FiInbox}
              title="No Events Yet"
              description={isAdmin
                ? 'Click "Publish New Event" to create your first event.'
                : 'No events have been published yet.'}
              action={isAdmin && (
                <button onClick={openCreateEvent} className="bg-green-600 hover:bg-green-700 text-white px-4 py-2 rounded-lg text-sm font-semibold">
                  + Publish New Event
                </button>
              )}
            />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {sortedEvents.map((event) => {
                const d = formatDateParts(event.date);
                const s = getEventStatus(event);
                const StatusIcon = s.icon;
                const isPast = s.text === 'Past';
                const isInactive = s.text === 'Inactive';

                const dimClass = isInactive ? 'opacity-75' : isPast ? 'opacity-60' : '';

                const dateBadgeClass =
                  s.text === 'Today'
                    ? 'bg-gradient-to-br from-orange-50 to-amber-100 text-orange-700'
                    : isPast || isInactive
                      ? 'bg-gray-100 text-gray-500'
                      : 'bg-gradient-to-br from-indigo-50 to-purple-100 text-indigo-700';

                return (
                  <div
                    key={event._id}
                    className={`group bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden hover:shadow-lg transition-all ${dimClass}`}
                  >
                    {/* Accent bar reflects status */}
                    <div className={`h-1 w-full ${s.accent}`} />

                    <div className="p-5">
                      {/* Header: date badge + title/actions */}
                      <div className="flex items-start gap-3">
                        <div className={`flex-shrink-0 w-14 rounded-lg text-center py-2 ${dateBadgeClass}`}>
                          <div className="text-xl font-extrabold leading-none">{d.day}</div>
                          <div className="text-[10px] font-bold tracking-wider mt-1">{d.month}</div>
                          <div className="text-[10px] text-gray-500 mt-0.5">{d.year}</div>
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="text-base font-bold text-gray-800 leading-snug line-clamp-2">{event.title}</h3>
                            {isAdmin && (
                              <div className="flex items-center gap-0.5 flex-shrink-0">
                                <button
                                  onClick={() => openEditEvent(event)}
                                  className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-lg transition"
                                  title="Edit event"
                                >
                                  <FiEdit2 className="w-4 h-4" />
                                </button>
                                <button
                                  onClick={() => handleDeleteEvent(event._id)}
                                  className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg transition"
                                  title="Delete event"
                                >
                                  <FiTrash2 className="w-4 h-4" />
                                </button>
                              </div>
                            )}
                          </div>
                          <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                            <span className="text-xs text-gray-500 inline-flex items-center gap-1">
                              <FiCalendar className="w-3 h-3" /> {d.weekday}, {d.day} {d.month}
                            </span>
                            {/* Date-aware status badge */}
                            <Badge color={s.color} icon={StatusIcon}>{s.text}</Badge>
                          </div>
                        </div>
                      </div>

                      {/* Description */}
                      {event.description && (
                        <p className="text-sm text-gray-600 mt-3 line-clamp-3 leading-relaxed">{event.description}</p>
                      )}

                      {/* Meta chips */}
                      <div className="flex flex-wrap gap-2 mt-4">
                        {event.venue && (
                          <span className="inline-flex items-center gap-1 text-xs bg-gray-50 text-gray-600 border border-gray-100 px-2.5 py-1 rounded-full">
                            <FiMapPin className="w-3 h-3" /> {event.venue}
                          </span>
                        )}
                        {event.organizer && (
                          <span className="inline-flex items-center gap-1 text-xs bg-gray-50 text-gray-600 border border-gray-100 px-2.5 py-1 rounded-full">
                            <FiUser className="w-3 h-3" /> {event.organizer}
                          </span>
                        )}
                        {event.targetAudience && event.targetAudience !== 'all' && (
                          <span className="inline-flex items-center gap-1 text-xs bg-purple-50 text-purple-700 border border-purple-100 px-2.5 py-1 rounded-full">
                            <FiTag className="w-3 h-3" /> {event.targetAudience.replace('_', ' & ')}
                          </span>
                        )}
                      </div>

                      {event.createdBy && (
                        <p className="text-[11px] text-gray-400 mt-3 flex items-center gap-1">
                          <FiUser className="w-3 h-3" /> Published by: {event.createdBy}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ============ EXAMS TAB ============ */}
      {activeTab === 'exams' && (
        <div>
          {examsUnavailable ? (
            <LoadProblem offline={offline} what="exams" onRetry={handleRetry} />
          ) : exams.length === 0 ? (
            <EmptyState
              icon={FiBookOpen}
              title="No Exams Scheduled"
              description={isAdmin
                ? 'Click "Schedule Exam" to create your first exam.'
                : 'No exams have been scheduled yet.'}
              action={isAdmin && (
                <button
                  onClick={() => { setEditingExam(null); setExamForm(EMPTY_EXAM_FORM); setIsExamModalOpen(true); }}
                  className="bg-green-600 hover:bg-green-700 text-white px-4 py-2 rounded-lg text-sm font-semibold"
                >
                  + Schedule Exam
                </button>
              )}
            />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {sortedExams.map((exam) => {
                const status = getExamStatus(exam);
                const start = new Date(exam.startDateTime);
                const end = new Date(exam.endDateTime);
                const timeLeft = getTimeRemainingDisplay(exam);
                const isCurrent = exam._id === currentExamId;
                const ongoing = isExamOngoing(exam);

                return (
                  <div
                    key={exam._id}
                    className={`group bg-white rounded-xl shadow-sm border overflow-hidden hover:shadow-lg transition-all ${
                      isCurrent ? 'border-green-400 ring-2 ring-green-100' : 'border-gray-100'
                    }`}
                  >
                    {/* Accent bar */}
                    <div className={`h-1 w-full ${status.accent}`} />

                    <div className="p-5">
                      {/* Header */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap mb-1.5">
                            <h3 className="text-base font-bold text-gray-800 leading-snug line-clamp-2">{exam.title}</h3>
                            {isCurrent && (
                              <Badge color="green" icon={FiZap}>CURRENT</Badge>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className={`px-2 py-0.5 text-[11px] rounded-full font-semibold ${status.color}`}>{status.text}</span>
                            {ongoing && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-green-600 text-white rounded-full text-[11px] font-bold">
                                <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" /> LIVE
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Type/term/year */}
                      <div className="flex flex-wrap items-center gap-1.5 mt-2.5">
                        <Badge color="blue" icon={FiTag}>{exam.type}</Badge>
                        <Badge color="gray">{exam.term}</Badge>
                        <Badge color="purple">{exam.year}</Badge>
                      </div>

                      {/* 🆕 Classes, subjects and assessment mode */}
                      <div className="flex flex-wrap items-center gap-1.5 mt-2">
                        <Badge color={exam.assessmentMode === 'papers' ? 'orange' : 'gray'} icon={FiLayers}>
                          {ASSESSMENT_MODES[exam.assessmentMode === 'papers' ? 'papers' : 'single'].short}
                        </Badge>
                        {exam.classes?.length ? (
                          <>
                            {exam.classes.slice(0, 3).map((c) => <Badge key={c} color="green">{c}</Badge>)}
                            {exam.classes.length > 3 && <Badge color="green">+{exam.classes.length - 3} more</Badge>}
                          </>
                        ) : <Badge color="gray">All classes</Badge>}
                        {exam.subjects?.length > 0 && (
                          <Badge color="purple">{exam.subjects.length} subject{exam.subjects.length === 1 ? '' : 's'}</Badge>
                        )}
                      </div>

                      {/* Date / time chips */}
                      <div className="mt-4 space-y-2 text-sm">
                        <div className="flex items-start gap-2 bg-gray-50 rounded-lg p-2.5 border border-gray-100">
                          <FiCalendar className="w-4 h-4 text-green-600 mt-0.5 flex-shrink-0" />
                          <div className="min-w-0">
                            <p className="text-[10px] uppercase font-bold text-gray-400 tracking-wider">Starts</p>
                            <p className="text-gray-700 font-medium text-xs truncate">
                              {start.toLocaleDateString()} · {start.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-start gap-2 bg-gray-50 rounded-lg p-2.5 border border-gray-100">
                          <FiClock className="w-4 h-4 text-red-500 mt-0.5 flex-shrink-0" />
                          <div className="min-w-0">
                            <p className="text-[10px] uppercase font-bold text-gray-400 tracking-wider">Ends</p>
                            <p className="text-gray-700 font-medium text-xs truncate">
                              {end.toLocaleDateString()} · {end.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </p>
                          </div>
                        </div>
                      </div>

                      {/* Countdown */}
                      {timeLeft && exam.isActive && !isExamExpired(exam) && (
                        <div className={`mt-3 flex items-center gap-1.5 ${timeLeft.color} text-sm font-semibold`}>
                          <FiClock className="w-4 h-4" />
                          <span>{timeLeft.text}</span>
                        </div>
                      )}

                      {/* Actions */}
                      {isAdmin && (
                        <div className="flex items-center justify-between gap-2 mt-4 pt-3 border-t border-gray-100">
                          <button
                            onClick={() => toggleExamStatus(exam._id, exam.isActive)}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                              exam.isActive
                                ? 'bg-yellow-50 text-yellow-700 hover:bg-yellow-100'
                                : 'bg-green-50 text-green-700 hover:bg-green-100'
                            }`}
                          >
                            <FiPower className="w-3.5 h-3.5" />
                            {exam.isActive ? 'Disable' : 'Enable'}
                          </button>
                          <div className="flex items-center gap-0.5">
                            <button
                              onClick={() => handleExamEdit(exam)}
                              className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-lg transition"
                              title="Edit Exam"
                            >
                              <FiEdit2 className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => handleExamDelete(exam._id)}
                              className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg transition"
                              title="Delete Exam"
                            >
                              <FiTrash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ============ SCHOLARSHIPS & BIG EVENTS TAB ============ */}
      {activeTab === 'opportunities' && (
        <div>
          <div className="mb-4 bg-blue-50 border-l-4 border-blue-400 rounded-xl p-3">
            <div className="flex items-start gap-2">
              <FiAward className="w-5 h-5 text-blue-500 flex-shrink-0 mt-0.5" />
              <div className="text-sm text-blue-700">
                <p>
                  These are <strong>globally managed</strong> scholarships and big events uploaded by the Super Admin.
                  They are visible to all schools and cannot be edited here.
                </p>
              </div>
            </div>
          </div>
          <ScholarshipsAndEventsWidget title="Scholarships & Big Events (Kenya & Beyond)" />
        </div>
      )}

      {/* ============ SMS TAB ============ */}
      {activeTab === 'sms' && (
        <div>
          {!canSendSms ? (
            <div className="bg-yellow-50 border-l-4 border-yellow-400 rounded-xl p-4">
              <div className="flex items-start gap-2">
                <FiAlertCircle className="w-5 h-5 text-yellow-500 flex-shrink-0 mt-0.5" />
                <p className="text-sm text-yellow-800">
                  Only administrators and bursars can send SMS.
                </p>
              </div>
            </div>
          ) : (
            <SmsComposer />
          )}
        </div>
      )}

      {/* ============ EVENT MODAL ============ */}
      <PublishEventModal
        isOpen={isEventModalOpen}
        onClose={closeEventModal}
        onSave={handleSaveEvent}
        userRole={userRole}
        userName={userName}
        initialData={editingEvent}
      />

      {/* ============ EXAM MODAL ============ */}
      {isExamModalOpen && isAdmin && (() => {
        const inLevel = examForm.level ? classesInLevel(examForm.level) : [];
        const offeredSubjects = subjectsForClasses(examForm.classes);
        const legacyAllClasses = !!editingExam && !(editingExam.classes?.length) && examForm.classes.length === 0;
        const allChosen = inLevel.length > 0 && inLevel.every((c) => examForm.classes.includes(c));
        const field = 'w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500';
        return (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-2xl w-full max-w-2xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden" role="dialog" aria-label={editingExam ? 'Edit exam' : 'Schedule new exam'}>
              <div className="px-6 pt-6 pb-4 border-b bg-gradient-to-r from-gray-50 to-white">
                <h2 className="text-xl font-bold text-gray-800 flex items-center gap-2">
                  <FiBookOpen className="text-blue-600" />
                  {editingExam ? 'Edit Exam' : 'Schedule New Exam'}
                </h2>
                <p className="text-sm text-gray-500 mt-0.5">
                  {editingExam ? 'Update the exam details, classes and window.' : 'Choose who sits the exam, how marks are entered and when teachers can upload results.'}
                </p>
              </div>

              <div className="p-6 overflow-y-auto flex-1 space-y-6">
                {/* 1. Details */}
                <FormStep n={1} title="Exam details">
                  <div>
                    <label className="block text-gray-700 font-medium text-sm mb-1" htmlFor="exam-title">Exam Title *</label>
                    <input
                      id="exam-title" type="text" value={examForm.title}
                      onChange={(e) => setExamForm({ ...examForm, title: e.target.value })}
                      className={field} placeholder="e.g., End Term 1 Examination"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-gray-700 font-medium text-sm mb-1" htmlFor="exam-type">Exam Type</label>
                      <select id="exam-type" value={examForm.type} onChange={(e) => setExamForm({ ...examForm, type: e.target.value })} className={field}>
                        <option value="End of Term">End of Term</option>
                        <option value="Opener">Opener</option>
                        <option value="Mid Term">Mid Term</option>
                        <option value="Random">Random</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-gray-700 font-medium text-sm mb-1" htmlFor="exam-term">Term</label>
                      <select id="exam-term" value={examForm.term} onChange={(e) => setExamForm({ ...examForm, term: e.target.value })} className={field}>
                        <option value="Term 1">Term 1</option>
                        <option value="Term 2">Term 2</option>
                        <option value="Term 3">Term 3</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-gray-700 font-medium text-sm mb-1" htmlFor="exam-year">Academic Year</label>
                      <input
                        id="exam-year" type="number" value={examForm.year}
                        onChange={(e) => setExamForm({ ...examForm, year: parseInt(e.target.value) || '' })}
                        className={field}
                      />
                    </div>
                  </div>
                </FormStep>

                {/* 2. Who sits it */}
                <FormStep n={2} title="Classes and subjects">
                  {settingsQuery.isError && !settings ? (
                    <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-sm text-red-700 flex items-center justify-between gap-2">
                      Couldn't load the school's classes.
                      <button type="button" onClick={() => settingsQuery.refetch()} className="font-semibold underline">Try again</button>
                    </div>
                  ) : !settings ? (
                    <p className="text-sm text-gray-400">Loading classes…</p>
                  ) : (
                    <>
                      {legacyAllClasses && (
                        <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 text-xs text-blue-800">
                          This older exam applies to <strong>all classes</strong>. Pick classes below to limit it, or leave it as it is.
                        </div>
                      )}
                      <div>
                        <label className="block text-gray-700 font-medium text-sm mb-1" htmlFor="exam-level">Education Level</label>
                        <select id="exam-level" value={examForm.level} onChange={(e) => setExamLevel(e.target.value)} className={field}>
                          <option value="">Choose a level…</option>
                          {levelOptions.map((l) => <option key={l.key} value={l.key}>{l.label}</option>)}
                          {activeClassNames.length > 0 && <option value="all">All levels (whole school)</option>}
                        </select>
                      </div>

                      {examForm.level && (
                        <div>
                          <div className="flex items-center justify-between mb-1.5">
                            <span className="text-gray-700 font-medium text-sm">Class / Grade *</span>
                            {inLevel.length > 1 && (
                              <button type="button" onClick={() => setAllExamClasses(!allChosen)} className="text-xs font-semibold text-blue-600 hover:underline">
                                {allChosen ? 'Clear' : 'Select all'}
                              </button>
                            )}
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {inLevel.map((c) => {
                              const on = examForm.classes.includes(c);
                              return (
                                <button
                                  key={c} type="button" aria-pressed={on} onClick={() => toggleExamClass(c)}
                                  className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium transition ${on ? 'border-green-600 bg-green-600 text-white' : 'border-gray-300 bg-white text-gray-700 hover:border-green-500'}`}
                                >
                                  {on ? <FiCheck className="w-3 h-3" /> : <FiPlus className="w-3 h-3" />} {c}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {examForm.classes.length > 0 && (
                        <div>
                          <span className="block text-gray-700 font-medium text-sm mb-1.5">Subjects to be examined</span>
                          <div className="flex flex-wrap gap-2 mb-2" role="radiogroup" aria-label="Subjects to be examined">
                            {[['all', `All configured subjects (${offeredSubjects.length})`], ['selected', 'Choose subjects']].map(([v, label]) => (
                              <button
                                key={v} type="button" role="radio" aria-checked={examForm.subjectsMode === v}
                                onClick={() => setExamForm({ ...examForm, subjectsMode: v })}
                                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${examForm.subjectsMode === v ? 'border-green-600 bg-green-50 text-green-800' : 'border-gray-300 text-gray-600 hover:bg-gray-50'}`}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                          {examForm.subjectsMode === 'selected' && (
                            <div className="flex flex-wrap gap-1.5 rounded-lg border border-gray-200 p-2">
                              {offeredSubjects.length === 0 && <span className="text-xs text-gray-400">No subjects are set up for these classes yet.</span>}
                              {offeredSubjects.map((name) => {
                                const on = examForm.subjects.includes(name);
                                return (
                                  <button
                                    key={name} type="button" aria-pressed={on} onClick={() => toggleExamSubject(name)}
                                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs transition ${on ? 'border-blue-600 bg-blue-600 text-white' : 'border-gray-300 bg-white text-gray-700 hover:border-blue-500'}`}
                                  >
                                    {on && <FiCheck className="w-3 h-3" />} {name}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}
                    </>
                  )}
                </FormStep>

                {/* 3. Assessment mode — one setting for the whole exam */}
                <FormStep
                  n={3} title="Assessment mode"
                  hint="Chosen once for the whole exam. It decides how teachers enter marks for every subject."
                >
                  <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Assessment mode">
                    {Object.entries(ASSESSMENT_MODES).map(([key, m]) => (
                      <ModeOption
                        key={key} selected={examForm.assessmentMode === key}
                        onSelect={() => setExamForm({ ...examForm, assessmentMode: key })}
                        title={m.label} text={m.text}
                      />
                    ))}
                  </div>
                  {settings && (
                    <MarksPreview
                      settings={settings}
                      classes={examForm.classes}
                      chosenSubjects={examForm.subjectsMode === 'selected' ? examForm.subjects : null}
                      mode={examForm.assessmentMode}
                    />
                  )}
                  {examForm.assessmentMode === 'papers' && (
                    <p className="text-[11px] text-gray-500">
                      Paper names and contributions come from School Settings → Subjects &amp; papers when you save. Changing them later won't affect this exam.
                    </p>
                  )}
                </FormStep>

                {/* 4. Window */}
                <FormStep n={4} title="Exam window" hint="Teachers can upload results between these times.">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-gray-700 font-medium text-sm mb-1" htmlFor="exam-start-date">Start Date *</label>
                      <input id="exam-start-date" type="date" value={examForm.startDate} onChange={(e) => setExamForm({ ...examForm, startDate: e.target.value })} className={field} />
                    </div>
                    <div>
                      <label className="block text-gray-700 font-medium text-sm mb-1" htmlFor="exam-start-time">Start Time *</label>
                      <input id="exam-start-time" type="time" value={examForm.startTime} onChange={(e) => setExamForm({ ...examForm, startTime: e.target.value })} className={field} />
                    </div>
                    <div>
                      <label className="block text-gray-700 font-medium text-sm mb-1" htmlFor="exam-end-date">End Date *</label>
                      <input id="exam-end-date" type="date" value={examForm.endDate} onChange={(e) => setExamForm({ ...examForm, endDate: e.target.value })} className={field} />
                    </div>
                    <div>
                      <label className="block text-gray-700 font-medium text-sm mb-1" htmlFor="exam-end-time">End Time *</label>
                      <input id="exam-end-time" type="time" value={examForm.endTime} onChange={(e) => setExamForm({ ...examForm, endTime: e.target.value })} className={field} />
                    </div>
                  </div>
                  <div className="bg-yellow-50 rounded-lg p-3 border border-yellow-200">
                    <div className="flex items-start gap-2">
                      <FiAlertCircle className="w-5 h-5 text-yellow-600 mt-0.5 flex-shrink-0" />
                      <p className="text-sm text-yellow-800">
                        Teachers can only upload results during the exam period. After the end time, results become read-only.
                      </p>
                    </div>
                  </div>
                </FormStep>
              </div>

              <div className="px-6 py-4 border-t bg-gray-50 flex gap-3">
                <button
                  onClick={closeExamModal}
                  className="flex-1 bg-white border border-gray-300 hover:bg-gray-100 text-gray-700 px-4 py-2 rounded-lg font-medium transition"
                >
                  Cancel
                </button>
                <button
                  onClick={handleExamSubmit}
                  disabled={savingExam}
                  className="flex-1 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg font-medium disabled:opacity-50 transition"
                >
                  {savingExam ? 'Saving…' : editingExam ? 'Update Exam' : 'Save Exam'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </Layout>
  );
};

export default EventsExams;