// src/components/admin/UpdateResults.jsx
import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import Layout from '../common/Layout';
import api from '../../services/api';
import toast from 'react-hot-toast';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useDeviceDetection, useResponsiveClasses } from '../../hooks/useDeviceDetection';
import {
  FiSearch, FiFilter, FiSave, FiBookOpen, FiLayers,
  FiClock, FiAlertCircle, FiLock, FiRefreshCw, FiCheck,
  FiStar, FiPlus, FiTrash2, FiEdit2, FiX, FiUser, FiCalendar
} from 'react-icons/fi';
import { useAuth } from '../../context/AuthContext';
import {
  classSubjects, examCoversClass, examSubjectPlan, examSubjectsForClass,
} from '../../utils/curriculum';

const CLASS_ORDER = [
  'Play Group', 'Pre-Primary 1', 'Pre-Primary 2',
  'Grade 1', 'Grade 2', 'Grade 3', 'Grade 4', 'Grade 5', 'Grade 6',
  'Grade 7', 'Grade 8', 'Grade 9', 'Grade 10', 'Grade 11', 'Grade 12'
];

const TERMS = ['Term 1', 'Term 2', 'Term 3'];

const DEFAULT_SKILL_CATEGORIES = [
  'Sports', 'Music', 'Drama', 'Art & Design', 'Leadership',
  'ICT', 'Agriculture', 'Home Science', 'Debate',
  'Community Service', 'Technical/Practical'
];
const DEFAULT_PROFICIENCY_LEVELS = [
  'Beginner', 'Developing', 'Proficient', 'Advanced', 'Exceptional'
];

// Used only for classes that have no subject set-up yet
// (School Settings → Subjects & papers holds each class's subjects)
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

const isBlank = (v) => v === '' || v === null || v === undefined;
const validMark = (v, max) => !isBlank(v) && Number.isFinite(Number(v)) && Number(v) >= 0 && Number(v) <= max;
// Final marks are shown (and saved) as whole numbers, rounded to the nearest
const roundMark = (v) => (v === null || v === undefined || Number.isNaN(Number(v)) ? null : Math.round(Number(v)));

// Pupils are listed with the smallest admission number at the top. The compare is number-aware,
// so 2 comes before 10 (and ADM-9 before ADM-10); pupils with no admission number go last.
const byAdmNo = (a, b) => {
  const aBlank = isBlank(a.admNo);
  const bBlank = isBlank(b.admNo);
  if (aBlank || bBlank) {
    if (aBlank && bBlank) return (a.name || '').localeCompare(b.name || '');
    return aBlank ? 1 : -1;
  }
  const byNumber = String(a.admNo).trim().localeCompare(String(b.admNo).trim(), undefined, { numeric: true, sensitivity: 'base' });
  return byNumber || (a.name || '').localeCompare(b.name || '');
};

// Paper maths: each paper contributes (score ÷ max) × weight. Unentered papers add nothing.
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
   Fetcher — single cached config bundle
   ============================================================ */
const fetchConfigBundle = async () => {
  const [schoolRes, skillsCfgRes, studentsRes, examsRes] = await Promise.all([
    api.get('/school/settings').catch(() => ({ data: { success: false } })),
    api.get('/school/skills-config').catch(() => ({ data: { success: false } })),
    api.get('/pupils').catch(() => ({ data: { data: [] } })),
    api.get('/exams').catch(() => ({ data: { success: false, data: [] } })),
  ]);

  const school = schoolRes.data?.success ? schoolRes.data.data : null;
  const skillsCfg = skillsCfgRes.data?.success ? skillsCfgRes.data.data : null;
  const students = studentsRes.data?.data || [];
  const exams = examsRes.data?.success ? (examsRes.data.data || []) : [];
  return { school, skillsCfg, students, exams };
};

