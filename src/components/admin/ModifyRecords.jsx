// src/pages/admin/ModifyRecords.jsx
import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import Layout from '../common/Layout';
import toast from 'react-hot-toast';
import {
  FiSearch, FiFilter, FiSave, FiX, FiAward,
  FiBookOpen, FiFileText, FiLock, FiEdit2, FiRefreshCw,
  FiCheck, FiAlertCircle, FiStar, FiPlus, FiTrash2, FiUser,
  FiClock, FiWifiOff, FiBarChart2, FiLayers
} from 'react-icons/fi';
import { useAuth } from '../../context/AuthContext';
import api from '../../services/api';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useDeviceDetection as useNetworkInfo } from '../../hooks/useDeviceDetection';
import {
  classSubjects, examCoversClass, examSubjectPlan, examSubjectsForClass,
} from '../../utils/curriculum';

// ===== CLASS ORDER =====
const CLASS_ORDER = [
  'Play Group', 'Pre-Primary 1', 'Pre-Primary 2',
  'Grade 1', 'Grade 2', 'Grade 3', 'Grade 4', 'Grade 5', 'Grade 6',
  'Grade 7', 'Grade 8', 'Grade 9', 'Grade 10', 'Grade 11', 'Grade 12'
];

const DEFAULT_SKILL_CATEGORIES = [
  'Sports', 'Music', 'Drama', 'Art & Design', 'Leadership',
  'ICT', 'Agriculture', 'Home Science', 'Debate',
  'Community Service', 'Technical/Practical'
];
const DEFAULT_PROFICIENCY_LEVELS = [
  'Beginner', 'Developing', 'Proficient', 'Advanced', 'Exceptional'
];

// Used only for classes that have no subject set-up yet
// (School Settings → Subjects & papers now holds each class's subjects)
const CBE_SUBJECTS_BY_GRADE = {
  'Play Group': ['Language', 'Mathematical', 'Environmental', 'Psychomotor', 'Creative'],
  'Pre-Primary 1': ['Language', 'Mathematical', 'Environmental', 'Psychomotor', 'Creative'],
  'Pre-Primary 2': ['Language', 'Mathematical', 'Environmental', 'Psychomotor', 'Creative'],
  'Grade 1': ['English', 'Kiswahili', 'Mathematics', 'Environmental Activities', 'Hygiene and Nutrition', 'Religious Education', 'Creative Arts'],
  'Grade 2': ['English', 'Kiswahili', 'Mathematics', 'Environmental Activities', 'Hygiene and Nutrition', 'Religious Education', 'Creative Arts'],
  'Grade 3': ['English', 'Kiswahili', 'Mathematics', 'Environmental Activities', 'Hygiene and Nutrition', 'Religious Education', 'Creative Arts'],
  'Grade 4': ['English', 'Kiswahili', 'Mathematics', 'Science and Technology', 'Social Studies', 'Religious Education', 'Creative Arts', 'Physical and Health Education'],
  'Grade 5': ['English', 'Kiswahili', 'Mathematics', 'Science and Technology', 'Social Studies', 'Religious Education', 'Creative Arts', 'Physical and Health Education', 'Agriculture and Nutrition'],
  'Grade 6': ['English', 'Kiswahili', 'Mathematics', 'Science and Technology', 'Social Studies', 'Religious Education', 'Creative Arts', 'Physical and Health Education', 'Agriculture and Nutrition'],
  'Grade 7': ['English', 'Kiswahili', 'Mathematics', 'Integrated Science', 'Health Education', 'Pre-Technical Studies', 'Social Studies', 'Religious Education', 'Creative Arts and Sports', 'Business Studies', 'Agriculture', 'Computer Science'],
  'Grade 8': ['English', 'Kiswahili', 'Mathematics', 'Integrated Science', 'Health Education', 'Pre-Technical Studies', 'Social Studies', 'Religious Education', 'Creative Arts and Sports', 'Business Studies', 'Agriculture', 'Computer Science'],
  'Grade 9': ['English', 'Kiswahili', 'Mathematics', 'Integrated Science', 'Health Education', 'Pre-Technical Studies', 'Social Studies', 'Religious Education', 'Creative Arts and Sports', 'Business Studies', 'Agriculture', 'Computer Science'],
  'Grade 10': ['English', 'Kiswahili', 'Mathematics', 'Biology', 'Chemistry', 'Physics', 'History', 'Geography', 'Religious Education', 'Business Studies', 'Computer Studies', 'Agriculture'],
  'Grade 11': ['English', 'Kiswahili', 'Mathematics', 'Biology', 'Chemistry', 'Physics', 'History', 'Geography', 'Religious Education', 'Business Studies', 'Computer Studies', 'Agriculture'],
  'Grade 12': ['English', 'Kiswahili', 'Mathematics', 'Biology', 'Chemistry', 'Physics', 'History', 'Geography', 'Religious Education', 'Business Studies', 'Computer Studies', 'Agriculture'],
};

/* ============================================================
   Cache settings (same React Query approach as the teacher and bursar pages)
   ============================================================ */
const STALE_TIME = 60_000;               // data counts as fresh for 1 minute
const CACHE_TIME = 24 * 60 * 60 * 1000;  // keep the last good copy in memory for 24 hours
const EMPTY_LIST = [];
const EMPTY_MAP = {};
const DEFAULT_GRADING = { isCustom: false, rules: [] };
const DEFAULT_SKILLS_CONFIG = { categories: [], proficiencyLevels: [], requireEvidenceNotes: false };

// Admin cache entries are keyed by the signed-in user, so one account never
// sees another account's saved data on a shared computer.
// 'school-settings' and 'pupils' are shared with the Students page,
// 'exams' with Events & Exams.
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
const isTransient = (e) => !e?.response || e.response.status >= 500;

const fmtSavedAt = (ts) =>
  ts ? new Date(ts).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '';

const oldest = (...stamps) => {
  const s = stamps.filter(Boolean);
  return s.length ? Math.min(...s) : 0;
};

const classRank = (name) => (CLASS_ORDER.indexOf(name) !== -1 ? CLASS_ORDER.indexOf(name) : 999);
const sortByClassOrder = (classes) => [...classes].sort((a, b) => classRank(a) - classRank(b));

const isBlank = (v) => v === '' || v === null || v === undefined;
const round1 = (n) => Math.round(n * 10) / 10;
// A mark is valid when it is a number from 0 to the maximum
const validMark = (v, max) => !isBlank(v) && Number.isFinite(Number(v)) && Number(v) >= 0 && Number(v) <= max;

// Paper maths: each paper contributes (score ÷ max) × weight. Papers not yet
// entered contribute nothing, so the total is only complete when all are in.
const weightedMark = (papers, scores) => papers.reduce((sum, pp) => (
  validMark(scores[pp.name], pp.maxMarks)
    ? sum + (Number(scores[pp.name]) / pp.maxMarks) * (Number(pp.weight) || 0)
    : sum
), 0);
const paperComplete = (papers, scores) => papers.every((pp) => validMark(scores[pp.name], pp.maxMarks));
const paperEntriesFor = (papers, scores) => papers
  .filter((pp) => validMark(scores[pp.name], pp.maxMarks))
  .map((pp) => ({ name: pp.name, score: Number(scores[pp.name]), maxMarks: pp.maxMarks, weight: pp.weight }));

/* ============================================================
   Fetchers — same requests as the old loadAllData() / loadSkillsConfig().
   They throw on failure, so React Query keeps the last good copy.
   ============================================================ */
const fetchSchoolSettings = async () => {
  const res = await api.get('/school/settings');
  if (!(res.data?.success && res.data?.data)) throw new Error(res.data?.message || 'Failed to load school settings');
  return res.data.data;
};

