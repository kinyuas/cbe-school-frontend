// src/components/admin/AdminDashboard.jsx
import React, { useState, useEffect, useMemo } from 'react';
import Layout from '../common/Layout';
import api from '../../services/api';
import AddPupilModal from '../modals/AddPupilModal';
import AddTeacherModal from '../modals/AddTeacherModal';
import toast from 'react-hot-toast';
import { 
  FiUsers, FiUserCheck, FiCalendar, FiBookOpen, FiFileText, 
  FiBarChart2, FiAward, FiTrendingUp, FiTarget, FiPlus, 
  FiEdit3, FiPrinter, FiClock, FiMapPin, FiRefreshCw, 
  FiUser, FiMail, FiPhone, FiBriefcase, FiExternalLink, FiGlobe, FiWifiOff, FiAlertCircle
} from 'react-icons/fi';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../context/AuthContext';
// Shared hook: only its network info (slow 2G check) is used here; the
// local useDeviceDetection below still drives the layout.
import { useDeviceDetection as useNetworkInfo } from '../../hooks/useDeviceDetection';

// ===== AI Device Detection Hook =====
const useDeviceDetection = () => {
  const [deviceInfo, setDeviceInfo] = useState({
    type: 'desktop',
    isMobile: false,
    isTablet: false,
    isDesktop: true,
    viewportWidth: 0,
    viewportHeight: 0,
    pixelRatio: 1,
    isTouchDevice: false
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
      
      setDeviceInfo({
        type,
        isMobile,
        isTablet,
        isDesktop,
        viewportWidth: width,
        viewportHeight: height,
        pixelRatio,
        isTouchDevice
      });
    };

    detectDevice();
    window.addEventListener('resize', detectDevice);
    
    return () => window.removeEventListener('resize', detectDevice);
  }, []);

  return deviceInfo;
};

// ===== AI Responsive Helper =====
const useResponsiveClasses = (deviceInfo) => {
  return {
    cardPadding: deviceInfo.isMobile ? 'p-3' : 'p-4',
    headingSize: deviceInfo.isMobile ? 'text-base' : 'text-xl',
    textSize: deviceInfo.isMobile ? 'text-xs' : 'text-sm',
    buttonSize: deviceInfo.isMobile ? 'px-2 py-1.5 text-xs' : 'px-4 py-3 text-sm',
    gridGap: deviceInfo.isMobile ? 'gap-2' : 'gap-3',
    statsGrid: deviceInfo.isMobile ? 'grid-cols-2' : 'grid-cols-2 md:grid-cols-4 lg:grid-cols-7' 
  };
};

/* ============================================================
   Cache settings (same React Query approach as the teacher and bursar pages)
   ============================================================ */
const STALE_TIME = 60_000;               // data counts as fresh for 1 minute
const CACHE_TIME = 24 * 60 * 60 * 1000;  // keep the last good copy in memory for 24 hours
const EMPTY_LIST = [];

// Admin cache entries are keyed by the signed-in user, so one account never
// sees another account's saved data on a shared computer.
const adminKey = (scope, ...parts) => ['admin', scope, ...parts];
const useCacheScope = () => {
  const { user } = useAuth();
  return String(user?._id || user?.id || user?.email || 'guest');
};

// On very slow (2G) connections: load once, then refetch only on Refresh
// or after a change, instead of on every visit / window focus.
const cacheOptions = (slowNet) => ({
  staleTime: slowNet ? Infinity : STALE_TIME,
  gcTime: CACHE_TIME,
  refetchOnWindowFocus: !slowNet,
});

const isOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false;

// No connection or a server error: worth keeping the saved copy for.
// ("No access" / "not found" are real answers; the old code showed them as empty.)
const isTransient = (e) => !e?.response || e.response.status >= 500;

const fmtSavedAt = (ts) =>
  ts ? new Date(ts).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '';

/* ---------- Small status UI ---------- */
const SavedDataNotice = ({ offline, savedAt, sections }) => (
  <div className="bg-amber-50 border border-amber-200 text-amber-800 rounded-lg px-4 py-2 text-sm flex items-center gap-2 mb-4">
    <FiWifiOff className="w-4 h-4 flex-shrink-0" />
    <span>
      {sections && sections.length > 0
        ? `Couldn't refresh ${sections.join(', ')} — showing the last saved figures.`
        : `${offline ? "You're offline." : "Couldn't reach the server."} Showing saved data${savedAt ? ` from ${fmtSavedAt(savedAt)}` : ''}. The latest changes may not be included.`}
    </span>
  </div>
);

