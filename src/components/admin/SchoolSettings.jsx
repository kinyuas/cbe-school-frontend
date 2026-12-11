// src/components/admin/SchoolSettings.jsx
import React, { useState, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  FiSave, FiPlus, FiTrash2, FiX, FiCheck, FiRefreshCw, FiBookOpen, FiUserPlus,
  FiMail, FiPhone, FiAward, FiTarget, FiFileText, FiImage, FiUpload, FiEye,
  FiWifiOff, FiAlertCircle, FiCheckCircle, FiHome, FiLayers, FiLock,
  FiStar, FiUserCheck, FiRotateCcw, FiDollarSign, FiCompass, FiSliders, FiClock, FiSend,
  FiGlobe, FiMapPin, FiBook,
} from 'react-icons/fi';
import Layout from '../common/Layout';
import api from '../../services/api';
import { compressImage } from '../../utils/imageCompress';
import { useAuth } from '../../context/AuthContext';
import {
  BTN_BASE, BTN, Section, Field, MiniLabel, FieldError, Badge, Callout, EmptyState, Switch, Segmented,
} from './SettingsUI';
import SubjectsEditor from './SubjectsEditor';
import {
  mapServerSubjects, snapSubjects, defaultClassConfig, snapClassConfig, classConfigPayload,
  checkClassConfig,
} from '../../utils/curriculum';

/* ============================================================
   Cache settings (same React Query cache as the other admin pages)
   ============================================================ */
const CACHE_TIME = 24 * 60 * 60 * 1000;      // keep the last good copy in memory for 24 hours
const PUPILS_STALE_TIME = 60_000;            // student list used by "Load from pupils"
const DASHBOARD_COPY_MAX_AGE = 10 * 60_000;  // reuse the dashboard's copy of the settings if this recent

// Same cache entries as the Dashboard, Students, Reports and Report Card pages.
const adminKey = (scope, ...parts) => ['admin', scope, ...parts];
const useCacheScope = () => {
  const { user } = useAuth();
  return String(user?._id || user?.id || user?.email || 'guest');
};

// Admin pages that show something from these settings. After a save they are
// marked out of date, so they reload the next time they open.
const RELATED_PAGES = /dashboard|skills|class|grading|report|result|subject/i;
const CURRICULUM_KEY = ['curriculum']; // the KICD catalogue is the same for every school

/* ============================================================
   Small helpers
   ============================================================ */
const isOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false;
const fmtSavedAt = (ts) =>
  ts ? new Date(ts).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '';
const errMsg = (e, fallback = 'Something went wrong') =>
  e?.response?.data?.message || e?.message || fallback;
const ensureOk = (res, fallback) => {
  if (!res?.data?.success) throw new Error(res?.data?.message || fallback);
  return res.data;
};
const str = (v) => (v === null || v === undefined ? '' : String(v));
const plural = (n, word, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;
const initials = (name) =>
  str(name).trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase() || '').join('') || '?';
let keySeq = 0;
const uid = () => `k${Date.now().toString(36)}${(keySeq++).toString(36)}`;
const parseClusters = (text) => str(text).split(',').map((s) => s.trim()).filter(Boolean);

// Trim stream names, drop blanks and case-insensitive duplicates (same as the backend)
const cleanStreams = (list = []) => {
  const seen = new Set();
  return (list || []).map((s) => str(s).trim()).filter((s) => {
    if (!s || seen.has(s.toLowerCase())) return false;
    seen.add(s.toLowerCase());
    return true;
  });
};

/* ============================================================
   Requests (unchanged endpoints)
   ============================================================ */
// Throws on failure so the last good copy is kept.
const fetchSchoolSettings = async () => {
  const res = await api.get('/school/settings');
  if (!(res.data?.success && res.data?.data)) throw new Error(res.data?.message || 'Failed to load school data');
  return res.data.data;
};

// Central KICD subject catalogue (same for every school)
const fetchCurriculum = async () => {
  const res = await api.get('/school/curriculum');
  if (!(res.data?.success && res.data?.data)) throw new Error(res.data?.message || 'Failed to load the KICD subject list');
  return res.data.data;
};

const fetchTeachers = async () => {
  const res = await api.get('/teachers');
  if (!res.data?.success) throw new Error(res.data?.message || 'Failed to load teachers');
  return res.data.data || [];
};

const fetchPupils = async () => {
  const res = await api.get('/pupils');
  if (!res.data?.success) throw new Error(res.data?.message || 'Failed to load students');
  return res.data.data || [];
};

/* ============================================================
   Static class catalogue
   ============================================================ */
const CBE_LEVELS = {
  'Early Years Education': ['Play Group', 'Pre-Primary 1', 'Pre-Primary 2'],
  'Lower Primary': ['Grade 1', 'Grade 2', 'Grade 3'],
  'Upper Primary': ['Grade 4', 'Grade 5', 'Grade 6'],
  'Junior Secondary': ['Grade 7', 'Grade 8', 'Grade 9'],
  'Senior Secondary': ['Grade 10', 'Grade 11', 'Grade 12'],
};
const LEVEL_ORDER = Object.keys(CBE_LEVELS);
const ALL_CBE_CLASSES = LEVEL_ORDER.flatMap((l) => CBE_LEVELS[l]);

const getClassOrder = (name) => {
  const i = ALL_CBE_CLASSES.indexOf(name);
  return i === -1 ? 999 : i;
};
const sortClassesByOrder = (arr) => [...arr].sort((a, b) => getClassOrder(a.name) - getClassOrder(b.name));

/* ============================================================
   Grading system helpers
   ============================================================ */
const DEFAULT_RULE_COLOR = '#333333';
const RULE_COLORS = ['#15803d', '#0e7490', '#1d4ed8', '#7c3aed', '#b45309', '#c2410c', '#b91c1c', '#475569'];
const HEX = /^#[0-9a-f]{6}$/i;

// Starting points only: the admin adjusts the ranges to the school's policy.
const GRADING_TEMPLATES = [
  {
    id: 'letters',
    label: 'Letters A–E',
    rules: [
      { grade: 'A', minScore: 80, maxScore: 100, description: 'Excellent', color: '#15803d' },
      { grade: 'B', minScore: 65, maxScore: 79, description: 'Very good', color: '#0e7490' },
      { grade: 'C', minScore: 50, maxScore: 64, description: 'Good', color: '#1d4ed8' },
      { grade: 'D', minScore: 40, maxScore: 49, description: 'Fair', color: '#b45309' },
      { grade: 'E', minScore: 0, maxScore: 39, description: 'Needs improvement', color: '#b91c1c' },
    ],
  },
  {
    id: 'cbe4',
    label: 'EE / ME / AE / BE',
    rules: [
      { grade: 'EE', minScore: 75, maxScore: 100, description: 'Exceeding expectations', color: '#15803d' },
      { grade: 'ME', minScore: 50, maxScore: 74, description: 'Meeting expectations', color: '#1d4ed8' },
      { grade: 'AE', minScore: 25, maxScore: 49, description: 'Approaching expectations', color: '#b45309' },
      { grade: 'BE', minScore: 0, maxScore: 24, description: 'Below expectations', color: '#b91c1c' },
    ],
  },
];

// Whole numbers only ('' or decimals -> NaN)
const toInt = (v) => {
  if (v === '' || v === null || v === undefined) return NaN;
  const n = Number(v);
  return Number.isInteger(n) ? n : NaN;
};

const ruleColor = (c) => (HEX.test(str(c)) ? c : DEFAULT_RULE_COLOR);

// Readable text colour on a coloured background
const textOn = (hex) => {
  const h = ruleColor(hex).slice(1);
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.6 ? '#111827' : '#ffffff';
};

// Checks the custom grades. Problems block saving; warnings (gaps) don't.
const checkGrading = (gs) => {
  const fieldErrors = {};
  const problems = [];
  const warnings = [];
  if (!gs.isCustom) return { fieldErrors, problems, warnings, ranges: [] };
  if (gs.rules.length === 0) problems.push('Add at least one grade, or start from an example.');

  const seen = new Map();
  gs.rules.forEach((r, i) => {
    const e = {};
    const name = str(r.grade).trim();
    const min = toInt(r.minScore);
    const max = toInt(r.maxScore);
    if (!name) e.grade = 'Enter a grade name';
    else if (seen.has(name.toLowerCase())) e.grade = `Same name as grade ${seen.get(name.toLowerCase()) + 1}`;
    else seen.set(name.toLowerCase(), i);
    if (Number.isNaN(min) || min < 0 || min > 100) e.minScore = 'Whole number, 0–100';
    if (Number.isNaN(max) || max < 0 || max > 100) e.maxScore = 'Whole number, 0–100';
    if (!e.minScore && !e.maxScore && min > max) e.minScore = 'Higher than max';
    if (Object.keys(e).length) fieldErrors[r._key] = e;
  });
  if (Object.keys(fieldErrors).length) problems.push('Fix the highlighted fields.');

  const ranges = gs.rules
    .filter((r) => !fieldErrors[r._key]?.minScore && !fieldErrors[r._key]?.maxScore)
    .map((r) => ({
      key: r._key,
      grade: str(r.grade).trim() || '?',
      min: toInt(r.minScore),
      max: toInt(r.maxScore),
      color: ruleColor(r.color),
      description: str(r.description).trim(),
    }))
    .sort((a, b) => a.min - b.min);

  // Walk the scale from 0 to 100 looking for overlaps and uncovered scores
  let reach = -1;
  let reachedBy = null;
  ranges.forEach((r) => {
    if (reachedBy && r.min <= reach) {
      problems.push(`${reachedBy.grade} (${reachedBy.min}–${reachedBy.max}) overlaps ${r.grade} (${r.min}–${r.max}).`);
    } else if (r.min > reach + 1) {
      warnings.push(`Scores ${reach + 1}–${r.min - 1} have no grade.`);
    }
    if (r.max > reach) { reach = r.max; reachedBy = r; }
  });
  if (ranges.length && reach < 100) warnings.push(`Scores ${reach + 1}–100 have no grade.`);

  return { fieldErrors, problems, warnings, ranges };
};

const newRule = (rules) => {
  const mins = rules.map((r) => toInt(r.minScore)).filter((n) => !Number.isNaN(n));
  const lowest = mins.length ? Math.min(...mins) : null;
  let minScore = '0';
  let maxScore = '100';
  if (lowest === 0) { minScore = ''; maxScore = ''; }
  else if (lowest !== null) maxScore = String(lowest - 1);
  return {
    _key: uid(), grade: '', minScore, maxScore, description: '',
    color: RULE_COLORS[rules.length % RULE_COLORS.length],
  };
};

const maxOf = (r) => { const n = toInt(r.maxScore); return Number.isNaN(n) ? -1 : n; };
const byMaxDesc = (a, b) => maxOf(b) - maxOf(a);

/* ============================================================
   Server data <-> form sections
   Each section can be edited, compared with the saved copy and saved.
   ============================================================ */
const SECTION_KEYS = ['identity', 'classes', 'subjects', 'grading', 'reportCard', 'skills', 'ai', 'career'];
const SECTION_LABELS = {
  identity: 'School details',
  classes: 'Classes & streams',
  subjects: 'Subjects & papers',
  grading: 'Grading system',
  reportCard: 'Report cards',
  skills: 'Skills & talents',
  ai: 'AI weighting',
  career: 'Career mapping',
};

