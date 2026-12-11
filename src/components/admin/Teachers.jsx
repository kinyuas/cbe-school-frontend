// src/components/admin/Teachers.jsx
import React, { useState, useEffect } from 'react';
import Layout from '../common/Layout';
import api from '../../services/api';
import AddTeacherModal, { TITLE_OPTIONS, DEPARTMENT_OPTIONS } from '../modals/AddTeacherModal';
import toast from 'react-hot-toast';
import {
  FiEdit2, FiTrash2, FiSave, FiX, FiSearch, FiEye, FiBarChart2,
  FiCalendar, FiBookOpen, FiUsers, FiAward, FiActivity, FiPower, FiLayers,
  FiAlertCircle, FiCheckCircle, FiChevronDown, FiChevronUp, FiStar, FiRefreshCw, FiWifiOff,
  FiMail, FiPhone, FiCreditCard, FiUserCheck, FiUserX, FiTrendingUp, FiTrendingDown,
  FiTarget, FiClock, FiHash, FiFilter, FiBriefcase, FiMapPin
} from 'react-icons/fi';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../context/AuthContext';
import { useDeviceDetection as useNetworkInfo } from '../../hooks/useDeviceDetection';

/* ============================================================
   Cache settings
   ============================================================ */
const STALE_TIME = 60_000;               
const CACHE_TIME = 24 * 60 * 60 * 1000;  
const EMPTY_LIST = [];
const NO_SKILLS = { totalEntries: 0, recentSkills: [] };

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

const fetchTeachers = async () => {
  const response = await api.get('/teachers');
  if (!response.data?.success) throw new Error(response.data?.message || 'Error fetching teachers');
  return response.data.data || [];
};

const fetchTeacherClasses = async () => {
  try {
    const res = await api.get('/teachers/classes/available');
    if (!res.data?.success) throw new Error(res.data?.message || 'Classes list unavailable');
    return res.data.data?.classes || [];
  } catch (err) {
    console.warn('Could not load classes list:', err.message);
    if (isTransient(err)) throw err;
    return [];
  }
};

const fetchResults = async () => {
  const res = await api.get('/results');
  if (!res.data?.success) throw new Error(res.data?.message || 'Failed to load results');
  return res.data.data || [];
};

const fetchExams = async () => {
  const res = await api.get('/exams');
  if (!res.data?.success) throw new Error(res.data?.message || 'Failed to load exams');
  return res.data.data || [];
};

const fetchPupils = async () => {
  const res = await api.get('/pupils');
  if (!res.data?.success) throw new Error(res.data?.message || 'Failed to load students');
  return res.data.data || [];
};

const fetchUserByEmail = async (email) => {
  try {
    const res = await api.get(`/users/by-email?email=${encodeURIComponent(email)}`);
    return res.data?.success ? res.data.data : null;
  } catch (err) {
    if (isTransient(err)) throw err;
    return null;
  }
};

const fetchTeacherSkills = async (teacherId) => {
  try {
    const res = await api.get(`/teachers/${teacherId}/skills-activity`);
    return res.data?.success ? res.data.data : NO_SKILLS;
  } catch (err) {
    if (isTransient(err)) throw err;
    return NO_SKILLS;
  }
};

const SavedDataNotice = ({ offline, savedAt }) => (
  <div className="bg-amber-50 border border-amber-200 text-amber-800 rounded-xl px-4 py-3 text-sm flex items-start gap-3 mb-6 shadow-sm">
    <FiWifiOff className="w-5 h-5 flex-shrink-0 mt-0.5" />
    <span>
      {`${offline ? "You're offline." : "Couldn't reach the server."} Showing saved data${savedAt ? ` from ${fmtSavedAt(savedAt)}` : ''}. The latest changes may not be included.`}
    </span>
  </div>
);

const LoadProblem = ({ offline, onRetry }) => (
  <div className="bg-white rounded-2xl shadow-md text-center py-20 px-6 max-w-lg mx-auto mt-10">
    {offline
      ? <FiWifiOff className="w-16 h-16 mx-auto text-amber-500 mb-4" />
      : <FiAlertCircle className="w-16 h-16 mx-auto text-red-500 mb-4" />}
    <h3 className="font-bold text-xl text-gray-800 mb-2">{offline ? "You're offline" : 'Could not load teachers'}</h3>
    <p className="text-sm text-gray-500 mb-6">
      {offline
        ? 'There is no saved copy of the teachers list yet. Connect to the internet, then try again.'
        : 'Check your internet connection, then try again.'}
    </p>
    <button onClick={onRetry} className="bg-green-600 hover:bg-green-700 text-white px-6 py-2.5 rounded-lg text-sm font-semibold shadow-sm transition">
      Try again
    </button>
  </div>
);

const StatCard = ({ icon: Icon, value, label, color = 'blue', sub }) => {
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
        {sub && <p className="text-xs text-gray-400 truncate">{sub}</p>}
      </div>
    </div>
  );
};

const Badge = ({ children, color = 'gray', icon: Icon }) => {
  const palette = {
    green: 'bg-green-100 text-green-700',
    red: 'bg-red-100 text-red-700',
    blue: 'bg-blue-100 text-blue-700',
    orange: 'bg-orange-100 text-orange-700',
    purple: 'bg-purple-100 text-purple-700',
    gray: 'bg-gray-100 text-gray-600',
  }[color];
  return (
    <span className={`inline-flex items-center gap-1 ${palette} text-xs px-2.5 py-0.5 rounded-full font-semibold whitespace-nowrap`}>
      {Icon && <Icon className="w-3 h-3" />}
      {children}
    </span>
  );
};

// Helper to get readable title
const getTitleLabel = (val) => {
  return TITLE_OPTIONS.find(t => t.value === val)?.label || 'Teacher';
};