const LoadProblem = ({ offline, what, onRetry }) => (
  <div className="text-center py-16">
    {offline
      ? <FiWifiOff className="w-14 h-14 mx-auto text-amber-500 mb-3" />
      : <FiAlertCircle className="w-14 h-14 mx-auto text-red-500 mb-3" />}
    <h3 className="font-bold text-gray-800 mb-1">{offline ? "You're offline" : `Could not load ${what}`}</h3>
    <p className="text-sm text-gray-500 mb-4">
      {offline
        ? `There is no saved copy of the ${what} yet. Connect to the internet, then try again.`
        : 'Check your internet connection, then try again.'}
    </p>
    <button onClick={onRetry} className="bg-green-600 hover:bg-green-700 text-white px-4 py-2 rounded-lg text-sm font-semibold">
      Try again
    </button>
  </div>
);

/* ============================================================
   ✅ Compute Skills Coverage from real skills data
   ============================================================ */
const computeSkillsCoverage = async (pupils, classes, year) => {
  if (!pupils || pupils.length === 0) return 0;

  const activeClasses = (classes || []).filter(c => c.isActive !== false);
  if (activeClasses.length === 0) return 0;

  const pupilIdsWithSkills = new Set();
  let unreachable = 0; // class requests that got no answer

  await Promise.all(
    activeClasses.map(async (cls) => {
      try {
        const res = await api.get('/reports/skills-summary', {
          params: { class: cls.name, year }
        });
        const rows = res.data?.data || [];
        rows.forEach(row => {
          const hasSkills = Array.isArray(row.skills) && row.skills.length > 0;
          if (hasSkills && row.pupilId) {
            pupilIdsWithSkills.add(String(row.pupilId));
          }
        });
      } catch (e) {
        // ignore individual class failures
        if (isTransient(e)) unreachable++;
      }
    })
  );

  // No class could be reached at all: report it, so the last known
  // coverage is kept instead of dropping to 0%.
  if (unreachable === activeClasses.length) throw new Error('Skills summary unreachable');

  return Math.round((pupilIdsWithSkills.size / pupils.length) * 100);
};

/* ============================================================
   Fetcher — same requests as the old loadDashboardData().
   A section that can't be reached keeps its last saved figures
   (it used to drop to 0); if nothing at all can be reached it
   throws, so React Query keeps the whole saved dashboard.
   ============================================================ */
const DASHBOARD_SOURCES = [
  { field: 'pupils', url: '/pupils?limit=5000', label: 'students' },
  { field: 'teachers', url: '/teachers', label: 'teachers' },
  { field: 'events', url: '/events', label: 'events' },
  { field: 'exams', url: '/exams', label: 'exams' },
  { field: 'alumni', url: '/alumni', label: 'graduates' },
  { field: 'transferred', url: '/transferred', label: 'transfers' },
  { field: 'globals', url: '/public/scholarships-events', label: 'scholarships' },
];

const fetchAdminDashboard = async (prev) => {
  const failed = [];

  // 1. Fetch school settings
  let school = null;
  try {
    const res = await api.get('/school/settings');
    if (res.data?.success && res.data?.data) school = res.data.data;
  } catch (e) {
    if (isTransient(e)) {
      failed.push('school settings');
      school = prev?.school ?? null;
    }
  }

  const currentYear = school?.currentYear || new Date().getFullYear();
  const schoolClasses = school?.classes || [];

  // 2. Fetch all data in parallel
  const lists = {};
  await Promise.all(DASHBOARD_SOURCES.map(async ({ field, url, label }) => {
    try {
      const res = await api.get(url);
      lists[field] = res.data?.data || [];
    } catch (e) {
      if (isTransient(e)) {
        failed.push(label);
        lists[field] = prev?.[field] ?? [];
      } else {
        lists[field] = [];
      }
    }
  }));

  if (failed.length === DASHBOARD_SOURCES.length + 1) {
    throw new Error('Could not reach the server');
  }

  // 3. Compute skills coverage
  let skillsCoverage = 0;
  try {
    skillsCoverage = await computeSkillsCoverage(lists.pupils, schoolClasses, currentYear);
  } catch (e) {
    console.error('Skills coverage compute failed:', e);
    skillsCoverage = prev?.skillsCoverage ?? 0;
    failed.push('skills coverage');
  }

  return { school, ...lists, skillsCoverage, failed };
};

