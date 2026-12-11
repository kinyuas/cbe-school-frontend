// src/utils/curriculum.js
// ============================================================
// Shared subject / paper helpers for School Settings, exam scheduling
// and marks entry. The KICD catalogue itself lives on the server
// (GET /school/curriculum); these rules mirror backend/utils/subjectConfig.js.
// ============================================================

export const MAX_PAPERS = 6;

const str = (v) => (v === null || v === undefined ? '' : String(v));
const norm = (v) => str(v).trim().toLowerCase().replace(/\s+/g, ' ');
let keySeq = 0;
export const newKey = () => `p${Date.now().toString(36)}${(keySeq++).toString(36)}`;

/* ---------- Grades and education levels ---------- */
export const GRADE_CLASS_NAMES = {
  PG: ['Play Group', 'Playgroup', 'PG'],
  PP1: ['Pre-Primary 1', 'PP1', 'PP 1'],
  PP2: ['Pre-Primary 2', 'PP2', 'PP 2'],
  G1: ['Grade 1'], G2: ['Grade 2'], G3: ['Grade 3'],
  G4: ['Grade 4'], G5: ['Grade 5'], G6: ['Grade 6'],
  G7: ['Grade 7'], G8: ['Grade 8'], G9: ['Grade 9'],
  G10: ['Grade 10'], G11: ['Grade 11'], G12: ['Grade 12'],
};

export const GRADE_LABELS = {
  PG: 'Playgroup', PP1: 'PP1', PP2: 'PP2',
  G1: 'Grade 1', G2: 'Grade 2', G3: 'Grade 3', G4: 'Grade 4', G5: 'Grade 5', G6: 'Grade 6',
  G7: 'Grade 7', G8: 'Grade 8', G9: 'Grade 9', G10: 'Grade 10', G11: 'Grade 11', G12: 'Grade 12',
};

export const EDUCATION_LEVELS = [
  { key: 'early', label: 'Playgroup', grades: ['PG'] },
  { key: 'preprimary', label: 'Pre-Primary (PP1–PP2)', grades: ['PP1', 'PP2'] },
  { key: 'lower', label: 'Lower Primary (Grade 1–3)', grades: ['G1', 'G2', 'G3'] },
  { key: 'upper', label: 'Upper Primary (Grade 4–6)', grades: ['G4', 'G5', 'G6'] },
  { key: 'junior', label: 'Junior School (Grade 7–9)', grades: ['G7', 'G8', 'G9'] },
  { key: 'senior', label: 'Senior School (Grade 10–12)', grades: ['G10', 'G11', 'G12'] },
];

export const gradeKeyForClass = (className) => {
  const n = norm(className);
  const hit = Object.entries(GRADE_CLASS_NAMES).find(([, names]) => names.some((c) => norm(c) === n));
  return hit ? hit[0] : null;
};

export const isSeniorGrade = (gradeKey) => ['G10', 'G11', 'G12'].includes(gradeKey);
export const levelForGrade = (gradeKey) => EDUCATION_LEVELS.find((l) => l.grades.includes(gradeKey)) || null;

/* ---------- The school's saved subject set-up (from /school/settings) ---------- */
export const findClassConfig = (settings, className) =>
  (settings?.subjectConfig?.classes || []).find((c) => c.className === className) || null;

// Which grade's curriculum a class follows (custom classes pick one in Settings)
export const classGradeKey = (settings, className) =>
  gradeKeyForClass(className) || findClassConfig(settings, className)?.curriculumGrade || null;

export const levelForClass = (settings, className) => levelForGrade(classGradeKey(settings, className));

// Active subjects of a class, in the order Settings shows them
export const classSubjects = (settings, className) =>
  (findClassConfig(settings, className)?.subjects || []).filter((s) => s.isActive !== false);

/* ---------- Catalogue rules (subjects from GET /school/curriculum) ---------- */
// 'default' | 'religious' | 'optional' | 'track' | null
export const subjectRole = (subj, gradeKey) => {
  if (!subj || !gradeKey) return null;
  if (subj.default?.includes(gradeKey) || subj.common?.includes(gradeKey)) return 'default';
  if (subj.religious?.includes(gradeKey)) return 'religious';
  if (subj.optional?.includes(gradeKey)) return 'optional';
  if (isSeniorGrade(gradeKey) && subj.tracks?.length) return 'track';
  return null;
};

