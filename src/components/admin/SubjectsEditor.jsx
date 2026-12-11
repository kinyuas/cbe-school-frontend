// src/components/admin/SubjectsEditor.jsx
// ============================================================
// School Settings → Subjects & papers
//   1. Pick a class.
//   2. Tick the subjects it offers (KICD defaults are ticked for you).
//   3. Assign a teacher to each subject.
//   4. Subject paper configuration: only subjects with more than one
//      paper appear there; every other subject is one paper out of 100.
// The parent page owns the data and saves it with the other settings.
// ============================================================
import React, { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import {
  FiBook, FiCheck, FiPlus, FiTrash2, FiLock, FiCopy, FiRotateCcw, FiChevronUp,
  FiChevronDown, FiRefreshCw, FiFileText, FiCompass, FiAlertCircle,
} from 'react-icons/fi';
import { BTN_BASE, BTN, Section, Field, MiniLabel, FieldError, Badge, Callout, EmptyState } from './SettingsUI';
import {
  EDUCATION_LEVELS, GRADE_LABELS, MAX_PAPERS, gradeKeyForClass, isSeniorGrade, levelForGrade,
  subjectRole, isSubjectAllowed, isRequired, defaultClassConfig, formSubject, formPaper,
  snapClassConfig, checkPapers, checkClassConfig, newKey,
} from '../../utils/curriculum';

const norm = (v) => String(v ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
const slug = (v) => norm(v).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const plural = (n, word, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;

const STATUS = {
  problem: { dot: 'bg-red-500', label: 'Needs fixing' },
  warn: { dot: 'bg-amber-500', label: 'Needs attention' },
  custom: { dot: 'bg-green-500', label: 'Customised' },
  default: { dot: 'bg-gray-300', label: 'KICD defaults' },
};

const multiSubjectsWithProblems = (cfg) =>
  cfg.subjects.filter((s) => s.isActive && s.multiPaper && checkPapers(s.papers).problems.length > 0);

/* ---------- Small pieces ---------- */
const Group = ({ title, hint, actions, children }) => (
  <div className="overflow-hidden rounded-lg border border-gray-200">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 bg-gray-50 px-3 py-2">
      <div className="min-w-0">
        <p className="text-xs font-semibold text-gray-800">{title}</p>
        {hint && <p className="text-[11px] text-gray-500">{hint}</p>}
      </div>
      {actions}
    </div>
    <div className="divide-y divide-gray-100">{children}</div>
  </div>
);

const SubjectRow = ({
  name, required, active, onToggle, teacherId, teacherName, onTeacher, teachers, papers, note,
}) => (
  <div className={`flex flex-col gap-2 px-3 py-2 sm:flex-row sm:items-center ${active ? '' : 'bg-gray-50/60'}`}>
    <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
      <input
        type="checkbox" checked={active} disabled={required && active}
        onChange={(e) => onToggle(e.target.checked)}
        className="h-4 w-4 flex-shrink-0 accent-green-600 disabled:cursor-not-allowed"
        aria-label={`${name}${required ? ' (compulsory)' : ''}`}
      />
      <span className={`min-w-0 text-sm ${active ? 'font-medium text-gray-900' : 'text-gray-500'}`}>{name}</span>
      {required && <Badge tone="gray"><FiLock className="h-3 w-3" /> Compulsory</Badge>}
      {active && papers > 1 && <Badge tone="cyan">{papers} papers</Badge>}
      {note && <span className="text-[11px] text-gray-400">{note}</span>}
    </label>
    {active && (
      <select
        value={teacherId} onChange={(e) => onTeacher(e.target.value)} aria-label={`Teacher for ${name}`}
        className="input-field w-full py-1 text-xs sm:w-52"
      >
        <option value="">No teacher yet</option>
        {teacherId && !teachers.some((t) => t.id === teacherId) && (
          <option value={teacherId}>{teacherName || 'Teacher'} (not found)</option>
        )}
        {teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
      </select>
    )}
  </div>
);

/* ============================================================
   Editor
   ============================================================ */
const SubjectsEditor = ({
  classes, value, onChange, catalogue, catalogueLoading, catalogueError, onRetryCatalogue,
  teachers: rawTeachers = [], teachersLoading,
}) => {
  const activeClasses = useMemo(() => classes.filter((c) => c.isActive), [classes]);
  const [selected, setSelected] = useState(() => activeClasses[0]?.name || '');
  const [newCustom, setNewCustom] = useState('');
  const [paperPick, setPaperPick] = useState('');

  useEffect(() => {
    if (!activeClasses.some((c) => c.name === selected)) setSelected(activeClasses[0]?.name || '');
  }, [activeClasses, selected]);
  useEffect(() => { setPaperPick(''); setNewCustom(''); }, [selected]);

  const teachers = useMemo(() => rawTeachers
    .map((t) => ({ id: String(t._id || t.id || ''), name: t.name || t.fullName || 'Unnamed teacher' }))
    .filter((t) => t.id)
    .sort((a, b) => a.name.localeCompare(b.name)), [rawTeachers]);

  if (!activeClasses.length) {
    return (
      <Section icon={FiBook} tone="green" title="Subjects & papers">
        <EmptyState icon={FiBook} title="No active classes yet" text="Add classes in the Classes & streams tab first." />
      </Section>
    );
  }

  if (!catalogue) {
    return (
      <Section icon={FiBook} tone="green" title="Subjects & papers">
        {catalogueError ? (
          <EmptyState
            icon={FiAlertCircle} title="Couldn't load the KICD subject list"
            text="Check your internet connection, then try again."
            action={<button type="button" onClick={onRetryCatalogue} className={BTN.primary}>Try again</button>}
          />
        ) : (
          <div className="animate-pulse space-y-3" aria-busy={catalogueLoading ? 'true' : undefined}>
            <div className="h-10 rounded-lg bg-gray-100" />
            <div className="h-40 rounded-lg bg-gray-100" />
          </div>
        )}
      </Section>
    );
  }

  const bySubject = new Map(catalogue.subjects.map((s) => [s.code, s]));
  const cfgFor = (name) => value[name] || defaultClassConfig(name, catalogue);
  const gradeOf = (name) => gradeKeyForClass(name) || cfgFor(name).curriculumGrade || '';
  const update = (name, fn) => onChange((prev) => ({ ...prev, [name]: fn(prev[name] || defaultClassConfig(name, catalogue)) }));

  const reMissing = (name) => {
    const g = gradeOf(name);
    const options = catalogue.subjects.filter((s) => subjectRole(s, g) === 'religious');
    const cfg = cfgFor(name);
    return options.length > 0 && !options.some((s) => cfg.subjects.some((x) => x.code === s.code && x.isActive));
  };

  const statusOf = (name) => {
    const cfg = cfgFor(name);
    const untouched = snapClassConfig(cfg) === snapClassConfig(defaultClassConfig(name, catalogue));
    if (!gradeOf(name) || reMissing(name)) return 'warn';
    if (!untouched && checkClassConfig(name, cfg, catalogue).length) return 'problem';
    return untouched ? 'default' : 'custom';
  };

  // Class picker, grouped by education level
  const groups = [
    ...EDUCATION_LEVELS.map((l) => ({ key: l.key, label: l.label, items: activeClasses.filter((c) => l.grades.includes(gradeOf(c.name))) })),
    { key: 'other', label: 'Other classes', items: activeClasses.filter((c) => !levelForGrade(gradeOf(c.name))) },
  ].filter((g) => g.items.length);

  /* ---------- The selected class ---------- */
  const cfg = cfgFor(selected);
  const gradeKey = gradeOf(selected);
  const customClass = !gradeKeyForClass(selected);
  const senior = isSeniorGrade(gradeKey);
  const level = levelForGrade(gradeKey);
  const entryOf = (code) => cfg.subjects.find((s) => s.code === code);
  const rows = gradeKey
    ? catalogue.subjects.map((s) => ({ subj: s, role: subjectRole(s, gradeKey) })).filter((r) => r.role)
    : [];
  const rowsFor = (role) => rows.filter((r) => r.role === role);
  const activeSubjects = cfg.subjects.filter((s) => s.isActive);
  const multiSubjects = activeSubjects.filter((s) => s.multiPaper);
  const singleSubjects = activeSubjects.filter((s) => !s.multiPaper);
  // Paper problems are shown on each paper card; the summary just points there
  const paperProblemSubjects = multiSubjectsWithProblems(cfg);
  const problems = [
    ...checkClassConfig(selected, cfg, catalogue).filter((p) => !paperProblemSubjects.some((s) => p.startsWith(`${selected} ${s.name}:`))),
    ...(paperProblemSubjects.length
      ? [`Check the paper set-up of ${paperProblemSubjects.map((s) => s.name).join(', ')} below.`]
      : []),
  ];
  const sameLevel = level
    ? activeClasses.filter((c) => c.name !== selected && levelForGrade(gradeOf(c.name))?.key === level.key)
    : [];

  /* ---------- Changes ---------- */
  const setSubject = (code, fn) => update(selected, (c) => ({
    ...c, subjects: c.subjects.map((s) => (s.code === code ? fn(s) : s)),
  }));

  const toggleSubject = (subj, role, on) => {
    const existing = entryOf(subj.code);
    if (!on && existing?.multiPaper && !window.confirm(`Switch off ${subj.name}? Its paper set-up will be removed.`)) return;
    update(selected, (c) => {
      const has = c.subjects.find((s) => s.code === subj.code);
      if (on) {
        return has
          ? { ...c, subjects: c.subjects.map((s) => (s.code === subj.code ? { ...s, isActive: true } : s)) }
          : { ...c, subjects: [...c.subjects, formSubject({ code: subj.code, name: subj.name, kind: 'catalogue', isActive: true })] };
      }
      // Defaults are remembered as "switched off"; anything else is simply removed
      if (role === 'default') {
        return {
          ...c,
          subjects: c.subjects.map((s) => (s.code === subj.code
            ? { ...s, isActive: false, multiPaper: false, papers: [], teacherId: '', teacherName: '' }
            : s)),
        };
      }
      return { ...c, subjects: c.subjects.filter((s) => s.code !== subj.code) };
    });
  };

  const setTeacher = (code, teacherId) => {
    const t = teachers.find((x) => x.id === teacherId);
    setSubject(code, (s) => ({ ...s, teacherId, teacherName: t ? t.name : '' }));
  };

  const trackLabel = (key) => catalogue.pathways.flatMap((p) => p.tracks).find((t) => t.key === key)?.label || key;

  const toggleTrack = (key) => {
    if (!cfg.tracks.includes(key)) {
      update(selected, (c) => ({ ...c, tracks: [...c.tracks, key] }));
      return;
    }
    const remaining = cfg.tracks.filter((t) => t !== key);
    const losing = cfg.subjects.filter((s) => {
      const cat = bySubject.get(s.code);
      return s.kind === 'catalogue' && cat && subjectRole(cat, gradeKey) === 'track' && !isSubjectAllowed(cat, gradeKey, remaining);
    });
    if (losing.length && !window.confirm(
      `Stop offering ${trackLabel(key)} in ${selected}?\n\nThese subjects will be removed: ${losing.map((s) => s.name).join(', ')}.`
    )) return;
    update(selected, (c) => ({
      ...c,
      tracks: remaining,
      subjects: c.subjects.filter((s) => !losing.some((l) => l.code === s.code)),
    }));
  };

  const addAllInTrack = (trackKey) => update(selected, (c) => {
    const add = rows
      .filter((r) => r.role === 'track' && r.subj.tracks.includes(trackKey))
      .filter((r) => !c.subjects.some((s) => s.code === r.subj.code));
    const switchOn = new Set(rows.filter((r) => r.role === 'track' && r.subj.tracks.includes(trackKey)).map((r) => r.subj.code));
    return {
      ...c,
      subjects: [
        ...c.subjects.map((s) => (switchOn.has(s.code) ? { ...s, isActive: true } : s)),
        ...add.map((r) => formSubject({ code: r.subj.code, name: r.subj.name, kind: 'catalogue', isActive: true })),
      ],
    };
  });

  const addCustom = () => {
    const name = newCustom.trim().replace(/\s+/g, ' ');
    if (!name) return toast.error('Enter the subject name');
    if (name.length > 60) return toast.error('Subject names can be 60 characters at most');
    const hit = catalogue.subjects.find((x) => norm(x.name) === norm(name) || (x.short && norm(x.short) === norm(name)));
    if (hit) {
      return isSubjectAllowed(hit, gradeKey, cfg.tracks)
        ? toast.error(`${hit.name} is in the KICD list for ${selected} — tick it in the list above.`)
        : toast.error(`${hit.name} isn't offered in ${selected}, so it can't be added as a school subject.`);
    }
    const code = `CUSTOM-${slug(name) || 'subject'}`;
    if (cfg.subjects.some((s) => norm(s.name) === norm(name) || s.code === code)) return toast.error(`${name} is already listed`);
    update(selected, (c) => ({ ...c, subjects: [...c.subjects, formSubject({ code, name, kind: 'custom', isActive: true })] }));
    setNewCustom('');
    return undefined;
  };

  const removeCustom = (s) => {
    if (!window.confirm(`Remove ${s.name} from ${selected}?`)) return;
    update(selected, (c) => ({ ...c, subjects: c.subjects.filter((x) => x.code !== s.code) }));
  };

  const changeCurriculum = (g) => {
    if (cfg.subjects.length && !window.confirm(`Use the ${GRADE_LABELS[g] || 'chosen'} curriculum for ${selected}? Its subjects will be reset to that grade's KICD defaults.`)) return;
    onChange((prev) => ({ ...prev, [selected]: defaultClassConfig(selected, catalogue, g) }));
  };

  const resetClass = () => {
    if (!window.confirm(`Reset ${selected} to the KICD default subjects? Teacher assignments and paper set-ups for this class will be cleared.`)) return;
    onChange((prev) => ({ ...prev, [selected]: defaultClassConfig(selected, catalogue, customClass ? cfg.curriculumGrade : '') }));
  };

  const copyToLevel = () => {
    const names = sameLevel.map((c) => c.name);
    if (!window.confirm(`Copy ${selected}'s subjects and paper set-up to ${names.join(', ')}?\n\nTeacher assignments are not copied.`)) return;
    onChange((prev) => {
      const next = { ...prev };
      names.forEach((name) => {
        const target = prev[name] || defaultClassConfig(name, catalogue);
        const tGrade = gradeKeyForClass(name) || target.curriculumGrade;
        const tracks = isSeniorGrade(tGrade) ? [...cfg.tracks] : [];
        next[name] = {
          curriculumGrade: tGrade,
          tracks,
          subjects: cfg.subjects
            .filter((s) => s.kind === 'custom' || isSubjectAllowed(bySubject.get(s.code), tGrade, tracks))
            .map((s) => ({ ...s, teacherId: '', teacherName: '', papers: s.papers.map((p) => ({ ...p, _key: newKey() })) })),
        };
      });
      return next;
    });
    toast.success(`Copied to ${names.join(', ')}`);
  };

  /* ---------- Papers ---------- */
  const enableMulti = (code) => {
    if (!code) return;
    const example = catalogue.paperExamples?.[code];
    const papers = example
      ? example.map(formPaper)
      : [formPaper({ name: 'Paper 1', maxMarks: 100, weight: 50 }), formPaper({ name: 'Paper 2', maxMarks: 100, weight: 50 })];
    setSubject(code, (s) => ({ ...s, multiPaper: true, papers }));
    setPaperPick('');
  };

  const disableMulti = (s) => {
    if (!window.confirm(`Mark ${s.name} as one paper out of 100 again? Its paper set-up will be removed.`)) return;
    setSubject(s.code, (x) => ({ ...x, multiPaper: false, papers: [] }));
  };

  const setPapers = (code, fn) => setSubject(code, (s) => ({ ...s, papers: fn(s.papers) }));
  const updatePaper = (code, key, field, v) =>
    setPapers(code, (papers) => papers.map((p) => (p._key === key ? { ...p, [field]: v } : p)));
  const addPaper = (code) => setPapers(code, (papers) => {
    let n = papers.length + 1;
    while (papers.some((p) => norm(p.name) === norm(`Paper ${n}`))) n += 1;
    return [...papers, formPaper({ name: `Paper ${n}`, maxMarks: 100, weight: '' })];
  });
  const removePaper = (s, key) => {
    if (s.papers.length <= 2) {
      disableMulti(s);
      return;
    }
    setPapers(s.code, (papers) => papers.filter((p) => p._key !== key));
  };
  const movePaper = (code, key, dir) => setPapers(code, (papers) => {
    const i = papers.findIndex((p) => p._key === key);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= papers.length) return papers;
    const next = [...papers];
    [next[i], next[j]] = [next[j], next[i]];
    return next;
  });

  /* ---------- Rendering helpers ---------- */
  const renderRow = ({ subj, role }) => {
    const e = entryOf(subj.code);
    const active = !!e?.isActive;
    return (
      <SubjectRow
        key={subj.code}
        name={subj.name}
        note={subj.note}
        required={isRequired(subj, gradeKey)}
        active={active}
        onToggle={(on) => toggleSubject(subj, role, on)}
        teacherId={e?.teacherId || ''}
        teacherName={e?.teacherName || ''}
        onTeacher={(id) => setTeacher(subj.code, id)}
        teachers={teachers}
        papers={e?.multiPaper ? e.papers.length : 1}
      />
    );
  };

  const renderPaperCard = (s) => {
    const check = checkPapers(s.papers);
    const ok = check.problems.length === 0;
    const formula = s.papers
      .map((p) => `(${p.name || 'paper'} ÷ ${p.maxMarks || '?'} × ${p.weight || '?'}%)`)
      .join(' + ');
    return (
      <div key={s.code} className={`rounded-xl border p-4 ${ok ? 'border-gray-200' : 'border-red-200'}`}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-semibold text-gray-900">{s.name}</p>
            <Badge tone="cyan">{plural(s.papers.length, 'paper')}</Badge>
            <Badge tone={Math.abs(check.total - 100) < 0.001 ? 'green' : 'red'}>Total {check.total}%</Badge>
          </div>
          <div className="flex gap-2">
            <button
              type="button" onClick={() => addPaper(s.code)} disabled={s.papers.length >= MAX_PAPERS}
              className={`${BTN.small} border border-gray-300 bg-white text-gray-700 hover:bg-gray-50`}
            >
              <FiPlus className="h-3.5 w-3.5" /> Add paper
            </button>
            <button
              type="button" onClick={() => disableMulti(s)}
              className={`${BTN.small} text-gray-600 hover:bg-gray-100`}
            >
              Back to one paper
            </button>
          </div>
        </div>

        <div className="space-y-2">
          {s.papers.map((p, i) => {
            const err = check.fieldErrors[p._key] || {};
            const cls = (bad) => `input-field w-full py-1.5 text-sm ${bad ? 'border-red-400' : ''}`;
            return (
              <div key={p._key} className="grid grid-cols-12 items-start gap-2 rounded-lg bg-gray-50 p-2.5">
                <div className="order-1 col-span-2 flex flex-col items-center md:order-none md:col-span-1 md:pt-5">
                  <button
                    type="button" onClick={() => movePaper(s.code, p._key, -1)} disabled={i === 0}
                    aria-label={`Move ${p.name || `paper ${i + 1}`} up`}
                    className="rounded p-0.5 text-gray-400 hover:text-gray-700 disabled:opacity-30"
                  >
                    <FiChevronUp className="h-4 w-4" />
                  </button>
                  <button
                    type="button" onClick={() => movePaper(s.code, p._key, 1)} disabled={i === s.papers.length - 1}
                    aria-label={`Move ${p.name || `paper ${i + 1}`} down`}
                    className="rounded p-0.5 text-gray-400 hover:text-gray-700 disabled:opacity-30"
                  >
                    <FiChevronDown className="h-4 w-4" />
                  </button>
                </div>
                <div className="order-2 col-span-8 md:order-none md:col-span-5">
                  <MiniLabel>Paper name</MiniLabel>
                  <input
                    type="text" value={p.name} maxLength={60} placeholder={`Paper ${i + 1}`}
                    aria-label={`${s.name} paper ${i + 1} name`}
                    onChange={(e) => updatePaper(s.code, p._key, 'name', e.target.value)} className={cls(err.name)}
                  />
                  <FieldError>{err.name}</FieldError>
                </div>
                <div className="order-3 col-span-2 flex justify-end md:order-last md:col-span-1 md:pt-5">
                  <button
                    type="button" onClick={() => removePaper(s, p._key)}
                    aria-label={`Delete ${p.name || `paper ${i + 1}`}`}
                    className="rounded-md p-2 text-gray-400 hover:bg-red-50 hover:text-red-600"
                  >
                    <FiTrash2 className="h-4 w-4" />
                  </button>
                </div>
                <div className="order-5 col-span-12 md:order-last md:col-span-10 md:col-start-2">
                  <MiniLabel>Description (optional)</MiniLabel>
                  <input
                    type="text" value={p.description} maxLength={200} placeholder="e.g., Written paper"
                    aria-label={`${s.name} paper ${i + 1} description`}
                    onChange={(e) => updatePaper(s.code, p._key, 'description', e.target.value)} className={cls(err.description)}
                  />
                </div>
                <div className="order-4 col-span-6 md:order-none md:col-span-2">
                  <MiniLabel>Max marks</MiniLabel>
                  <input
                    type="number" inputMode="numeric" min="1" max="1000" step="1" value={p.maxMarks}
                    aria-label={`${s.name} paper ${i + 1} maximum marks`}
                    onChange={(e) => updatePaper(s.code, p._key, 'maxMarks', e.target.value)} className={cls(err.maxMarks)}
                  />
                  <FieldError>{err.maxMarks}</FieldError>
                </div>
                <div className="order-4 col-span-6 md:order-none md:col-span-3">
                  <MiniLabel>Contribution (%)</MiniLabel>
                  <input
                    type="number" inputMode="decimal" min="0" max="100" step="any" value={p.weight}
                    aria-label={`${s.name} paper ${i + 1} contribution`}
                    onChange={(e) => updatePaper(s.code, p._key, 'weight', e.target.value)} className={cls(err.weight)}
                  />
                  <FieldError>{err.weight}</FieldError>
                </div>
              </div>
            );
          })}
        </div>

        {!ok && (
          <Callout type="error" className="mt-3">
            <ul className="space-y-0.5">{check.problems.map((m) => <li key={m}>{m}</li>)}</ul>
          </Callout>
        )}
        <p className="mt-3 text-[11px] text-gray-500">
          <span className="font-semibold text-gray-600">Final {s.name} mark (out of 100)</span> = {formula}
        </p>
      </div>
    );
  };

  const trackGroups = senior
    ? catalogue.pathways.flatMap((p) => p.tracks.filter((t) => cfg.tracks.includes(t.key)).map((t) => ({ ...t, pathway: p.label })))
    : [];
  const customSubjects = cfg.subjects.filter((s) => s.kind === 'custom');
  const reOptions = rowsFor('religious');

  return (
    <div className="space-y-5">
      {/* ---------- 1. Choose a class ---------- */}
      <Section
        icon={FiBook} tone="green" title="Subjects per class"
        description="Pick a class to see and change its subjects. Each class starts with the KICD default subjects for its grade."
      >
        <div className="space-y-3">
          {groups.map((g) => (
            <div key={g.key}>
              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-gray-400">{g.label}</p>
              <div className="flex flex-wrap gap-1.5">
                {g.items.map((c) => {
                  const st = STATUS[statusOf(c.name)];
                  const isSel = c.name === selected;
                  return (
                    <button
                      key={c.name} type="button" onClick={() => setSelected(c.name)} aria-pressed={isSel}
                      title={st.label}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                        isSel ? 'border-green-600 bg-green-600 text-white' : 'border-gray-300 bg-white text-gray-700 hover:border-green-500'
                      }`}
                    >
                      <span className={`h-2 w-2 rounded-full ${st.dot} ${isSel ? 'ring-2 ring-white' : ''}`} />
                      {c.name}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 border-t border-gray-100 pt-3 text-[11px] text-gray-500">
          {Object.values(STATUS).map((s) => (
            <span key={s.label} className="inline-flex items-center gap-1.5"><span className={`h-2 w-2 rounded-full ${s.dot}`} />{s.label}</span>
          ))}
        </div>
      </Section>

      {/* ---------- 2. Subjects of the selected class ---------- */}
      <Section
        icon={FiFileText} tone="blue" title={`${selected} subjects`}
        description={gradeKey
          ? `${level?.label || GRADE_LABELS[gradeKey]} · ${plural(activeSubjects.length, 'subject')} offered${multiSubjects.length ? ` · ${multiSubjects.length} with several papers` : ''}`
          : 'Choose which grade this class follows to load its subjects.'}
        actions={(
          <>
            {sameLevel.length > 0 && gradeKey && (
              <button type="button" onClick={copyToLevel} className={`${BTN.small} border border-gray-300 bg-white text-gray-700 hover:bg-gray-50`}>
                <FiCopy className="h-3.5 w-3.5" /> Copy to {sameLevel.length === 1 ? sameLevel[0].name : `${sameLevel.length} classes`}
              </button>
            )}
            {gradeKey && (
              <button type="button" onClick={resetClass} className={`${BTN.small} text-gray-600 hover:bg-gray-100`}>
                <FiRotateCcw className="h-3.5 w-3.5" /> KICD defaults
              </button>
            )}
          </>
        )}
      >
        <div className="space-y-4">
          {customClass && (
            <Field label="Follows the curriculum of" hint="Custom classes use the subjects of the grade you choose.">
              <select value={cfg.curriculumGrade} onChange={(e) => changeCurriculum(e.target.value)} className="input-field w-full sm:w-72">
                <option value="">Choose a grade…</option>
                {EDUCATION_LEVELS.map((l) => (
                  <optgroup key={l.key} label={l.label}>
                    {l.grades.map((g) => <option key={g} value={g}>{GRADE_LABELS[g]}</option>)}
                  </optgroup>
                ))}
              </select>
            </Field>
          )}

          {problems.length > 0 && (
            <Callout type="error">
              <ul className="space-y-0.5">{problems.map((p) => <li key={p}>{p}</li>)}</ul>
            </Callout>
          )}

          {gradeKey && (
            <>
              {senior && (
                <div>
                  <p className="mb-2 text-xs font-semibold text-gray-700">Pathways and tracks offered in {selected}</p>
                  <div className="grid gap-3 md:grid-cols-3">
                    {catalogue.pathways.map((p) => (
                      <div key={p.key} className="rounded-lg border border-gray-200 p-3">
                        <p className="flex items-center gap-1.5 text-xs font-semibold text-gray-800">
                          <FiCompass className="h-3.5 w-3.5 text-amber-600" /> {p.label}
                        </p>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {p.tracks.map((t) => {
                            const on = cfg.tracks.includes(t.key);
                            return (
                              <button
                                key={t.key} type="button" aria-pressed={on} onClick={() => toggleTrack(t.key)}
                                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs transition-colors ${
                                  on ? 'border-amber-500 bg-amber-500 text-white' : 'border-gray-300 bg-white text-gray-700 hover:border-amber-500'
                                }`}
                              >
                                {on ? <FiCheck className="h-3 w-3" /> : <FiPlus className="h-3 w-3" />} {t.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                  {cfg.tracks.length === 0 && (
                    <Callout className="mt-3">Choose the tracks your school offers to see their subjects.</Callout>
                  )}
                </div>
              )}

              <Group
                title={senior ? 'Common subjects' : 'Default learning areas'}
                hint={senior ? 'Taken by every Senior School learner.' : 'Loaded automatically for this grade.'}
              >
                {rowsFor('default').map(renderRow)}
              </Group>

              {reOptions.length > 0 && (
                <Group title="Religious Education" hint="Learners take one. Tick every option your school offers.">
                  {reOptions.map(renderRow)}
                </Group>
              )}
              {reMissing(selected) && (
                <Callout type="warn">No Religious Education option is ticked for {selected}. Tick at least one.</Callout>
              )}

              {trackGroups.map((t) => (
                <Group
                  key={t.key} title={`${t.label}`} hint={`${t.pathway} pathway`}
                  actions={(
                    <button type="button" onClick={() => addAllInTrack(t.key)} className="text-[11px] font-semibold text-amber-700 hover:underline">
                      Tick all
                    </button>
                  )}
                >
                  {rows.filter((r) => r.role === 'track' && r.subj.tracks.includes(t.key)).map(renderRow)}
                </Group>
              ))}

              {rowsFor('optional').length > 0 && (
                <Group title="Optional subjects" hint="Tick the ones your school offers.">
                  {rowsFor('optional').map(renderRow)}
                </Group>
              )}

              <Group title="School-specific subjects" hint="Approved subjects your school offers that aren't in the KICD list.">
                {customSubjects.map((s) => (
                  <div key={s.code} className="flex flex-col gap-2 px-3 py-2 sm:flex-row sm:items-center">
                    <div className="flex min-w-0 flex-1 items-center gap-2">
                      <span className="text-sm font-medium text-gray-900">{s.name}</span>
                      {s.multiPaper && <Badge tone="cyan">{s.papers.length} papers</Badge>}
                    </div>
                    <select
                      value={s.teacherId} onChange={(e) => setTeacher(s.code, e.target.value)} aria-label={`Teacher for ${s.name}`}
                      className="input-field w-full py-1 text-xs sm:w-52"
                    >
                      <option value="">No teacher yet</option>
                      {teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                    </select>
                    <button
                      type="button" onClick={() => removeCustom(s)} aria-label={`Remove ${s.name}`}
                      className="self-end rounded-md p-1.5 text-gray-400 hover:bg-red-50 hover:text-red-600 sm:self-auto"
                    >
                      <FiTrash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
                <div className="flex gap-2 px-3 py-2.5">
                  <input
                    type="text" value={newCustom} placeholder="e.g., Chess, Computer Coding"
                    onChange={(e) => setNewCustom(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && addCustom()}
                    aria-label="New school-specific subject" className="input-field min-w-0 flex-1 py-1.5 text-sm"
                  />
                  <button type="button" onClick={addCustom} className={`${BTN_BASE} bg-green-600 px-3 py-1.5 text-sm text-white hover:bg-green-700`}>
                    <FiPlus className="h-4 w-4" /> Add
                  </button>
                </div>
              </Group>

              {teachersLoading && (
                <p className="flex items-center gap-1.5 text-[11px] text-gray-400">
                  <FiRefreshCw className="h-3 w-3 animate-spin" /> Loading teachers…
                </p>
              )}
            </>
          )}
        </div>
      </Section>

      {/* ---------- 3. Subject paper configuration ---------- */}
      {gradeKey && (
        <Section
          icon={FiFileText} tone="cyan" title="Subject paper configuration"
          description={`Only ${selected} subjects with more than one paper appear here. Every other subject is one paper out of 100.`}
          actions={singleSubjects.length > 0 && (
            <div className="flex gap-2">
              <select
                value={paperPick} onChange={(e) => setPaperPick(e.target.value)} aria-label="Subject to give several papers"
                className="input-field w-48 py-1.5 text-sm"
              >
                <option value="">Choose a subject…</option>
                {singleSubjects.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
              </select>
              <button
                type="button" onClick={() => enableMulti(paperPick)} disabled={!paperPick}
                className={`${BTN.small} whitespace-nowrap bg-cyan-600 text-white hover:bg-cyan-700`}
              >
                <FiPlus className="h-3.5 w-3.5" /> Several papers
              </button>
            </div>
          )}
        >
          {multiSubjects.length === 0 ? (
            <EmptyState
              icon={FiFileText} title="Every subject is one paper"
              text="Choose a subject above if it is examined in more than one paper (for example English: Paper 1 and Paper 2)."
            />
          ) : (
            <div className="space-y-4">
              <Callout>
                Each paper's contribution is its share of the final mark, and together they must make 100%.
                The papers are used when an exam is scheduled in <strong>Configured Papers Mode</strong>.
              </Callout>
              {multiSubjects.map(renderPaperCard)}
            </div>
          )}
        </Section>
      )}
    </div>
  );
};

export default SubjectsEditor;