/* ============================================================
   Pure derivation — same rules as the old loadDashboardData()
   ============================================================ */
const computeAdminDashboard = (bundle) => {
  const {
    school = null, pupils = [], teachers = [], events = [], exams = [],
    alumni = [], transferred = [], globals = [], skillsCoverage = 0,
  } = bundle || {};

  const now = new Date();

  // Limit to 2 items max
  const activeExams = exams
    .filter(exam => !exam.endDateTime || new Date(exam.endDateTime) >= now)
    .sort((a, b) => new Date(a.startDateTime) - new Date(b.startDateTime))
    .slice(0, 2);

  const allEvents = [...events]
    .sort((a, b) => {
      const dateA = a.date ? new Date(a.date) : new Date(0);
      const dateB = b.date ? new Date(b.date) : new Date(0);
      return dateB - dateA;
    })
    .slice(0, 2);

  const recentGlobals = [...globals]
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    .slice(0, 2);

  return {
    schoolName: school?.schoolName || school?.name || 'School',
    schoolMotto: school?.motto || 'Excellence in Education',
    recentStudents: pupils.slice(0, 5),
    recentTeachers: teachers.slice(0, 5),
    upcomingExams: activeExams,
    upcomingEvents: allEvents,
    globalItems: recentGlobals,
    stats: {
      learners:        pupils.length,
      teachers:        teachers.length,
      events:          events.length,
      exams:           exams.length,
      alumni:          alumni.length,
      transferred:     transferred.length,
      skillsCoverage,
    },
  };
};