export const isSubjectAllowed = (subj, gradeKey, tracks = []) => {
  const role = subjectRole(subj, gradeKey);
  if (!role) return false;
  if (role !== 'track') return true;
  return subj.tracks.some((t) => tracks.includes(t));
};

export const isRequired = (subj, gradeKey) => !!subj?.required?.includes(gradeKey);

/* ---------- Form shape used by the Subjects & papers editor ---------- */
// Paper numbers are kept as text while typing ('' allowed); converted when saving.
export const formPaper = (p = {}) => ({
  _key: newKey(),
  name: str(p.name),
  description: str(p.description),
  maxMarks: p.maxMarks === undefined || p.maxMarks === null ? '100' : str(p.maxMarks),
  weight: p.weight === undefined || p.weight === null ? '' : str(p.weight),
});

export const formSubject = (s = {}) => ({
  code: str(s.code),
  name: str(s.name),
  kind: s.kind === 'custom' ? 'custom' : 'catalogue',
  isActive: s.isActive !== false,
  teacherId: str(s.teacherId),
  teacherName: str(s.teacherName),
  multiPaper: !!s.multiPaper,
  papers: s.multiPaper && Array.isArray(s.papers) ? s.papers.map(formPaper) : [],
});

export const formClassConfig = (c = {}) => ({
  curriculumGrade: str(c.curriculumGrade),
  tracks: Array.isArray(c.tracks) ? [...c.tracks] : [],
  subjects: (Array.isArray(c.subjects) ? c.subjects : []).map(formSubject),
});

// /school/settings → { [className]: form config }
export const mapServerSubjects = (subjectConfig) => {
  const out = {};
  (subjectConfig?.classes || []).forEach((c) => { out[c.className] = formClassConfig(c); });
  return out;
};

// KICD defaults for a class (same rule as the server)
export const defaultClassConfig = (className, catalogue, curriculumGrade = '') => {
  const gradeKey = gradeKeyForClass(className) || curriculumGrade || '';
  return {
    curriculumGrade: gradeKey,
    tracks: [],
    subjects: gradeKey
      ? (catalogue?.subjects || [])
        .filter((s) => subjectRole(s, gradeKey) === 'default')
        .map((s) => formSubject({ code: s.code, name: s.name, kind: 'catalogue', isActive: true }))
      : [],
  };
};

// Comparable fingerprint (order of subjects doesn't matter; order of papers does)
export const snapClassConfig = (cfg) => JSON.stringify([
  str(cfg?.curriculumGrade),
  [...(cfg?.tracks || [])].sort(),
  [...(cfg?.subjects || [])]
    .map((s) => [
      s.code, s.kind === 'custom' ? s.name.trim() : '', s.isActive !== false, str(s.teacherId), !!s.multiPaper,
      s.multiPaper ? s.papers.map((p) => [p.name.trim(), p.description.trim(), str(p.maxMarks), str(p.weight)]) : [],
    ])
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)),
]);

export const snapSubjects = (map) => JSON.stringify(
  Object.keys(map || {}).sort().map((k) => [k, snapClassConfig(map[k])])
);

// Form config → what PUT /school/subjects expects
export const classConfigPayload = (className, cfg) => ({
  className,
  curriculumGrade: cfg.curriculumGrade,
  tracks: cfg.tracks,
  subjects: cfg.subjects.map((s) => ({
    code: s.code,
    name: s.name.trim(),
    kind: s.kind,
    isActive: s.isActive !== false,
    teacherId: s.teacherId,
    teacherName: s.teacherName,
    multiPaper: !!s.multiPaper,
    papers: s.multiPaper
      ? s.papers.map((p) => ({
        name: p.name.trim(), description: p.description.trim(), maxMarks: Number(p.maxMarks), weight: Number(p.weight),
      }))
      : [],
  })),
});