// Turns the /school/settings answer into the form's sections
const mapServer = (s = {}) => {
  const list = [];
  const streams = {};
  const seen = new Set();
  (Array.isArray(s.classes) ? s.classes : []).forEach((c) => {
    const cls = typeof c === 'string' ? { name: c, streams: [], isActive: true } : c || {};
    const name = str(cls.name).trim();
    if (!name || seen.has(name)) return;
    seen.add(name);
    list.push({ name, isActive: cls.isActive !== false });
    streams[name] = Array.isArray(cls.streams) ? cls.streams.map(str) : [];
  });

  const gs = s.gradingSystem || {};
  const sc = s.skillsConfig || {};
  const rc = s.reportCardConfig || {};
  const aw = s.aiWeighting || {};

  return {
    identity: {
      name: str(s.schoolName || s.name),
      email: str(s.schoolEmail || s.email),
      phone: str(s.phoneNumber || s.phone),
      address: str(s.address),
      motto: str(s.motto),
      website: str(s.website),
    },
    classes: { list, streams, maxStreams: Number(s.maxStreamsPerClass) || 1 },
    subjects: mapServerSubjects(s.subjectConfig),
    grading: {
      isCustom: !!gs.isCustom,
      rules: (Array.isArray(gs.rules) ? gs.rules : []).map((r) => ({
        _key: uid(),
        grade: str(r.grade),
        minScore: str(r.minScore),
        maxScore: str(r.maxScore),
        description: str(r.description),
        color: ruleColor(r.color),
      })),
    },
    reportCard: {
      showFeesOnReportCard: !!rc.showFeesOnReportCard,
      showFeesOnClassReport: !!rc.showFeesOnClassReport,
      showFeesOnStreamReport: !!rc.showFeesOnStreamReport,
      showFeesOnCombinedReport: !!rc.showFeesOnCombinedReport,
      whoCanEnableFees: rc.whoCanEnableFees || 'admin',
    },
    skills: {
      categories: (Array.isArray(sc.categories) ? sc.categories : []).map((c) => ({ ...c })),
      proficiencyLevels: (Array.isArray(sc.proficiencyLevels) ? sc.proficiencyLevels : []).map((l) => ({ ...l })),
      requireEvidenceNotes: !!sc.requireEvidenceNotes,
      allowTeacherDelete: sc.allowTeacherDelete !== false,
    },
    ai: {
      academic: Number(aw.academic ?? 60),
      skills: Number(aw.skills ?? 30),
      interests: Number(aw.interests ?? 10),
      dynamicEnabled: !!aw.dynamicEnabled,
    },
    career: (Array.isArray(s.careerPathwayMapping) ? s.careerPathwayMapping : []).map((m) => ({
      _key: uid(),
      categoryName: str(m.categoryName),
      clustersText: (Array.isArray(m.careerClusters) ? m.careerClusters : []).join(', '),
    })),
    logo: s.schoolLogo || '',
    bursar: s.bursar || null,
    feesControl: s.feesControl || { controlledBy: 'admin', adminWriteAccess: true },
  };
};

// A comparable fingerprint of each section (used to spot unsaved changes)
const SNAP = {
  identity: (v) => JSON.stringify(v),
  classes: (v) => JSON.stringify([
    v.list.map((c) => [c.name, c.isActive !== false]),
    v.list.map((c) => v.streams[c.name] || []),
    Number(v.maxStreams) || 1,
  ]),
  subjects: snapSubjects,
  grading: (v) => JSON.stringify(v.isCustom
    ? v.rules.map((r) => [r.grade, str(r.minScore), str(r.maxScore), r.description, str(r.color).toLowerCase()])
    : false),
  reportCard: (v) => JSON.stringify(v),
  skills: (v) => JSON.stringify(v),
  ai: (v) => JSON.stringify([v.academic, v.skills, v.interests, v.dynamicEnabled]),
  career: (v) => JSON.stringify(v.map((m) => [m.categoryName, parseClusters(m.clustersText)])),
};

const EMPTY = mapServer({});
const EMPTY_BURSAR_FORM = { name: '', email: '', phone: '', code: '' };

/* ============================================================
   Tabs
   ============================================================ */
const TABS = [
  { id: 'general', label: 'School details', icon: FiHome, sections: ['identity'] },
  { id: 'classes', label: 'Classes & streams', icon: FiBookOpen, sections: ['classes'] },
  { id: 'subjects', label: 'Subjects & papers', icon: FiBook, sections: ['subjects'] },
  { id: 'grading', label: 'Grading', icon: FiAward, sections: ['grading'] },
  { id: 'reports', label: 'Report cards', icon: FiFileText, sections: ['reportCard'] },
  { id: 'skills', label: 'Skills & talents', icon: FiStar, sections: ['skills'] },
  { id: 'bursar', label: 'Bursar', icon: FiUserCheck, sections: [] },
  { id: 'advanced', label: 'AI & careers', icon: FiTarget, sections: ['ai', 'career'] },
];
const TAB_IDS = TABS.map((t) => t.id);
const SECTION_TAB = {
  identity: 'general', classes: 'classes', subjects: 'subjects', grading: 'grading', reportCard: 'reports',
  skills: 'skills', ai: 'advanced', career: 'advanced',
};
const TAB_STORAGE_KEY = 'admin.schoolSettings.tab';

// ?tab=grading in the address opens that tab; otherwise the last tab used
const initialTab = (search) => {
  const q = new URLSearchParams(search || '').get('tab');
  if (q && TAB_IDS.includes(q)) return q;
  try {
    const last = sessionStorage.getItem(TAB_STORAGE_KEY);
    if (last && TAB_IDS.includes(last)) return last;
  } catch { /* storage unavailable */ }
  return 'general';
};

const FEE_TOGGLES = [
  { key: 'showFeesOnReportCard', label: 'Show fees on individual report cards' },
  { key: 'showFeesOnClassReport', label: 'Show fees on class reports' },
  { key: 'showFeesOnStreamReport', label: 'Show fees on stream reports' },
  { key: 'showFeesOnCombinedReport', label: 'Show fees on combined exam reports' },
];

const AI_FIELDS = [
  { key: 'academic', label: 'Academic', bar: 'bg-indigo-500', accent: 'accent-indigo-600' },
  { key: 'skills', label: 'Skills', bar: 'bg-orange-500', accent: 'accent-orange-500' },
  { key: 'interests', label: 'Interests', bar: 'bg-teal-500', accent: 'accent-teal-500' },
];


const HeroChip = ({ icon: Icon, children }) => (
  <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-1 text-xs font-medium">
    <Icon className="h-3.5 w-3.5" /> {children}
  </span>
);

const GradePill = ({ color, children }) => (
  <span
    className="inline-flex min-w-[1.75rem] items-center justify-center rounded-md px-1.5 py-0.5 text-[11px] font-bold"
    style={{ backgroundColor: ruleColor(color), color: textOn(color) }}
  >
    {children}
  </span>
);

const SavedDataNotice = ({ offline, savedAt }) => (
  <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800">
    <FiWifiOff className="mt-0.5 h-4 w-4 flex-shrink-0" />
    <span>
      {`${offline ? "You're offline." : "Couldn't reach the server."} Showing saved settings${savedAt ? ` from ${fmtSavedAt(savedAt)}` : ''}. Changes can't be saved until the connection is back.`}
    </span>
  </div>
);

const LoadProblem = ({ offline, onRetry }) => (
  <div className="rounded-xl bg-white px-4 py-16 text-center shadow-md">
    {offline
      ? <FiWifiOff className="mx-auto mb-3 h-14 w-14 text-amber-500" />
      : <FiAlertCircle className="mx-auto mb-3 h-14 w-14 text-red-500" />}
    <h3 className="mb-1 font-bold text-gray-800">{offline ? "You're offline" : 'Could not load school settings'}</h3>
    <p className="mb-4 text-sm text-gray-500">
      {offline
        ? 'There is no saved copy of the school settings yet. Connect to the internet, then try again.'
        : 'Check your internet connection, then try again.'}
    </p>
    <button onClick={onRetry} className="rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700">
      Try again
    </button>
  </div>
);

const PageSkeleton = () => (
  <div className="animate-pulse space-y-5" aria-busy="true" aria-label="Loading school settings">
    <div className="h-28 rounded-2xl bg-gray-200" />
    <div className="space-y-4 lg:grid lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-5 lg:space-y-0">
      <div className="h-12 rounded-xl bg-gray-200 lg:h-72" />
      <div className="space-y-4">
        <div className="h-48 rounded-xl bg-gray-200" />
        <div className="h-36 rounded-xl bg-gray-200" />
      </div>
    </div>
  </div>
);

/* ============================================================
   Grading editor
   ============================================================ */
const ModeCard = ({ selected, onSelect, icon: Icon, title, text, badge }) => (
  <button
    type="button" role="radio" aria-checked={selected} onClick={onSelect}
    className={`rounded-xl border-2 p-4 text-left transition-colors ${
      selected ? 'border-cyan-600 bg-cyan-50' : 'border-gray-200 bg-white hover:border-gray-300'
    }`}
  >
    <div className="flex items-start gap-3">
      <span className={`mt-0.5 flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full border-2 ${selected ? 'border-cyan-600' : 'border-gray-300'}`}>
        {selected && <span className="h-2.5 w-2.5 rounded-full bg-cyan-600" />}
      </span>
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-gray-900">
          <Icon className="h-4 w-4 text-cyan-600" /> {title} {badge && <Badge>{badge}</Badge>}
        </p>
        <p className="mt-1 text-xs text-gray-500">{text}</p>
      </div>
    </div>
  </button>
);

const ScaleBar = ({ ranges }) => (
  <div>
    <div
      className="relative h-9 overflow-hidden rounded-lg"
      style={{ background: 'repeating-linear-gradient(45deg, #f3f4f6, #f3f4f6 6px, #e5e7eb 6px, #e5e7eb 12px)' }}
    >
      {ranges.map((r) => (
        <div
          key={r.key}
          title={`${r.grade}: ${r.min}–${r.max}%`}
          className="absolute inset-y-0 flex items-center justify-center overflow-hidden border-r border-white/70 text-[11px] font-bold"
          style={{
            left: `${(r.min / 101) * 100}%`,
            width: `${((r.max - r.min + 1) / 101) * 100}%`,
            backgroundColor: r.color,
            color: textOn(r.color),
          }}
        >
          <span className="truncate px-1">{r.grade}</span>
        </div>
      ))}
    </div>
    <div className="mt-1 flex justify-between text-[10px] text-gray-400">
      <span>0%</span><span>50%</span><span>100%</span>
    </div>
  </div>
);