const Teachers = () => {
  const queryClient = useQueryClient();
  const scope = useCacheScope();
  const { isLowEnd, networkType } = useNetworkInfo();
  const slowNet = isLowEnd && ['slow-2g', '2g'].includes(networkType);
  const teachersKey = adminKey(scope, 'teachers');
  const teachersQuery = useQuery({
    queryKey: teachersKey,
    queryFn: fetchTeachers,
    ...cacheOptions(slowNet),
    placeholderData: (prev) => prev,
  });
  const teachers = teachersQuery.data ?? EMPTY_LIST;
  const loading = teachersQuery.isLoading;

  const setTeachers = (list) => {
    queryClient.setQueryData(teachersKey, list);
    queryClient.invalidateQueries({ queryKey: adminKey(scope, 'dashboard') });
    queryClient.invalidateQueries({ queryKey: adminKey(scope, 'teacher-classes') });
  };
  const [filteredTeachers, setFilteredTeachers] = useState(teachers);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const [showAnalyticsModal, setShowAnalyticsModal] = useState(false);
  const [analyticsTab, setAnalyticsTab] = useState('results');
  const [selectedTeacher, setSelectedTeacher] = useState(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [analyticsNote, setAnalyticsNote] = useState('');

  const [teacherPerformance, setTeacherPerformance] = useState([]);
  const [performanceStats, setPerformanceStats] = useState({
    totalExams: 0, totalResults: 0, totalPassing: 0, totalFailing: 0, overallAverage: 0
  });
  const [expandedExamIndex, setExpandedExamIndex] = useState(0);

  const [skillsActivityData, setSkillsActivityData] = useState(null);
  const [skillsCoverage, setSkillsCoverage] = useState({ totalStudents: 0, studentsWithSkills: 0, percentage: 0 });

  const [editingTeacherId, setEditingTeacherId] = useState(null);
  const [editFormData, setEditFormData] = useState({
    title: 'mr', department: '',
    name: '', subject: '', email: '', phone: '', tscNumber: '',
    classAssigned: '', streamAssigned: '', canRecordSkills: true
  });
  const [editLoading, setEditLoading] = useState(false);
  const [editErrors, setEditErrors] = useState({});

  const classesQuery = useQuery({
    queryKey: adminKey(scope, 'teacher-classes'),
    queryFn: fetchTeacherClasses,
    ...cacheOptions(slowNet),
    placeholderData: (prev) => prev,
  });
  const availableClasses = classesQuery.data ?? EMPTY_LIST;
  const [availableStreams, setAvailableStreams] = useState([]);

  useEffect(() => {
    let list = teachers;
    if (statusFilter === 'active') list = list.filter(t => t.isActive !== false);
    else if (statusFilter === 'suspended') list = list.filter(t => t.isActive === false);

    if (searchTerm.trim() === '') {
      setFilteredTeachers(list);
    } else {
      const searchLower = searchTerm.toLowerCase();
      const filtered = list.filter(teacher =>
        teacher.name?.toLowerCase().includes(searchLower) ||
        teacher.email?.toLowerCase().includes(searchLower) ||
        teacher.tscNumber?.toLowerCase().includes(searchLower) ||
        teacher.phoneNumber?.toLowerCase().includes(searchLower) ||
        teacher.subject?.toLowerCase().includes(searchLower) ||
        teacher.title?.toLowerCase().includes(searchLower) ||
        teacher.department?.toLowerCase().includes(searchLower) ||
        teacher.classAssigned?.toLowerCase().includes(searchLower)
      );
      setFilteredTeachers(filtered);
    }
  }, [searchTerm, teachers, statusFilter]);

  const listQueries = [teachersQuery, classesQuery];
  const refreshing = listQueries.some((q) => q.isFetching);
  const offline = teachersQuery.isPaused || isOffline();
  const teachersUnavailable = !loading && teachersQuery.data === undefined && (teachersQuery.isError || teachersQuery.isPaused);
  const showSavedNotice = teachersQuery.data !== undefined && (teachersQuery.isError || teachersQuery.isPaused);
  const savedAt = teachersQuery.dataUpdatedAt;

  const handleRefresh = async () => {
    if (isOffline()) {
      toast.error("You're offline — showing saved data");
      return;
    }
    const outcomes = await Promise.all(listQueries.map((q) => q.refetch()));
    if (outcomes[0].isError) toast.error('Error fetching teachers');
  };

  const handleRetry = () => {
    listQueries.forEach((q) => q.refetch());
  };

  const blockedOffline = (what) => {
    if (!isOffline()) return false;
    toast.error(`You're offline — ${what}. Reconnect and try again.`);
    return true;
  };

  const loadWithSavedCopy = async (queryKey, queryFn, fallback) => {
    if (!isOffline()) {
      try {
        const data = await queryClient.fetchQuery({
          queryKey, queryFn, staleTime: STALE_TIME, gcTime: CACHE_TIME, networkMode: 'always',
        });
        return { data };
      } catch {
        // fall back
      }
    }
    const saved = queryClient.getQueryState(queryKey);
    if (saved?.data !== undefined) return { data: saved.data, savedAt: saved.dataUpdatedAt };
    return { data: fallback, missing: true };
  };

  const handleAddTeacher = async (teacherData) => {
    if (isOffline()) throw { message: "You're offline — teacher NOT added. Your entries are kept; try again when you're back online." };
    try {
      const response = await api.post('/teachers', teacherData);
      if (response.data.success) {
        setTeachers([...teachers, response.data.data]);
        toast.success('Teacher added successfully');
      }
    } catch (error) {
      const errorMsg = error.response?.data?.message || 'Error adding teacher';
      const validationErrors = error.response?.data?.errors || [];

      if (validationErrors.length > 0) {
        throw { fieldErrors: validationErrors, message: errorMsg };
      } else if (errorMsg.toLowerCase().includes('email')) {
        throw { fieldErrors: [{ param: 'email', msg: errorMsg }], message: errorMsg };
      } else if (errorMsg.toLowerCase().includes('tsc')) {
        throw { fieldErrors: [{ param: 'tscNumber', msg: errorMsg }], message: errorMsg };
      } else {
        throw { message: errorMsg };
      }
    }
  };

  const handleEditClick = (teacher) => {
    setEditingTeacherId(teacher._id);
    setEditErrors({});
    setEditFormData({
      title: teacher.title || 'mr', department: teacher.department || '',
      name: teacher.name || '', subject: teacher.subject || '', email: teacher.email || '',
      phone: teacher.phoneNumber || '', tscNumber: teacher.tscNumber || '',
      classAssigned: teacher.classAssigned || '', streamAssigned: teacher.streamAssigned || '',
      canRecordSkills: teacher.canRecordSkills !== false
    });
    const cls = availableClasses.find(c => c.name === teacher.classAssigned);
    setAvailableStreams(cls?.streams || []);
  };

  const handleEditChange = (e) => {
    const { name, value, type, checked } = e.target;

    if (editErrors[name]) {
      setEditErrors(prev => {
        const next = { ...prev };
        delete next[name];
        return next;
      });
    }

    if (name === 'title' && value !== 'hod') {
      setEditFormData(prev => ({ ...prev, title: value, department: '' }));
    } else if (name === 'classAssigned') {
      const cls = availableClasses.find(c => c.name === value);
      setAvailableStreams(cls?.streams || []);
      setEditFormData(prev => ({ ...prev, classAssigned: value, streamAssigned: '' }));
    } else {
      setEditFormData(prev => ({ ...prev, [name]: type === 'checkbox' ? checked : value }));
    }
  };

  const handleUpdateTeacher = async (teacherId) => {
    const newErrors = {};
    if (!editFormData.name.trim()) newErrors.name = 'Name is required';
    if (!editFormData.email.trim()) newErrors.email = 'Email is required';
    if (!editFormData.tscNumber.trim()) newErrors.tscNumber = 'TSC Number is required';
    if (editFormData.title === 'hod' && !editFormData.department) newErrors.department = 'Department is required for HOD';

    if (Object.keys(newErrors).length > 0) {
      setEditErrors(newErrors);
      return toast.error('Please fix the highlighted fields');
    }

    if (blockedOffline('changes NOT saved')) return;

    setEditLoading(true);
    try {
      const response = await api.put(`/teachers/${teacherId}`, {
        ...editFormData, phoneNumber: editFormData.phone
      });
      if (response.data.success) {
        const updated = teachers.map(t => t._id === teacherId ? response.data.data : t);
        setTeachers(updated);
        toast.success('Teacher updated');
        setEditingTeacherId(null);
      }
    } catch (error) {
      const errorMsg = error.response?.data?.message || 'Error updating';
      const validationErrors = error.response?.data?.errors || [];

      if (validationErrors.length > 0) {
        const backendErrs = {};
        validationErrors.forEach(err => { backendErrs[err.param] = err.msg; });
        setEditErrors(backendErrs);
      } else if (errorMsg.includes('email')) {
        setEditErrors({ email: 'This email is already in use by another teacher' });
      } else if (errorMsg.includes('TSC')) {
        setEditErrors({ tscNumber: 'This TSC number is already in use' });
      } else {
        toast.error(errorMsg);
      }
    } finally {
      setEditLoading(false);
    }
  };

  const handleDelete = async (id) => {
    if (window.confirm('Are you sure you want to delete this teacher?')) {
      if (blockedOffline('teacher NOT deleted')) return;
      try {
        await api.delete(`/teachers/${id}`);
        const updated = teachers.filter(t => t._id !== id);
        setTeachers(updated);
        toast.success('Teacher deleted');
      } catch (error) {
        toast.error('Error deleting teacher');
      }
    }
  };

  const handleToggleStatus = async (teacher) => {
    const newStatus = teacher.isActive === false ? true : false;
    const action = newStatus ? 'activate' : 'suspend';

    if (window.confirm(`Are you sure you want to ${action} ${getTitleLabel(teacher.title)} ${teacher.name}?`)) {
      if (blockedOffline('status NOT changed')) return;
      try {
        const res = await api.put(`/teachers/${teacher._id}/status`, { isActive: newStatus });
        if (res.data.success) {
          const updated = teachers.map(t => t._id === teacher._id ? { ...t, isActive: newStatus } : t);
          setTeachers(updated);
          toast.success(`Teacher ${action}d successfully`);
        }
      } catch (error) {
        toast.error(`Failed to ${action} teacher`);
      }
    }
  };

  const handleViewAnalytics = async (teacher) => {
    setSelectedTeacher(teacher);
    setShowAnalyticsModal(true);
    setAnalyticsTab('results');
    setAnalyticsLoading(true);
    setTeacherPerformance([]);
    setSkillsActivityData(null);
    setAnalyticsNote('');

    try {
      const loaded = await Promise.all([
        loadWithSavedCopy(adminKey(scope, 'results'), fetchResults, []),
        loadWithSavedCopy(adminKey(scope, 'exams'), fetchExams, []),
        loadWithSavedCopy(adminKey(scope, 'pupils'), fetchPupils, []),
        loadWithSavedCopy(adminKey(scope, 'teacher-user', teacher.email), () => fetchUserByEmail(teacher.email), null),
        loadWithSavedCopy(adminKey(scope, 'teacher-skills', teacher._id), () => fetchTeacherSkills(teacher._id), NO_SKILLS),
      ]);
      const [resultsR, examsR, pupilsR, userR, skillsR] = loaded;

      const allResults = resultsR.data || [];
      const allExams = examsR.data || [];
      const allPupils = pupilsR.data || [];
      const userData = userR.data || null;
      const skillsData = skillsR.data || NO_SKILLS;

      const savedTimes = loaded.map((r) => r.savedAt).filter(Boolean);
      if (loaded.some((r) => r.missing)) {
        setAnalyticsNote(`${isOffline() ? "You're offline. " : ''}Some records couldn't be loaded, so these figures may be incomplete.`);
      } else if (savedTimes.length) {
        setAnalyticsNote(`Based on saved data from ${fmtSavedAt(Math.min(...savedTimes))}.`);
      }

      const teacherResults = allResults.filter(r => {
        const recordedBy = r.recordedBy || r.teacherId || r.createdBy;
        const matchesByUser = userData && recordedBy === userData._id;
        const submittedBy = r.submittedBy || r.updatedBy || r.createdBy || '';
        const matchesByName = submittedBy === teacher.name || submittedBy.includes(teacher.name) || teacher.name.includes(submittedBy);
        const matchesByTeacherId = recordedBy === teacher._id;
        return matchesByUser || matchesByName || matchesByTeacherId;
      });

      const pupilMap = {};
      allPupils.forEach(pupil => {
        if (pupil._id) pupilMap[pupil._id.toString()] = pupil;
        if (pupil.id) pupilMap[pupil.id.toString()] = pupil;
      });

      const examGroups = {};
      teacherResults.forEach(result => {
        const examName = result.examName || result.examType || 'Unknown Exam';
        const term = result.term || 'Unknown Term';
        const year = result.year || new Date().getFullYear();
        const key = `${examName}_${term}_${year}`;

        if (!examGroups[key]) {
          const examDetails = allExams.find(e =>
            e.title === result.examName ||
            (e.type === result.examType && e.term === result.term && e.year === result.year)
          );
          examGroups[key] = {
            examName, examType: result.examType || 'Unknown', term, year,
            startDate: examDetails?.startDateTime || result.createdAt,
            endDate: examDetails?.endDateTime || result.updatedAt,
            results: [], subjects: {}, classes: {}
          };
        }

        examGroups[key].results.push(result);

        const subject = result.subject || 'Unknown Subject';
        if (!examGroups[key].subjects[subject]) {
          examGroups[key].subjects[subject] = { total: 0, count: 0, passing: 0, failing: 0 };
        }
        const marks = result.marks || result.score || 0;
        examGroups[key].subjects[subject].total += marks;
        examGroups[key].subjects[subject].count++;
        if (marks >= 60) examGroups[key].subjects[subject].passing++;
        else examGroups[key].subjects[subject].failing++;

        const pupilId = result.pupilId?._id || result.pupilId || result.studentId;
        const pupil = pupilId ? pupilMap[pupilId.toString()] : null;
        const className = pupil?.class || result.class || 'Unknown Class';
        const streamName = pupil?.stream || result.stream || 'Unknown Stream';

        if (!examGroups[key].classes[className]) {
          examGroups[key].classes[className] = { total: 0, count: 0, streams: {} };
        }
        examGroups[key].classes[className].total += marks;
        examGroups[key].classes[className].count++;

        if (!examGroups[key].classes[className].streams[streamName]) {
          examGroups[key].classes[className].streams[streamName] = { total: 0, count: 0 };
        }
        examGroups[key].classes[className].streams[streamName].total += marks;
        examGroups[key].classes[className].streams[streamName].count++;
      });

      const performanceData = Object.values(examGroups).map(group => {
        const overallAvg = group.results.reduce((sum, r) => sum + (r.marks || r.score || 0), 0) / group.results.length;
        return {
          examName: group.examName,
          examType: group.examType,
          term: group.term,
          year: group.year,
          totalResults: group.results.length,
          overallAverage: overallAvg.toFixed(1),
          subjects: Object.entries(group.subjects).map(([name, data]) => ({
            name,
            average: (data.total / data.count).toFixed(1),
            count: data.count,
            passing: data.passing,
            failing: data.failing
          })),
          classes: Object.entries(group.classes).map(([name, data]) => ({
            name,
            average: (data.total / data.count).toFixed(1),
            count: data.count,
            streams: Object.entries(data.streams).map(([sName, sData]) => ({
              name: sName,
              average: (sData.total / sData.count).toFixed(1),
              count: sData.count
            }))
          })),
          passing: group.results.filter(r => (r.marks || r.score || 0) >= 60).length,
          failing: group.results.filter(r => (r.marks || r.score || 0) < 60).length
        };
      }).sort((a, b) => new Date(b.endDate || 0) - new Date(a.endDate || 0)).slice(0, 10);

      const totalResults = teacherResults.length;
      const totalPassing = teacherResults.filter(r => (r.marks || r.score || 0) >= 60).length;
      const overallAvg = totalResults > 0 ? teacherResults.reduce((sum, r) => sum + (r.marks || r.score || 0), 0) / totalResults : 0;

      setTeacherPerformance(performanceData);
      setPerformanceStats({
        totalExams: performanceData.length,
        totalResults,
        totalPassing,
        totalFailing: totalResults - totalPassing,
        overallAverage: overallAvg
      });

      setSkillsActivityData(skillsData);

      if (teacher.classAssigned) {
        const assignedPupils = allPupils.filter(p =>
          p.class === teacher.classAssigned &&
          (!teacher.streamAssigned || p.stream === teacher.streamAssigned)
        );

        const totalStudents = assignedPupils.length;
        const uniqueStudentsWithSkills = new Set(
          (skillsData.recentSkills || []).map(s => s.studentId || s._id)
        ).size;

        const percentage = totalStudents > 0 ? Math.round((uniqueStudentsWithSkills / totalStudents) * 100) : 0;
        setSkillsCoverage({ totalStudents, studentsWithSkills: uniqueStudentsWithSkills, percentage });
      } else {
        setSkillsCoverage({ totalStudents: 0, studentsWithSkills: 0, percentage: 0 });
      }

    } catch (error) {
      console.error('Error loading analytics:', error);
      toast.error('Failed to load analytics data');
    } finally {
      setAnalyticsLoading(false);
    }
  };

  const toggleExam = (index) => {
    setExpandedExamIndex(prev => prev === index ? null : index);
  };

  if (loading) {
    return (
      <Layout>
        <div className="flex flex-col justify-center h-64 items-center gap-4">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-green-600"></div>
          <p className="text-sm text-gray-500">Loading teachers…</p>
        </div>
      </Layout>
    );
  }

  if (teachersUnavailable) {
    return (
      <Layout title="Teachers Management" subtitle="Add and manage teachers">
        <LoadProblem offline={offline} onRetry={handleRetry} />
      </Layout>
    );
  }

  const activeCount = teachers.filter(t => t.isActive !== false).length;
  const suspendedCount = teachers.filter(t => t.isActive === false).length;

  return (
    <Layout title="Teachers Management" subtitle="Add and manage teachers">
      {/* ── Summary strip ─────────────────────────────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        <StatCard icon={FiUsers} value={teachers.length} label="Total Teachers" color="blue" />
        <StatCard icon={FiUserCheck} value={activeCount} label="Active" color="green" />
        <StatCard icon={FiUserX} value={suspendedCount} label="Suspended" color="red" />
      </div>

      {/* ── Toolbar ──────────────────────────────────────────── */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 mb-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={() => setIsModalOpen(true)} className="btn-primary flex items-center gap-2">
              <span className="text-lg leading-none">+</span> Add New Teacher
            </button>
            <button
              onClick={handleRefresh}
              disabled={refreshing}
              className="flex items-center gap-2 px-3.5 py-2 text-sm border border-gray-200 rounded-lg text-gray-600 hover:bg-gray-50 disabled:opacity-50 transition"
            >
              <FiRefreshCw className={refreshing ? 'animate-spin' : ''} />
              {refreshing ? 'Refreshing…' : 'Refresh'}
            </button>

            <div className="flex items-center gap-1 ml-1 bg-gray-100 rounded-lg p-1">
              {[
                { key: 'all', label: 'All', count: teachers.length },
                { key: 'active', label: 'Active', count: activeCount },
                { key: 'suspended', label: 'Suspended', count: suspendedCount },
              ].map(({ key, label, count }) => (
                <button
                  key={key}
                  onClick={() => setStatusFilter(key)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition flex items-center gap-1.5 ${
                    statusFilter === key
                      ? 'bg-white text-gray-800 shadow-sm'
                      : 'text-gray-500 hover:text-gray-700'
                  }`}
                >
                  {label}
                  <span className={`px-1.5 py-0.5 rounded-full text-[10px] ${
                    statusFilter === key ? 'bg-green-100 text-green-700' : 'bg-gray-200 text-gray-500'
                  }`}>{count}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="relative w-full lg:w-80">
            <FiSearch className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              placeholder="Search by name, title, department, TSC…"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-10 pr-10 py-2.5 w-full border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-green-500 focus:border-green-500 transition"
            />
            {searchTerm && (
              <button
                onClick={() => setSearchTerm('')}
                className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-600"
              >
                <FiX className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      {showSavedNotice && <SavedDataNotice offline={offline} savedAt={savedAt} />}

      {/* ── Empty state ──────────────────────────────────────── */}
      {filteredTeachers.length === 0 && (
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 py-16 text-center">
          <FiUsers className="w-14 h-14 mx-auto text-gray-300 mb-3" />
          <h3 className="font-bold text-gray-700 mb-1">
            {searchTerm || statusFilter !== 'all' ? 'No matching teachers' : 'No teachers yet'}
          </h3>
          <p className="text-sm text-gray-400">
            {searchTerm || statusFilter !== 'all'
              ? 'Try adjusting your search or filters.'
              : 'Click “Add New Teacher” to create the first record.'}
          </p>
        </div>
      )}

      {/* ── Teacher cards (Grid Format like Pupils) ────────────────────────────────────── */}
      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
        {filteredTeachers.map((teacher) => {
          const isEditing = editingTeacherId === teacher._id;
          const active = teacher.isActive !== false;
          const initials = (teacher.name || '?')
            .split(' ').map(w => w[0]).slice(0, 2).join('').toUpperCase();
            
          const displayTitle = getTitleLabel(teacher.title);

          if (isEditing) {
            return (
              <div key={teacher._id} className="bg-white rounded-xl shadow-sm border border-blue-200 overflow-hidden col-span-full">
                <div className="h-1 w-full bg-blue-500" />
                <div className="p-6">
                  <div className="flex items-center gap-2 mb-4">
                    <FiEdit2 className="text-blue-600" />
                    <h3 className="font-bold text-gray-800">Editing: {displayTitle} {teacher.name}</h3>
                  </div>
                  
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Title / Department */}
                    <div>
                      <label className="block text-xs font-semibold text-gray-500 uppercase mb-1">Title / Designation</label>
                      <select name="title" value={editFormData.title} onChange={handleEditChange} className="input-field w-full">
                        {TITLE_OPTIONS.map(opt => (
                          <option key={opt.value} value={opt.value}>{opt.label}</option>
                        ))}
                      </select>
                    </div>
                    
                    {editFormData.title === 'hod' && (
                      <div>
                        <label className="block text-xs font-semibold text-gray-500 uppercase mb-1">Department *</label>
                        <select name="department" value={editFormData.department} onChange={handleEditChange} className={`input-field w-full ${editErrors.department ? 'border-red-500 ring-1 ring-red-500' : 'border-blue-400'}`}>
                          <option value="">Select Department...</option>
                          {DEPARTMENT_OPTIONS.map(dep => (
                            <option key={dep} value={dep}>{dep}</option>
                          ))}
                        </select>
                        {editErrors.department && <p className="text-xs text-red-500 mt-1">{editErrors.department}</p>}
                      </div>
                    )}

                    <div>
                      <label className="block text-xs font-semibold text-gray-500 uppercase mb-1">Name *</label>
                      <input type="text" name="name" value={editFormData.name} onChange={handleEditChange} placeholder="Name" className={`input-field w-full ${editErrors.name ? 'border-red-500 ring-1 ring-red-500' : ''}`} />
                      {editErrors.name && <p className="text-xs text-red-500 mt-1">{editErrors.name}</p>}
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-gray-500 uppercase mb-1">Subject</label>
                      <input type="text" name="subject" value={editFormData.subject} onChange={handleEditChange} placeholder="Subject" className="input-field w-full" />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-gray-500 uppercase mb-1">Email *</label>
                      <input type="email" name="email" value={editFormData.email} onChange={handleEditChange} placeholder="Email" className={`input-field w-full ${editErrors.email ? 'border-red-500 ring-1 ring-red-500' : ''}`} />
                      {editErrors.email && <p className="text-xs text-red-500 mt-1">{editErrors.email}</p>}
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-gray-500 uppercase mb-1">Phone</label>
                      <input type="tel" name="phone" value={editFormData.phone} onChange={handleEditChange} placeholder="Phone" className="input-field w-full" />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-gray-500 uppercase mb-1">TSC Number *</label>
                      <input type="text" name="tscNumber" value={editFormData.tscNumber} onChange={handleEditChange} placeholder="TSC Number" className={`input-field w-full ${editErrors.tscNumber ? 'border-red-500 ring-1 ring-red-500' : ''}`} />
                      {editErrors.tscNumber && <p className="text-xs text-red-500 mt-1">{editErrors.tscNumber}</p>}
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-gray-500 uppercase mb-1">Class Assigned</label>
                      <select name="classAssigned" value={editFormData.classAssigned} onChange={handleEditChange} className="input-field w-full">
                        <option value="">— No Class Assigned —</option>
                        {availableClasses.map(c => <option key={c.name} value={c.name}>{c.name}</option>)}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-gray-500 uppercase mb-1">Stream Assigned</label>
                      <select name="streamAssigned" value={editFormData.streamAssigned} onChange={handleEditChange} className="input-field w-full" disabled={!editFormData.classAssigned || availableStreams.length === 0}>
                        <option value="">— All Streams —</option>
                        {availableStreams.map(s => <option key={s} value={s}>Stream {s}</option>)}
                      </select>
                    </div>

                    <div className="flex items-end pb-2">
                      <label className="inline-flex items-center gap-2 text-sm text-gray-600 cursor-pointer">
                        <input type="checkbox" name="canRecordSkills" checked={editFormData.canRecordSkills} onChange={handleEditChange} className="rounded border-gray-300 text-green-600 focus:ring-green-500" />
                        Can record skills
                      </label>
                    </div>
                  </div>

                  <div className="flex justify-end gap-2 mt-6 pt-4 border-t">
                    <button onClick={() => setEditingTeacherId(null)} className="btn-secondary flex items-center gap-2">
                      <FiX className="w-4 h-4" /> Cancel
                    </button>
                    <button onClick={() => handleUpdateTeacher(teacher._id)} className="btn-primary flex items-center gap-2" disabled={editLoading}>
                      <FiSave className="w-4 h-4" /> {editLoading ? 'Saving…' : 'Save Changes'}
                    </button>
                  </div>
                </div>
              </div>
            );
          }

          return (
            <div key={teacher._id} className={`bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden hover:shadow-md transition-all flex flex-col ${active ? '' : 'opacity-75'}`}>
              {/* Top accent */}
              <div className={`h-1.5 w-full ${active ? 'bg-gradient-to-r from-green-400 to-emerald-500' : 'bg-gradient-to-r from-red-400 to-rose-500'}`} />
              
              <div className="p-5 flex-1 flex flex-col">
                {/* Header: Avatar + Name */}
                <div className="flex items-start gap-4 mb-4">
                  <div className={`w-12 h-12 rounded-full flex items-center justify-center text-lg font-bold flex-shrink-0 ${
                    active ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'
                  }`}>
                    {initials}
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-base font-bold text-gray-800 truncate">
                      {displayTitle} {teacher.name}
                    </h3>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1">
                      {active 
                        ? <span className="text-[10px] font-bold uppercase tracking-wider text-green-600">Active</span>
                        : <span className="text-[10px] font-bold uppercase tracking-wider text-red-600">Suspended</span>
                      }
                      {teacher.title === 'hod' && teacher.department && (
                        <span className="text-[10px] font-bold text-purple-600 border border-purple-200 bg-purple-50 px-1.5 py-0.5 rounded-sm truncate max-w-[120px]">
                          {teacher.department}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Details List */}
                <div className="space-y-2 text-sm text-gray-600 flex-1">
                  {teacher.subject && (
                    <div className="flex items-center gap-2">
                      <FiBookOpen className="w-4 h-4 text-gray-400 flex-shrink-0" />
                      <span className="truncate">{teacher.subject}</span>
                    </div>
                  )}
                  <div className="flex items-center gap-2">
                    <FiMail className="w-4 h-4 text-gray-400 flex-shrink-0" />
                    <span className="truncate">{teacher.email}</span>
                  </div>
                  {teacher.phoneNumber && (
                    <div className="flex items-center gap-2">
                      <FiPhone className="w-4 h-4 text-gray-400 flex-shrink-0" />
                      <span className="truncate">{teacher.phoneNumber}</span>
                    </div>
                  )}
                  <div className="flex items-center gap-2">
                    <FiCreditCard className="w-4 h-4 text-gray-400 flex-shrink-0" />
                    <span className="truncate">TSC: {teacher.tscNumber}</span>
                  </div>
                  {teacher.classAssigned && (
                    <div className="flex items-center gap-2 mt-1 pt-1 border-t border-gray-100">
                      <FiMapPin className="w-4 h-4 text-blue-500 flex-shrink-0" />
                      <span className="text-blue-700 font-medium truncate">
                        {teacher.classAssigned} {teacher.streamAssigned ? `(Stream ${teacher.streamAssigned})` : ''}
                      </span>
                    </div>
                  )}
                </div>

                {/* Actions */}
                <div className="mt-4 pt-3 border-t border-gray-100 flex items-center justify-between gap-2">
                  <button
                    onClick={() => handleViewAnalytics(teacher)}
                    className="flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-lg transition"
                  >
                    <FiActivity className="w-3.5 h-3.5" /> Analytics
                  </button>
                  
                  <div className="flex items-center gap-1 border-l border-gray-200 pl-2">
                    <button
                      onClick={() => handleToggleStatus(teacher)}
                      className={`p-1.5 rounded-lg transition ${active ? 'text-orange-600 hover:bg-orange-50' : 'text-green-600 hover:bg-green-50'}`}
                      title={active ? 'Suspend teacher' : 'Activate teacher'}
                    >
                      <FiPower className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleEditClick(teacher)}
                      className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-lg transition"
                      title="Edit teacher"
                    >
                      <FiEdit2 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleDelete(teacher._id)}
                      className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg transition"
                      title="Delete teacher"
                    >
                      <FiTrash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <AddTeacherModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSave={handleAddTeacher}
      />

      {/* ════════════════════ COMBINED ANALYTICS MODAL ════════════════════ */}
      {showAnalyticsModal && selectedTeacher && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-3 sm:p-6">
          <div className="bg-white rounded-2xl w-full max-w-5xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="p-5 border-b bg-gradient-to-r from-gray-50 to-white">
              <div className="flex justify-between items-start gap-4">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-indigo-100 to-purple-200 text-indigo-700 flex items-center justify-center font-bold flex-shrink-0">
                    {(selectedTeacher.name || '?').split(' ').map(w => w[0]).slice(0, 2).join('').toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-xl font-bold text-gray-800 truncate">
                      {getTitleLabel(selectedTeacher.title)} {selectedTeacher.name}
                    </h2>
                    <p className="text-sm text-gray-500 truncate">
                      {selectedTeacher.title === 'hod' && selectedTeacher.department ? `${selectedTeacher.department} • ` : ''}
                      {selectedTeacher.subject || 'No subject'}
                      {' • '}
                      {selectedTeacher.classAssigned || 'No class'}
                      {selectedTeacher.streamAssigned ? ` (Stream ${selectedTeacher.streamAssigned})` : ''}
                    </p>
                    {analyticsNote && (
                      <p className="text-xs text-amber-700 mt-1.5 flex items-start gap-1">
                        <FiWifiOff className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" /> {analyticsNote}
                      </p>
                    )}
                  </div>
                </div>
                <button
                  onClick={() => setShowAnalyticsModal(false)}
                  className="text-gray-400 hover:text-gray-700 p-2 hover:bg-gray-200 rounded-full transition flex-shrink-0"
                >
                  <FiX className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex border-b bg-white px-2">
              <button
                onClick={() => setAnalyticsTab('results')}
                className={`px-5 py-3.5 font-medium text-sm flex items-center gap-2 border-b-2 transition-colors ${
                  analyticsTab === 'results'
                    ? 'border-green-600 text-green-700'
                    : 'border-transparent text-gray-500 hover:text-gray-700 hover:bg-gray-50'
                }`}
              >
                <FiBarChart2 /> Academic Results
              </button>
              <button
                onClick={() => setAnalyticsTab('skills')}
                className={`px-5 py-3.5 font-medium text-sm flex items-center gap-2 border-b-2 transition-colors ${
                  analyticsTab === 'skills'
                    ? 'border-orange-500 text-orange-600'
                    : 'border-transparent text-gray-500 hover:text-gray-700 hover:bg-gray-50'
                }`}
              >
                <FiAward /> Skills Coverage
              </button>
            </div>

            <div className="p-5 sm:p-6 overflow-y-auto flex-1 bg-gray-50">
              {analyticsLoading ? (
                <div className="flex flex-col items-center justify-center py-24">
                  <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-green-600"></div>
                  <p className="mt-4 text-sm text-gray-500">Loading analytics…</p>
                </div>
              ) : analyticsTab === 'results' ? (
                <div className="space-y-6">
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                    <StatCard icon={FiBookOpen} value={performanceStats.totalResults} label="Results Uploaded" color="blue" />
                    <StatCard icon={FiTrendingUp} value={performanceStats.totalPassing} label="Passing (≥60%)" color="green" />
                    <StatCard icon={FiTrendingDown} value={performanceStats.totalFailing} label="Failing (<60%)" color="red" />
                    <StatCard icon={FiTarget} value={`${performanceStats.overallAverage.toFixed(1)}%`} label="Overall Average" color="purple" />
                  </div>

                  {teacherPerformance.length === 0 ? (
                    <div className="bg-white p-14 text-center rounded-xl shadow-sm border border-gray-100">
                      <FiBookOpen className="w-14 h-14 text-gray-300 mx-auto mb-3" />
                      <p className="text-gray-600 font-medium">No results found for this teacher.</p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {teacherPerformance.map((exam, index) => {
                        const expanded = expandedExamIndex === index;
                        const passing = Number(exam.overallAverage) >= 60;
                        return (
                          <div key={index} className={`bg-white border rounded-xl shadow-sm overflow-hidden transition-all ${expanded ? 'ring-2 ring-green-100' : ''}`}>
                            <button
                              onClick={() => toggleExam(index)}
                              className={`w-full text-left p-4 flex items-center justify-between gap-3 hover:bg-gray-50 transition-colors border-l-4 ${
                                passing ? 'border-green-500' : 'border-red-500'
                              }`}
                            >
                              <div className="min-w-0">
                                <h4 className="font-bold text-gray-800 flex items-center gap-2 text-base sm:text-lg truncate">
                                  <FiCalendar className="w-4 h-4 text-gray-400 flex-shrink-0" />
                                  <span className="truncate">{exam.examName}</span>
                                </h4>
                                <p className="text-xs text-gray-500 mt-0.5">
                                  {exam.examType} • {exam.term} {exam.year}
                                </p>
                              </div>
                              <div className="flex items-center gap-3 flex-shrink-0">
                                <div className="text-right hidden sm:block">
                                  <span className={`text-sm font-bold px-3 py-1 rounded-full ${
                                    passing ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'
                                  }`}>
                                    Avg: {exam.overallAverage}%
                                  </span>
                                  <p className="text-xs text-gray-400 mt-1">
                                    {exam.totalResults} entries • <span className="text-green-600">✓{exam.passing}</span> <span className="text-red-500">✗{exam.failing}</span>
                                  </p>
                                </div>
                                <span className={`sm:hidden text-xs font-bold px-2 py-1 rounded-full ${
                                  passing ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'
                                }`}>
                                  {exam.overallAverage}%
                                </span>
                                {expanded
                                  ? <FiChevronUp className="w-5 h-5 text-gray-400" />
                                  : <FiChevronDown className="w-5 h-5 text-gray-400" />}
                              </div>
                            </button>

                            {expanded && (
                              <div className="p-4 border-t bg-gray-50/60">
                                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                                  {exam.subjects.length > 0 && (
                                    <div className="bg-white border border-gray-100 rounded-lg overflow-hidden shadow-sm">
                                      <div className="bg-blue-50 px-4 py-2.5 border-b border-blue-100 flex items-center gap-2">
                                        <FiBookOpen className="text-blue-600 w-4 h-4" />
                                        <h5 className="font-semibold text-blue-900 text-sm">Subject Breakdown</h5>
                                      </div>
                                      <div className="overflow-x-auto">
                                        <table className="w-full text-sm text-left">
                                          <thead className="bg-gray-50 text-gray-500 text-[11px] uppercase tracking-wide">
                                            <tr>
                                              <th className="px-4 py-2 font-semibold">Subject</th>
                                              <th className="px-2 py-2 font-semibold text-center">Avg</th>
                                              <th className="px-2 py-2 font-semibold text-center">In</th>
                                              <th className="px-2 py-2 font-semibold text-center text-green-600">P</th>
                                              <th className="px-2 py-2 font-semibold text-center text-red-600">F</th>
                                            </tr>
                                          </thead>
                                          <tbody className="divide-y divide-gray-100">
                                            {exam.subjects.map((subject, idx) => (
                                              <tr key={idx} className="hover:bg-gray-50">
                                                <td className="px-4 py-2 font-medium text-gray-800">{subject.name}</td>
                                                <td className="px-2 py-2 text-center">
                                                  <span className={`px-2 py-0.5 rounded text-xs font-bold ${
                                                    subject.average >= 60 ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'
                                                  }`}>
                                                    {subject.average}%
                                                  </span>
                                                </td>
                                                <td className="px-2 py-2 text-center text-gray-500">{subject.count}</td>
                                                <td className="px-2 py-2 text-center text-green-600 font-medium">{subject.passing}</td>
                                                <td className="px-2 py-2 text-center text-red-600 font-medium">{subject.failing}</td>
                                              </tr>
                                            ))}
                                          </tbody>
                                        </table>
                                      </div>
                                    </div>
                                  )}

                                  {exam.classes.length > 0 && (
                                    <div className="bg-white border border-gray-100 rounded-lg overflow-hidden shadow-sm">
                                      <div className="bg-green-50 px-4 py-2.5 border-b border-green-100 flex items-center gap-2">
                                        <FiUsers className="text-green-600 w-4 h-4" />
                                        <h5 className="font-semibold text-green-900 text-sm">Class &amp; Stream Performance</h5>
                                      </div>
                                      <div className="overflow-x-auto">
                                        <table className="w-full text-sm text-left">
                                          <thead className="bg-gray-50 text-gray-500 text-[11px] uppercase tracking-wide">
                                            <tr>
                                              <th className="px-4 py-2 font-semibold">Class</th>
                                              <th className="px-2 py-2 font-semibold">Stream</th>
                                              <th className="px-2 py-2 font-semibold text-center">Avg</th>
                                              <th className="px-4 py-2 font-semibold text-center">Entries</th>
                                            </tr>
                                          </thead>
                                          <tbody className="divide-y divide-gray-100">
                                            {exam.classes.map((cls, idx) => {
                                              if (cls.streams && cls.streams.length > 0) {
                                                return cls.streams.map((stream, sidx) => (
                                                  <tr key={`${idx}-${sidx}`} className="hover:bg-gray-50">
                                                    <td className="px-4 py-2 font-medium text-gray-800">{sidx === 0 ? cls.name : ''}</td>
                                                    <td className="px-2 py-2 text-blue-700 text-xs">{stream.name || 'All'}</td>
                                                    <td className="px-2 py-2 text-center">
                                                      <span className={`px-2 py-0.5 rounded text-xs font-bold ${
                                                        stream.average >= 60 ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'
                                                      }`}>
                                                        {stream.average}%
                                                      </span>
                                                    </td>
                                                    <td className="px-4 py-2 text-center text-gray-500">{stream.count}</td>
                                                  </tr>
                                                ));
                                              }
                                              return (
                                                <tr key={idx} className="hover:bg-gray-50">
                                                  <td className="px-4 py-2 font-medium text-gray-800">{cls.name}</td>
                                                  <td className="px-2 py-2 text-gray-400 italic text-xs">N/A</td>
                                                  <td className="px-2 py-2 text-center">
                                                    <span className={`px-2 py-0.5 rounded text-xs font-bold ${
                                                      cls.average >= 60 ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'
                                                    }`}>
                                                      {cls.average}%
                                                    </span>
                                                  </td>
                                                  <td className="px-4 py-2 text-center text-gray-500">{cls.count}</td>
                                                </tr>
                                              );
                                            })}
                                          </tbody>
                                        </table>
                                      </div>
                                    </div>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-5">
                  <div className="bg-gradient-to-r from-orange-50 via-amber-50 to-red-50 border border-orange-200 rounded-xl p-5 shadow-sm">
                    <div className="flex flex-col md:flex-row items-center justify-between gap-4">
                      <div className="text-center md:text-left">
                        <h3 className="text-lg font-bold text-gray-800 mb-1 flex items-center justify-center md:justify-start gap-2">
                          <FiLayers className="text-orange-500" /> Class Coverage
                        </h3>
                        <p className="text-sm text-gray-600 max-w-md">
                          How many students in{' '}
                          <strong>
                            {selectedTeacher.classAssigned || 'the assigned class'}
                            {selectedTeacher.streamAssigned ? ` (Stream ${selectedTeacher.streamAssigned})` : ''}
                          </strong>{' '}
                          have received a skill entry?
                        </p>
                      </div>
                      <div className="flex items-center gap-5 bg-white p-4 rounded-xl shadow-sm border border-orange-100">
                        <div className="text-center">
                          <p className={`text-4xl font-extrabold leading-none ${
                            skillsCoverage.percentage >= 50 ? 'text-green-600' : 'text-orange-600'
                          }`}>
                            {skillsCoverage.percentage}%
                          </p>
                          <p className="text-[11px] text-gray-500 uppercase font-semibold mt-1.5">Coverage</p>
                        </div>
                        <div className="h-12 w-px bg-gray-200" />
                        <div className="text-center">
                          <p className="text-2xl font-bold text-gray-800 leading-none">
                            {skillsCoverage.studentsWithSkills}
                          </p>
                          <p className="text-[11px] text-gray-500 mt-1.5">of {skillsCoverage.totalStudents} students</p>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <StatCard
                      icon={FiAward}
                      value={skillsActivityData?.totalEntries || 0}
                      label={`Skills Uploaded by ${selectedTeacher.name.split(' ')[0]}`}
                      color="orange"
                    />
                    <StatCard
                      icon={FiClock}
                      value={skillsActivityData?.lastEntryAt ? new Date(skillsActivityData.lastEntryAt).toLocaleDateString() : '—'}
                      label="Last Upload Date"
                      color="blue"
                    />
                  </div>

                  <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
                    <div className="bg-gray-50 px-4 py-3 border-b flex items-center gap-2">
                      <FiStar className="text-purple-600 w-4 h-4" />
                      <h4 className="font-semibold text-gray-800 text-sm">Skills Logged by this Teacher</h4>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead className="bg-gray-50 text-gray-500 text-[11px] uppercase tracking-wide border-b">
                          <tr>
                            <th className="px-4 py-3 font-semibold">Student</th>
                            <th className="px-4 py-3 font-semibold">Skill</th>
                            <th className="px-4 py-3 font-semibold">Category</th>
                            <th className="px-4 py-3 font-semibold text-center">Proficiency</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                          {(skillsActivityData?.recentSkills || []).map((s, i) => (
                            <tr key={i} className="hover:bg-gray-50">
                              <td className="px-4 py-3">
                                <strong className="text-gray-800">{s.studentName}</strong>
                                <br />
                                <span className="text-xs text-gray-500 inline-flex items-center gap-1">
                                  <FiHash className="w-3 h-3" /> {s.admNo}
                                </span>
                              </td>
                              <td className="px-4 py-3 font-medium text-purple-700">{s.skillName}</td>
                              <td className="px-4 py-3 text-gray-600 text-xs">{s.category}</td>
                              <td className="px-4 py-3 text-center">
                                <span className="bg-blue-100 text-blue-700 px-2.5 py-1 rounded-md text-xs font-bold uppercase tracking-wide">
                                  {s.proficiency}
                                </span>
                              </td>
                            </tr>
                          ))}
                          {(skillsActivityData?.recentSkills || []).length === 0 && (
                            <tr>
                              <td colSpan="4" className="p-12 text-center text-gray-500 italic">
                                No skills uploaded yet.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </Layout>
  );
};

export default Teachers;