/* ---------- Paper checks (same rules as the server) ---------- */
// Returns { total, fieldErrors: { [paperKey]: { name?, maxMarks?, weight? } }, problems: [] }
export const checkPapers = (papers = []) => {
  const fieldErrors = {};
  const problems = [];
  const names = new Map();
  let total = 0;
  if (papers.length < 2) problems.push('Add at least two papers, or switch multiple papers off.');
  if (papers.length > MAX_PAPERS) problems.push(`A subject can have at most ${MAX_PAPERS} papers.`);

  papers.forEach((p, i) => {
    const e = {};
    const name = str(p.name).trim();
    if (!name) e.name = 'Enter a paper name';
    else if (names.has(name.toLowerCase())) e.name = `Same name as paper ${names.get(name.toLowerCase()) + 1}`;
    else names.set(name.toLowerCase(), i);

    const max = Number(p.maxMarks);
    if (p.maxMarks === '' || !Number.isInteger(max) || max < 1 || max > 1000) e.maxMarks = 'Whole number, 1–1000';

    const w = Number(p.weight);
    if (p.weight === '' || !Number.isFinite(w)) e.weight = 'Enter a %';
    else if (w <= 0) e.weight = 'Must be more than 0%';
    else if (w > 100) e.weight = 'Max 100%';
    else total += w;

    if (str(p.description).trim().length > 200) e.description = '200 characters at most';
    if (Object.keys(e).length) fieldErrors[p._key] = e;
  });

  total = Math.round(total * 100) / 100;
  if (Object.keys(fieldErrors).length) problems.push('Fix the highlighted paper fields.');
  else if (papers.length >= 2 && Math.abs(total - 100) > 0.001) {
    problems.push(`Contributions add up to ${total}%. They must total exactly 100%.`);
  }
  return { total, fieldErrors, problems };
};

// Problems that stop a class's subject set-up from being saved
export const checkClassConfig = (className, cfg, catalogue) => {
  const problems = [];
  const gradeKey = gradeKeyForClass(className) || cfg.curriculumGrade;
  if (!gradeKey) {
    problems.push(`Choose which grade's curriculum ${className} follows.`);
    return problems;
  }
  const bySubject = new Map((catalogue?.subjects || []).map((s) => [s.code, s]));
  (catalogue?.subjects || []).forEach((s) => {
    if (isRequired(s, gradeKey) && !cfg.subjects.some((x) => x.code === s.code && x.isActive)) {
      problems.push(`${s.name} is compulsory in ${className}.`);
    }
  });
  cfg.subjects.forEach((s) => {
    if (s.kind === 'catalogue') {
      const cat = bySubject.get(s.code);
      if (cat && s.isActive && !isSubjectAllowed(cat, gradeKey, cfg.tracks)) {
        problems.push(`${s.name} isn't offered in ${className} with the tracks chosen.`);
      }
    }
    if (s.isActive && s.multiPaper) {
      const p = checkPapers(s.papers);
      if (p.problems.length) problems.push(`${className} ${s.name}: ${p.problems[0]}`);
    }
  });
  return problems;
};

/* ---------- Marks ---------- */
// Final mark out of 100 = sum of (score / maximum) x contribution.
// e.g. 80/100 at 40% + 70/100 at 60% = 74. null if a paper is missing or invalid.
export const finalMarkFromPapers = (papers, scores) => {
  if (!Array.isArray(papers) || papers.length === 0) return null;
  let total = 0;
  for (const p of papers) {
    const raw = scores?.[p.name];
    if (raw === '' || raw === null || raw === undefined) return null;
    const score = Number(raw);
    if (!Number.isFinite(score) || score < 0 || score > Number(p.maxMarks)) return null;
    total += (score / Number(p.maxMarks)) * Number(p.weight);
  }
  return Math.round(total * 10) / 10;
};

// Does this exam apply to this class? (older exams have no classes: all classes)
export const examCoversClass = (exam, className) =>
  !Array.isArray(exam?.classes) || exam.classes.length === 0 || exam.classes.includes(className);

// How marks for one subject are entered in an exam:
// { mode: 'single' | 'papers', papers: [...] | null }
// Uses the structure saved with the exam; older exams fall back to today's settings.
export const examSubjectPlan = (exam, className, subjectName, settings) => {
  const mode = exam?.assessmentMode === 'papers' ? 'papers' : 'single';
  if (mode === 'single') return { mode, papers: null };
  const cls = (exam.structure || []).find((c) => c.className === className);
  const fromExam = cls?.subjects?.find((s) => norm(s.name) === norm(subjectName));
  if (cls) {
    return { mode, papers: fromExam?.papers?.length >= 2 ? fromExam.papers : null };
  }
  const live = classSubjects(settings, className).find((s) => norm(s.name) === norm(subjectName));
  return { mode, papers: live?.multiPaper && live.papers?.length >= 2 ? live.papers : null };
};

// Subjects an exam covers for a class (null = not limited by the exam)
export const examSubjectsForClass = (exam, className) => {
  const cls = (exam?.structure || []).find((c) => c.className === className);
  if (cls) return cls.subjects.map((s) => s.name);
  return Array.isArray(exam?.subjects) && exam.subjects.length ? exam.subjects : null;
};