const GradingEditor = ({ value, onChange, saved }) => {
  const [testScore, setTestScore] = useState('');
  const check = useMemo(() => checkGrading(value), [value]);
  const savedCustom = !!saved?.isCustom;
  const savedCount = Array.isArray(saved?.rules) ? saved.rules.length : 0;

  const setMode = (isCustom) => onChange((prev) => ({ ...prev, isCustom }));
  const updateRule = (key, field, v) =>
    onChange((prev) => ({ ...prev, rules: prev.rules.map((r) => (r._key === key ? { ...r, [field]: v } : r)) }));
  const removeRule = (key) => onChange((prev) => ({ ...prev, rules: prev.rules.filter((r) => r._key !== key) }));
  const addRule = () => onChange((prev) => ({ ...prev, rules: [...prev.rules, newRule(prev.rules)] }));
  const sortRules = () => onChange((prev) => ({ ...prev, rules: [...prev.rules].sort(byMaxDesc) }));
  const applyTemplate = (tpl) => {
    if (value.rules.length && !window.confirm(`Replace your ${plural(value.rules.length, 'grade')} with the "${tpl.label}" example?`)) return;
    onChange((prev) => ({
      ...prev,
      isCustom: true,
      rules: tpl.rules.map((r) => ({ ...r, _key: uid(), minScore: String(r.minScore), maxScore: String(r.maxScore) })),
    }));
  };

  const score = testScore === '' ? null : Number(testScore);
  const scoreOk = score !== null && Number.isFinite(score) && score >= 0 && score <= 100;
  // A range covers min up to (but not including) max + 1, so 79.5 counts in 70–79
  const match = scoreOk ? check.ranges.find((r) => score >= r.min && score < r.max + 1) : null;

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Grading system">
        <ModeCard
          selected={!value.isCustom} onSelect={() => setMode(false)} icon={FiCheckCircle}
          title="Standard CBE levels" badge="Default"
          text="Uses the system's competency levels (EE, ME, AE, BE, WBE). Nothing to set up."
        />
        <ModeCard
          selected={value.isCustom} onSelect={() => setMode(true)} icon={FiSliders}
          title="Our own grading system"
          text="Set your own grades and score ranges, e.g. A, B, C, D, E."
        />
      </div>

      {!value.isCustom && (savedCustom ? (
        <Callout type="warn">
          Your school is using a custom scale with {plural(savedCount, 'grade')}. Saving now removes it and
          switches back to the standard CBE levels.
        </Callout>
      ) : (
        <Callout>The school uses the standard CBE competency levels.</Callout>
      ))}

      {value.isCustom && (
        <>
          {!savedCustom && (
            <Callout>
              This grading system isn't saved yet. The standard CBE levels stay in use until you save it.
            </Callout>
          )}

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-gray-500">Start from an example:</span>
              {GRADING_TEMPLATES.map((t) => (
                <button
                  key={t.id} type="button" onClick={() => applyTemplate(t)}
                  className="rounded-full border border-cyan-200 bg-cyan-50 px-3 py-1 font-medium text-cyan-800 hover:bg-cyan-100"
                >
                  {t.label}
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              {value.rules.length > 1 && (
                <button type="button" onClick={sortRules} className={`${BTN.small} border border-gray-300 bg-white text-gray-700 hover:bg-gray-50`}>
                  Sort by score
                </button>
              )}
              <button type="button" onClick={addRule} className={`${BTN.small} bg-cyan-600 text-white hover:bg-cyan-700`}>
                <FiPlus className="h-3.5 w-3.5" /> Add grade
              </button>
            </div>
          </div>

          {value.rules.length === 0 ? (
            <EmptyState
              icon={FiAward} title="No grades yet"
              text="Add your first grade, or start from one of the examples above and adjust the ranges to your school's policy."
            />
          ) : (
            <div className="space-y-2">
              {value.rules.map((rule, idx) => {
                const err = check.fieldErrors[rule._key] || {};
                const bad = Object.keys(err).length > 0;
                const inputCls = (hasErr) => `input-field w-full py-1.5 text-sm ${hasErr ? 'border-red-400' : ''}`;
                return (
                  <div
                    key={rule._key}
                    className={`grid grid-cols-12 items-start gap-2 rounded-lg border p-3 ${bad ? 'border-red-200 bg-red-50' : 'border-gray-200 bg-gray-50'}`}
                  >
                    <div className="order-1 col-span-2 md:order-none md:col-span-1">
                      <MiniLabel>Colour</MiniLabel>
                      <input
                        type="color" value={ruleColor(rule.color)} aria-label={`Colour for grade ${idx + 1}`}
                        onChange={(e) => updateRule(rule._key, 'color', e.target.value)}
                        className="h-9 w-full cursor-pointer rounded border border-gray-300 bg-white p-0.5"
                      />
                    </div>
                    <div className="order-2 col-span-8 md:order-none md:col-span-2">
                      <MiniLabel>Grade</MiniLabel>
                      <input
                        type="text" value={rule.grade} maxLength={20} placeholder="e.g., A or EE"
                        onChange={(e) => updateRule(rule._key, 'grade', e.target.value)}
                        className={inputCls(err.grade)}
                      />
                      <FieldError>{err.grade}</FieldError>
                    </div>
                    <div className="order-3 col-span-2 flex justify-end md:order-last md:col-span-1 md:pt-5">
                      <button
                        type="button" onClick={() => removeRule(rule._key)}
                        aria-label={`Remove grade ${rule.grade || idx + 1}`}
                        className="rounded-md p-2 text-gray-400 hover:bg-red-50 hover:text-red-600"
                      >
                        <FiTrash2 className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="order-4 col-span-6 md:order-none md:col-span-2">
                      <MiniLabel>Min score (%)</MiniLabel>
                      <input
                        type="number" inputMode="numeric" min="0" max="100" step="1" value={rule.minScore}
                        aria-label={`Minimum score for grade ${rule.grade || idx + 1}`}
                        onChange={(e) => updateRule(rule._key, 'minScore', e.target.value)}
                        className={inputCls(err.minScore)}
                      />
                      <FieldError>{err.minScore}</FieldError>
                    </div>
                    <div className="order-5 col-span-6 md:order-none md:col-span-2">
                      <MiniLabel>Max score (%)</MiniLabel>
                      <input
                        type="number" inputMode="numeric" min="0" max="100" step="1" value={rule.maxScore}
                        aria-label={`Maximum score for grade ${rule.grade || idx + 1}`}
                        onChange={(e) => updateRule(rule._key, 'maxScore', e.target.value)}
                        className={inputCls(err.maxScore)}
                      />
                      <FieldError>{err.maxScore}</FieldError>
                    </div>
                    <div className="order-6 col-span-12 md:order-none md:col-span-4">
                      <MiniLabel>Description (optional)</MiniLabel>
                      <input
                        type="text" value={rule.description} maxLength={100} placeholder="e.g., Excellent, Meeting expectation"
                        onChange={(e) => updateRule(rule._key, 'description', e.target.value)}
                        className="input-field w-full py-1.5 text-sm"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {value.rules.length > 0 && check.problems.length > 0 && (
            <Callout type="error">
              <ul className="space-y-0.5">{check.problems.map((p) => <li key={p}>{p}</li>)}</ul>
            </Callout>
          )}
          {check.warnings.length > 0 && (
            <Callout type="warn">
              <ul className="space-y-0.5">{check.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
              <p className="mt-1">Learners with these scores won't get a grade.</p>
            </Callout>
          )}

          {check.ranges.length > 0 && (
            <div className="rounded-xl border border-gray-200 p-4">
              <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="flex items-center gap-1 text-xs font-semibold text-gray-700">
                  <FiEye className="h-3.5 w-3.5" /> Preview of your scale
                </p>
                <div className="flex flex-wrap items-center gap-2 text-xs text-gray-600">
                  <label htmlFor="grading-test-score">Try a score</label>
                  <input
                    id="grading-test-score" type="number" min="0" max="100" value={testScore} placeholder="e.g. 72"
                    onChange={(e) => setTestScore(e.target.value)} className="input-field w-20 py-1 text-sm"
                  />
                  {testScore !== '' && (!scoreOk
                    ? <span className="text-red-600">Enter 0–100</span>
                    : match
                      ? <span className="flex items-center gap-1.5"><GradePill color={match.color}>{match.grade}</GradePill>{match.description}</span>
                      : <span className="text-amber-700">No grade for this score</span>)}
                </div>
              </div>
              <ScaleBar ranges={check.ranges} />
              <div className="mt-3 flex flex-wrap gap-2">
                {[...check.ranges].reverse().map((r) => (
                  <span key={r.key} className="inline-flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-2 py-1 text-xs">
                    <GradePill color={r.color}>{r.grade}</GradePill>
                    <span className="font-medium tabular-nums text-gray-700">{r.min}–{r.max}%</span>
                    {r.description && <span className="text-gray-500">{r.description}</span>}
                  </span>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};

/* ============================================================
   MAIN
   ============================================================ */
const SchoolSettings = () => {
  const queryClient = useQueryClient();
  const scope = useCacheScope();
  const location = useLocation();
  const logoInputRef = useRef(null);
  const settingsKey = adminKey(scope, 'school-settings');
  const dashboardKey = adminKey(scope, 'dashboard');

  /* ---------- Tabs ---------- */
  const [tab, setTab] = useState(() => initialTab(location.search));
  useEffect(() => {
    const q = new URLSearchParams(location.search).get('tab');
    if (q && TAB_IDS.includes(q)) setTab(q);
  }, [location.search]);
  const selectTab = (id) => {
    setTab(id);
    try { sessionStorage.setItem(TAB_STORAGE_KEY, id); } catch { /* storage unavailable */ }
  };
  const activeTabRef = useRef(null);

  /* ---------- Form state, one piece per section ---------- */
  const [identity, setIdentity] = useState(EMPTY.identity);
  const [classList, setClassList] = useState(EMPTY.classes.list);
  const [streams, setStreams] = useState(EMPTY.classes.streams);
  const [maxStreams, setMaxStreams] = useState(EMPTY.classes.maxStreams);
  const [subjects, setSubjects] = useState(EMPTY.subjects);
  const [grading, setGrading] = useState(EMPTY.grading);
  const [reportCard, setReportCard] = useState(EMPTY.reportCard);
  const [skills, setSkills] = useState(EMPTY.skills);
  const [ai, setAi] = useState(EMPTY.ai);
  const [career, setCareer] = useState(EMPTY.career);
  // Saved the moment they change (not part of "unsaved changes")
  const [logo, setLogo] = useState('');
  const [bursar, setBursar] = useState(null);
  const [feesControl, setFeesControl] = useState(EMPTY.feesControl);

  // UI state
  const [newClassName, setNewClassName] = useState('');
  const [newCategory, setNewCategory] = useState('');
  const [newProficiency, setNewProficiency] = useState({ name: '', rank: '' });
  const [isSaving, setIsSaving] = useState(false);
  const [isSavingLogo, setIsSavingLogo] = useState(false);
  const [isLoadingPupils, setIsLoadingPupils] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Bursar
  const [showBursarForm, setShowBursarForm] = useState(false);
  const [bursarForm, setBursarForm] = useState(EMPTY_BURSAR_FORM);
  const [bursarStep, setBursarStep] = useState('form');
  const [bursarLoading, setBursarLoading] = useState(false);

  /* ---------- Unsaved-changes tracking ---------- */
  const snapshots = useMemo(() => ({
    identity: SNAP.identity(identity),
    classes: SNAP.classes({ list: classList, streams, maxStreams }),
    subjects: SNAP.subjects(subjects),
    grading: SNAP.grading(grading),
    reportCard: SNAP.reportCard(reportCard),
    skills: SNAP.skills(skills),
    ai: SNAP.ai(ai),
    career: SNAP.career(career),
  }), [identity, classList, streams, maxStreams, subjects, grading, reportCard, skills, ai, career]);
  const snapshotsRef = useRef(snapshots);
  snapshotsRef.current = snapshots;

  // Fingerprints of the last copy the server gave us, per section
  const [baseline, setBaseline] = useState(null);
  const baselineRef = useRef(null);
  const hydrated = baseline !== null;
  const dirtyKeys = hydrated ? SECTION_KEYS.filter((k) => snapshots[k] !== baseline[k]) : [];
  const hasChanges = dirtyKeys.length > 0;

  const SETTERS = {
    identity: setIdentity,
    classes: (v) => { setClassList(v.list); setStreams(v.streams); setMaxStreams(v.maxStreams); },
    subjects: setSubjects,
    grading: setGrading,
    reportCard: setReportCard,
    skills: setSkills,
    ai: setAi,
    career: setCareer,
  };

  // Puts server data into the form. Sections with unsaved edits are left
  // alone unless `force` names them, so a refresh never wipes what you typed.
  const applyServer = (s, { force = [], only = null } = {}) => {
    if (!s) return;
    const next = mapServer(s);
    const base = baselineRef.current;
    const live = snapshotsRef.current;
    const nextBase = { ...(base || {}) };
    SECTION_KEYS.forEach((key) => {
      if (only && !only.includes(key)) return;
      const forced = force === 'all' || force.includes(key);
      const editing = base !== null && live[key] !== base[key];
      if (editing && !forced) return;
      SETTERS[key](next[key]);
      nextBase[key] = SNAP[key](next[key]);
    });
    baselineRef.current = nextBase;
    setBaseline(nextBase);
    if (!only) {
      setLogo(next.logo);
      setBursar(next.bursar);
      setFeesControl(next.feesControl);
    }
  };

  // Treat what is on screen as saved for these sections
  const markClean = (keys) => {
    const nextBase = { ...(baselineRef.current || {}) };
    keys.forEach((k) => { nextBase[k] = snapshotsRef.current[k]; });
    baselineRef.current = nextBase;
    setBaseline(nextBase);
  };

  /* ---------- School settings: loaded once, then served from the cache ---------- */
  // Like the dashboard, the page shows the cached copy straight away. It is
  // fetched only the first time after sign-in (or reused from the dashboard,
  // which loads the same data). After that, only saves and the Refresh
  // button talk to the server; every save updates the cached copy.
  const settingsQuery = useQuery({
    queryKey: settingsKey,
    queryFn: fetchSchoolSettings,
    staleTime: Infinity,
    gcTime: CACHE_TIME,
    retry: 1,
    refetchOnWindowFocus: false, // never re-fill the form while someone is typing
    initialData: () => {
      const dash = queryClient.getQueryState(dashboardKey);
      const school = dash?.data?.school;
      const recent = !!dash?.dataUpdatedAt && Date.now() - dash.dataUpdatedAt < DASHBOARD_COPY_MAX_AGE;
      const complete = !(dash?.data?.failed || []).includes('school settings');
      return school && recent && complete ? school : undefined;
    },
    initialDataUpdatedAt: () => queryClient.getQueryState(dashboardKey)?.dataUpdatedAt,
  });

  // Fill the form from the cache before the first paint (no loading flash),
  // and take in any newer copy without touching sections being edited.
  const appliedDataRef = useRef();
  useLayoutEffect(() => {
    const data = settingsQuery.data;
    if (data === undefined || data === appliedDataRef.current) return;
    appliedDataRef.current = data;
    applyServer(data);
  }, [settingsQuery.data]);

  const offline = settingsQuery.isPaused || isOffline();
  const settingsUnavailable = !hydrated && settingsQuery.data === undefined && (settingsQuery.isError || settingsQuery.isPaused);
  const loading = !hydrated && !settingsUnavailable;
  const showSavedNotice = hydrated && (settingsQuery.isError || settingsQuery.isPaused);
  const savedAt = settingsQuery.dataUpdatedAt;
  const saved = settingsQuery.data || {};

  // Subjects tab: the KICD catalogue (loaded once) and the teacher list
  const subjectsInUse = tab === 'subjects' || dirtyKeys.includes('subjects');
  const curriculumQuery = useQuery({
    queryKey: CURRICULUM_KEY,
    queryFn: fetchCurriculum,
    staleTime: Infinity,
    gcTime: CACHE_TIME,
    retry: 1,
    enabled: hydrated && subjectsInUse,
  });
  const teachersQuery = useQuery({
    queryKey: adminKey(scope, 'teachers'),
    queryFn: fetchTeachers,
    staleTime: PUPILS_STALE_TIME,
    gcTime: CACHE_TIME,
    enabled: hydrated && tab === 'subjects',
  });

  // On phones the tab strip scrolls sideways: keep the open tab in view
  useEffect(() => {
    activeTabRef.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [tab, hydrated]);

  // Ask before leaving the page with unsaved changes
  useEffect(() => {
    if (!hasChanges) return undefined;
    const warn = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [hasChanges]);

  /* ---------- Keeping the cache in step ---------- */
  // Merge what a save returned into the cached copy (no extra request)
  const patchCache = (patch) => {
    const next = queryClient.setQueryData(settingsKey, (old) => ({ ...(old || {}), ...patch }));
    appliedDataRef.current = next;
    return next;
  };

  const reloadFromServer = async (force = []) => {
    const s = await queryClient.fetchQuery({
      queryKey: settingsKey, queryFn: fetchSchoolSettings,
      staleTime: 0, gcTime: CACHE_TIME, networkMode: 'always',
    });
    appliedDataRef.current = s;
    applyServer(s, { force });
    return s;
  };

  const syncAfterSave = async (keys, patch) => {
    if (patch) {
      applyServer(patchCache(patch), { force: keys });
      return;
    }
    try {
      await reloadFromServer(keys);
    } catch {
      markClean(keys); // saved, but couldn't re-read it
    }
  };

  const markOtherPagesStale = () => queryClient.invalidateQueries({
    predicate: ({ queryKey }) =>
      queryKey[0] === 'admin' && queryKey[1] === scope && typeof queryKey[2] === 'string'
      && queryKey[2] !== 'school-settings' && RELATED_PAGES.test(queryKey[2]),
  });

  const reloadQuietly = async () => {
    try { await reloadFromServer(); } catch { toast.error("Saved, but couldn't reload the latest settings"); }
    markOtherPagesStale();
  };

  // Saving needs the server: refuse clearly instead of failing halfway
  const blockedOffline = (what) => {
    if (!isOffline()) return false;
    toast.error(`You're offline — ${what}. Reconnect and try again.`);
    return true;
  };

  // Student list for 'Load from pupils': shared with the Students page;
  // a fresh copy when online, otherwise the saved copy.
  const loadPupilsList = async () => {
    const key = adminKey(scope, 'pupils');
    const savedCopy = () => queryClient.getQueryData(key);
    if (!isOffline()) {
      try {
        return await queryClient.fetchQuery({
          queryKey: key, queryFn: fetchPupils,
          staleTime: PUPILS_STALE_TIME, gcTime: CACHE_TIME, networkMode: 'always',
        });
      } catch (err) {
        const copy = savedCopy();
        if (copy) {
          toast("Couldn't reach the server — using the saved student list");
          return copy;
        }
        throw err;
      }
    }
    const copy = savedCopy();
    if (copy) {
      toast("You're offline — using the saved student list");
      return copy;
    }
    const err = new Error('No saved student list on this device');
    err.code = 'NO_SAVED_DATA';
    throw err;
  };

  /* ============================================================
     SCHOOL DETAILS
     ============================================================ */
  const handleIdentityChange = (e) => {
    const { name, value } = e.target;
    setIdentity((prev) => ({ ...prev, [name]: value }));
  };

  const handleLogoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const resetInput = () => { if (logoInputRef.current) logoInputRef.current.value = ''; };

    if (!file.type.startsWith('image/')) {
      toast.error('Select an image (PNG, JPG)');
      resetInput();
      return;
    }
    if (blockedOffline('logo NOT saved')) { resetInput(); return; }

    const previous = logo;
    const t = toast.loading('Processing logo...');
    setIsSavingLogo(true);
    try {
      const compressed = await compressImage(file, {
        maxWidth: 400, maxHeight: 400, quality: 0.85, maxBytes: 400 * 1024,
      });
      setLogo(compressed);
      const res = await api.put('/school/logo', { schoolLogo: compressed });
      ensureOk(res, 'Failed to save logo');
      patchCache({ schoolLogo: compressed });
      markOtherPagesStale();
      toast.success(`Logo saved (${Math.round(compressed.length / 1024)} KB)`, { id: t });
    } catch (err) {
      console.error(err);
      setLogo(previous);
      toast.error(errMsg(err, 'Failed to process image'), { id: t });
    } finally {
      setIsSavingLogo(false);
      resetInput();
    }
  };

  const removeLogo = async () => {
    if (!window.confirm('Remove the school logo?')) return;
    if (blockedOffline('logo NOT removed')) return;
    const previous = logo;
    setLogo('');
    try {
      const res = await api.put('/school/logo', { schoolLogo: null });
      ensureOk(res, 'Failed to remove logo');
      patchCache({ schoolLogo: null });
      markOtherPagesStale();
      toast.success('Logo removed');
    } catch (err) {
      setLogo(previous);
      toast.error(errMsg(err, 'Failed to remove logo'));
    }
  };

  /* ============================================================
     CLASSES & STREAMS
     ============================================================ */
  const handleMaxStreams = (e) => setMaxStreams(parseInt(e.target.value, 10) || 1);

  const addStream = (cls) => {
    const curr = streams[cls] || [];
    let cap = maxStreams;

    if (cap < 2) {
      const ok = window.confirm(
        `You currently have only ${cap} stream allowed per class.\n\n` +
        'Enable streams (raise limit to 2+)?'
      );
      if (!ok) return;
      cap = Math.max(2, curr.length + 1);
      setMaxStreams(cap);
      toast.success(`Streams enabled — limit is now ${cap}`);
    }

    if (curr.length >= cap) {
      toast.error(`Max ${cap} stream(s). Raise the limit to add more.`);
      return;
    }
    setStreams((prev) => ({ ...prev, [cls]: [...(prev[cls] || []), ''] }));
  };

  const removeStream = (cls, idx) =>
    setStreams((prev) => ({ ...prev, [cls]: (prev[cls] || []).filter((_, i) => i !== idx) }));

  const updateStream = (cls, idx, val) =>
    setStreams((prev) => {
      const arr = [...(prev[cls] || [])];
      arr[idx] = val;
      return { ...prev, [cls]: arr };
    });

  const toggleClassActive = (name) =>
    setClassList((prev) => prev.map((c) => (c.name === name ? { ...c, isActive: !c.isActive } : c)));

  const addClass = (name) => {
    setClassList((prev) => (prev.some((c) => c.name === name)
      ? prev.map((c) => (c.name === name ? { ...c, isActive: true } : c))
      : sortClassesByOrder([...prev, { name, isActive: true }])));
    setStreams((prev) => (prev[name] ? prev : { ...prev, [name]: [] }));
  };

  const removeClassLocally = (name) => {
    setClassList((prev) => prev.filter((c) => c.name !== name));
    setStreams((prev) => {
      const next = { ...prev };
      delete next[name];
      return next;
    });
  };

  const removeClass = (name) => {
    if (!window.confirm(`Remove "${name}" completely?`)) return;
    removeClassLocally(name);
  };

  // DELETE a class from the DB (with deactivate fallback if pupils exist)
  const deleteClassPermanently = async (name) => {
    if (!classList.some((c) => c.name === name)) return;
    if (!window.confirm(
      `Permanently delete "${name}"?\n\n` +
      '• This removes it from the school settings immediately.\n' +
      '• If pupils are still assigned to this class, you will be offered to deactivate it instead.\n\n' +
      'Continue?'
    )) return;
    if (blockedOffline('class NOT deleted')) return;

    const hadEdits = dirtyKeys.includes('classes');
    try {
      const res = await api.delete(`/school/classes/${encodeURIComponent(name)}`);
      if (!res.data?.success) {
        toast.error(res.data?.message || 'Delete failed');
        return;
      }
      toast.success(`"${name}" deleted`);
      // Keep any other unsaved class edits; just take this class out of them
      if (hadEdits) removeClassLocally(name);
      if (Array.isArray(res.data.data)) applyServer(patchCache({ classes: res.data.data }));
      else await reloadFromServer().catch(() => removeClassLocally(name));
      markOtherPagesStale();
    } catch (e) {
      const msg = e.response?.data?.message || 'Failed to delete class';
      // If the backend refuses because pupils exist, offer deactivate instead.
      if (/pupil|student|in use|assigned/i.test(msg)) {
        if (window.confirm(`${msg}\n\nDeactivate "${name}" instead?`)) {
          toggleClassActive(name);
          toast(`"${name}" marked inactive — save to apply`);
        }
        return;
      }
      toast.error(msg);
    }
  };

  const addCustomClass = () => {
    const name = newClassName.trim();
    if (!name) return toast.error('Enter class name');
    if (classList.some((c) => c.name === name)) return toast.error('Already exists');
    addClass(name);
    setNewClassName('');
    return undefined;
  };

  const loadStreamsFromPupils = async () => {
    setIsLoadingPupils(true);
    try {
      const pupilsList = await loadPupilsList();
      const map = {};
      (pupilsList || []).forEach((p) => {
        const s = str(p.stream).trim();
        if (p.class && s) (map[p.class] = map[p.class] || new Set()).add(s);
      });

      const updated = { ...streams };
      let maxFound = 0;
      Object.keys(map).forEach((cls) => {
        const arr = Array.from(map[cls]);
        updated[cls] = arr;
        maxFound = Math.max(maxFound, arr.length);
      });

      if (!maxFound) {
        toast('No streams found on pupils');
        return;
      }
      setStreams(updated);
      if (maxFound > maxStreams) {
        setMaxStreams(maxFound);
        toast.success(`Streams loaded — limit auto-raised to ${maxFound}`);
      } else {
        toast.success('Streams loaded from pupils');
      }
    } catch (err) {
      toast.error(err?.code === 'NO_SAVED_DATA'
        ? "You're offline and the student list hasn't been loaded on this device yet."
        : 'Failed to load streams');
    } finally {
      setIsLoadingPupils(false);
    }
  };

  /* ============================================================
     SKILLS, AI WEIGHTING, CAREER MAPPING, REPORT CARDS
     ============================================================ */
  const addSkillCategory = () => {
    const name = newCategory.trim();
    if (!name) return toast.error('Enter category');
    if (skills.categories.some((c) => str(c.name).toLowerCase() === name.toLowerCase())) return toast.error('Already exists');
    setSkills((prev) => ({
      ...prev,
      categories: [...prev.categories, { name, active: true, order: prev.categories.length + 1 }],
    }));
    setNewCategory('');
    return undefined;
  };

  const removeSkillCategory = (idx) =>
    setSkills((prev) => ({ ...prev, categories: prev.categories.filter((_, i) => i !== idx) }));

  const addProficiency = () => {
    const name = newProficiency.name.trim();
    if (!name) return toast.error('Enter level name');
    if (skills.proficiencyLevels.some((l) => str(l.name).toLowerCase() === name.toLowerCase())) return toast.error('Already exists');
    const rank = newProficiency.rank ? parseInt(newProficiency.rank, 10) : skills.proficiencyLevels.length + 1;
    const updated = [...skills.proficiencyLevels, { name, rank, active: true }].sort((a, b) => a.rank - b.rank);
    setSkills((prev) => ({ ...prev, proficiencyLevels: updated }));
    setNewProficiency({ name: '', rank: '' });
    return undefined;
  };

  const removeProficiency = (idx) =>
    setSkills((prev) => ({ ...prev, proficiencyLevels: prev.proficiencyLevels.filter((_, i) => i !== idx) }));

  const addCareerMapping = () => {
    if (!skills.categories.length) return toast.error('Add skill categories first');
    setCareer((prev) => [...prev, { _key: uid(), categoryName: skills.categories[0].name, clustersText: '' }]);
    return undefined;
  };
  const updateCareerMapping = (key, field, val) =>
    setCareer((prev) => prev.map((m) => (m._key === key ? { ...m, [field]: val } : m)));
  const removeCareerMapping = (key) => setCareer((prev) => prev.filter((m) => m._key !== key));

  const toggleReportCard = (field) => setReportCard((prev) => ({ ...prev, [field]: !prev[field] }));

  /* ============================================================
     SAVING — one "Save changes" button saves every edited section
     ============================================================ */
  const saveGeneral = async () => {
    if (!identity.name.trim()) throw new Error('School name is required');
    const finalClasses = classList.map((c) => ({
      name: c.name,
      streams: cleanStreams(streams[c.name]),
      isActive: c.isActive !== false,
    }));
    const largestStreamCount = Math.max(0, ...finalClasses.map((c) => c.streams.length));
    const effectiveMax = Math.max(Number(maxStreams) || 1, largestStreamCount);

    const res = await api.put('/school/settings', {
      name: identity.name.trim(),
      phoneNumber: identity.phone,
      address: identity.address,
      website: identity.website,
      motto: identity.motto,
      maxStreamsPerClass: effectiveMax,
      classes: finalClasses,
    });
    ensureOk(res, 'Save failed');
    const data = res.data.data;
    await syncAfterSave(['identity', 'classes'], data && data.schoolName !== undefined ? data : null);
    return effectiveMax !== maxStreams ? `Stream limit auto-raised to ${effectiveMax}` : '';
  };

  const saveSubjects = async () => {
    const catalogue = curriculumQuery.data || queryClient.getQueryData(CURRICULUM_KEY);
    if (!catalogue) throw new Error('The KICD subject list is still loading. Try again in a moment.');
    // Only classes that differ from the KICD defaults are checked and stored
    const changed = classList.filter((c) => subjects[c.name]
      && snapClassConfig(subjects[c.name]) !== snapClassConfig(defaultClassConfig(c.name, catalogue)));
    const problems = changed.flatMap((c) => checkClassConfig(c.name, subjects[c.name], catalogue));
    if (problems.length) throw new Error(problems[0]);
    const payload = changed.map((c) => classConfigPayload(c.name, subjects[c.name]));
    const res = await api.put('/school/subjects', { classes: payload });
    ensureOk(res, 'Failed to save subjects');
    await syncAfterSave(['subjects'], res.data.data?.classes ? { subjectConfig: res.data.data } : null);
    return '';
  };

  const saveGrading = async () => {
    const check = checkGrading(grading);
    if (check.problems.length) throw new Error(check.problems[0]);
    const payload = {
      isCustom: grading.isCustom,
      // Standard levels: send no rules so the custom ones are removed
      rules: grading.isCustom
        ? [...grading.rules].sort(byMaxDesc).map((r) => ({
          grade: r.grade.trim(),
          minScore: toInt(r.minScore),
          maxScore: toInt(r.maxScore),
          description: r.description.trim(),
          color: ruleColor(r.color),
        }))
        : [],
    };
    const res = await api.put('/school/grading-system', payload);
    ensureOk(res, 'Failed to save grading system');
    await syncAfterSave(['grading'], { gradingSystem: res.data.data || payload });
    return grading.isCustom ? '' : 'Custom grades removed — the standard CBE levels apply';
  };

  const saveReportCard = async () => {
    const res = await api.put('/school/report-card-config', reportCard);
    ensureOk(res, 'Failed to save report card settings');
    await syncAfterSave(['reportCard'], { reportCardConfig: res.data.data || reportCard });
    return '';
  };

  const saveSkills = async () => {
    const res = await api.put('/school/skills-config', skills);
    ensureOk(res, 'Failed to save skills config');
    await syncAfterSave(['skills'], { skillsConfig: res.data.data || skills });
    return '';
  };

  const saveAi = async () => {
    const total = ai.academic + ai.skills + ai.interests;
    if (total !== 100) throw new Error(`Weights must total 100% (currently ${total}%)`);
    const res = await api.put('/school/ai-weighting', ai);
    ensureOk(res, 'Failed to save AI weighting');
    await syncAfterSave(['ai'], { aiWeighting: res.data.data || ai });
    return '';
  };

  const saveCareer = async () => {
    const mapping = career.map((m) => ({ categoryName: m.categoryName, careerClusters: parseClusters(m.clustersText) }));
    const res = await api.put('/school/career-mapping', { mapping });
    ensureOk(res, 'Failed to save career mapping');
    await syncAfterSave(['career'], { careerPathwayMapping: res.data.data || mapping });
    return '';
  };

  const SAVE_GROUPS = [
    { keys: ['identity', 'classes'], run: saveGeneral },
    { keys: ['subjects'], run: saveSubjects }, // after classes, so new classes exist first
    { keys: ['grading'], run: saveGrading },
    { keys: ['reportCard'], run: saveReportCard },
    { keys: ['skills'], run: saveSkills },
    { keys: ['ai'], run: saveAi },
    { keys: ['career'], run: saveCareer },
  ];

  const saveChanges = async () => {
    const groups = SAVE_GROUPS.filter((g) => g.keys.some((k) => dirtyKeys.includes(k)));
    if (!groups.length || isSaving) return;
    if (blockedOffline('changes NOT saved')) return;

    setIsSaving(true);
    const savedKeys = [];
    const notes = [];
    const failures = [];
    for (const g of groups) {
      const edited = g.keys.filter((k) => dirtyKeys.includes(k));
      try {
        const note = await g.run();
        savedKeys.push(...edited);
        if (note) notes.push(note);
      } catch (e) {
        console.error(e);
        failures.push({ key: edited[0], message: errMsg(e, 'Save failed') });
      }
    }
    setIsSaving(false);

    if (savedKeys.length) {
      markOtherPagesStale();
      toast.success([`Saved: ${savedKeys.map((k) => SECTION_LABELS[k]).join(', ')}`, ...notes].join('\n'));
    }
    if (failures.length) {
      selectTab(SECTION_TAB[failures[0].key]);
      toast.error(failures.map((f) => `${SECTION_LABELS[f.key]}: ${f.message}`).join('\n'), { duration: 6000 });
    }
  };

  const discardChanges = () => {
    if (!window.confirm(`Discard unsaved changes in ${dirtyKeys.map((k) => SECTION_LABELS[k]).join(', ')}?`)) return;
    applyServer(settingsQuery.data, { force: dirtyKeys, only: dirtyKeys });
    toast('Changes discarded');
  };

  const handleRefresh = async () => {
    if (isOffline()) return toast.error("You're offline — showing saved settings");
    if (hasChanges && !window.confirm('Reload the latest settings from the server? Your unsaved changes will be discarded.')) return undefined;
    setRefreshing(true);
    try {
      await reloadFromServer('all');
      toast.success('Settings are up to date');
    } catch {
      toast.error("Couldn't reach the server — showing saved settings");
    } finally {
      setRefreshing(false);
    }
    return undefined;
  };

  /* ============================================================
     BURSAR (each action is saved straight away)
     ============================================================ */
  const resetBursarForm = () => {
    setShowBursarForm(false);
    setBursarStep('form');
    setBursarForm(EMPTY_BURSAR_FORM);
  };

  const sendBursarCode = async () => {
    if (!bursarForm.name.trim()) return toast.error('Name required');
    if (!/^\S+@\S+\.\S+$/.test(bursarForm.email)) return toast.error('Valid email required');
    if (!bursarForm.phone.trim()) return toast.error('Phone required');
    if (blockedOffline('code NOT sent')) return undefined;

    setBursarLoading(true);
    try {
      const res = await api.post('/school/bursar/send-code', {
        name: bursarForm.name,
        email: bursarForm.email,
        phone: bursarForm.phone,
      });
      if (res.data.success) {
        toast.success('Verification code sent to bursar email');
        setBursarStep('verify');
      } else toast.error(res.data.message || 'Failed to send code');
    } catch (e) {
      toast.error(e.response?.data?.message || 'Error sending code');
    } finally {
      setBursarLoading(false);
    }
    return undefined;
  };

  const registerBursar = async () => {
    if (!bursarForm.code || bursarForm.code.length !== 6) return toast.error('Enter 6-digit code');
    if (blockedOffline('bursar NOT registered')) return undefined;
    setBursarLoading(true);
    try {
      const res = await api.post('/school/bursar/register', { code: bursarForm.code });
      if (res.data.success) {
        toast.success('Bursar registered');
        resetBursarForm();
        await reloadQuietly();
      } else toast.error(res.data.message || 'Registration failed');
    } catch (e) {
      toast.error(e.response?.data?.message || 'Error registering bursar');
    } finally {
      setBursarLoading(false);
    }
    return undefined;
  };

  const toggleBursarStatus = async () => {
    if (!bursar) return;
    const next = bursar.status === 'active' ? 'inactive' : 'active';
    if (!window.confirm(`${next === 'active' ? 'Reactivate' : 'Deactivate'} bursar?`)) return;
    if (blockedOffline('bursar status NOT changed')) return;
    try {
      const res = await api.patch('/school/bursar/status', { status: next });
      if (res.data.success) {
        toast.success(`Bursar ${next}`);
        await reloadQuietly();
      } else toast.error(res.data.message || 'Failed to update status');
    } catch {
      toast.error('Failed to update status');
    }
  };

  const deleteBursar = async () => {
    if (!window.confirm('Delete bursar account?')) return;
    if (blockedOffline('bursar NOT deleted')) return;
    try {
      const res = await api.delete('/school/bursar');
      if (res.data.success) {
        toast.success('Bursar deleted');
        await reloadQuietly();
      } else toast.error(res.data.message || 'Failed to delete bursar');
    } catch {
      toast.error('Failed to delete bursar');
    }
  };

  /* ============================================================
     RENDER
     ============================================================ */
  if (loading) {
    return (
      <Layout title="School Settings" subtitle="Configure your school">
        <PageSkeleton />
      </Layout>
    );
  }

  if (settingsUnavailable) {
    return (
      <Layout title="School Settings" subtitle="Configure your school">
        <LoadProblem offline={offline} onRetry={() => settingsQuery.refetch()} />
      </Layout>
    );
  }

  const activeClasses = sortClassesByOrder(classList.filter((c) => c.isActive));
  const inactiveClasses = sortClassesByOrder(classList.filter((c) => !c.isActive));
  const streamCount = activeClasses.reduce((n, c) => n + cleanStreams(streams[c.name]).length, 0);
  const bursarActive = bursar?.status === 'active';

  /* ---------- Summary banner ---------- */
  const renderHero = () => (
    <div className="rounded-2xl bg-gradient-to-r from-green-600 to-blue-600 p-4 text-white shadow-md sm:p-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <div className="flex h-16 w-16 flex-shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white shadow-sm">
          {logo
            ? <img src={logo} alt="" className="max-h-full max-w-full object-contain p-1" />
            : <FiHome className="h-7 w-7 text-green-600" />}
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-lg font-bold sm:text-xl">{identity.name || 'Your school'}</h2>
          <p className="truncate text-sm text-white/80">{identity.motto || 'No motto yet'}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <HeroChip icon={FiBookOpen}>{plural(activeClasses.length, 'active class', 'active classes')}</HeroChip>
            <HeroChip icon={FiLayers}>{plural(streamCount, 'stream')}</HeroChip>
            <HeroChip icon={FiAward}>
              {grading.isCustom ? `Custom grading · ${plural(grading.rules.length, 'grade')}` : 'Standard CBE grading'}
            </HeroChip>
            <HeroChip icon={FiUserCheck}>{bursar ? `Bursar ${bursarActive ? 'active' : 'inactive'}` : 'No bursar'}</HeroChip>
          </div>
        </div>
        <div className="flex items-center justify-between gap-2 sm:flex-col sm:items-end">
          <button
            type="button" onClick={handleRefresh} disabled={refreshing}
            className="inline-flex items-center gap-2 rounded-lg bg-white/15 px-3 py-2 text-sm font-medium hover:bg-white/25 disabled:opacity-60"
          >
            <FiRefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
            {refreshing ? 'Refreshing...' : 'Refresh'}
          </button>
          {savedAt > 0 && <span className="text-[11px] text-white/70">Updated {fmtSavedAt(savedAt)}</span>}
        </div>
      </div>
    </div>
  );

  /* ---------- Tab: School details ---------- */
  const renderGeneral = () => (
    <div className="space-y-5">
      <Section icon={FiImage} tone="blue" title="School identity" description="Your school's logo, name and motto.">
        <div className="grid gap-5 md:grid-cols-[200px_minmax(0,1fr)]">
          <div className="flex min-h-[180px] flex-col items-center justify-center rounded-xl border-2 border-dashed border-gray-200 bg-gray-50 p-4 text-center">
            {logo ? (
              <img src={logo} alt="School logo" className="mb-3 max-h-24 max-w-full object-contain" />
            ) : (
              <>
                <span className="mb-2 flex h-14 w-14 items-center justify-center rounded-full border border-gray-200 bg-white">
                  <FiUpload className="h-6 w-6 text-gray-400" />
                </span>
                <p className="mb-3 text-xs text-gray-500">PNG or JPG · resized automatically</p>
              </>
            )}
            <div className="flex flex-wrap justify-center gap-2">
              <button
                type="button" onClick={() => logoInputRef.current?.click()} disabled={isSavingLogo}
                className={`${BTN.small} bg-blue-600 text-white hover:bg-blue-700`}
              >
                {isSavingLogo ? 'Saving...' : logo ? 'Change' : 'Upload logo'}
              </button>
              {logo && (
                <button
                  type="button" onClick={removeLogo} disabled={isSavingLogo}
                  className={`${BTN.small} border border-red-200 bg-white text-red-600 hover:bg-red-50`}
                >
                  Remove
                </button>
              )}
            </div>
            <input ref={logoInputRef} type="file" accept="image/*" onChange={handleLogoUpload} className="hidden" />
            <p className="mt-2 text-[11px] text-gray-400">Saved as soon as you choose it.</p>
          </div>

          <div className="space-y-4">
            <Field label="School name" required error={!identity.name.trim() ? 'School name is required' : ''}>
              <input
                type="text" name="name" value={identity.name} onChange={handleIdentityChange}
                placeholder="e.g., Neema Academy" className="input-field w-full"
              />
            </Field>
            <Field label="Motto">
              <input
                type="text" name="motto" value={identity.motto} onChange={handleIdentityChange}
                placeholder="e.g., Quality Education for All" className="input-field w-full"
              />
            </Field>
          </div>
        </div>
      </Section>

      <Section icon={FiPhone} tone="teal" title="Contact details" description="How parents and partners can reach the school.">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Email" hint="The school email can't be changed here.">
            <div className="relative">
              <input
                type="email" value={identity.email} readOnly
                className="input-field w-full cursor-not-allowed bg-gray-50 pr-9 text-gray-500"
              />
              <FiLock className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            </div>
          </Field>
          <Field label="Phone">
            <input
              type="tel" name="phone" value={identity.phone} onChange={handleIdentityChange}
              placeholder="+254 700 000000" className="input-field w-full"
            />
          </Field>
          <Field label="Website">
            <div className="relative">
              <input
                type="text" name="website" value={identity.website} onChange={handleIdentityChange}
                placeholder="www.school.com" className="input-field w-full pr-9"
              />
              <FiGlobe className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-300" />
            </div>
          </Field>
          <Field label="Address">
            <div className="relative">
              <input
                type="text" name="address" value={identity.address} onChange={handleIdentityChange}
                placeholder="Full address" className="input-field w-full pr-9"
              />
              <FiMapPin className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-300" />
            </div>
          </Field>
        </div>
      </Section>
    </div>
  );

  /* ---------- Tab: Classes & streams ---------- */
  const renderClassRow = (cls) => {
    const list = streams[cls.name] || [];
    const named = cleanStreams(list).length;
    const custom = !ALL_CBE_CLASSES.includes(cls.name);
    const canAdd = list.length < maxStreams || maxStreams === 1;
    return (
      <div key={cls.name} className="rounded-lg border border-gray-200 bg-white p-3 transition-colors hover:border-gray-300">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate text-sm font-semibold text-gray-900">{cls.name}</span>
            {custom && <Badge tone="purple">Custom</Badge>}
            <Badge tone={named ? 'green' : 'gray'}>{named ? plural(named, 'stream') : 'No streams'}</Badge>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button" onClick={() => toggleClassActive(cls.name)} title="Hide this class without deleting it"
              className="rounded-md px-2 py-1 text-xs font-medium text-amber-700 hover:bg-amber-50"
            >
              Deactivate
            </button>
            {custom && (
              <button
                type="button" onClick={() => removeClass(cls.name)} title="Take it off the list (applies when you save)"
                className="rounded-md px-2 py-1 text-xs font-medium text-gray-600 hover:bg-gray-100"
              >
                Remove
              </button>
            )}
            <button
              type="button" onClick={() => deleteClassPermanently(cls.name)} title="Delete it from the school now"
              className="rounded-md px-2 py-1 text-xs font-medium text-red-600 hover:bg-red-50"
            >
              Delete
            </button>
          </div>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {list.map((s, i) => (
            <span
              key={i}
              className="inline-flex items-center rounded-md border border-gray-300 bg-white focus-within:border-green-500 focus-within:ring-1 focus-within:ring-green-500"
            >
              <input
                type="text" value={s} placeholder={`Stream ${i + 1}`} aria-label={`${cls.name} stream ${i + 1}`}
                onChange={(e) => updateStream(cls.name, i, e.target.value)}
                className="w-24 bg-transparent px-2 py-1 text-xs outline-none"
              />
              <button
                type="button" onClick={() => removeStream(cls.name, i)} aria-label={`Remove ${cls.name} stream ${i + 1}`}
                className="px-1.5 text-gray-400 hover:text-red-500"
              >
                <FiX className="h-3.5 w-3.5" />
              </button>
            </span>
          ))}
          {canAdd ? (
            <button
              type="button" onClick={() => addStream(cls.name)}
              className="inline-flex items-center gap-1 rounded-md border border-dashed border-green-300 px-2 py-1 text-xs font-medium text-green-700 hover:bg-green-50"
            >
              <FiPlus className="h-3 w-3" /> {maxStreams === 1 && list.length === 0 ? 'Enable streams' : 'Add stream'}
            </button>
          ) : (
            <span className="text-[11px] text-amber-600">
              Limit of {maxStreams} reached — raise "Max streams / class" to add more.
            </span>
          )}
        </div>
      </div>
    );
  };

  const renderClasses = () => {
    const overLimit = activeClasses.filter((c) => cleanStreams(streams[c.name]).length > maxStreams);
    const groups = [
      ...LEVEL_ORDER.map((level) => ({ label: level, items: activeClasses.filter((c) => CBE_LEVELS[level].includes(c.name)) })),
      { label: 'Custom classes', items: activeClasses.filter((c) => !ALL_CBE_CLASSES.includes(c.name)) },
    ].filter((g) => g.items.length);
    const streamOptions = Array.from({ length: Math.max(8, maxStreams) }, (_, i) => i + 1);

    return (
      <div className="space-y-5">
        <Section
          icon={FiLayers} tone="green" title="Choose your classes"
          description="Tap a class to add it. Tap a selected class to deactivate it."
        >
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {LEVEL_ORDER.map((level) => {
              const names = CBE_LEVELS[level];
              const on = names.filter((n) => classList.some((c) => c.name === n && c.isActive)).length;
              return (
                <div key={level} className="rounded-lg border border-gray-200 p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <h4 className="text-xs font-semibold text-gray-700">{level}</h4>
                    <span className="text-[11px] text-gray-400">{on}/{names.length}</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {names.map((cls) => {
                      const entry = classList.find((c) => c.name === cls);
                      const active = entry?.isActive === true;
                      return (
                        <button
                          key={cls} type="button" aria-pressed={active}
                          onClick={() => (active ? toggleClassActive(cls) : addClass(cls))}
                          title={active ? 'Active — tap to deactivate' : entry ? 'Inactive — tap to reactivate' : 'Tap to add'}
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs transition-colors ${
                            active
                              ? 'border-green-600 bg-green-600 text-white'
                              : entry
                                ? 'border-dashed border-gray-300 bg-gray-50 text-gray-400'
                                : 'border-gray-300 bg-white text-gray-700 hover:border-green-500 hover:text-green-700'
                          }`}
                        >
                          {active ? <FiCheck className="h-3 w-3" /> : <FiPlus className="h-3 w-3" />}
                          <span className={entry && !active ? 'line-through' : ''}>{cls}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-4 border-t border-gray-100 pt-4">
            <p className="mb-2 text-xs font-medium text-gray-600">Add a class that isn't listed</p>
            <div className="flex gap-2">
              <input
                type="text" value={newClassName} placeholder="Custom class name"
                onChange={(e) => setNewClassName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && addCustomClass()}
                className="input-field flex-1"
              />
              <button type="button" onClick={addCustomClass} className={BTN.primary}>
                <FiPlus className="h-4 w-4" /> Add
              </button>
            </div>
          </div>
        </Section>

        <Section
          icon={FiBookOpen} tone="green" title={`Active classes (${activeClasses.length})`}
          description={`${plural(streamCount, 'stream')} across all active classes.`}
          actions={(
            <>
              <label className="flex items-center gap-2 text-xs font-medium text-gray-600">
                Max streams / class
                <select value={maxStreams} onChange={handleMaxStreams} className="input-field w-auto py-1.5 text-sm">
                  {streamOptions.map((n) => (
                    <option key={n} value={n}>{n === 1 ? '1 (no streams)' : n}</option>
                  ))}
                </select>
              </label>
              <button type="button" onClick={loadStreamsFromPupils} disabled={isLoadingPupils} className={BTN.secondary}>
                <FiRefreshCw className={`h-4 w-4 ${isLoadingPupils ? 'animate-spin' : ''}`} /> Load from pupils
              </button>
            </>
          )}
        >
          <div className="space-y-4">
            {maxStreams === 1 && (
              <Callout>
                <strong>Streams are off (1 per class).</strong> Set "Max streams / class" to 2 or more, or tap
                "Enable streams" on a class.
              </Callout>
            )}
            {overLimit.length > 0 && (
              <Callout type="warn">
                {overLimit.map((c) => c.name).join(', ')} {overLimit.length === 1 ? 'has' : 'have'} more streams than
                the limit. The limit will be raised automatically when you save.
              </Callout>
            )}
            {groups.length === 0 ? (
              <EmptyState icon={FiBookOpen} title="No classes yet" text='Tap classes in "Choose your classes" above.' />
            ) : (
              groups.map((g) => (
                <div key={g.label}>
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-gray-400">{g.label}</p>
                  <div className="grid gap-2 xl:grid-cols-2">{g.items.map(renderClassRow)}</div>
                </div>
              ))
            )}
          </div>
        </Section>

        {inactiveClasses.length > 0 && (
          <Section icon={FiRotateCcw} tone="gray" title={`Inactive classes (${inactiveClasses.length})`} description="Tap a class to reactivate it.">
            <div className="flex flex-wrap gap-2">
              {inactiveClasses.map((c) => (
                <button
                  key={c.name} type="button" onClick={() => toggleClassActive(c.name)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-gray-100 px-3 py-1 text-xs text-gray-700 hover:bg-gray-200"
                >
                  {c.name} <FiRefreshCw className="h-3 w-3" />
                </button>
              ))}
            </div>
          </Section>
        )}
      </div>
    );
  };

  /* ---------- Tab: Subjects & papers ---------- */
  const renderSubjects = () => (
    <SubjectsEditor
      classes={sortClassesByOrder(classList)}
      value={subjects}
      onChange={setSubjects}
      catalogue={curriculumQuery.data}
      catalogueLoading={curriculumQuery.isFetching}
      catalogueError={curriculumQuery.isError || curriculumQuery.isPaused}
      onRetryCatalogue={() => curriculumQuery.refetch()}
      teachers={teachersQuery.data || []}
      teachersLoading={teachersQuery.isFetching && !teachersQuery.data}
    />
  );

  /* ---------- Tab: Grading ---------- */
  const renderGrading = () => (
    <Section
      icon={FiAward} tone="cyan" title="Grading system & competency levels"
      description="Choose how scores are turned into grades for your school."
    >
      <GradingEditor value={grading} onChange={setGrading} saved={saved.gradingSystem} />
    </Section>
  );

  /* ---------- Tab: Report cards ---------- */
  const renderReports = () => (
    <Section icon={FiFileText} tone="pink" title="Report card display" description="Choose where school fees are shown on reports.">
      <div className="-my-3 divide-y divide-gray-100">
        {FEE_TOGGLES.map(({ key, label }) => (
          <Switch key={key} checked={reportCard[key]} onChange={() => toggleReportCard(key)} label={label} />
        ))}
      </div>
      <div className="mt-4 border-t border-gray-100 pt-4">
        <p className="mb-2 text-sm font-medium text-gray-700">Who can enable fees on reports</p>
        <Segmented
          value={reportCard.whoCanEnableFees}
          onChange={(v) => setReportCard((prev) => ({ ...prev, whoCanEnableFees: v }))}
          options={[{ value: 'admin', label: 'Admin only' }, { value: 'admin_bursar', label: 'Admin + Bursar' }]}
        />
      </div>
    </Section>
  );

  /* ---------- Tab: Skills & talents ---------- */
  const renderSkills = () => {
    const previewLevels = [...skills.proficiencyLevels].sort((a, b) => (a.rank || 0) - (b.rank || 0));
    return (
      <div className="space-y-5">
        <Section icon={FiStar} tone="orange" title="Skill categories" description="The areas teachers record talents in, e.g. Sports, Music, ICT.">
          <div className="mb-3 flex flex-wrap gap-2">
            {skills.categories.length ? skills.categories.map((cat, i) => (
              <span
                key={`${cat.name}-${i}`}
                className="inline-flex items-center gap-1.5 rounded-full border border-orange-200 bg-orange-50 py-1 pl-3 pr-1.5 text-xs font-medium text-orange-800"
              >
                {cat.name}
                <button
                  type="button" onClick={() => removeSkillCategory(i)} aria-label={`Remove ${cat.name}`}
                  className="rounded-full p-0.5 text-orange-400 hover:bg-orange-100 hover:text-red-600"
                >
                  <FiX className="h-3 w-3" />
                </button>
              </span>
            )) : <span className="text-xs italic text-gray-400">No categories yet</span>}
          </div>
          <div className="flex gap-2">
            <input
              type="text" value={newCategory} placeholder="New category (e.g., Sports, Music, ICT)"
              onChange={(e) => setNewCategory(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && addSkillCategory()}
              className="input-field flex-1 text-sm"
            />
            <button type="button" onClick={addSkillCategory} className={`${BTN_BASE} bg-orange-600 px-3 py-2 text-sm text-white hover:bg-orange-700`}>
              <FiPlus className="h-4 w-4" /> Add
            </button>
          </div>
        </Section>

        <Section icon={FiSliders} tone="blue" title="Proficiency levels" description="Each level has a rank number; levels are listed by rank.">
          {skills.proficiencyLevels.length ? (
            <ul className="mb-3 divide-y divide-gray-100 rounded-lg border border-gray-200">
              {skills.proficiencyLevels.map((lvl, i) => (
                <li key={`${lvl.name}-${i}`} className="flex items-center gap-3 px-3 py-2">
                  <span className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-blue-100 text-xs font-bold text-blue-700">
                    {lvl.rank}
                  </span>
                  <span className="flex-1 text-sm text-gray-800">{lvl.name}</span>
                  <button
                    type="button" onClick={() => removeProficiency(i)} aria-label={`Remove ${lvl.name}`}
                    className="rounded-md p-1.5 text-gray-400 hover:bg-red-50 hover:text-red-600"
                  >
                    <FiTrash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mb-3 text-xs italic text-gray-400">No levels yet</p>
          )}
          <div className="flex gap-2">
            <input
              type="text" value={newProficiency.name} placeholder="Level name (e.g., Beginner, Advanced)"
              onChange={(e) => setNewProficiency((p) => ({ ...p, name: e.target.value }))}
              onKeyDown={(e) => e.key === 'Enter' && addProficiency()}
              className="input-field flex-1 text-sm"
            />
            <input
              type="number" value={newProficiency.rank} placeholder="Rank" aria-label="Rank"
              onChange={(e) => setNewProficiency((p) => ({ ...p, rank: e.target.value }))}
              className="input-field w-20 text-sm"
            />
            <button type="button" onClick={addProficiency} className={`${BTN_BASE} bg-blue-600 px-3 py-2 text-sm text-white hover:bg-blue-700`}>
              <FiPlus className="h-4 w-4" /> Add
            </button>
          </div>
        </Section>

        <Section icon={FiCheckCircle} tone="green" title="Rules for teachers">
          <div className="-my-3 divide-y divide-gray-100">
            <Switch
              checked={skills.requireEvidenceNotes} label="Require evidence notes"
              onChange={(v) => setSkills((p) => ({ ...p, requireEvidenceNotes: v }))}
            />
            <Switch
              checked={skills.allowTeacherDelete} label="Allow teachers to delete entries"
              onChange={(v) => setSkills((p) => ({ ...p, allowTeacherDelete: v }))}
            />
          </div>
        </Section>

        <Section icon={FiEye} tone="gray" title="Preview" description="What teachers and pupils will see in the dropdowns.">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Category">
              {skills.categories.length
                ? (
                  <select className="input-field w-full text-sm">
                    {skills.categories.map((c, i) => <option key={`${c.name}-${i}`}>{c.name}</option>)}
                  </select>
                )
                : <span className="block text-xs italic text-gray-400">No categories — teachers will see an empty dropdown</span>}
            </Field>
            <Field label="Proficiency">
              {previewLevels.length
                ? (
                  <select className="input-field w-full text-sm">
                    {previewLevels.map((l, i) => <option key={`${l.name}-${i}`}>{l.name} (rank {l.rank})</option>)}
                  </select>
                )
                : <span className="block text-xs italic text-gray-400">No levels — teachers will see an empty dropdown</span>}
            </Field>
          </div>
        </Section>
      </div>
    );
  };

  /* ---------- Tab: Bursar ---------- */
  const renderBursar = () => (
    <Section
      icon={FiUserCheck} tone="purple" title="Bursar / accountant"
      description="The bursar signs in with a 6-digit code sent to their email each time — no password needed."
      actions={(
        <Badge tone={feesControl.controlledBy === 'bursar' ? 'purple' : 'green'}>
          <FiDollarSign className="h-3 w-3" /> Fees managed by {feesControl.controlledBy === 'bursar' ? 'bursar' : 'admin'}
        </Badge>
      )}
    >
      {!bursar && !showBursarForm && (
        <EmptyState
          icon={FiUserPlus} title="No bursar registered" text="Register a bursar to let them manage school fees."
          action={(
            <button type="button" onClick={() => setShowBursarForm(true)} className={`${BTN_BASE} bg-purple-600 px-4 py-2 text-sm text-white hover:bg-purple-700`}>
              <FiUserPlus className="h-4 w-4" /> Register bursar
            </button>
          )}
        />
      )}

      {showBursarForm && (
        <div className="rounded-xl border border-purple-200 bg-purple-50 p-4">
          <ol className="mb-4 flex items-center gap-2 text-xs">
            {[['form', 'Bursar details'], ['verify', 'Verify code']].map(([step, label], i) => {
              const current = bursarStep === step;
              const done = bursarStep === 'verify' && step === 'form';
              return (
                <li key={step} className="flex items-center gap-2">
                  {i > 0 && <span className="h-px w-6 bg-purple-200" />}
                  <span className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold ${
                    done ? 'bg-green-600 text-white' : current ? 'bg-purple-600 text-white' : 'bg-white text-gray-400'
                  }`}
                  >
                    {done ? <FiCheck className="h-3 w-3" /> : i + 1}
                  </span>
                  <span className={current ? 'font-semibold text-gray-800' : 'text-gray-500'}>{label}</span>
                </li>
              );
            })}
          </ol>

          {bursarStep === 'form' && (
            <div className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-3">
                {[['name', 'Full name', 'text'], ['email', 'Email', 'email'], ['phone', 'Phone', 'tel']].map(([f, label, type]) => (
                  <Field key={f} label={label} required>
                    <input
                      type={type} name={f} value={bursarForm[f]}
                      onChange={(e) => setBursarForm((p) => ({ ...p, [f]: e.target.value }))}
                      className="input-field w-full bg-white text-sm"
                    />
                  </Field>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button" onClick={sendBursarCode} disabled={bursarLoading}
                  className={`${BTN_BASE} bg-purple-600 px-4 py-2 text-sm text-white hover:bg-purple-700`}
                >
                  <FiSend className="h-4 w-4" /> {bursarLoading ? 'Sending...' : 'Send code'}
                </button>
                <button type="button" onClick={resetBursarForm} className={BTN.secondary}>Cancel</button>
              </div>
            </div>
          )}

          {bursarStep === 'verify' && (
            <div className="space-y-3">
              <p className="text-xs text-gray-600">Code sent to <strong>{bursarForm.email}</strong></p>
              <input
                type="text" inputMode="numeric" value={bursarForm.code} maxLength={6} placeholder="000000"
                aria-label="6-digit verification code"
                onChange={(e) => setBursarForm((p) => ({ ...p, code: e.target.value.replace(/\D/g, '').slice(0, 6) }))}
                className="input-field w-full max-w-xs bg-white text-center text-xl tracking-widest"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button" onClick={registerBursar} disabled={bursarLoading || bursarForm.code.length !== 6}
                  className={BTN.primary}
                >
                  <FiCheck className="h-4 w-4" /> {bursarLoading ? 'Registering...' : 'Verify & register'}
                </button>
                <button type="button" onClick={() => setBursarStep('form')} className={BTN.secondary}>Back</button>
                <button
                  type="button" onClick={sendBursarCode} disabled={bursarLoading}
                  className="px-2 text-sm font-medium text-purple-700 hover:underline disabled:opacity-50"
                >
                  Resend code
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {bursar && (
        <div className={`flex flex-col gap-4 rounded-xl border border-gray-200 p-4 sm:flex-row sm:items-center ${showBursarForm ? 'mt-4' : ''}`}>
          <div className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-full bg-purple-100 font-bold text-purple-700">
            {initials(bursar.name)}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-semibold text-gray-900">{bursar.name}</p>
              <Badge tone={bursarActive ? 'green' : 'red'}>{bursarActive ? 'Active' : str(bursar.status) || 'Inactive'}</Badge>
            </div>
            <div className="mt-1 flex flex-col gap-x-4 gap-y-1 text-xs text-gray-600 sm:flex-row sm:flex-wrap">
              <span className="flex items-center gap-1"><FiMail className="h-3 w-3" /> {bursar.email || '—'}</span>
              <span className="flex items-center gap-1"><FiPhone className="h-3 w-3" /> {bursar.phone || '—'}</span>
              {bursar.lastLogin && (
                <span className="flex items-center gap-1"><FiClock className="h-3 w-3" /> Last sign-in {fmtSavedAt(bursar.lastLogin)}</span>
              )}
            </div>
          </div>
          <div className="flex gap-2">
            <button
              type="button" onClick={toggleBursarStatus}
              className={`${BTN.small} border ${bursarActive ? 'border-amber-300 text-amber-700 hover:bg-amber-50' : 'border-green-300 text-green-700 hover:bg-green-50'}`}
            >
              {bursarActive ? 'Deactivate' : 'Reactivate'}
            </button>
            <button type="button" onClick={deleteBursar} className={`${BTN.small} border border-red-200 text-red-600 hover:bg-red-50`}>
              <FiTrash2 className="h-3.5 w-3.5" /> Delete
            </button>
          </div>
        </div>
      )}
    </Section>
  );

  /* ---------- Tab: AI & careers ---------- */
  const renderAdvanced = () => {
    const total = ai.academic + ai.skills + ai.interests;
    const totalOk = total === 100;
    return (
      <div className="space-y-5">
        <Section
          icon={FiTarget} tone="indigo" title="AI career insight weighting"
          description="How much each area counts in career insights. Together they must make 100%."
          actions={(
            <>
              <Badge tone={totalOk ? 'green' : 'red'}>
                {totalOk ? <FiCheck className="h-3 w-3" /> : <FiAlertCircle className="h-3 w-3" />} Total {total}%
              </Badge>
              <button
                type="button" onClick={() => setAi((p) => ({ ...p, academic: 60, skills: 30, interests: 10 }))}
                className="text-xs font-medium text-indigo-700 hover:underline"
              >
                Reset to 60 / 30 / 10
              </button>
            </>
          )}
        >
          <div className="mb-5 flex h-3 overflow-hidden rounded-full bg-gray-100">
            {AI_FIELDS.map((f) => (
              <div key={f.key} className={`${f.bar} transition-all`} style={{ width: `${(ai[f.key] / Math.max(total, 100)) * 100}%` }} />
            ))}
          </div>
          <div className="space-y-4">
            {AI_FIELDS.map((f) => (
              <div key={f.key}>
                <div className="mb-1 flex items-center justify-between text-sm">
                  <span className="flex items-center gap-2 font-medium text-gray-700">
                    <span className={`h-2.5 w-2.5 rounded-full ${f.bar}`} /> {f.label}
                  </span>
                  <span className="font-semibold tabular-nums text-gray-900">{ai[f.key]}%</span>
                </div>
                <input
                  type="range" min="0" max="100" value={ai[f.key]} aria-label={`${f.label} weight`}
                  onChange={(e) => setAi((p) => ({ ...p, [f.key]: parseInt(e.target.value, 10) || 0 }))}
                  className={`w-full ${f.accent}`}
                />
              </div>
            ))}
          </div>
          {!totalOk && (
            <Callout type="error" className="mt-4">Adjust the sliders so they add up to exactly 100% (now {total}%).</Callout>
          )}
          <div className="mt-4 border-t border-gray-100">
            <Switch
              checked={ai.dynamicEnabled} label="Dynamic weighting"
              onChange={(v) => setAi((p) => ({ ...p, dynamicEnabled: v }))}
            />
          </div>
        </Section>

        <Section
          icon={FiCompass} tone="teal" title="Career pathway mapping"
          description="Link each skill category to the careers it can lead to."
          actions={(
            <button type="button" onClick={addCareerMapping} className={`${BTN.small} bg-teal-600 text-white hover:bg-teal-700`}>
              <FiPlus className="h-3.5 w-3.5" /> Add mapping
            </button>
          )}
        >
          {career.length === 0 ? (
            <EmptyState
              icon={FiCompass} title="No mappings yet"
              text={skills.categories.length
                ? 'Add a mapping to connect a skill category to careers.'
                : 'Add skill categories first (Skills & talents tab).'}
            />
          ) : (
            <div className="space-y-2">
              {career.map((item) => {
                const known = skills.categories.some((c) => c.name === item.categoryName);
                const clusters = parseClusters(item.clustersText);
                return (
                  <div key={item._key} className="rounded-lg border border-gray-200 p-3">
                    <div className="grid gap-2 sm:grid-cols-[minmax(0,200px)_minmax(0,1fr)_auto] sm:items-center">
                      <select
                        value={item.categoryName} aria-label="Skill category"
                        onChange={(e) => updateCareerMapping(item._key, 'categoryName', e.target.value)}
                        className="input-field w-full text-sm"
                      >
                        {!known && <option value={item.categoryName}>{item.categoryName || '—'} (removed)</option>}
                        {skills.categories.map((cat, i) => (
                          <option key={`${cat.name}-${i}`} value={cat.name}>{cat.name}</option>
                        ))}
                      </select>
                      <input
                        type="text" value={item.clustersText} aria-label="Careers"
                        placeholder="Careers, separated by commas (e.g., Engineer, Architect)"
                        onChange={(e) => updateCareerMapping(item._key, 'clustersText', e.target.value)}
                        className="input-field w-full text-sm"
                      />
                      <button
                        type="button" onClick={() => removeCareerMapping(item._key)} aria-label="Remove mapping"
                        className="justify-self-end rounded-md p-2 text-gray-400 hover:bg-red-50 hover:text-red-600"
                      >
                        <FiTrash2 className="h-4 w-4" />
                      </button>
                    </div>
                    {clusters.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {clusters.map((c, i) => <Badge key={`${c}-${i}`} tone="cyan">{c}</Badge>)}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </Section>
      </div>
    );
  };

  const PANELS = {
    general: renderGeneral,
    classes: renderClasses,
    subjects: renderSubjects,
    grading: renderGrading,
    reports: renderReports,
    skills: renderSkills,
    bursar: renderBursar,
    advanced: renderAdvanced,
  };

  return (
    <Layout title="School Settings" subtitle="Configure your school">
      <div className="space-y-5">
        {showSavedNotice && <SavedDataNotice offline={offline} savedAt={savedAt} />}
        {renderHero()}

        <div className="lg:grid lg:grid-cols-[220px_minmax(0,1fr)] lg:items-start lg:gap-5">
          <nav
            aria-label="Settings sections"
            className="flex gap-1 overflow-x-auto rounded-xl border border-gray-100 bg-white p-1.5 shadow-sm lg:sticky lg:top-4 lg:flex-col lg:overflow-visible"
          >
            {TABS.map((t) => {
              const Icon = t.icon;
              const isActive = t.id === tab;
              const edited = t.sections.some((k) => dirtyKeys.includes(k));
              return (
                <button
                  key={t.id} ref={isActive ? activeTabRef : undefined}
                  type="button" onClick={() => selectTab(t.id)} aria-current={isActive ? 'page' : undefined}
                  className={`flex items-center gap-2.5 whitespace-nowrap rounded-lg px-3 py-2 text-sm transition-colors ${
                    isActive ? 'bg-green-50 font-semibold text-green-700' : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'
                  }`}
                >
                  <Icon className="h-4 w-4 flex-shrink-0" />
                  <span className="flex-1 text-left">{t.label}</span>
                  {edited && <span className="h-2 w-2 rounded-full bg-amber-500" title="Unsaved changes" />}
                </button>
              );
            })}
          </nav>

          <div className="mt-4 min-w-0 lg:mt-0">
            {(PANELS[tab] || renderGeneral)()}

            {hasChanges && (
              <div className="sticky bottom-3 z-30 mt-5">
                <div className="flex flex-col gap-3 rounded-xl bg-gray-900 px-4 py-3 text-white shadow-xl sm:flex-row sm:items-center">
                  <div className="flex min-w-0 flex-1 items-start gap-2 text-sm">
                    <FiAlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0 text-amber-400" />
                    <p className="min-w-0">
                      <span className="font-semibold">Unsaved changes</span>
                      <span className="text-gray-300"> · </span>
                      {dirtyKeys.map((k, i) => (
                        <React.Fragment key={k}>
                          {i > 0 && <span className="text-gray-400">, </span>}
                          <button type="button" onClick={() => selectTab(SECTION_TAB[k])} className="text-gray-200 underline-offset-2 hover:underline">
                            {SECTION_LABELS[k]}
                          </button>
                        </React.Fragment>
                      ))}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button" onClick={discardChanges} disabled={isSaving}
                      className="flex-1 rounded-lg px-3 py-2 text-sm font-medium text-gray-200 hover:bg-white/10 disabled:opacity-50 sm:flex-none"
                    >
                      Discard
                    </button>
                    <button
                      type="button" onClick={saveChanges} disabled={isSaving}
                      className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-green-500 px-4 py-2 text-sm font-semibold text-white hover:bg-green-600 disabled:opacity-60 sm:flex-none"
                    >
                      {isSaving ? <FiRefreshCw className="h-4 w-4 animate-spin" /> : <FiSave className="h-4 w-4" />}
                      {isSaving ? 'Saving...' : 'Save changes'}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </Layout>
  );
};

export default SchoolSettings;