const AdminDashboard = () => {
  const deviceInfo = useDeviceDetection();
  const responsive = useResponsiveClasses(deviceInfo);
  const queryClient = useQueryClient();
  const scope = useCacheScope();

  /* ---------- Slow-network gate ---------- */
  const { isLowEnd, networkType } = useNetworkInfo();
  const slowNet = isLowEnd && ['slow-2g', '2g'].includes(networkType);

  const [showAddStudentModal, setShowAddStudentModal] = useState(false);
  const [showAddTeacherModal, setShowAddTeacherModal] = useState(false);

  /* ---------- Dashboard data (cached — replaces loadDashboardData) ---------- */
  const dashboardKey = adminKey(scope, 'dashboard');
  const {
    data: bundle,
    isLoading,
    isFetching,
    isError,
    isPaused,
    dataUpdatedAt,
    refetch,
  } = useQuery({
    queryKey: dashboardKey,
    // The last good copy is passed in so a section that fails keeps its figures
    queryFn: () => fetchAdminDashboard(queryClient.getQueryData(dashboardKey)),
    ...cacheOptions(slowNet),
    placeholderData: (prev) => prev,
  });

  const {
    schoolName, schoolMotto, stats,
    recentStudents, recentTeachers, upcomingExams, upcomingEvents, globalItems,
  } = useMemo(() => computeAdminDashboard(bundle), [bundle]);

  const loading = isLoading;
  const refreshing = isFetching;
  const offline = isPaused || isOffline();
  const staleSections = bundle?.failed || EMPTY_LIST;
  const showSavedNotice = !!bundle && (isError || isPaused || staleSections.length > 0);

  const handleRefresh = async () => {
    if (isOffline()) return toast.error("You're offline — showing saved data");
    const result = await refetch();
    if (result.isError || result.data?.failed?.length) {
      toast.error('Some figures could not be refreshed — showing saved data');
    } else {
      toast.success('Dashboard refreshed');
    }
  };

  // After a change: mark the dashboard (and the shared student list used by
  // the Students and Modify Results pages) as out of date so they refetch.
  const refreshAfterChange = (...parts) =>
    parts.forEach((p) => queryClient.invalidateQueries({ queryKey: adminKey(scope, p) }));

  const handleAddStudent = async (studentData) => {
    if (isOffline()) return toast.error("You're offline — student NOT added. Reconnect and try again.");
    try {
      const response = await api.post('/pupils', studentData);
      if (response.data.success) {
        toast.success('Student added successfully');
        setShowAddStudentModal(false);
        refreshAfterChange('dashboard', 'pupils');
      } else {
        toast.error(response.data.message || 'Failed to add student');
      }
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to add student');
    }
  };

  const handleAddTeacher = async (teacherData) => {
    if (isOffline()) return toast.error("You're offline — teacher NOT added. Reconnect and try again.");
    try {
      const response = await api.post('/teachers', teacherData);
      if (response.data.success) {
        toast.success(`Teacher added successfully. Login password: ${teacherData.tscNumber.slice(-6)}`);
        setShowAddTeacherModal(false);
        refreshAfterChange('dashboard');
      } else {
        toast.error(response.data.message || 'Failed to add teacher');
      }
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to add teacher');
    }
  };

  const formatDate = (dateString) => {
    if (!dateString) return 'Date TBA';
    return new Date(dateString).toLocaleDateString('en-KE', { 
      day: 'numeric', month: 'short', year: 'numeric' 
    });
  };

  const formatTime = (timeString) => {
    if (!timeString) return '';
    return new Date(`2000-01-01T${timeString}`).toLocaleTimeString('en-KE', { 
      hour: '2-digit', minute: '2-digit' 
    });
  };

  if (loading) {
    return (
      <Layout title="Control Panel" subtitle="CBE - Competency Based Education">
        <div className="flex justify-center items-center h-64">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-green-600"></div>
        </div>
      </Layout>
    );
  }

  // Error screen only when nothing is cached. With a saved copy we render it.
  if (!bundle) {
    return (
      <Layout title="Control Panel" subtitle="CBE - Competency Based Education">
        <LoadProblem offline={offline} what="dashboard" onRetry={() => refetch()} />
      </Layout>
    );
  }

  const statCards = [
    { title: 'Students', value: stats.learners, icon: FiUsers, color: 'text-blue-500', link: '/admin/pupils' },
    { title: 'Teachers', value: stats.teachers, icon: FiUserCheck, color: 'text-green-500', link: '/admin/teachers' },
    { title: 'Skills Coverage', value: `${stats.skillsCoverage}%`, icon: FiTarget, color: 'text-orange-500', link: '/admin/skills' },
    { title: 'Exams', value: stats.exams, icon: FiFileText, color: 'text-indigo-500', link: '/admin/exams' },
    { title: 'Graduates', value: stats.alumni, icon: FiAward, color: 'text-purple-500', link: '/admin/alumni' },
    { title: 'Transferred', value: stats.transferred, icon: FiTrendingUp, color: 'text-yellow-500', link: '/admin/transferred-learners' },
    { title: 'Events', value: stats.events, icon: FiCalendar, color: 'text-pink-500', link: '/admin/events' },
  ];

  return (
    <Layout title={`${schoolName} - Control Panel`} subtitle={`CBE - Competency Based Education | ${schoolMotto}`}>
      
      <div className="flex items-center justify-end mb-4">
        <button
          onClick={handleRefresh}
          disabled={refreshing}
          className={`bg-blue-600 hover:bg-blue-700 text-white rounded-lg flex items-center gap-2 transition-colors disabled:opacity-50 ${
            deviceInfo.isMobile ? 'px-3 py-2 text-xs' : 'px-4 py-2 text-sm'
          }`}
        >
          <FiRefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
          {refreshing ? 'Refreshing...' : 'Refresh Dashboard'}
        </button>
      </div>

      {/* Offline / server unreachable / a section failed: we are showing saved figures */}
      {showSavedNotice && (
        <SavedDataNotice
          offline={offline}
          savedAt={dataUpdatedAt}
          sections={isError || isPaused ? null : staleSections}
        />
      )}

      <div className={`bg-gradient-to-r from-green-600 to-blue-600 text-white rounded-xl ${deviceInfo.isMobile ? 'p-3' : 'p-4'} mb-6`}>
        <div className={`flex ${deviceInfo.isMobile ? 'flex-col gap-2' : 'items-center justify-between'}`}>
          <div>
            <h2 className={`${deviceInfo.isMobile ? 'text-base' : 'text-xl'} font-bold`}>
              Competency Based Education (CBE) Dashboard
            </h2>
            <p className={`${deviceInfo.isMobile ? 'text-[10px]' : 'text-sm'} opacity-90`}>
              Track student progress, manage teachers, and view competencies all in one place
            </p>
          </div>
          <div className={`flex items-center gap-2 ${deviceInfo.isMobile ? 'mt-1' : ''}`}>
            <FiTarget className={`${deviceInfo.isMobile ? 'w-6 h-6' : 'w-10 h-10'} opacity-80`} />
            <span className={`${deviceInfo.isMobile ? 'text-xs' : 'text-sm'} font-semibold bg-white/20 px-3 py-1 rounded-full`}>
              {schoolName}
            </span>
          </div>
        </div>
      </div>

      <div className={`bg-white rounded-xl shadow-md ${responsive.cardPadding} mb-6`}>
        <h2 className={`${responsive.headingSize} font-bold text-gray-800 mb-4`}>Quick Actions</h2>
        <div className={`grid ${deviceInfo.isMobile ? 'grid-cols-2 gap-2' : 'grid-cols-3 md:grid-cols-6 gap-3'}`}>
          <button onClick={() => setShowAddStudentModal(true)} className={`bg-blue-600 text-white rounded-lg text-center hover:bg-blue-700 transition-colors flex items-center justify-center gap-2 ${deviceInfo.isMobile ? 'px-2 py-2 text-xs' : 'px-4 py-3 text-sm'}`}>
            <FiPlus className="w-4 h-4" /> Add Student
          </button>
          <button onClick={() => setShowAddTeacherModal(true)} className={`bg-green-600 text-white rounded-lg text-center hover:bg-green-700 transition-colors flex items-center justify-center gap-2 ${deviceInfo.isMobile ? 'px-2 py-2 text-xs' : 'px-4 py-3 text-sm'}`}>
            <FiPlus className="w-4 h-4" /> Add Teacher
          </button>
          <Link to="/admin/exams" className={`bg-indigo-600 text-white rounded-lg text-center hover:bg-indigo-700 transition-colors flex items-center justify-center gap-2 ${deviceInfo.isMobile ? 'px-2 py-2 text-xs' : 'px-4 py-3 text-sm'}`}>
            <FiFileText className="w-4 h-4" /> Schedule Exam
          </Link>
          <Link to="/admin/modify-results" className={`bg-orange-600 text-white rounded-lg text-center hover:bg-orange-700 transition-colors flex items-center justify-center gap-2 ${deviceInfo.isMobile ? 'px-2 py-2 text-xs' : 'px-4 py-3 text-sm'}`}>
            <FiEdit3 className="w-4 h-4" /> Results
          </Link>
          <Link to="/admin/reports" className={`bg-teal-600 text-white rounded-lg text-center hover:bg-teal-700 transition-colors flex items-center justify-center gap-2 ${deviceInfo.isMobile ? 'px-2 py-2 text-xs' : 'px-4 py-3 text-sm'}`}>
            <FiBarChart2 className="w-4 h-4" /> Reports
          </Link>
          <Link to="/admin/pupils" className={`bg-purple-600 text-white rounded-lg text-center hover:bg-purple-700 transition-colors flex items-center justify-center gap-2 ${deviceInfo.isMobile ? 'px-2 py-2 text-xs' : 'px-4 py-3 text-sm'}`}>
            <FiUsers className="w-4 h-4" /> Students
          </Link>
        </div>
      </div>
      
      <div className={`grid ${responsive.statsGrid} ${responsive.gridGap} mb-6`}>
        {statCards.map((stat, index) => (
          <Link key={index} to={stat.link} className={`bg-white rounded-xl shadow-md hover:shadow-lg transition-all ${deviceInfo.isMobile ? 'p-2' : 'p-3'}`}>
            <div className={`flex ${deviceInfo.isMobile ? 'items-center gap-2' : 'items-center justify-between'}`}>
              <div>
                <p className={`text-gray-500 ${deviceInfo.isMobile ? 'text-[8px]' : 'text-xs'}`}>{stat.title}</p>
                <p className={`${deviceInfo.isMobile ? 'text-base' : 'text-xl'} font-bold`}>{stat.value}</p>
              </div>
              <stat.icon className={`${deviceInfo.isMobile ? 'w-4 h-4' : 'w-5 h-5'} ${stat.color}`} />
            </div>
          </Link>
        ))}
      </div>

      <div className={`grid ${deviceInfo.isMobile ? 'grid-cols-1' : 'lg:grid-cols-2'} gap-6`}>
        <div className={`bg-white rounded-xl shadow-md ${responsive.cardPadding}`}>
          <div className="flex items-center justify-between mb-4">
            <h2 className={`${responsive.headingSize} font-bold text-gray-800 flex items-center gap-2`}>
              <FiUsers className="text-blue-600" /> Recent Students
            </h2>
            <Link to="/admin/pupils" className={`${deviceInfo.isMobile ? 'text-xs' : 'text-sm'} text-blue-600 hover:text-blue-800`}>
              View All →
            </Link>
          </div>
          {recentStudents.length > 0 ? (
            <div className="space-y-3">
              {recentStudents.map((student, index) => (
                <div key={student._id || index} className="flex items-center gap-3 p-2 rounded-lg hover:bg-gray-50 transition-colors border-b border-gray-100 last:border-0">
                  <div className="w-8 h-8 rounded-full bg-blue-100 flex items-center justify-center flex-shrink-0">
                    <FiUser className="text-blue-600 text-sm" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className={`${deviceInfo.isMobile ? 'text-xs' : 'text-sm'} font-medium text-gray-800 truncate`}>
                      {student.name || student.fullName || 'Unknown Student'}
                    </p>
                    <div className={`flex ${deviceInfo.isMobile ? 'flex-col gap-0.5' : 'items-center gap-2'} text-[10px] text-gray-500`}>
                      <span>Class: {student.class || student.grade || 'N/A'}</span>
                      {student.admNo && <span>• Adm: {student.admNo}</span>}
                    </div>
                  </div>
                  <Link to={`/admin/pupils/${student._id}`} className="text-xs text-blue-600 hover:text-blue-800 flex-shrink-0">View</Link>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-6">
              <FiUsers className={`${deviceInfo.isMobile ? 'w-8 h-8' : 'w-10 h-10'} text-gray-300 mx-auto mb-2`} />
              <p className={`${deviceInfo.isMobile ? 'text-xs' : 'text-sm'} text-gray-500`}>No students registered yet</p>
              <button onClick={() => setShowAddStudentModal(true)} className={`${deviceInfo.isMobile ? 'text-xs' : 'text-sm'} text-blue-600 hover:text-blue-800 mt-2 inline-block`}>
                Add First Student →
              </button>
            </div>
          )}
        </div>

        <div className={`bg-white rounded-xl shadow-md ${responsive.cardPadding}`}>
          <div className="flex items-center justify-between mb-4">
            <h2 className={`${responsive.headingSize} font-bold text-gray-800 flex items-center gap-2`}>
              <FiUserCheck className="text-green-600" /> Recent Teachers
            </h2>
            <Link to="/admin/teachers" className={`${deviceInfo.isMobile ? 'text-xs' : 'text-sm'} text-green-600 hover:text-green-800`}>
              View All →
            </Link>
          </div>
          {recentTeachers.length > 0 ? (
            <div className="space-y-3">
              {recentTeachers.map((teacher, index) => (
                <div key={teacher._id || index} className="flex items-center gap-3 p-2 rounded-lg hover:bg-gray-50 transition-colors border-b border-gray-100 last:border-0">
                  <div className="w-8 h-8 rounded-full bg-green-100 flex items-center justify-center flex-shrink-0">
                    <FiUserCheck className="text-green-600 text-sm" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className={`${deviceInfo.isMobile ? 'text-xs' : 'text-sm'} font-medium text-gray-800 truncate`}>
                      {teacher.name || teacher.fullName || 'Unknown Teacher'}
                    </p>
                    <div className={`flex ${deviceInfo.isMobile ? 'flex-col gap-0.5' : 'items-center gap-2'} text-[10px] text-gray-500`}>
                      <span>TSC: {teacher.tscNumber || 'N/A'}</span>
                      {teacher.phone && <span>• {teacher.phone}</span>}
                    </div>
                  </div>
                  <Link to={`/admin/teachers/${teacher._id}`} className="text-xs text-green-600 hover:text-green-800 flex-shrink-0">View</Link>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-6">
              <FiUserCheck className={`${deviceInfo.isMobile ? 'w-8 h-8' : 'w-10 h-10'} text-gray-300 mx-auto mb-2`} />
              <p className={`${deviceInfo.isMobile ? 'text-xs' : 'text-sm'} text-gray-500`}>No teachers registered yet</p>
              <button onClick={() => setShowAddTeacherModal(true)} className={`${deviceInfo.isMobile ? 'text-xs' : 'text-sm'} text-green-600 hover:text-green-800 mt-2 inline-block`}>
                Add First Teacher →
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Row: Exams, Events, Scholarships */}
      <div className={`grid ${deviceInfo.isMobile ? 'grid-cols-1' : 'lg:grid-cols-3'} gap-6 mt-6`}>
        
        {/* UPCOMING EXAMS */}
        <div className={`bg-white rounded-xl shadow-md ${responsive.cardPadding}`}>
          <h2 className={`${responsive.headingSize} font-bold text-gray-800 mb-4 flex items-center gap-2`}>
            <FiFileText className="text-indigo-600" /> Upcoming Exams
          </h2>
          {upcomingExams.length > 0 ? (
            <div className="space-y-3">
              {upcomingExams.map((exam, index) => (
                <div key={exam._id || index} className="border-l-4 border-indigo-500 pl-3 py-2 hover:bg-gray-50 transition-colors">
                  <h3 className={`${deviceInfo.isMobile ? 'text-sm' : 'text-base'} font-semibold text-gray-800`}>{exam.title}</h3>
                  <p className={`${deviceInfo.isMobile ? 'text-[10px]' : 'text-xs'} text-gray-500`}>
                    {exam.type || 'Exam'} • {exam.term || 'Current Term'}
                  </p>
                  <div className={`flex ${deviceInfo.isMobile ? 'flex-col gap-1' : 'items-center gap-3'} mt-1 text-xs text-gray-500`}>
                    <span className="flex items-center gap-1"><FiCalendar className="w-3 h-3" />{formatDate(exam.startDate || exam.startDateTime)}</span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-6">
              <FiFileText className={`${deviceInfo.isMobile ? 'w-8 h-8' : 'w-10 h-10'} text-gray-300 mx-auto mb-2`} />
              <p className={`${deviceInfo.isMobile ? 'text-xs' : 'text-sm'} text-gray-500`}>No upcoming exams</p>
            </div>
          )}
          <Link to="/admin/exams" className={`block text-center ${deviceInfo.isMobile ? 'text-xs' : 'text-sm'} text-indigo-600 hover:text-indigo-800 mt-4`}>View All Exams →</Link>
        </div>

        {/* UPCOMING EVENTS */}
        <div className={`bg-white rounded-xl shadow-md ${responsive.cardPadding}`}>
          <h2 className={`${responsive.headingSize} font-bold text-gray-800 mb-4 flex items-center gap-2`}>
            <FiCalendar className="text-pink-600" /> Recent & Upcoming Events
          </h2>
          {upcomingEvents.length > 0 ? (
            <div className="space-y-3">
              {upcomingEvents.map((event, index) => {
                const isPast = event.date ? new Date(event.date) < new Date() : false;
                return (
                  <div key={event._id || index} className={`border-l-4 ${isPast ? 'border-gray-400' : 'border-pink-500'} pl-3 py-2 hover:bg-gray-50 transition-colors`}>
                    <div className={`flex ${deviceInfo.isMobile ? 'flex-col gap-1' : 'justify-between items-start'}`}>
                      <h3 className={`${deviceInfo.isMobile ? 'text-sm' : 'text-base'} font-semibold text-gray-800`}>{event.title}</h3>
                    </div>
                    <div className={`flex ${deviceInfo.isMobile ? 'flex-col gap-1' : 'items-center gap-3'} mt-1 text-xs text-gray-500`}>
                      <span className="flex items-center gap-1"><FiCalendar className="w-3 h-3" />{formatDate(event.date)}</span>
                      {event.venue && <span className="flex items-center gap-1"><FiMapPin className="w-3 h-3" />{event.venue}</span>}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="text-center py-6">
              <FiCalendar className={`${deviceInfo.isMobile ? 'w-8 h-8' : 'w-10 h-10'} text-gray-300 mx-auto mb-2`} />
              <p className={`${deviceInfo.isMobile ? 'text-xs' : 'text-sm'} text-gray-500`}>No events created yet</p>
            </div>
          )}
          <Link to="/admin/events" className={`block text-center ${deviceInfo.isMobile ? 'text-xs' : 'text-sm'} text-pink-600 hover:text-pink-800 mt-4`}>View All Events →</Link>
        </div>

        {/* SCHOLARSHIPS & NATIONAL EVENTS */}
        <div className={`bg-white rounded-xl shadow-md ${responsive.cardPadding}`}>
          <h2 className={`${responsive.headingSize} font-bold text-gray-800 mb-4 flex items-center gap-2`}>
            <FiAward className="text-yellow-500" /> Scholarships & National Events
          </h2>
          {globalItems.length > 0 ? (
            <div className="space-y-3">
              {globalItems.map((g, index) => (
                <div key={g._id || index} className="border-l-4 border-yellow-400 pl-3 py-2 hover:bg-gray-50 transition-colors">
                  <div className="flex items-start gap-1">
                    <h3 className="text-sm font-semibold text-gray-800 line-clamp-1 flex-1">
                      {g.title}
                    </h3>
                  </div>
                  <p className={`${deviceInfo.isMobile ? 'text-[10px]' : 'text-xs'} text-gray-500 flex items-center gap-1 mt-1`}>
                    {g.scope === 'kenya' 
                      ? <><FiMapPin className="w-3 h-3" /> Kenya</> 
                      : <><FiGlobe className="w-3 h-3" /> International</>}
                    {g.deadline && <> • Deadline {formatDate(g.deadline)}</>}
                    {g.eventDate && <> • {formatDate(g.eventDate)}</>}
                  </p>
                  {g.linkUrl && (
                    <a 
                      href={g.linkUrl} 
                      target="_blank" 
                      rel="noopener noreferrer"
                      className="text-[11px] text-indigo-600 font-semibold inline-flex items-center gap-1 hover:underline mt-1"
                    >
                      {g.linkLabel || 'Learn More'} <FiExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-6">
              <FiAward className={`${deviceInfo.isMobile ? 'w-8 h-8' : 'w-10 h-10'} text-gray-300 mx-auto mb-2`} />
              <p className={`${deviceInfo.isMobile ? 'text-xs' : 'text-sm'} text-gray-500`}>No opportunities published</p>
            </div>
          )}
          {/* 🆕 Updated Link to match the others */}
          <Link to="/admin/events?tab=opportunities" className={`block text-center ${deviceInfo.isMobile ? 'text-xs' : 'text-sm'} text-yellow-600 hover:text-yellow-800 mt-4`}>View All Scholarships →</Link>
        </div>

      </div>

      <AddPupilModal isOpen={showAddStudentModal} onClose={() => setShowAddStudentModal(false)} onSave={handleAddStudent} />
      <AddTeacherModal isOpen={showAddTeacherModal} onClose={() => setShowAddTeacherModal(false)} onSave={handleAddTeacher} />

      <style>{`
        @media (max-width: 768px) {
          .mobile-view .p-4 { padding: 12px !important; }
          .mobile-view .gap-6 { gap: 12px !important; }
          .mobile-view .text-xl { font-size: 1.125rem !important; }
          .mobile-view .text-lg { font-size: 1rem !important; }
        }
        @media (min-width: 769px) and (max-width: 1024px) {
          .tablet-view .grid-cols-4 { grid-template-columns: repeat(4, 1fr) !important; }
        }
        .responsive-wrapper { transition: all 0.3s ease; }
        .stat-card { transition: all 0.3s ease; }
        .stat-card:hover { transform: translateY(-2px); }
      `}</style>
    </Layout>
  );
};

export default AdminDashboard;