const UpdateResults = () => {
  const { user } = useAuth();
  const deviceInfo = useDeviceDetection();
  const responsive = useResponsiveClasses(deviceInfo);
  const queryClient = useQueryClient();

  const { isLowEnd, networkType } = deviceInfo;
  const slowNet = isLowEnd && ['slow-2g', '2g'].includes(networkType);

  /* ---------- Cached config bundle ---------- */
  const {
    data: configBundle,
    isLoading: configLoading,
    isError: configError,
  } = useQuery({
    queryKey: ['admin', 'results-config'],
    queryFn: fetchConfigBundle,
    staleTime: 5 * 60 * 1000,
    enabled: !slowNet,
    placeholderData: (prev) => prev,
  });

  const schoolInfoRaw = configBundle?.school || null;
  const skillsConfigRaw = configBundle?.skillsCfg || null;
  const exams = configBundle?.exams || [];
  const students = configBundle?.students || [];

  const schoolInfo = schoolInfoRaw || { name: '', classes: [], streams: [] };
  const skillsConfig = {
    categories: skillsConfigRaw?.categories || [],
    proficiencyLevels: skillsConfigRaw?.proficiencyLevels || [],
    requireEvidenceNotes: !!skillsConfigRaw?.requireEvidenceNotes,
  };
  const customGrading = schoolInfoRaw?.gradingSystem || { isCustom: false, rules: [] };

  /* ---------- Derived dropdowns ---------- */
  const availableClasses = useMemo(() => {
    const classRank = (name) => (CLASS_ORDER.indexOf(name) === -1 ? 999 : CLASS_ORDER.indexOf(name));
    const activeClassNames = (schoolInfo.classes || []).filter(c => c.isActive !== false).map(c => c.name);
    const sorted = [...activeClassNames].sort((a, b) => classRank(a) - classRank(b));
    if (sorted.length === 0) {
      const fallback = ['Play Group', 'Pre-Primary 1', 'Pre-Primary 2', 'Grade 1', 'Grade 2', 'Grade 3', 'Grade 4', 'Grade 5', 'Grade 6', 'Grade 7', 'Grade 8', 'Grade 9'];
      return fallback.sort((a, b) => classRank(a) - classRank(b));
    }
    return sorted;
  }, [schoolInfo]);

  const availableExamTypes = useMemo(() => [...new Set(exams.map(e => e.type).filter(Boolean))], [exams]);

  /* ---------- Writable state ---------- */
  const [activeTab, setActiveTab] = useState('academic');
  const [selectedClass, setSelectedClass] = useState('');
  const [selectedStream, setSelectedStream] = useState('');
  const [selectedTerm, setSelectedTerm] = useState('');
  const [selectedExamType, setSelectedExamType] = useState('');
  const [selectedExamName, setSelectedExamName] = useState('');
  const [selectedSubject, setSelectedSubject] = useState('');
  const [selectedPaper, setSelectedPaper] = useState(''); // paper being uploaded (multi-paper subjects)
  const [searchTerm, setSearchTerm] = useState('');

  const [studentScores, setStudentScores] = useState({});
  const [localPaperScores, setLocalPaperScores] = useState({}); // { pupilId: { paperName: value } }
  const [saveStatus, setSaveStatus] = useState({});
  const saveTimeouts = useRef({});
  const [saving, setSaving] = useState(false);

  const [skillsData, setSkillsData] = useState({});
  const [showSkillModal, setShowSkillModal] = useState(false);
  const [skillTargetStudent, setSkillTargetStudent] = useState(null);
  const [editingSkill, setEditingSkill] = useState(null);
  const [skillForm, setSkillForm] = useState({ category: '', skillName: '', proficiency: '', notes: '' });

  const [selectedExam, setSelectedExam] = useState(null);
  const [canUploadResults, setCanUploadResults] = useState(false);
  const [timeRemaining, setTimeRemaining] = useState(null);
  const [timeWarning, setTimeWarning] = useState(false);
  const [examNotStarted, setExamNotStarted] = useState(false);

  /* ---------- Stream helpers ---------- */
  // Stream choice only applies when a class has MORE than one stream
  const classHasMultipleStreams = (className) => {
    const classData = schoolInfo.classes?.find(c => c.name === className);
    return !!classData?.streams && classData.streams.length > 1;
  };

  const availableStreams = useMemo(() => {
    if (!selectedClass || !classHasMultipleStreams(selectedClass)) return [];
    const classData = schoolInfo.classes?.find(c => c.name === selectedClass);
    return classData?.streams || [];
  }, [selectedClass, schoolInfo]);

  const filteredStudents = useMemo(() => {
    let filtered = [...students];
    if (selectedClass) filtered = filtered.filter(s => s.class === selectedClass);
    if (selectedStream && selectedStream !== 'all' && classHasMultipleStreams(selectedClass)) {
      filtered = filtered.filter(s => s.stream === selectedStream);
    }
    if (searchTerm) {
      const q = searchTerm.toLowerCase();
      filtered = filtered.filter(s =>
        s.name?.toLowerCase().includes(q) || s.admNo?.toString().includes(searchTerm)
      );
    }
    return filtered.sort(byAdmNo); // smallest admission number first
  }, [students, selectedClass, selectedStream, searchTerm, schoolInfo]);

  /* ---------- Reset downstream filters when parents change ---------- */
  useEffect(() => { setSelectedStream(''); }, [selectedClass]);

  useEffect(() => {
    setSelectedExamName('');
    setSelectedExam(null);
    setCanUploadResults(false);
    setExamNotStarted(false);
    setSelectedSubject('');
    setSelectedPaper('');
  }, [selectedExamType, selectedTerm]);

  // Typed-but-unsaved paper marks belong to one subject/paper view: clear them when the view changes
  useEffect(() => {
    setLocalPaperScores({});
    setSaveStatus({});
  }, [selectedClass, selectedSubject, selectedExamName, selectedExamType, selectedTerm]);

  /* ---------- All results (used for the subject list, as in Modify Records) ---------- */
  const { data: allResults } = useQuery({
    queryKey: ['admin', 'results-all'],
    queryFn: async () => {
      const res = await api.get('/results');
      return res.data?.data || [];
    },
    enabled: !slowNet && !!selectedClass,
    staleTime: 30_000,
    placeholderData: (prev) => prev,
  });

  /* ---------- The exam being marked (same rule as Modify Records) ---------- */
  const examForMarks = useMemo(() => exams.find(e =>
    e.type === selectedExamType && e.title === selectedExamName && e.term === selectedTerm &&
    Number(e.year) === Number(new Date().getFullYear()) && (!selectedClass || examCoversClass(e, selectedClass))
  ) || null, [exams, selectedExamType, selectedExamName, selectedTerm, selectedClass]);

  /* ---------- Subjects (same logic as Modify Records) ---------- */
  const availableSubjects = useMemo(() => {
    if (!selectedClass) return [];
    const configured = classSubjects(schoolInfo, selectedClass).map(s => s.name);
    const baseSubjects = configured.length ? configured : (CBE_SUBJECTS_BY_GRADE[selectedClass] || []);
    const isThisClass = (r) => r.pupilId?.class === selectedClass || r.class === selectedClass;
    const resultSubjects = (allResults || []).filter(isThisClass).map(r => r.subject);

    // An exam with its own subject list shows those (plus any already marked)
    const examOwn = examForMarks ? examSubjectsForClass(examForMarks, selectedClass) : null;
    if (examOwn) {
      const marked = (allResults || [])
        .filter(r => isThisClass(r) && r.examName === examForMarks.title
          && r.term === examForMarks.term && Number(r.year) === Number(examForMarks.year))
        .map(r => r.subject);
      return [...new Set([...examOwn, ...marked])].filter(Boolean);
    }

    const examSubjects = exams.filter(e => e.class === selectedClass || e.classes?.includes(selectedClass))
      .flatMap(e => examSubjectsForClass(e, selectedClass) || e.subjects || []);
    const extras = [...new Set([...examSubjects, ...resultSubjects])].filter(s => s && !baseSubjects.includes(s)).sort();
    return [...new Set([...baseSubjects, ...extras])].filter(Boolean);
  }, [selectedClass, exams, allResults, schoolInfo, examForMarks]);

  /* ---------- Papers for the chosen subject ---------- */
  const marksPlan = useMemo(() => (
    examForMarks && selectedClass && selectedSubject
      ? examSubjectPlan(examForMarks, selectedClass, selectedSubject, schoolInfo)
      : { mode: examForMarks?.assessmentMode === 'papers' ? 'papers' : 'single', papers: null }
  ), [examForMarks, selectedClass, selectedSubject, schoolInfo]);

  const papers = marksPlan.papers; // null = one mark out of 100

  // The paper being uploaded: the chosen one, or the first paper by default
  const activePaper = useMemo(() => (
    papers ? (papers.find(p => p.name === selectedPaper) || papers[0]) : null
  ), [papers, selectedPaper]);

  /* ---------- Existing scores query ---------- */
  const scoresKey = ['admin', 'existing-scores', selectedClass, selectedSubject, selectedExamType, selectedExamName, selectedTerm];
  const scoresEnabled = !!selectedClass && !!selectedSubject && !!selectedExamName && !!selectedExamType && !!selectedTerm;

  const { data: existingScores } = useQuery({
    queryKey: scoresKey,
    queryFn: async () => {
      const res = await api.get('/results', {
        params: {
          class: selectedClass,
          subject: selectedSubject,
          examType: selectedExamType,
          examName: selectedExamName,
          term: selectedTerm,
          year: new Date().getFullYear(),
        },
      });
      return res.data?.data || [];
    },
    enabled: scoresEnabled,
    staleTime: 30_000,
    placeholderData: (prev) => prev,
  });

  useEffect(() => {
    if (!existingScores) return;
    const map = {};
    existingScores.forEach(r => {
      const pid = r.pupilId?._id || r.pupilId;
      if (pid) map[pid] = r.marks;
    });
    setStudentScores(map);
  }, [existingScores]);

  // Saved result per learner (carries the saved marks for every paper)
  const savedByPupil = useMemo(() => {
    const m = {};
    (existingScores || []).forEach(r => {
      const pid = r.pupilId?._id || r.pupilId;
      if (pid) m[pid] = r;
    });
    return m;
  }, [existingScores]);

  const rows = useMemo(
    () => filteredStudents.map(s => ({ ...s, dbResult: savedByPupil[s._id] })),
    [filteredStudents, savedByPupil]
  );

  // How many learners already have a saved mark for each paper (shown on the paper picker)
  const paperProgress = useMemo(() => {
    const counts = {};
    if (!papers) return counts;
    papers.forEach(pp => {
      counts[pp.name] = rows.filter(r => validMark(
        (r.dbResult?.papers || []).find(x => x.name === pp.name)?.score, pp.maxMarks
      )).length;
    });
    return counts;
  }, [papers, rows]);

  /* ---------- Existing skills query ---------- */
  const skillsKey = ['admin', 'existing-skills', selectedClass, selectedStream, selectedTerm];
  const skillsEnabled = !!selectedClass && !!selectedTerm;

  const { data: fetchedSkills } = useQuery({
    queryKey: skillsKey,
    queryFn: async () => {
      const res = await api.get('/skills', {
        params: {
          class: selectedClass,
          stream: selectedStream === 'all' ? undefined : selectedStream,
          year: new Date().getFullYear(),
          term: selectedTerm,
        },
      });
      return res.data?.success ? (res.data.data || []) : [];
    },
    enabled: skillsEnabled,
    staleTime: 60_000,
    placeholderData: (prev) => prev,
  });

  useEffect(() => {
    if (!fetchedSkills) return;
    const map = {};
    fetchedSkills.forEach(sk => {
      const sid = sk.pupilId?._id || sk.pupilId;
      if (!map[sid]) map[sid] = [];
      map[sid].push(sk);
    });
    setSkillsData(map);
  }, [fetchedSkills]);

  /* ---------- Exam deadline check ---------- */
  const checkExamUploadDeadline = useCallback((examName, examType) => {
    const exam = exams.find(e => e.title === examName && e.type === examType);
    if (!exam) return true;
    setSelectedExam(exam);
    const now = new Date();
    const startDateTime = new Date(exam.startDateTime);
    const endDateTime = new Date(exam.endDateTime);

    if (now < startDateTime) {
      setCanUploadResults(false);
      setExamNotStarted(true);
      setTimeRemaining(null);
      return false;
    }
    if (now > endDateTime) {
      setCanUploadResults(false);
      setExamNotStarted(false);
      toast.error(`The submission deadline for ${examName} has passed.`);
      return false;
    }
    setCanUploadResults(true);
    setExamNotStarted(false);

    const diffMs = endDateTime - now;
    const diffHrs = Math.floor(diffMs / (1000 * 60 * 60));
    const diffMins = Math.floor((diffMs % 3600000) / 60000);
    setTimeRemaining({ hours: diffHrs, minutes: diffMins });
    setTimeWarning(diffHrs < 1);
    return true;
  }, [exams]);

  useEffect(() => {
    if (selectedExamName && selectedExamType) checkExamUploadDeadline(selectedExamName, selectedExamType);
  }, [selectedExamName, selectedExamType, checkExamUploadDeadline]);

  /* ---------- Paper helpers ---------- */
  // Saved paper marks for a learner, as { paperName: score }
  const savedPaperScores = (student) =>
    Object.fromEntries((student.dbResult?.papers || []).map(pp => [pp.name, pp.score]));

  // What is typed for a paper, otherwise what is saved
  const paperScoresFor = (student) => ({ ...savedPaperScores(student), ...(localPaperScores[student._id] || {}) });

  // The learner's subject mark out of 100, whole number. Only shown once every paper is in;
  // until then it stays blank, unless a mark was saved before papers were introduced.
  const markFor = (student) => {
    if (papers) {
      const scores = paperScoresFor(student);
      if (paperComplete(papers, scores)) return roundMark(weightedMark(papers, scores));
      const typedAny = papers.some(pp => !isBlank(scores[pp.name]));
      return !typedAny && !isBlank(student.dbResult?.marks) ? roundMark(student.dbResult.marks) : null;
    }
    const v = studentScores[student._id];
    return isBlank(v) || isNaN(parseFloat(v)) ? null : parseFloat(v);
  };

  /* ---------- Score handlers ---------- */
  const handleScoreChange = (studentId, value) => {
    setStudentScores(prev => ({ ...prev, [studentId]: value }));
    setSaveStatus(prev => ({ ...prev, [studentId]: null }));
  };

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

  // Writes one learner's result. In paper mode the whole paper set goes with it,
  // so marks already saved for the other papers are kept.
  const saveRow = async (student, marks, paperEntries, assessed = true) => {
    if (!canUploadResults) return;
    setSaveStatus(prev => ({ ...prev, [student._id]: 'saving' }));

    try {
      const payload = {
        pupilId: student._id, subject: selectedSubject, marks,
        examType: selectedExamType, examName: selectedExamName,
        term: selectedTerm, year: new Date().getFullYear(),
        ...(paperEntries ? {
          papers: paperEntries,
          assessmentMode: 'papers',
          competencyLevel: assessed ? (getCompetencyFromMarks(marks)?.level || 'Not Assessed') : 'Not Assessed',
        } : {}),
      };

     // POST creates or updates (open to teachers); PUT is admin-only
const response = await api.post('/results', payload);

      if (response.data.success) {
        setSaveStatus(prev => ({ ...prev, [student._id]: 'saved' }));
        if (saveTimeouts.current[student._id]) clearTimeout(saveTimeouts.current[student._id]);
        saveTimeouts.current[student._id] = setTimeout(() => {
          setSaveStatus(prev => {
            const n = { ...prev };
            delete n[student._id];
            return n;
          });
        }, 3000);
        queryClient.invalidateQueries({ queryKey: scoresKey });
        queryClient.invalidateQueries({ queryKey: ['admin', 'results-all'] });
      } else {
        setSaveStatus(prev => ({ ...prev, [student._id]: 'error' }));
      }
    } catch (error) {
      setSaveStatus(prev => ({ ...prev, [student._id]: 'error' }));
      toast.error('Failed to save');
    }
  };

  const handleBlurAutoSave = async (student, value) => {
    if (!canUploadResults) return;
    const marks = parseFloat(value);
    if (isNaN(marks) || marks < 0 || marks > 100) return;
    if (marks === studentScores[student._id] && student.dbResult?.marks === marks) return; // no change
    await saveRow(student, marks, null);
  };

  // Paper mode: saves the selected paper when the box is left
  const handlePaperBlur = async (student) => {
    if (!canUploadResults || !papers || !activePaper) return;
    const scores = paperScoresFor(student);
    const typed = scores[activePaper.name];
    if (isBlank(typed)) return;
    if (!validMark(typed, activePaper.maxMarks)) {
      setSaveStatus(prev => ({ ...prev, [student._id]: 'incomplete' }));
      return;
    }
    if (Number(typed) === Number(savedPaperScores(student)[activePaper.name])) return; // unchanged

    await saveRow(
      student,
      roundMark(weightedMark(papers, scores)),
      paperEntriesFor(papers, scores),
      paperComplete(papers, scores)
    );
  };

  const handleSubmitAll = async () => {
    if (!canUploadResults) return toast.error('Cannot save. Uploads are currently disabled.');
    setSaving(true);
    const resultsToSave = [];

    for (const student of rows) {
      if (papers) {
        const scores = paperScoresFor(student);
        const typed = scores[activePaper.name];
        if (isBlank(typed) || Number(typed) === Number(savedPaperScores(student)[activePaper.name])) continue;
        if (!validMark(typed, activePaper.maxMarks)) continue;
        const assessed = paperComplete(papers, scores);
        resultsToSave.push({
          pupilId: student._id, subject: selectedSubject, marks: roundMark(weightedMark(papers, scores)),
          examType: selectedExamType, examName: selectedExamName,
          term: selectedTerm, year: new Date().getFullYear(),
          papers: paperEntriesFor(papers, scores), assessmentMode: 'papers',
          competencyLevel: assessed ? (getCompetencyFromMarks(roundMark(weightedMark(papers, scores)))?.level || 'Not Assessed') : 'Not Assessed',
        });
      } else {
        const score = studentScores[student._id];
        if (score && score !== '') {
          const marks = parseFloat(score);
          if (!isNaN(marks) && marks >= 0 && marks <= 100) {
            resultsToSave.push({
              pupilId: student._id, subject: selectedSubject, marks,
              examType: selectedExamType, examName: selectedExamName,
              term: selectedTerm, year: new Date().getFullYear(),
            });
          }
        }
      }
    }

    if (resultsToSave.length === 0) {
      toast.error('No valid results');
      setSaving(false);
      return;
    }
    try {
      const response = await api.post('/results/bulk', { results: resultsToSave });
      if (response.data.success) {
        toast.success('Saved successfully');
        setSaveStatus({});
        setLocalPaperScores({});
        queryClient.invalidateQueries({ queryKey: scoresKey });
        queryClient.invalidateQueries({ queryKey: ['admin', 'results-all'] });
      }
    } catch (error) {
      toast.error('Failed to save');
    } finally {
      setSaving(false);
    }
  };

  /* ---------- Skills CRUD ---------- */
  const handleOpenSkillModal = (student, skill = null) => {
    setSkillTargetStudent(student);
    setEditingSkill(skill);
    if (skill) {
      setSkillForm({
        category: skill.category,
        skillName: skill.skill || skill.skillName,
        proficiency: skill.proficiency,
        notes: skill.notes || skill.evidence || '',
      });
    } else {
      setSkillForm({ category: '', skillName: '', proficiency: '', notes: '' });
    }
    setShowSkillModal(true);
  };

  const handleSaveSkill = async () => {
    if (!skillForm.category) return toast.error('Select category');
    if (!skillForm.skillName.trim()) return toast.error('Enter skill name');
    if (!skillForm.proficiency) return toast.error('Select proficiency');
    if (skillsConfig.requireEvidenceNotes && !skillForm.notes.trim()) return toast.error('Evidence notes required');

    try {
      const payload = {
        ...skillForm,
        skill: skillForm.skillName,
        skillName: skillForm.skillName,
        pupilId: skillTargetStudent._id,
        term: selectedTerm,
        year: new Date().getFullYear(),
      };
      let res;
      if (editingSkill) res = await api.put(`/skills/${editingSkill._id}`, payload);
      else res = await api.post('/skills', payload);

      if (res.data?.success) {
        toast.success(editingSkill ? 'Skill updated' : 'Skill added');
        setShowSkillModal(false);
        setSkillsData(prev => {
          const existing = prev[skillTargetStudent._id] || [];
          if (editingSkill) {
            return { ...prev, [skillTargetStudent._id]: existing.map(s => s._id === editingSkill._id ? res.data.data : s) };
          }
          return { ...prev, [skillTargetStudent._id]: [...existing, res.data.data] };
        });
        queryClient.invalidateQueries({ queryKey: skillsKey });
      } else {
        toast.error(res.data?.message || 'Failed');
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save skill');
    }
  };

  const handleDeleteSkill = async (studentId, skillId) => {
    if (!window.confirm('Delete this skill?')) return;
    try {
      const res = await api.delete(`/skills/${skillId}`);
      if (res.data?.success) {
        toast.success('Skill deleted');
        setSkillsData(prev => ({
          ...prev,
          [studentId]: (prev[studentId] || []).filter(s => s._id !== skillId),
        }));
        queryClient.invalidateQueries({ queryKey: skillsKey });
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to delete');
    }
  };

  /* ---------- Reset ---------- */
  const resetFilters = () => {
    setSelectedClass(''); setSelectedStream(''); setSelectedTerm('');
    setSelectedExamType(''); setSelectedExamName(''); setSelectedSubject(''); setSelectedPaper('');
    setSearchTerm(''); setStudentScores({}); setLocalPaperScores({}); setSelectedExam(null);
    setCanUploadResults(false); setSaveStatus({}); setSkillsData({}); setExamNotStarted(false);
    toast.success('Filters reset');
  };

  const handleRefreshAll = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ['admin', 'results-config'] });
    queryClient.invalidateQueries({ queryKey: ['admin', 'results-all'] });
    if (scoresEnabled) queryClient.invalidateQueries({ queryKey: scoresKey });
    if (skillsEnabled) queryClient.invalidateQueries({ queryKey: skillsKey });
    toast.success('Refreshed');
  }, [queryClient, scoresKey, skillsKey, scoresEnabled, skillsEnabled]);

  /* ---------- Helpers ---------- */
  const competencyLevels = [
    { level: 'Exceeding Expectation (EE)', minScore: 80, maxScore: 100, color: 'bg-purple-100 text-purple-800' },
    { level: 'Meeting Expectation (ME)', minScore: 60, maxScore: 79, color: 'bg-green-100 text-green-800' },
    { level: 'Approaching Expectation (AE)', minScore: 40, maxScore: 59, color: 'bg-blue-100 text-blue-800' },
    { level: 'Below Expectation (BE)', minScore: 20, maxScore: 39, color: 'bg-yellow-100 text-yellow-800' },
    { level: 'Well Below Expectation (WBE)', minScore: 0, maxScore: 19, color: 'bg-red-100 text-red-800' },
  ];

  // A band covers its min up to (not including) max + 1, so 79.5 counts in 60–79
  const getCompetencyFromMarks = (marks) => {
    if (marks === null || marks === undefined || marks === '') return null;
    const score = parseFloat(marks);
    if (isNaN(score)) return null;
    const inBand = (min, max) => score >= min && score < max + 1;
    if (customGrading.isCustom && customGrading.rules.length > 0) {
      const sorted = [...customGrading.rules].sort((a, b) => b.maxScore - a.maxScore);
      const match = sorted.find(r => inBand(r.minScore, r.maxScore));
      if (match) {
        return { level: match.grade, color: 'bg-gray-100 text-gray-800', description: match.description };
      }
      return null;
    }
    return competencyLevels.find(l => inBand(l.minScore, l.maxScore));
  };

  const getSubjectGridCols = () =>
    deviceInfo.isMobile ? 'grid-cols-2'
      : deviceInfo.isTablet ? 'grid-cols-3'
        : 'grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6';

  const getFilterGridCols = () =>
    deviceInfo.isMobile ? 'grid-cols-1'
      : deviceInfo.isTablet ? 'grid-cols-2'
        : 'grid-cols-2 md:grid-cols-3 lg:grid-cols-5';

  /* ---------- Loading / error ---------- */
  if (configLoading && !slowNet) {
    return (
      <Layout title="Update Class Results" subtitle="Record learner competencies">
        <div className="flex justify-center items-center h-64">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-green-600" />
        </div>
      </Layout>
    );
  }

  if (configError) {
    return (
      <Layout title="Update Class Results" subtitle="Record learner competencies">
        <div className="text-center py-16">
          <FiAlertCircle className="w-14 h-14 mx-auto text-red-500 mb-3" />
          <h3 className="font-bold text-gray-800 mb-1">Could not load results page</h3>
          <p className="text-sm text-gray-500 mb-4">Check your connection and try again.</p>
          <button
            onClick={() => queryClient.invalidateQueries({ queryKey: ['admin', 'results-config'] })}
            className="bg-green-600 hover:bg-green-700 text-white px-4 py-2 rounded-lg text-sm font-semibold"
          >
            Try again
          </button>
        </div>
      </Layout>
    );
  }

  /* ---------- Save / Reset placement ---------- */
  // The results table is on screen once class, subject and exam are chosen
  const showResultsCard = !!(selectedClass && selectedSubject && selectedExamName);

  // Reset sits at the top (in the results table header). Where that header is not on screen
  // (Skills tab, or before the table appears) it sits in the filter card heading instead,
  // so it is always reachable.
  const resetButton = (sizeCls) => (
    <button
      onClick={resetFilters}
      className={`bg-gray-500 hover:bg-gray-600 text-white rounded-lg ${sizeCls}`}
    >
      RESET FILTERS
    </button>
  );

  /* ---------- Render ---------- */
  return (
    <Layout title="Update Class Results" subtitle="CBE - Record learner competencies">
      <div className={responsive.textDensity}>

        {/* Header */}
        <div className={`bg-gradient-to-r from-green-600 to-blue-600 rounded-xl ${deviceInfo.isMobile ? 'p-3' : 'p-4'} mb-4 text-white`}>
          <div className={`flex ${deviceInfo.isMobile ? 'flex-col gap-1' : 'items-center gap-3'}`}>
            <div className="flex items-center gap-3">
              <FiBookOpen className={`${deviceInfo.isMobile ? 'w-5 h-5' : 'w-6 h-6'}`} />
              <div>
                <h2 className={`${deviceInfo.isMobile ? 'text-base' : 'text-lg'} font-bold`}>Update Class Data</h2>
                <p className={`${deviceInfo.isMobile ? 'text-[10px]' : 'text-xs'} opacity-90`}>Record academic scores and co-curricular talents</p>
              </div>
            </div>
            {!deviceInfo.isMobile && (
              <button
                onClick={handleRefreshAll}
                className="ml-auto bg-white/20 hover:bg-white/30 text-white px-3 py-1.5 rounded-lg text-sm flex items-center gap-2"
              >
                <FiRefreshCw className="w-4 h-4" /> Refresh
              </button>
            )}
          </div>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-gray-200 mb-4">
          <button
            onClick={() => setActiveTab('academic')}
            className={`px-4 py-2 text-sm font-medium border-b-2 flex items-center gap-2 ${activeTab === 'academic' ? 'border-green-600 text-green-600' : 'border-transparent text-gray-500'}`}
          >
            <FiBookOpen className="w-4 h-4" /> Academic Results
          </button>
          <button
            onClick={() => setActiveTab('skills')}
            className={`px-4 py-2 text-sm font-medium border-b-2 flex items-center gap-2 ${activeTab === 'skills' ? 'border-purple-600 text-purple-600' : 'border-transparent text-gray-500'}`}
          >
            <FiStar className="w-4 h-4" /> Skills & Talents
          </button>
        </div>

        {/* ======================= ACADEMIC TAB ======================= */}
        {activeTab === 'academic' && (
          <>
            {examNotStarted && (
              <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 mb-4 flex items-center gap-2">
                <FiCalendar className="w-4 h-4 text-blue-600" />
                <p className="text-xs text-blue-700 font-medium">This exam has not started yet. Results cannot be uploaded.</p>
              </div>
            )}
            {timeWarning && canUploadResults && (
              <div className="bg-red-50 border border-red-200 rounded-lg p-3 mb-4 flex items-center gap-2">
                <FiAlertCircle className="w-4 h-4 text-red-600" />
                <p className="text-xs text-red-700">Only {timeRemaining?.minutes} minutes remaining!</p>
              </div>
            )}
            {canUploadResults && timeRemaining && !timeWarning && (
              <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 mb-4 flex items-center gap-2">
                <FiClock className="w-4 h-4 text-blue-600" />
                <p className="text-xs text-blue-700">{timeRemaining.hours}h {timeRemaining.minutes}m remaining</p>
              </div>
            )}
            {selectedExamName && !canUploadResults && !examNotStarted && (
              <div className="bg-gray-50 border border-gray-200 rounded-lg p-3 mb-4 flex items-center gap-2">
                <FiLock className="w-4 h-4 text-gray-600" />
                <p className="text-xs text-gray-600">Submission closed. Results are read-only.</p>
              </div>
            )}

            <div className={`bg-white rounded-xl shadow-md ${responsive.cardPadding} mb-4`}>
              <div className="flex items-center justify-between gap-2 mb-3">
                <h2 className={`${responsive.headingSize} font-bold text-gray-800 flex items-center gap-2`}>
                  <FiFilter className="text-green-600" /> Select Criteria
                </h2>
                {!showResultsCard && resetButton('px-3 py-1 text-xs whitespace-nowrap')}
              </div>
              <div className={`grid ${getFilterGridCols()} ${responsive.gridGap}`}>
                <select value={selectedClass} onChange={(e) => setSelectedClass(e.target.value)} className={`input-field ${responsive.textSize} py-2`}>
                  <option value="">Select Class</option>
                  {availableClasses.map(cls => <option key={cls} value={cls}>{cls}</option>)}
                </select>

                {/* Stream ONLY shows if the class has more than one stream */}
                {selectedClass && classHasMultipleStreams(selectedClass) && (
                  <select value={selectedStream} onChange={(e) => setSelectedStream(e.target.value)} className={`input-field ${responsive.textSize} py-2`}>
                    <option value="">Stream</option>
                    <option value="all">All Streams</option>
                    {availableStreams.map(stream => <option key={stream} value={stream}>{stream}</option>)}
                  </select>
                )}

                <select value={selectedTerm} onChange={(e) => setSelectedTerm(e.target.value)} className={`input-field ${responsive.textSize} py-2`}>
                  <option value="">Term</option>
                  {TERMS.map(term => <option key={term} value={term}>{term}</option>)}
                </select>
                <select value={selectedExamType} onChange={(e) => setSelectedExamType(e.target.value)} className={`input-field ${responsive.textSize} py-2`}>
                  <option value="">Exam Type</option>
                  {availableExamTypes.map(type => <option key={type} value={type}>{type}</option>)}
                </select>
                <select value={selectedExamName} onChange={(e) => setSelectedExamName(e.target.value)} className={`input-field ${responsive.textSize} py-2`} disabled={!selectedExamType}>
                  <option value="">{!selectedExamType ? 'Select type first' : 'Exam Name'}</option>
                  {exams.filter(e => e.type === selectedExamType && e.term === selectedTerm).map(e => (
                    <option key={e.title} value={e.title}>{e.title}</option>
                  ))}
                </select>
              </div>
            </div>

            {selectedClass && selectedExamName && selectedExamType && selectedTerm && (
              <div className={`bg-white rounded-xl shadow-md ${responsive.cardPadding} mb-4`}>
                <h2 className={`${responsive.headingSize} font-bold text-gray-800 mb-3 flex items-center gap-2`}>
                  <FiBookOpen className="text-blue-600" /> Select Subject
                </h2>
                <div className={`grid ${getSubjectGridCols()} ${responsive.gridGap}`}>
                  {availableSubjects.map(subject => (
                    <button
                      key={subject}
                      onClick={() => { setSelectedSubject(subject); setSelectedPaper(''); }}
                      className={`px-3 py-2 rounded-lg text-left transition-all ${
                        selectedSubject === subject
                          ? 'bg-green-600 text-white shadow-md'
                          : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                      } ${deviceInfo.isMobile ? 'text-xs py-1.5 px-2' : 'text-sm py-2 px-3'}`}
                    >
                      {subject}
                    </button>
                  ))}
                </div>

                {/* Paper filter: appears after the subject when it has more than one paper */}
                {selectedSubject && papers && papers.length > 1 && (
                  <div className="mt-4 pt-4 border-t border-gray-200">
                    <h3 className={`${responsive.textSize} font-semibold text-cyan-800 mb-2 flex items-center gap-2`}>
                      <FiLayers className="text-cyan-600" /> Select the paper to upload
                    </h3>
                    <div className={`grid ${deviceInfo.isMobile ? 'grid-cols-1' : 'grid-cols-2 md:grid-cols-3'} gap-2`}>
                      {papers.map(pp => {
                        const isChosen = pp.name === activePaper?.name;
                        return (
                          <button
                            key={pp.name}
                            onClick={() => setSelectedPaper(pp.name)}
                            className={`px-3 py-2 rounded-lg text-left border transition-all ${
                              isChosen ? 'bg-cyan-600 border-cyan-600 text-white shadow-md' : 'bg-white border-gray-300 text-gray-700 hover:bg-cyan-50'
                            }`}
                          >
                            <span className="block text-sm font-semibold">{pp.name}</span>
                            <span className={`block text-[11px] ${isChosen ? 'text-cyan-100' : 'text-gray-500'}`}>
                              out of {pp.maxMarks} · {pp.weight}% · {paperProgress[pp.name] || 0}/{rows.length} entered
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {showResultsCard && (
              <div className="bg-white rounded-lg shadow-md overflow-hidden">
                <div className={`${deviceInfo.isMobile ? 'p-2' : 'p-3'} bg-gray-50 border-b flex ${deviceInfo.isMobile ? 'flex-col gap-2' : 'justify-between items-center'}`}>
                  <div className={`flex ${deviceInfo.isMobile ? 'flex-col gap-2 w-full' : 'items-center gap-3'}`}>
                    <h2 className={`${deviceInfo.isMobile ? 'text-sm' : 'text-base'} font-bold text-gray-800`}>Enter Results</h2>
                    <div className={`relative ${deviceInfo.isMobile ? 'w-full' : ''}`}>
                      <FiSearch className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-3 h-3" />
                      <input
                        type="text"
                        placeholder="Search student..."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className={`pl-8 pr-3 py-1 border border-gray-300 rounded-lg ${deviceInfo.isMobile ? 'w-full text-base' : 'w-48 text-sm'}`}
                      />
                    </div>
                  </div>
                  {resetButton(deviceInfo.isMobile ? 'w-full px-3 py-2 text-sm' : 'px-4 py-1.5 text-sm')}
                </div>

                {/* Papers banner */}
                {papers ? (
                  <div className="px-3 py-2 bg-cyan-50 border-b border-cyan-100 text-xs text-cyan-900 flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="font-semibold">Uploading: {activePaper?.name}</span>
                    <span className="text-cyan-700">out of {activePaper?.maxMarks} · {activePaper?.weight}% of final</span>
                  </div>
                ) : examForMarks && marksPlan.mode === 'papers' && (
                  <div className="px-3 py-2 bg-gray-50 border-b text-xs text-gray-600">
                    {selectedSubject} has one paper in this exam: enter one mark out of 100.
                  </div>
                )}

                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50">
                      <tr>
                        <th className={`${responsive.tablePadding} text-left text-xs font-medium text-gray-500`}>Student Name</th>
                        <th className={`${responsive.tablePadding} text-left text-xs font-medium text-gray-500`}>Adm</th>
                        {papers ? (
                          <>
                            {/* Only the paper chosen above is shown, plus the Final /100 */}
                            {activePaper && (
                              <th className={`${responsive.tablePadding} text-center text-xs font-medium whitespace-nowrap text-cyan-800 bg-cyan-50`}>
                                {activePaper.name}
                                <span className="block text-[10px] font-normal text-gray-400">out of {activePaper.maxMarks} · {activePaper.weight}%</span>
                              </th>
                            )}
                            <th className={`${responsive.tablePadding} text-center text-xs font-medium text-gray-500 w-28`}>Final /100</th>
                          </>
                        ) : (
                          <th className={`${responsive.tablePadding} text-center text-xs font-medium text-gray-500`}>Score (%)</th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-200">
                      {rows.map((student) => {
                        const mark = markFor(student);
                        const status = saveStatus[student._id];
                        const statusIcon = (
                          <div className="absolute -right-5 top-1/2 transform -translate-y-1/2 flex items-center justify-center w-4 h-4">
                            {status === 'saving' && <div className="animate-spin rounded-full h-3 w-3 border-b-2 border-gray-400" />}
                            {status === 'saved' && <FiCheck className="text-green-500 w-4 h-4 font-bold" />}
                            {status === 'error' && <FiAlertCircle className="text-red-500 w-4 h-4" />}
                            {status === 'incomplete' && (
                              <span title="Enter a valid mark for this paper"><FiClock className="text-amber-500 w-4 h-4" /></span>
                            )}
                          </div>
                        );
                        const inputCls = `px-2 py-1 text-center text-sm border border-gray-300 rounded-lg ${!canUploadResults ? 'bg-gray-100 cursor-not-allowed text-gray-500' : ''}`;
                        const scores = papers ? paperScoresFor(student) : null;

                        return (
                          <tr key={student._id} className="hover:bg-gray-50">
                            <td className={`${responsive.tablePadding} text-xs font-medium text-gray-800`}>{student.name}</td>
                            <td className={`${responsive.tablePadding} text-xs text-gray-600`}>{student.admNo}</td>
                            {papers ? (
                              <>
                                {/* Only the chosen paper is shown and typed in; the Final /100 is worked out from all papers. */}
                                {activePaper && (
                                  <td className={`${responsive.tablePadding} text-center bg-cyan-50/50`}>
                                    <input
                                      type="number" min="0" max={activePaper.maxMarks} step="any"
                                      value={scores[activePaper.name] ?? ''}
                                      onChange={(e) => handlePaperChange(student._id, activePaper, e.target.value)}
                                      onBlur={() => handlePaperBlur(student)}
                                      aria-label={`${student.name} ${activePaper.name}`}
                                      className={`w-20 ${inputCls}`}
                                      placeholder="-"
                                      disabled={!canUploadResults}
                                    />
                                  </td>
                                )}
                                <td className={`${responsive.tablePadding} text-center`}>
                                  <div className="relative inline-flex items-center justify-center">
                                    <span className={`text-sm font-bold ${mark === null ? 'text-gray-300' : 'text-gray-800'}`}>{mark === null ? '—' : mark}</span>
                                    {statusIcon}
                                  </div>
                                </td>
                              </>
                            ) : (
                              <td className={`${responsive.tablePadding} text-center`}>
                                <div className="relative inline-flex items-center justify-center">
                                  <input
                                    type="number" min="0" max="100" step="1"
                                    value={studentScores[student._id] ?? ''}
                                    onChange={(e) => handleScoreChange(student._id, e.target.value)}
                                    onBlur={(e) => handleBlurAutoSave(student, e.target.value)}
                                    aria-label={`${student.name} score`}
                                    className={`w-24 ${inputCls}`}
                                    placeholder="-"
                                    disabled={!canUploadResults}
                                  />
                                  {statusIcon}
                                </div>
                              </td>
                            )}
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

        {/* ======================= SKILLS TAB ======================= */}
        {activeTab === 'skills' && (
          <>
            <div className={`bg-white rounded-xl shadow-md ${responsive.cardPadding} mb-4`}>
              <div className="flex items-center justify-between gap-2 mb-3">
                <h2 className={`${responsive.headingSize} font-bold text-gray-800 flex items-center gap-2`}>
                  <FiFilter className="text-purple-600" /> Select Class & Term to Manage Skills
                </h2>
                {resetButton('px-3 py-1 text-xs whitespace-nowrap')}
              </div>
              <div className={`grid ${getFilterGridCols()} ${responsive.gridGap}`}>
                <select value={selectedClass} onChange={(e) => setSelectedClass(e.target.value)} className={`input-field ${responsive.textSize} py-2`}>
                  <option value="">Select Class</option>
                  {availableClasses.map(cls => <option key={cls} value={cls}>{cls}</option>)}
                </select>
                {selectedClass && classHasMultipleStreams(selectedClass) && (
                  <select value={selectedStream} onChange={(e) => setSelectedStream(e.target.value)} className={`input-field ${responsive.textSize} py-2`}>
                    <option value="">Stream</option>
                    <option value="all">All Streams</option>
                    {availableStreams.map(stream => <option key={stream} value={stream}>{stream}</option>)}
                  </select>
                )}
                <select value={selectedTerm} onChange={(e) => setSelectedTerm(e.target.value)} className={`input-field ${responsive.textSize} py-2`}>
                  <option value="">Term</option>
                  {TERMS.map(term => <option key={term} value={term}>{term}</option>)}
                </select>
              </div>
            </div>

            {selectedClass && selectedTerm && (
              <div className="bg-white rounded-lg shadow-md overflow-hidden">
                <div className={`${deviceInfo.isMobile ? 'p-2' : 'p-3'} bg-gray-50 border-b flex items-center justify-between`}>
                  <h2 className={`${deviceInfo.isMobile ? 'text-sm' : 'text-base'} font-bold text-gray-800`}>
                    Skills & Talents Directory ({selectedClass})
                  </h2>
                  <div className={`relative ${deviceInfo.isMobile ? 'w-full mt-2' : ''}`}>
                    <FiSearch className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-3 h-3" />
                    <input
                      type="text"
                      placeholder="Search student..."
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      className="pl-8 pr-3 py-1 border border-gray-300 rounded-lg text-sm w-full md:w-64"
                    />
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50">
                      <tr>
                        <th className={`${responsive.tablePadding} text-left text-xs font-medium text-gray-500`}>Student Name</th>
                        <th className={`${responsive.tablePadding} text-left text-xs font-medium text-gray-500`}>Adm</th>
                        <th className={`${responsive.tablePadding} text-left text-xs font-medium text-gray-500 w-1/2`}>Recorded Talents / Skills</th>
                        <th className={`${responsive.tablePadding} text-center text-xs font-medium text-gray-500`}>Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-200">
                      {filteredStudents.map((student) => {
                        const sSkills = skillsData[student._id] || [];
                        return (
                          <tr key={student._id} className="hover:bg-gray-50">
                            <td className={`${responsive.tablePadding} text-xs font-medium text-gray-800`}>{student.name}</td>
                            <td className={`${responsive.tablePadding} text-xs text-gray-600`}>{student.admNo}</td>
                            <td className={`${responsive.tablePadding} text-xs`}>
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
                                        <FiUser className="w-2.5 h-2.5" />
                                        {sk.recordedByName || 'Admin/Teacher'}
                                      </div>
                                      <div className="hidden group-hover:flex items-center gap-1 ml-2 absolute right-1 top-1 bg-purple-50 rounded pl-1">
                                        <button onClick={() => handleOpenSkillModal(student, sk)} className="text-blue-600 hover:text-blue-800 p-0.5" title="Edit">
                                          <FiEdit2 className="w-3 h-3" />
                                        </button>
                                        <button onClick={() => handleDeleteSkill(student._id, sk._id)} className="text-red-600 hover:text-red-800 p-0.5" title="Delete">
                                          <FiTrash2 className="w-3 h-3" />
                                        </button>
                                      </div>
                                    </div>
                                  ))
                                )}
                              </div>
                            </td>
                            <td className={`${responsive.tablePadding} text-center`}>
                              <button
                                onClick={() => handleOpenSkillModal(student)}
                                className="bg-purple-100 hover:bg-purple-200 text-purple-700 px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1"
                              >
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

        {/* Save (bottom of the Academic tab, below the results table) */}
        {activeTab === 'academic' && showResultsCard && canUploadResults && (
          <div className={`mt-4 flex ${deviceInfo.isMobile ? 'justify-center' : 'justify-end'}`}>
            <button
              onClick={handleSubmitAll}
              disabled={saving}
              className={`bg-green-600 hover:bg-green-700 text-white rounded-lg flex items-center justify-center gap-2 disabled:opacity-50 ${
                deviceInfo.isMobile ? 'w-full px-4 py-2.5 text-sm' : 'px-4 py-2 text-sm'
              }`}
            >
              <FiSave className="w-3 h-3" /> {saving ? 'SAVING...' : papers ? `SAVE ${activePaper?.name?.toUpperCase() || 'PAPER'}` : 'SAVE ALL'}
            </button>
          </div>
        )}

        {/* SKILL FORM MODAL */}
        {showSkillModal && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-[70] p-2">
            <div className="bg-white rounded-xl p-5 w-full max-w-md">
              <div className="flex justify-between items-center mb-4">
                <h3 className="text-lg font-bold text-gray-800">{editingSkill ? 'Edit Skill' : 'Add Skill'}</h3>
                <button onClick={() => setShowSkillModal(false)} className="text-gray-500 hover:text-gray-700">
                  <FiX className="w-5 h-5" />
                </button>
              </div>
              <div className="text-xs text-gray-500 mb-3">Student: <strong>{skillTargetStudent?.name}</strong></div>

              <div className="space-y-3">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Category *</label>
                  <select
                    value={skillForm.category}
                    onChange={(e) => setSkillForm(prev => ({ ...prev, category: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                  >
                    <option value="">Select</option>
                    {(skillsConfig.categories?.length > 0
                      ? skillsConfig.categories.map(c => c.name)
                      : DEFAULT_SKILL_CATEGORIES
                    ).map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Skill Name *</label>
                  <input
                    type="text"
                    value={skillForm.skillName}
                    onChange={(e) => setSkillForm(prev => ({ ...prev, skillName: e.target.value }))}
                    placeholder="e.g., Football, Coding"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                    autoFocus
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Proficiency *</label>
                  <select
                    value={skillForm.proficiency}
                    onChange={(e) => setSkillForm(prev => ({ ...prev, proficiency: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                  >
                    <option value="">Select</option>
                    {(skillsConfig.proficiencyLevels?.length > 0
                      ? skillsConfig.proficiencyLevels.map(l => l.name)
                      : DEFAULT_PROFICIENCY_LEVELS
                    ).map(l => <option key={l} value={l}>{l}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Notes {skillsConfig.requireEvidenceNotes && '*'}
                  </label>
                  <textarea
                    value={skillForm.notes}
                    onChange={(e) => setSkillForm(prev => ({ ...prev, notes: e.target.value }))}
                    placeholder="Brief note"
                    rows="2"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                  />
                </div>
              </div>

              <div className="flex gap-2 mt-5">
                <button
                  onClick={() => setShowSkillModal(false)}
                  className="flex-1 bg-gray-200 text-gray-700 py-2 rounded-lg text-sm"
                >
                  Cancel
                </button>
                <button
                  onClick={handleSaveSkill}
                  className="flex-1 bg-purple-600 text-white py-2 rounded-lg text-sm hover:bg-purple-700"
                >
                  {editingSkill ? 'Update' : 'Add'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </Layout>
  );
};

export default UpdateResults;