const fetchPupils = async () => {
  const res = await api.get('/pupils');
  if (!res.data?.success) throw new Error(res.data?.message || 'Failed to load students');
  return res.data.data || [];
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

const fetchSkillsConfig = async () => {
  try {
    const res = await api.get('/school/skills-config');
    if (res.data?.success && res.data.data) {
      return {
        categories: res.data.data.categories || [],
        proficiencyLevels: res.data.data.proficiencyLevels || [],
        requireEvidenceNotes: !!res.data.data.requireEvidenceNotes
      };
    }
    return null; // not configured: defaults are used
  } catch (err) {
    console.warn('Using default skills config');
    if (isTransient(err)) throw err; // keep the saved config
    return null;
  }
};

// Skills for one class / stream / term, grouped by student (as loadSkillsForClass did)
const fetchSkillsMap = async (params) => {
  const res = await api.get('/skills', { params });
  const map = {};
  if (res.data?.success) {
    (res.data.data || []).forEach(sk => {
      const sid = sk.pupilId?._id || sk.pupilId;
      if (!map[sid]) map[sid] = [];
      map[sid].push(sk);
    });
  }
  return map;
};

/* ---------- Small status UI ---------- */
const SavedDataNotice = ({ offline, savedAt }) => (
  <div className="bg-amber-50 border border-amber-200 text-amber-800 rounded-lg px-4 py-2 text-sm flex items-center gap-2 mb-4">
    <FiWifiOff className="w-4 h-4 flex-shrink-0" />
    <span>
      {`${offline ? "You're offline." : "Couldn't reach the server."} Showing saved data${savedAt ? ` from ${fmtSavedAt(savedAt)}` : ''}. Marks can't be saved until you're back online.`}
    </span>
  </div>
);

const LoadProblem = ({ offline, onRetry }) => (
  <div className="bg-white rounded-xl shadow-md p-8 mb-6 text-center">
    {offline
      ? <FiWifiOff className="w-12 h-12 mx-auto text-amber-500 mb-3" />
      : <FiAlertCircle className="w-12 h-12 mx-auto text-red-500 mb-3" />}
    <h3 className="font-bold text-gray-800 mb-1">{offline ? "You're offline" : 'Could not load results data'}</h3>
    <p className="text-sm text-gray-500 mb-4">
      {offline
        ? 'There is no saved copy of the classes, students and results yet. Connect to the internet, then try again.'
        : 'Check your internet connection, then try again.'}
    </p>
    <button onClick={onRetry} className="bg-green-600 hover:bg-green-700 text-white px-4 py-2 rounded-lg text-sm font-semibold">
      Try again
    </button>
  </div>
);

const ModifyRecords = () => {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  // Global Data (cached — replaces loadAllData / loadSkillsConfig)
  const queryClient = useQueryClient();
  const scope = useCacheScope();

  /* ---------- Slow-network gate ---------- */
  const { isLowEnd, networkType } = useNetworkInfo();
  const slowNet = isLowEnd && ['slow-2g', '2g'].includes(networkType);

  const resultsKey = adminKey(scope, 'results');

  const settingsQuery = useQuery({
    queryKey: adminKey(scope, 'school-settings'),
    queryFn: fetchSchoolSettings,
    ...cacheOptions(slowNet),
    placeholderData: (prev) => prev,
  });
  const pupilsQuery = useQuery({
    queryKey: adminKey(scope, 'pupils'),
    queryFn: fetchPupils,
    ...cacheOptions(slowNet),
    placeholderData: (prev) => prev,
  });
  const resultsQuery = useQuery({
    queryKey: resultsKey,
    queryFn: fetchResults,
    ...cacheOptions(slowNet),
    placeholderData: (prev) => prev,
  });
  const examsQuery = useQuery({
    queryKey: adminKey(scope, 'exams'),
    queryFn: fetchExams,
    ...cacheOptions(slowNet),
    placeholderData: (prev) => prev,
  });
  const skillsConfigQuery = useQuery({
    queryKey: adminKey(scope, 'skills-config'),
    queryFn: fetchSkillsConfig,
    ...cacheOptions(slowNet),
    placeholderData: (prev) => prev,
  });

  const schoolInfo = settingsQuery.data ?? null;
  const learners = pupilsQuery.data ?? EMPTY_LIST;
  const globalResults = resultsQuery.data ?? EMPTY_LIST;
  const exams = examsQuery.data ?? EMPTY_LIST;

  const coreQueries = [settingsQuery, pupilsQuery, resultsQuery, examsQuery];
  const loading = coreQueries.some((q) => q.isLoading);
  const refreshing = coreQueries.some((q) => q.isFetching);
  const offline = coreQueries.some((q) => q.isPaused) || isOffline();
  const dataUnavailable = !loading && coreQueries.some((q) => q.data === undefined && (q.isError || q.isPaused));
  const showSavedNotice = !dataUnavailable && coreQueries.some((q) => q.isError || q.isPaused);
  const savedAt = oldest(...coreQueries.map((q) => q.dataUpdatedAt));

  // Autosave writes straight into the cached results, as it did into state before
  const setGlobalResults = (updater) =>
    queryClient.setQueryData(resultsKey, (old) => updater(old || []));

  // Tabs
  const [activeTab, setActiveTab] = useState('academic');

  // Filters
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
  const [selectedClass, setSelectedClass] = useState('');
  const [selectedSubject, setSelectedSubject] = useState('');
  const [selectedPaper, setSelectedPaper] = useState(''); // paper being uploaded (multi-paper subjects)
  const [selectedStream, setSelectedStream] = useState('');
  const [selectedTerm, setSelectedTerm] = useState('');
  const [selectedExamType, setSelectedExamType] = useState('');
  const [selectedExamName, setSelectedExamName] = useState('');
  const [searchTerm, setSearchTerm] = useState('');

  // Available options
  const availableClasses = useMemo(
    () => sortByClassOrder((schoolInfo?.classes || []).filter(c => c.isActive !== false).map(c => c.name)),
    [schoolInfo]
  );
  const [availableSubjects, setAvailableSubjects] = useState([]);
  const [availableStreams, setAvailableStreams] = useState([]);
  const [availableTerms] = useState(['Term 1', 'Term 2', 'Term 3']);
  const availableExamTypes = useMemo(
    () => [...new Set(exams.map(e => e.type).filter(Boolean))],
    [exams]
  );
  const [availableExamNames, setAvailableExamNames] = useState([]);

  // Local Edits & Save Status
  const [localScores, setLocalScores] = useState({});
  const [localPaperScores, setLocalPaperScores] = useState({}); // { pupilId: { paperName: value } }
  const [saveStatus, setSaveStatus] = useState({});
  const saveTimeouts = useRef({});
  const [savingAll, setSavingAll] = useState(false);

  // 🆕 Custom Grading State
  const customGrading = schoolInfo?.gradingSystem || DEFAULT_GRADING;

  // Skills States
  const skillsConfig = skillsConfigQuery.data ?? DEFAULT_SKILLS_CONFIG;

  // Skills for the selected class / stream / term (cached — replaces loadSkillsForClass).
  // No placeholderData: another class's skills must never show under this class.
  const skillsYear = new Date().getFullYear();
  const skillsStream = selectedStream === 'all' ? undefined : selectedStream;
  const skillsKey = adminKey(scope, 'skills', selectedClass, skillsStream ?? '', skillsYear, selectedTerm);
  const skillsQuery = useQuery({
    queryKey: skillsKey,
    queryFn: () => fetchSkillsMap({ class: selectedClass, stream: skillsStream, year: skillsYear, term: selectedTerm }),
    ...cacheOptions(slowNet),
    enabled: activeTab === 'skills' && !!selectedClass && !!selectedTerm,
  });
  const skillsData = skillsQuery.data ?? EMPTY_MAP;
  const skillsLoading = skillsQuery.isFetching && skillsQuery.data === undefined;
  const skillsUnavailable = skillsQuery.data === undefined && (skillsQuery.isError || skillsQuery.isPaused);
  // Adding / editing / deleting a skill updates the cached map directly (as before)
  const setSkillsData = (updater) =>
    queryClient.setQueryData(skillsKey, (old) => updater(old || {}));
  const [showSkillModal, setShowSkillModal] = useState(false);
  const [skillTargetStudent, setSkillTargetStudent] = useState(null);
  const [editingSkill, setEditingSkill] = useState(null);
  const [skillForm, setSkillForm] = useState({ category: '', skillName: '', proficiency: '', notes: '' });

  const competencyLevels = [
    { level: 'Exceeding Expectation (EE)', minScore: 80, maxScore: 100, color: 'bg-purple-100 text-purple-800' },
    { level: 'Meeting Expectation (ME)', minScore: 60, maxScore: 79, color: 'bg-green-100 text-green-800' },
    { level: 'Approaching Expectation (AE)', minScore: 40, maxScore: 59, color: 'bg-blue-100 text-blue-800' },
    { level: 'Below Expectation (BE)', minScore: 20, maxScore: 39, color: 'bg-yellow-100 text-yellow-800' },
    { level: 'Well Below Expectation (WBE)', minScore: 0, maxScore: 19, color: 'bg-red-100 text-red-800' }
  ];

  // 🆕 Helper: Resolve Competency using Custom Grading if active
  const getCompetencyFromMarks = (marks) => {
    if (marks === null || marks === undefined || marks === '') return null;
    const score = parseFloat(marks);
    if (isNaN(score)) return null;

    // A band covers its min up to (not including) max + 1, so 79.5 counts in 60–79.
    const inBand = (min, max) => score >= min && score < max + 1;

    // Use custom grading if enabled
    if (customGrading.isCustom && customGrading.rules.length > 0) {
      const sorted = [...customGrading.rules].sort((a, b) => b.maxScore - a.maxScore);
      const match = sorted.find(r => inBand(r.minScore, r.maxScore));
      if (match) {
        return {
          level: match.grade,
          color: 'bg-gray-100 text-gray-800', // Default bg for table display
          description: match.description
        };
      }
      return null;
    }

    // Fallback to standard CBE
    return competencyLevels.find(l => inBand(l.minScore, l.maxScore));
  };

  // ===== DATA LOADING (handled by the cached queries above) =====
  const handleRefresh = async () => {
    if (isOffline()) {
      toast.error("You're offline — showing saved data");
      return;
    }
    const outcomes = await Promise.all([...coreQueries.map((q) => q.refetch()), skillsConfigQuery.refetch()]);
    if (outcomes.some((r) => r.isError)) toast.error('Could not refresh — showing last saved data');
    else toast.success('Data loaded');
  };

  const handleRetry = () => {
    coreQueries.forEach((q) => q.refetch());
  };

  // Same "Data loaded" message as before, once this visit's data is ready
  const announcedRef = useRef(false);
  useEffect(() => {
    if (!announcedRef.current && !loading && !dataUnavailable && pupilsQuery.data !== undefined) {
      announcedRef.current = true;
      toast.success('Data loaded');
    }
  }, [loading, dataUnavailable, pupilsQuery.data]);

  // Marks changed: other views of results (student results / career pop-ups,
  // report card history) refetch the next time they open.
  const invalidateResultViews = () => {
    queryClient.invalidateQueries({ queryKey: adminKey(scope, 'pupil-results') });
    queryClient.invalidateQueries({ queryKey: adminKey(scope, 'term-history') });
  };

  // Skills changed: the dashboard's skills coverage and career insights use them
  const refreshSkillViews = () => {
    queryClient.invalidateQueries({ queryKey: adminKey(scope, 'dashboard') });
    queryClient.invalidateQueries({ queryKey: adminKey(scope, 'pupil-skills') });
  };

  // ===== DERIVED FILTER DATA (Memoized to prevent unnecessary resets) =====
  const filteredExamsByType = useMemo(() => {
    if (!selectedExamType) return [];
    // Only exams this class sits (older exams without classes apply to every class)
    return exams.filter(e => e.type === selectedExamType && (!selectedClass || examCoversClass(e, selectedClass)));
  }, [selectedExamType, exams, selectedClass]);

  // 🆕 The exam being marked, and how marks are entered for the chosen subject
  const selectedExam = useMemo(() => exams.find(e =>
    e.type === selectedExamType && e.title === selectedExamName && e.term === selectedTerm &&
    Number(e.year) === Number(selectedYear) && (!selectedClass || examCoversClass(e, selectedClass))
  ) || null, [exams, selectedExamType, selectedExamName, selectedTerm, selectedYear, selectedClass]);

  const marksPlan = useMemo(() => (
    selectedExam && selectedClass && selectedSubject
      ? examSubjectPlan(selectedExam, selectedClass, selectedSubject, schoolInfo)
      : { mode: selectedExam?.assessmentMode === 'papers' ? 'papers' : 'single', papers: null }
  ), [selectedExam, selectedClass, selectedSubject, schoolInfo]);
  const papers = marksPlan.papers; // null = one mark out of 100

  // The paper being uploaded: the chosen one, or the first paper by default
  const activePaperObj = useMemo(() => (
    papers ? (papers.find(p => p.name === selectedPaper) || papers[0]) : null
  ), [papers, selectedPaper]);

  useEffect(() => {
    setAvailableExamNames([...new Set(filteredExamsByType.map(e => e.title).filter(Boolean))]);
    // Don't reset selectedExamName unless absolutely necessary
  }, [filteredExamsByType]);

  const classHasStreams = useCallback((className) => {
    const classData = schoolInfo?.classes?.find(c => c.name === className);
    return !!classData?.streams && classData.streams.length > 1; // one stream = no stream choice
  }, [schoolInfo]);

  useEffect(() => {
    if (selectedClass) {
      const learnersInClass = learners.filter(l => l.class === selectedClass);
      const streams = [...new Set(learnersInClass.map(l => l.stream).filter(Boolean))];
      const hasStreams = classHasStreams(selectedClass);
      setAvailableStreams(hasStreams ? streams : []);
    } else {
      setAvailableStreams([]);
    }
  }, [selectedClass, learners, classHasStreams]);

  useEffect(() => {
    if (!selectedClass) {
      setAvailableSubjects([]);
      return;
    }
    // Subjects set up for this class in School Settings (old fixed list if none yet)
    const configured = classSubjects(schoolInfo, selectedClass).map(s => s.name);
    const baseSubjects = configured.length ? configured : (CBE_SUBJECTS_BY_GRADE[selectedClass] || []);
    const resultSubjects = globalResults.filter(r => r.pupilId?.class === selectedClass || r.class === selectedClass)
                                       .map(r => r.subject);

    // An exam with its own subject list shows those (plus any already marked)
    const examOwn = selectedExam ? examSubjectsForClass(selectedExam, selectedClass) : null;
    if (examOwn) {
      const marked = globalResults
        .filter(r => (r.pupilId?.class === selectedClass || r.class === selectedClass) && r.examName === selectedExam.title
          && r.term === selectedExam.term && Number(r.year) === Number(selectedExam.year))
        .map(r => r.subject);
      setAvailableSubjects([...new Set([...examOwn, ...marked])].filter(Boolean));
      return;
    }

    const examSubjects = exams.filter(e => e.class === selectedClass || e.classes?.includes(selectedClass))
                               .flatMap(e => examSubjectsForClass(e, selectedClass) || e.subjects || []);
    const extras = [...new Set([...examSubjects, ...resultSubjects])].filter(s => s && !baseSubjects.includes(s)).sort();
    setAvailableSubjects([...new Set([...baseSubjects, ...extras])].filter(Boolean));
  }, [selectedClass, exams, globalResults, schoolInfo, selectedExam]);

  // Check if exam has started
  const isExamStarted = useCallback((examType, examName, term, year) => {
    if (!examType || !examName || !term || !year) return true;
    const targetExam = exams.find(e =>
      e.type === examType && e.title === examName && e.term === term && Number(e.year) === Number(year)
      && (!selectedClass || examCoversClass(e, selectedClass))
    );
    if (!targetExam || !targetExam.startDateTime) return true;
    return new Date() >= new Date(targetExam.startDateTime);
  }, [exams, selectedClass]);

  const canEdit = isAdmin && isExamStarted(selectedExamType, selectedExamName, selectedTerm, selectedYear);

  // ===== ACTIVE RESULTS (only depends on filters, not globalResults directly) =====
  const activeResults = useMemo(() => {
    if (!selectedClass || !selectedSubject || !selectedTerm || !selectedExamName) return [];

    let filteredLearnersList = learners.filter(l => l.class === selectedClass);
    if (selectedStream && selectedStream !== 'all' && classHasStreams(selectedClass)) {
      filteredLearnersList = filteredLearnersList.filter(l => l.stream === selectedStream);
    }

    const matchingResults = globalResults.filter(r => {
      const isSameExam = (r.examName === selectedExamName) && (r.term === selectedTerm) && (Number(r.year) === Number(selectedYear));
      const isSameSubject = r.subject === selectedSubject;
      return isSameExam && isSameSubject;
    });

    const resultsMap = new Map();
    matchingResults.forEach(r => {
      const pid = r.pupilId?._id || r.pupilId;
      resultsMap.set(pid, r);
    });

    return filteredLearnersList.map(learner => {
      const existingResult = resultsMap.get(learner._id);
      return {
        _id: existingResult?._id,
        pupilId: learner._id,
        learnerName: learner.name,
        admNo: learner.admNo,
        stream: learner.stream || '',
        class: learner.class,
        marks: existingResult?.marks ?? '',
        // Paper marks saved with the result (Configured Papers Mode), for every paper
        paperScores: Object.fromEntries((existingResult?.papers || []).map(pp => [pp.name, pp.score])),
        competencyLevel: existingResult?.competencyLevel || '',
        examType: selectedExamType,
        examName: selectedExamName,
        term: selectedTerm,
        year: selectedYear
      };
    });
  }, [selectedClass, selectedSubject, selectedTerm, selectedExamName, selectedYear, selectedStream, learners, globalResults, selectedExamType, classHasStreams]);

  // SAFE: Only reset local scores when filters change (not on globalResults update)
  const filterSignature = `${selectedClass}|${selectedSubject}|${selectedPaper}|${selectedTerm}|${selectedExamName}|${selectedYear}|${selectedStream}`;
  const lastFilterSignature = useRef(filterSignature);

  useEffect(() => {
    if (lastFilterSignature.current !== filterSignature) {
      lastFilterSignature.current = filterSignature;
      const initialScores = {};
      activeResults.forEach(r => {
        initialScores[r.pupilId] = r.marks;
      });
      setLocalScores(initialScores);
      setLocalPaperScores({});
      setSaveStatus({});
    }
  }, [filterSignature, activeResults]);

  // ===== SAVE LOGIC =====
  const handleScoreChange = (pupilId, value) => {
    if (value === '' || value === null || value === undefined) {
      setLocalScores(prev => ({ ...prev, [pupilId]: '' }));
      setSaveStatus(prev => ({ ...prev, [pupilId]: null }));
      return;
    }
    const numValue = parseFloat(value);
    if (!isNaN(numValue) && numValue >= 0 && numValue <= 100) {
      setLocalScores(prev => ({ ...prev, [pupilId]: numValue }));
      setSaveStatus(prev => ({ ...prev, [pupilId]: null }));
    } else if (!isNaN(numValue) && numValue > 100) {
      toast.error('Marks are out of 100', { id: 'mark-max' });
    }
  };

  // Paper marks for one learner: what is typed, otherwise what is saved
  const paperScoresFor = (result) => ({ ...(result.paperScores || {}), ...(localPaperScores[result.pupilId] || {}) });

  const handlePaperChange = (pupilId, paper, value) => {
    if (!isBlank(value)) {
      const n = Number(value);
      if (!Number.isFinite(n) || n < 0) return;
      if (n > paper.maxMarks) {
        toast.error(`${paper.name} is marked out of ${paper.maxMarks}`, { id: 'paper-max' });
        return;
      }
    }
    setLocalPaperScores(prev => ({ ...prev, [pupilId]: { ...(prev[pupilId] || {}), [paper.name]: value } }));
    setSaveStatus(prev => ({ ...prev, [pupilId]: null }));
  };

  // The learner's subject mark out of 100, as a whole number.
  // Papers: sum of (score / max x contribution) once every paper is in.
  // If only the final mark was stored (no paper marks), that saved mark is shown.
  const markOf = (result) => {
    if (papers) {
      const scores = paperScoresFor(result);
      if (paperComplete(papers, scores)) return Math.round(weightedMark(papers, scores));
      const anyEntered = papers.some(pp => !isBlank(scores[pp.name]));
      return !anyEntered && !isBlank(result.marks) ? Math.round(Number(result.marks)) : null;
    }
    const v = localScores[result.pupilId] !== undefined ? localScores[result.pupilId] : result.marks;
    return isBlank(v) || isNaN(parseFloat(v)) ? null : parseFloat(v);
  };

  const buildResultData = (result, marks, paperEntries, assessed = true) => ({
    pupilId: result.pupilId,
    subject: selectedSubject,
    marks,
    // A subject with papers is only assessed once every paper is in
    competencyLevel: assessed ? (getCompetencyFromMarks(marks)?.level || 'Not Assessed') : 'Not Assessed',
    class: selectedClass,
    stream: selectedStream || result.stream || '',
    examType: selectedExamType || 'End of Term',
    examName: selectedExamName || 'Exam',
    term: selectedTerm,
    year: parseInt(selectedYear, 10),
    updatedBy: user?.name || 'Admin',
    ...(paperEntries ? { papers: paperEntries, assessmentMode: 'papers' } : {}),
  });

  // Create or update one result
  const persistResult = async (result, resultData) => {
    if (result._id) {
      const res = await api.put(`/results/${result._id}`, resultData);
      return res.data?.data;
    }
    const res = await api.post('/results', { ...resultData, createdBy: user?.name || 'Admin' });
    return res.data?.data;
  };

  const saveRow = async (result, marks, paperEntries, assessed = true) => {
    if (isOffline()) {
      setSaveStatus(prev => ({ ...prev, [result.pupilId]: 'error' }));
      toast.error(`You're offline — marks for ${result.learnerName} NOT saved. They stay in the box; save again when you're back online.`);
      return;
    }

    setSaveStatus(prev => ({ ...prev, [result.pupilId]: 'saving' }));

    try {
      const resultData = buildResultData(result, marks, paperEntries, assessed);
      const savedResult = await persistResult(result, resultData);

      // Update global cache silently (paper marks included, so every paper shows on both sides)
      setGlobalResults(prev => {
        const exists = prev.find(r => r._id === (savedResult?._id || result._id));
        if (exists) return prev.map(r => r._id === exists._id ? { ...r, ...resultData, _id: exists._id } : r);
        return [...prev, { ...resultData, _id: savedResult?._id || Date.now().toString() }];
      });
      invalidateResultViews();

      setSaveStatus(prev => ({ ...prev, [result.pupilId]: 'saved' }));

      if (saveTimeouts.current[result.pupilId]) clearTimeout(saveTimeouts.current[result.pupilId]);
      saveTimeouts.current[result.pupilId] = setTimeout(() => {
        setSaveStatus(prev => {
          const newState = { ...prev };
          if (newState[result.pupilId] === 'saved') delete newState[result.pupilId];
          return newState;
        });
      }, 3000);

    } catch (error) {
      console.error('Auto-save failed:', error);
      setSaveStatus(prev => ({ ...prev, [result.pupilId]: 'error' }));
      toast.error(`Failed to auto-save marks for ${result.learnerName}.`);
    }
  };

  const handleBlurAutoSave = async (result, value) => {
    if (!canEdit) return;
    const marks = parseFloat(value);
    if (isNaN(marks) || marks < 0 || marks > 100) return;
    if (marks === result.marks) return;
    await saveRow(result, marks, null);
  };

  // Paper mode: the chosen paper is saved on leaving its box. The other papers'
  // saved marks are sent along, so nothing already uploaded is lost.
  const handlePaperBlur = async (result) => {
    if (!canEdit || !papers || !activePaperObj) return;
    const scores = paperScoresFor(result);
    const typed = scores[activePaperObj.name];
    if (isBlank(typed)) return;
    if (!validMark(typed, activePaperObj.maxMarks)) {
      setSaveStatus(prev => ({ ...prev, [result.pupilId]: 'incomplete' }));
      return;
    }
    if (Number(typed) === Number(result.paperScores?.[activePaperObj.name])) return; // unchanged
    await saveRow(
      result,
      Math.round(weightedMark(papers, scores)),
      paperEntriesFor(papers, scores),
      paperComplete(papers, scores)
    );
  };

  const handleSaveAllChanges = async () => {
    if (!canEdit) return toast.error('Cannot save. Check permissions or exam start time.');
    if (isOffline()) return toast.error("You're offline — nothing saved. Reconnect and try again.");
    setSavingAll(true);
    let savedCount = 0;
    let errorCount = 0;
    let incompleteCount = 0;

    for (const result of activeResults) {
      let marks;
      let paperEntries = null;
      let assessed = true;
      if (papers) {
        const scores = paperScoresFor(result);
        const typed = scores[activePaperObj.name];
        if (isBlank(typed) || Number(typed) === Number(result.paperScores?.[activePaperObj.name])) continue;
        if (!validMark(typed, activePaperObj.maxMarks)) { incompleteCount++; continue; }
        marks = Math.round(weightedMark(papers, scores));
        paperEntries = paperEntriesFor(papers, scores);
        assessed = paperComplete(papers, scores);
      } else {
        const newMarks = localScores[result.pupilId];
        if (newMarks === result.marks || newMarks === '' || newMarks === undefined) continue;
        marks = parseFloat(newMarks);
        if (isNaN(marks) || marks < 0 || marks > 100) continue;
      }

      try {
        await persistResult(result, buildResultData(result, marks, paperEntries, assessed));
        savedCount++;
      } catch (error) { errorCount++; }
    }

    if (incompleteCount > 0) {
      toast(`${incompleteCount} learner(s) skipped — enter a valid mark for ${activePaperObj?.name || 'the paper'} to save them.`);
    }
    if (savedCount > 0) {
      toast.success(`Saved ${savedCount} result(s)`);
      invalidateResultViews();
      await handleRefresh();
    } else if (errorCount > 0) {
      toast.error(`Failed to save ${errorCount} result(s)`);
    } else if (incompleteCount === 0) {
      toast('No changes to save');
    }
    setSavingAll(false);
  };

  // ===== SKILLS =====
  // Skills for the selected class load through the cached skillsQuery above.

  const handleOpenSkillModal = (student, skill = null) => {
    setSkillTargetStudent(student);
    setEditingSkill(skill);
    if (skill) {
      setSkillForm({ category: skill.category, skillName: skill.skill || skill.skillName, proficiency: skill.proficiency, notes: skill.notes || skill.evidence || '' });
    } else {
      setSkillForm({ category: '', skillName: '', proficiency: '', notes: '' });
    }
    setShowSkillModal(true);
  };

  const handleSaveSkill = async () => {
    if (!skillForm.category) return toast.error('Select category');
    if (!skillForm.skillName.trim()) return toast.error('Enter skill name');
    if (!skillForm.proficiency) return toast.error('Select proficiency');
    if (isOffline()) return toast.error("You're offline — skill NOT saved. Reconnect and try again.");

    try {
      const payload = {
        ...skillForm, skill: skillForm.skillName, skillName: skillForm.skillName,
        pupilId: skillTargetStudent._id, term: selectedTerm, year: new Date().getFullYear()
      };

      let res;
      if (editingSkill) res = await api.put(`/skills/${editingSkill._id}`, payload);
      else res = await api.post('/skills', payload);

      if (res.data?.success) {
        toast.success(editingSkill ? 'Skill updated' : 'Skill added');
        setShowSkillModal(false);
        setSkillsData(prev => {
          const existing = prev[skillTargetStudent._id] || [];
          if (editingSkill) return { ...prev, [skillTargetStudent._id]: existing.map(s => s._id === editingSkill._id ? res.data.data : s) };
          return { ...prev, [skillTargetStudent._id]: [...existing, res.data.data] };
        });
        refreshSkillViews();
      } else { toast.error(res.data?.message || 'Failed'); }
    } catch (err) { toast.error('Failed to save skill'); }
  };

  const handleDeleteSkill = async (studentId, skillId) => {
    if (!window.confirm('Delete this skill?')) return;
    if (isOffline()) return toast.error("You're offline — skill NOT deleted. Reconnect and try again.");
    try {
      const res = await api.delete(`/skills/${skillId}`);
      if (res.data?.success) {
        toast.success('Skill deleted');
        setSkillsData(prev => ({ ...prev, [studentId]: (prev[studentId] || []).filter(s => s._id !== skillId) }));
        refreshSkillViews();
      }
    } catch (err) { toast.error('Failed to delete'); }
  };

  const resetFilters = () => {
    setSelectedClass(''); setSelectedSubject(''); setSelectedPaper(''); setSelectedStream('');
    setSelectedTerm(''); setSelectedExamType(''); setSelectedExamName('');
    setSearchTerm('');
  };

  const filteredBySearch = activeResults.filter(r =>
    searchTerm === '' || r.learnerName?.toLowerCase().includes(searchTerm.toLowerCase()) || r.admNo?.toString().includes(searchTerm)
  );

  const filteredLearnersForSkills = learners.filter(l => {
    if (selectedClass && l.class !== selectedClass) return false;
    if (selectedStream && selectedStream !== 'all' && l.stream !== selectedStream) return false;
    if (searchTerm) return l.name?.toLowerCase().includes(searchTerm.toLowerCase()) || l.admNo?.toString().includes(searchTerm);
    return true;
  });

  const years = [2023, 2024, 2025, 2026, 2027];

  // ===== 🆕 SUBJECT ANALYSIS (includes marks typed but not yet saved) =====
  const renderAnalysis = () => {
    const marks = activeResults.map(markOf).filter((m) => m !== null);
    const total = activeResults.length;
    const sum = marks.reduce((a, b) => a + b, 0);
    const mean = marks.length ? round1(sum / marks.length) : null;
    const highest = marks.length ? Math.max(...marks) : null;
    const lowest = marks.length ? Math.min(...marks) : null;

    const levels = customGrading.isCustom && customGrading.rules.length
      ? [...customGrading.rules].sort((a, b) => b.maxScore - a.maxScore).map((r) => ({
        name: r.grade,
        style: { backgroundColor: `${r.color || '#333333'}20`, color: r.color || '#333333', borderColor: r.color || '#333333' },
      }))
      : competencyLevels.map((l) => ({ name: l.level, className: l.color }));
    const counts = {};
    marks.forEach((m) => {
      const lv = getCompetencyFromMarks(m)?.level || 'No grade';
      counts[lv] = (counts[lv] || 0) + 1;
    });
    if (counts['No grade']) levels.push({ name: 'No grade', className: 'bg-gray-100 text-gray-600' });

    const paperMeans = papers ? papers.map((pp) => {
      const vals = activeResults.map((r) => paperScoresFor(r)[pp.name]).filter((v) => validMark(v, pp.maxMarks)).map(Number);
      const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
      return { name: pp.name, max: pp.maxMarks, n: vals.length, mean: avg === null ? null : round1(avg), pct: avg === null ? null : Math.round((avg / pp.maxMarks) * 100) };
    }) : [];

    const tiles = [
      { label: 'Marks entered', value: `${marks.length}/${total}` },
      { label: 'Mean', value: mean === null ? '—' : mean },
      { label: 'Highest', value: highest === null ? '—' : highest },
      { label: 'Lowest', value: lowest === null ? '—' : lowest },
    ];

    return (
      <div className="bg-white rounded-lg shadow-md p-4 mb-4">
        <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
          <h3 className="font-semibold text-gray-800 flex items-center gap-2">
            <FiBarChart2 className="text-green-600" /> Subject analysis — {selectedSubject}
          </h3>
          <span className="text-xs text-gray-500">
            {selectedClass}{selectedStream && selectedStream !== 'all' ? ` ${selectedStream}` : ''} · {selectedExamName} · out of 100
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {tiles.map((t) => (
            <div key={t.label} className="rounded-lg bg-gray-50 border border-gray-100 px-3 py-2">
              <p className="text-[11px] uppercase tracking-wide text-gray-500 font-semibold">{t.label}</p>
              <p className="text-xl font-bold text-gray-800">{t.value}</p>
            </div>
          ))}
        </div>

        {marks.length > 0 && (
          <div className="mt-3">
            <p className="text-xs font-semibold text-gray-600 mb-1.5">Learners per level</p>
            <div className="flex flex-wrap gap-2">
              {levels.map((lv) => (
                <span key={lv.name} className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-full border ${lv.className || ''}`} style={lv.style}>
                  {lv.name}
                  <strong>{counts[lv.name] || 0}</strong>
                  <span className="opacity-70">({Math.round(((counts[lv.name] || 0) / marks.length) * 100)}%)</span>
                </span>
              ))}
            </div>
          </div>
        )}

        {paperMeans.length > 0 && (
          <div className="mt-3">
            <p className="text-xs font-semibold text-gray-600 mb-1.5">Paper averages</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {paperMeans.map((pm) => (
                <div key={pm.name} className="flex items-center gap-2 text-xs">
                  <span className="w-40 truncate text-gray-700" title={pm.name}>{pm.name}</span>
                  <div className="flex-1 h-2 rounded-full bg-gray-100 overflow-hidden">
                    <div className="h-full bg-cyan-500" style={{ width: `${pm.pct || 0}%` }} />
                  </div>
                  <span className="w-24 text-right tabular-nums text-gray-600">
                    {pm.mean === null ? '—' : `${pm.mean}/${pm.max}`}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
        <p className="text-[11px] text-gray-400 mt-3">Includes marks typed on this page that are not saved yet.</p>
      </div>
    );
  };

  return (
    <Layout title="Modify Class Results" subtitle="Edit or update student assessment results">

      <div className="flex justify-end mb-4">
        <button onClick={handleRefresh} disabled={refreshing} className="bg-blue-600 hover:bg-blue-700 text-white rounded-lg flex items-center gap-2 px-4 py-2 text-sm disabled:opacity-50">
          <FiRefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} /> {refreshing ? 'Refreshing...' : 'Refresh Data'}
        </button>
      </div>

      {dataUnavailable && <LoadProblem offline={offline} onRetry={handleRetry} />}
      {showSavedNotice && <SavedDataNotice offline={offline} savedAt={savedAt} />}

      {!isAdmin && (
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 mb-6 flex items-start gap-3">
          <FiLock className="w-5 h-5 text-blue-600 flex-shrink-0 mt-0.5" />
          <div><h3 className="font-semibold text-blue-800">View Only Mode</h3><p className="text-sm text-blue-700">Only administrators can edit results and skills.</p></div>
        </div>
      )}

      {isAdmin && (
        <div className="bg-green-50 border border-green-200 rounded-xl p-4 mb-6 flex items-start gap-3">
          <FiAward className="w-5 h-5 text-green-600 flex-shrink-0 mt-0.5" />
          <div><h3 className="font-semibold text-green-800">Administrator Access</h3><p className="text-sm text-green-700">Changes save automatically when you click away. However, you cannot edit marks before the exam has started.</p></div>
        </div>
      )}

      <div className="bg-gradient-to-r from-green-600 to-blue-600 rounded-xl p-5 mb-6 text-white">
        <div className="flex items-center gap-3">
          <FiEdit2 className="w-8 h-8" />
          <div><h2 className="text-xl font-bold">Modify Class Data</h2><p className="text-sm opacity-90">Select criteria to instantly edit scores or talents</p></div>
        </div>
      </div>

      <div className="flex border-b border-gray-200 mb-4">
        <button onClick={() => setActiveTab('academic')} className={`px-4 py-2 text-sm font-medium border-b-2 flex items-center gap-2 ${activeTab === 'academic' ? 'border-green-600 text-green-600' : 'border-transparent text-gray-500'}`}>
          <FiBookOpen className="w-4 h-4" /> Academic Results
        </button>
        <button onClick={() => setActiveTab('skills')} className={`px-4 py-2 text-sm font-medium border-b-2 flex items-center gap-2 ${activeTab === 'skills' ? 'border-purple-600 text-purple-600' : 'border-transparent text-gray-500'}`}>
          <FiStar className="w-4 h-4" /> Skills & Talents
        </button>
      </div>

      {activeTab === 'academic' && (
        <>
          <div className="bg-white rounded-xl shadow-md p-6 mb-6">
            <h2 className="text-lg font-bold text-gray-800 mb-4 flex items-center gap-2">
              <FiFilter className="text-green-600" /> Select Criteria
            </h2>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
              <select value={selectedYear} onChange={(e) => setSelectedYear(parseInt(e.target.value))} className="input-field text-sm py-2">
                {years.map(year => <option key={year} value={year}>{year}</option>)}
              </select>

              <select value={selectedClass} onChange={(e) => setSelectedClass(e.target.value)} className="input-field text-sm py-2">
                <option value="">Select Class</option>
                {availableClasses.map(cls => <option key={cls} value={cls}>{cls}</option>)}
              </select>

              {selectedClass && classHasStreams(selectedClass) && (
                <select value={selectedStream} onChange={(e) => setSelectedStream(e.target.value)} className="input-field text-sm py-2">
                  <option value="">All Streams</option>
                  {availableStreams.map(stream => <option key={stream} value={stream}>{stream}</option>)}
                </select>
              )}

              <select value={selectedTerm} onChange={(e) => setSelectedTerm(e.target.value)} className="input-field text-sm py-2">
                <option value="">Term</option>
                {availableTerms.map(term => <option key={term} value={term}>{term}</option>)}
              </select>

              <select value={selectedExamType} onChange={(e) => setSelectedExamType(e.target.value)} className="input-field text-sm py-2">
                <option value="">Exam Type</option>
                {availableExamTypes.map(type => <option key={type} value={type}>{type}</option>)}
              </select>

              <select value={selectedExamName} onChange={(e) => setSelectedExamName(e.target.value)} className="input-field text-sm py-2" disabled={!selectedExamType}>
                <option value="">{!selectedExamType ? 'Select type first' : 'Exam Name'}</option>
                {availableExamNames.map(name => <option key={name} value={name}>{name}</option>)}
              </select>

              <select value={selectedSubject} onChange={(e) => { setSelectedSubject(e.target.value); setSelectedPaper(''); }} className="input-field text-sm py-2" disabled={!selectedClass}>
                <option value="">Select Subject</option>
                {availableSubjects.map(sub => <option key={sub} value={sub}>{sub}</option>)}
              </select>

              {/* Paper filter: shown only for subjects marked in more than one paper */}
              {papers && papers.length > 1 && (
                <select value={activePaperObj?.name || ''} onChange={(e) => setSelectedPaper(e.target.value)} className="input-field text-sm py-2 border-cyan-300">
                  {papers.map(pp => <option key={pp.name} value={pp.name}>Paper: {pp.name}</option>)}
                </select>
              )}
            </div>

            <div className="flex gap-3 mt-4">
              <button onClick={resetFilters} className="bg-gray-500 text-white px-4 py-2 rounded-lg text-sm hover:bg-gray-600">RESET FILTERS</button>
            </div>
          </div>

          {selectedExamName && !canEdit && (
            <div className="bg-yellow-50 border border-yellow-200 rounded-xl p-4 mb-4 flex items-center gap-3">
              <FiClock className="w-5 h-5 text-yellow-600" />
              <p className="text-sm text-yellow-800 font-medium">
                The exam <strong>{selectedExamName}</strong> has not started yet. You can view but cannot edit results until {new Date(exams.find(e => e.title === selectedExamName)?.startDateTime).toLocaleString()}.
              </p>
            </div>
          )}

          {!loading && activeResults.length > 0 && (
            <div className="bg-white rounded-lg shadow-md p-3 mb-4">
              <div className="relative">
                <FiSearch className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" />
                <input type="text" placeholder="Search by name or admission..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} className="w-full pl-10 pr-4 py-2 border rounded-lg text-sm focus:ring-2 focus:ring-blue-500" />
              </div>
            </div>
          )}

          {/* 🆕 Subject analysis for the chosen class, exam and subject */}
          {!loading && activeResults.length > 0 && renderAnalysis()}

          {!loading && activeResults.length > 0 && filteredBySearch.length > 0 && (
            <div className="bg-white rounded-lg shadow-md overflow-hidden">
              <div className="p-3 bg-gray-50 border-b flex justify-between items-center flex-wrap gap-2">
                <h3 className="font-semibold text-gray-800">
                  {selectedClass} - {selectedSubject} ({filteredBySearch.length} students)
                  {selectedStream && selectedStream !== 'all' && ` | Stream: ${selectedStream}`}
                  {selectedTerm && ` | ${selectedTerm}`}
                  {selectedExamName && ` | ${selectedExamName}`}
                </h3>
                {selectedExam && (
                  <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold ${marksPlan.mode === 'papers' ? 'bg-cyan-100 text-cyan-800' : 'bg-gray-200 text-gray-700'}`}>
                    <FiLayers className="w-3 h-3" /> {marksPlan.mode === 'papers' ? 'Configured Papers Mode' : 'Single Paper Mode'}
                  </span>
                )}
              </div>

              {papers ? (
                <div className="px-3 py-2 bg-cyan-50 border-b border-cyan-100 text-xs text-cyan-900 flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-semibold">{selectedSubject} is marked in {papers.length} papers:</span>
                  {papers.map((pp) => <span key={pp.name}>{pp.name} ({pp.weight}%)</span>)}
                  <span className="text-cyan-700">· Final mark = sum of (score ÷ max × contribution)</span>
                  <span className="ml-auto font-semibold">Uploading now: {activePaperObj?.name}</span>
                </div>
              ) : marksPlan.mode === 'papers' && (
                <div className="px-3 py-2 bg-gray-50 border-b text-xs text-gray-600">
                  {selectedSubject} has one paper in this exam: enter one mark out of 100.
                </div>
              )}

              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead className="bg-gray-50 border-b">
                    <tr>
                      <th className="px-4 py-3 text-left text-sm font-semibold text-gray-700">#</th>
                      <th className="px-4 py-3 text-left text-sm font-semibold text-gray-700">Student Name</th>
                      <th className="px-4 py-3 text-left text-sm font-semibold text-gray-700">Admission No</th>
                      <th className="px-4 py-3 text-left text-sm font-semibold text-gray-700">Stream</th>
                      {papers ? (
                        <>
                          {papers.map((pp) => (
                            <th key={pp.name} className={`px-3 py-3 text-center text-sm font-semibold whitespace-nowrap ${pp.name === activePaperObj?.name ? 'text-cyan-800 bg-cyan-50' : 'text-gray-700'}`}>
                              {pp.name}
                              <span className="block text-[10px] font-normal text-gray-500">out of {pp.maxMarks} · {pp.weight}%</span>
                            </th>
                          ))}
                          <th className="px-4 py-3 text-center text-sm font-semibold text-gray-700 w-28">Final /100</th>
                        </>
                      ) : (
                        <th className="px-4 py-3 text-center text-sm font-semibold text-gray-700 w-36">Score (%)</th>
                      )}
                      <th className="px-4 py-3 text-left text-sm font-semibold text-gray-700">Competency Level</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {filteredBySearch.map((result, index) => {
                      const currentScore = localScores[result.pupilId] !== undefined ? localScores[result.pupilId] : result.marks;
                      const mark = markOf(result);
                      const competency = getCompetencyFromMarks(mark);
                      const status = saveStatus[result.pupilId];
                      const statusIcon = (
                        <div className="absolute -right-6 top-1/2 transform -translate-y-1/2 flex items-center justify-center w-5 h-5">
                          {status === 'saving' && <div className="animate-spin rounded-full h-3 w-3 border-b-2 border-gray-400"></div>}
                          {status === 'saved' && <FiCheck className="text-green-500 w-5 h-5 font-bold" />}
                          {status === 'error' && <FiAlertCircle className="text-red-500 w-5 h-5" />}
                          {status === 'incomplete' && (
                            <span title="Enter a valid mark for this paper"><FiClock className="text-amber-500 w-4 h-4" /></span>
                          )}
                        </div>
                      );
                      const inputCls = `px-2 py-1.5 text-center text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 ${!canEdit ? 'bg-gray-100 cursor-not-allowed text-gray-500' : ''}`;
                      const scores = papers ? paperScoresFor(result) : null;
                      const pending = papers ? papers.filter(pp => !validMark(scores[pp.name], pp.maxMarks)).length : 0;

                      return (
                        <tr key={result.pupilId} className="hover:bg-gray-50">
                          <td className="px-4 py-3 text-sm text-gray-500">{index + 1}</td>
                          <td className="px-4 py-3 text-sm font-medium text-gray-800">{result.learnerName}</td>
                          <td className="px-4 py-3 text-sm text-gray-600">{result.admNo}</td>
                          <td className="px-4 py-3 text-sm text-gray-600">{result.stream || '-'}</td>
                          {papers ? (
                            <>
                              {/* Every paper is shown. Only the chosen paper can be typed in; the rest show what is saved. */}
                              {papers.map((pp) => {
                                const isActive = pp.name === activePaperObj?.name;
                                return (
                                  <td key={pp.name} className={`px-2 py-3 text-center ${isActive ? 'bg-cyan-50/50' : ''}`}>
                                    {isActive ? (
                                      <input
                                        type="number" min="0" max={pp.maxMarks} step="any"
                                        value={scores[pp.name] ?? ''}
                                        onChange={(e) => handlePaperChange(result.pupilId, pp, e.target.value)}
                                        onBlur={() => handlePaperBlur(result)}
                                        aria-label={`${result.learnerName} ${pp.name}`}
                                        className={`w-20 ${inputCls}`}
                                        placeholder="-"
                                        disabled={!canEdit}
                                      />
                                    ) : (
                                      <span className={`text-sm ${isBlank(scores[pp.name]) ? 'text-gray-300' : 'text-gray-800 font-medium'}`}>
                                        {isBlank(scores[pp.name]) ? '—' : scores[pp.name]}
                                      </span>
                                    )}
                                  </td>
                                );
                              })}
                              <td className="px-4 py-3 text-center">
                                <div className="relative inline-flex items-center justify-center">
                                  <span className={`text-sm font-bold ${mark === null ? 'text-gray-300' : 'text-gray-800'}`}>{mark === null ? '—' : mark}</span>
                                  {statusIcon}
                                </div>
                              </td>
                            </>
                          ) : (
                            <td className="px-4 py-3 text-center">
                              <div className="relative inline-flex items-center justify-center">
                                <input
                                  type="number" min="0" max="100" step="1"
                                  value={currentScore}
                                  onChange={(e) => handleScoreChange(result.pupilId, e.target.value)}
                                  onBlur={(e) => handleBlurAutoSave(result, e.target.value)}
                                  aria-label={`${result.learnerName} score`}
                                  className={`w-24 ${inputCls}`}
                                  placeholder="-"
                                  disabled={!canEdit}
                                />
                                {statusIcon}
                              </div>
                            </td>
                          )}
                          <td className="px-4 py-3 text-sm">
                            {competency ? (
                              <span className={`px-2 py-1 text-xs rounded-full ${customGrading.isCustom ? 'border border-gray-300' : competency.color}`}>
                                {competency.level}
                              </span>
                            ) : (
                              <span className="text-gray-400 text-sm">
                                {papers ? (pending > 0 ? `${pending} paper${pending === 1 ? '' : 's'} to enter` : 'Enter all papers') : 'Enter score'}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {canEdit && filteredBySearch.length > 0 && (
                <div className="p-4 bg-gray-50 border-t flex justify-between items-center flex-wrap gap-2">
                  <div className="text-xs text-gray-500">Auto-save is active. Use this button as a failsafe.</div>
                  <button onClick={handleSaveAllChanges} disabled={savingAll} className="bg-green-600 hover:bg-green-700 text-white px-6 py-2 rounded-lg text-sm font-semibold flex items-center gap-2 disabled:opacity-50">
                    <FiSave className="w-4 h-4" /> {savingAll ? 'SAVING ALL...' : 'SAVE ALL CHANGES'}
                  </button>
                </div>
              )}
            </div>
          )}

          {!loading && (!selectedClass || !selectedSubject || !selectedTerm || !selectedExamName) && (
             <div className="bg-blue-50 rounded-xl p-8 text-center border border-blue-100">
               <FiFilter className="w-12 h-12 text-blue-400 mx-auto mb-3" />
               <p className="text-gray-600">Select Class, Term, Exam and Subject above to instantly view and edit scores.</p>
             </div>
          )}

          {!loading && selectedClass && selectedSubject && selectedTerm && selectedExamName && activeResults.length === 0 && (
            <div className="bg-yellow-50 rounded-xl p-8 text-center">
              <FiFileText className="w-12 h-12 text-yellow-500 mx-auto mb-3" />
              <p className="text-gray-600">No learners found for the selected criteria.</p>
            </div>
          )}

          {/* 🆕 Custom Grading Guide */}
          <div className="mt-6 bg-white rounded-lg shadow-md p-4">
            <h4 className="text-sm font-semibold text-gray-800 mb-3">
              {customGrading.isCustom ? 'School Custom Grading Levels' : 'CBE Competency Levels Guide'}
            </h4>
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
              {(customGrading.isCustom && customGrading.rules.length > 0
                ? customGrading.rules.map(r => ({ ...r, level: r.grade, color: r.color }))
                : competencyLevels
              ).map((level, i) => (
                <div key={i} className="text-center">
                  <span
                    className="px-3 py-1 text-xs rounded-full border"
                    style={{
                      backgroundColor: `${level.color || '#333'}20`,
                      color: level.color || '#333',
                      borderColor: level.color || '#333'
                    }}
                  >
                    {level.level}
                  </span>
                  <p className="text-xs text-gray-500 mt-1">
                    {level.description || (level.minScore !== undefined ? `${level.minScore}-${level.maxScore}%` : '')}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      {activeTab === 'skills' && (
        <>
          <div className="bg-white rounded-xl shadow-md p-6 mb-6">
            <h2 className="text-lg font-bold text-gray-800 mb-4 flex items-center gap-2">
              <FiFilter className="text-purple-600" /> Select Class & Term to Manage Skills
            </h2>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
              <select value={selectedClass} onChange={(e) => setSelectedClass(e.target.value)} className="input-field text-sm py-2">
                <option value="">Select Class</option>
                {availableClasses.map(cls => <option key={cls} value={cls}>{cls}</option>)}
              </select>
              {selectedClass && classHasStreams(selectedClass) && (
                <select value={selectedStream} onChange={(e) => setSelectedStream(e.target.value)} className="input-field text-sm py-2">
                  <option value="">All Streams</option>
                  {availableStreams.map(stream => <option key={stream} value={stream}>{stream}</option>)}
                </select>
              )}
              <select value={selectedTerm} onChange={(e) => setSelectedTerm(e.target.value)} className="input-field text-sm py-2">
                <option value="">Term</option>
                {availableTerms.map(term => <option key={term} value={term}>{term}</option>)}
              </select>
            </div>
          </div>

          {selectedClass && selectedTerm && (
            <div className="bg-white rounded-lg shadow-md overflow-hidden">
              <div className="p-3 bg-gray-50 border-b flex items-center justify-between">
                <h2 className="text-base font-bold text-gray-800">
                  Skills & Talents Directory ({selectedClass})
                  {skillsLoading && <span className="ml-2 text-xs font-normal text-gray-400">Loading…</span>}
                  {skillsUnavailable && (
                    <span className="ml-2 text-xs font-normal text-amber-600">
                      Couldn't load skills{offline ? " — you're offline" : ''}
                    </span>
                  )}
                </h2>
                <div className="relative">
                  <FiSearch className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-3 h-3" />
                  <input type="text" placeholder="Search student..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} className="pl-8 pr-3 py-1 border border-gray-300 rounded-lg text-sm w-full md:w-64" />
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50">
                    <tr>
                      <th className="px-4 py-3 text-left text-xs font-medium text-gray-500">Student Name</th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-gray-500">Adm</th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 w-1/2">Recorded Talents / Skills</th>
                      <th className="px-4 py-3 text-center text-xs font-medium text-gray-500">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200">
                    {filteredLearnersForSkills.map((student) => {
                      const sSkills = skillsData[student._id] || [];
                      return (
                        <tr key={student._id} className="hover:bg-gray-50">
                          <td className="px-4 py-3 text-xs font-medium text-gray-800">{student.name}</td>
                          <td className="px-4 py-3 text-xs text-gray-600">{student.admNo}</td>
                          <td className="px-4 py-3 text-xs">
                            <div className="flex flex-wrap gap-1.5">
                              {sSkills.length === 0 ? (
                                <span className="text-gray-400 italic">No skills recorded</span>
                              ) : (
                                sSkills.map(sk => (
                                  <div key={sk._id} className="group relative bg-purple-50 border border-purple-200 rounded-lg px-2 py-1 flex flex-col">
                                    <div className="flex items-center gap-1">
                                      <span className="font-semibold text-purple-900">{sk.skill || sk.skillName}</span>
                                      <span className="text-purple-600 text-[10px] uppercase font-bold">({sk.proficiency})</span>
                                    </div>
                                    <div className="text-[9px] text-gray-500 flex items-center gap-1 mt-0.5">
                                      <FiUser className="w-2.5 h-2.5" /> {sk.recordedByName || 'Admin/Teacher'}
                                    </div>
                                    <div className="hidden group-hover:flex items-center gap-1 ml-2 absolute right-1 top-1 bg-purple-50 rounded pl-1">
                                      <button onClick={() => handleOpenSkillModal(student, sk)} className="text-blue-600 hover:text-blue-800 p-0.5"><FiEdit2 className="w-3 h-3" /></button>
                                      <button onClick={() => handleDeleteSkill(student._id, sk._id)} className="text-red-600 hover:text-red-800 p-0.5"><FiTrash2 className="w-3 h-3" /></button>
                                    </div>
                                  </div>
                                ))
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-center">
                            <button onClick={() => handleOpenSkillModal(student)} className="bg-purple-100 hover:bg-purple-200 text-purple-700 px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1">
                              <FiPlus className="w-3 h-3" /> Add Skill
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {showSkillModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-[70] p-2">
          <div className="bg-white rounded-xl p-5 w-full max-w-md">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-bold text-gray-800">{editingSkill ? 'Edit Skill' : 'Add Skill'}</h3>
              <button onClick={() => setShowSkillModal(false)} className="text-gray-500 hover:text-gray-700"><FiX className="w-5 h-5" /></button>
            </div>
            <div className="text-xs text-gray-500 mb-3">Student: <strong>{skillTargetStudent?.name}</strong></div>
            <div className="space-y-3">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Category *</label>
                <select value={skillForm.category} onChange={(e) => setSkillForm(prev => ({ ...prev, category: e.target.value }))} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm">
                  <option value="">Select</option>
                  {(skillsConfig.categories?.length > 0 ? skillsConfig.categories.map(c => c.name) : DEFAULT_SKILL_CATEGORIES).map(c => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Skill Name *</label>
                <input type="text" value={skillForm.skillName} onChange={(e) => setSkillForm(prev => ({ ...prev, skillName: e.target.value }))} placeholder="e.g., Football, Coding" className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm" autoFocus />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Proficiency *</label>
                <select value={skillForm.proficiency} onChange={(e) => setSkillForm(prev => ({ ...prev, proficiency: e.target.value }))} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm">
                  <option value="">Select</option>
                  {(skillsConfig.proficiencyLevels?.length > 0 ? skillsConfig.proficiencyLevels.map(l => l.name) : DEFAULT_PROFICIENCY_LEVELS).map(l => (
                    <option key={l} value={l}>{l}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Notes {skillsConfig.requireEvidenceNotes && '*'}</label>
                <textarea value={skillForm.notes} onChange={(e) => setSkillForm(prev => ({ ...prev, notes: e.target.value }))} placeholder="Brief note" rows="2" className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm" />
              </div>
            </div>
            <div className="flex gap-2 mt-5">
              <button onClick={() => setShowSkillModal(false)} className="flex-1 bg-gray-200 text-gray-700 py-2 rounded-lg text-sm">Cancel</button>
              <button onClick={handleSaveSkill} className="flex-1 bg-purple-600 text-white py-2 rounded-lg text-sm hover:bg-purple-700">{editingSkill ? 'Update' : 'Add'}</button>
            </div>
          </div>
        </div>
      )}
    </Layout>
  );
};

export default ModifyRecords;