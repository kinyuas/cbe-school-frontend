// src/components/teacher/PupilHub.jsx
import React, { useState, useMemo } from 'react';
import Layout from '../common/Layout';
import api from '../../services/api';
import toast from 'react-hot-toast';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  FiFileText, FiPlus, FiTrash2, FiUploadCloud,
  FiCheckCircle, FiBookOpen, FiLoader, FiMessageSquare,
  FiExternalLink, FiRefreshCw, FiWifiOff, FiAlertCircle
} from 'react-icons/fi';
import { useAuth } from '../../context/AuthContext';
import { useDeviceDetection, useResponsiveClasses } from '../../hooks/useDeviceDetection';
import { classSubjects } from '../../utils/curriculum';

// ===== CLASS ORDER (same as Modify Records / Update Class Results) =====
const CLASS_ORDER = [
  'Play Group', 'Pre-Primary 1', 'Pre-Primary 2',
  'Grade 1', 'Grade 2', 'Grade 3', 'Grade 4', 'Grade 5', 'Grade 6',
  'Grade 7', 'Grade 8', 'Grade 9', 'Grade 10', 'Grade 11', 'Grade 12'
];

// Shown only while School Settings has no classes set up yet (as on Update Class Results)
const DEFAULT_CLASSES = [
  'Play Group', 'Pre-Primary 1', 'Pre-Primary 2', 'Grade 1', 'Grade 2', 'Grade 3',
  'Grade 4', 'Grade 5', 'Grade 6', 'Grade 7', 'Grade 8', 'Grade 9'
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

// For a class with neither a School Settings subject set-up nor a CBE list (this hub's old default)
const GENERIC_SUBJECTS = ['English', 'Kiswahili', 'Mathematics', 'Science'];

/* ============================================================
   Cache settings (same React Query approach as the other teacher and admin pages)
   ============================================================ */
const STALE_TIME = 60_000;               // data counts as fresh for 1 minute
const CACHE_TIME = 24 * 60 * 60 * 1000;  // keep the last good copy in memory for 24 hours
const EMPTY_LIST = [];
const EMPTY_SCHOOL = { name: '', classes: [], streams: [] };

// Cache entries are keyed by the signed-in user, so one account never
// sees another account's saved data on a shared phone or computer.
const hubKey = (scope, what) => ['teacher', 'hub', scope, what];

// On very slow (2G) connections: load once, then refetch only on Refresh
// or after a change, instead of on every visit / window focus.
const cacheOptions = (slowNet) => ({
  staleTime: slowNet ? Infinity : STALE_TIME,
  gcTime: CACHE_TIME,
  refetchOnWindowFocus: !slowNet,
  placeholderData: (prev) => prev,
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

// The subjects offered for a class, worked out the same way as Modify Records / Update Class Results:
// the subjects set up for the class in School Settings (the CBE list if none yet), plus any subject
// this class already has published work in, so nothing already published drops out of the list.
const subjectsForClass = (schoolInfo, className, publishedWork) => {
  if (!className) return [];
  const configured = (classSubjects(schoolInfo || EMPTY_SCHOOL, className) || []).map((s) => s?.name);
  const baseSubjects = configured.filter(Boolean).length
    ? configured.filter(Boolean)
    : (CBE_SUBJECTS_BY_GRADE[className] || GENERIC_SUBJECTS);
  const used = publishedWork.filter((w) => w.class === className).map((w) => w.subject);
  const extras = [...new Set(used)].filter((s) => s && !baseSubjects.includes(s)).sort();
  return [...new Set([...baseSubjects, ...extras])].filter(Boolean);
};

/* ============================================================
   Fetchers — the same requests as before. They throw on network / server
   trouble, so React Query keeps the last good copy on screen.
   ============================================================ */
const fetchSchoolSettings = async () => {
  const res = await api.get('/school/settings');
  if (!(res.data?.success && res.data?.data)) throw new Error(res.data?.message || 'Failed to load school settings');
  return res.data.data;
};

// A route that answers with a client error (not set up, no access) counts as "nothing yet", as before
const fetchHubList = (url) => async () => {
  try {
    const res = await api.get(url);
    return res.data?.data || [];
  } catch (err) {
    if (isTransient(err)) throw err; // keep the saved copy
    return [];
  }
};

/* ---------- Small status UI ---------- */
const SavedDataNotice = ({ offline, savedAt }) => (
  <div className="bg-amber-50 border border-amber-200 text-amber-800 rounded-lg px-4 py-2 text-sm flex items-center gap-2 mb-4">
    <FiWifiOff className="w-4 h-4 flex-shrink-0" />
    <span>
      {`${offline ? "You're offline." : "Couldn't reach the server."} Showing saved data${savedAt ? ` from ${fmtSavedAt(savedAt)}` : ''}. Changes can't be saved until you're back online.`}
    </span>
  </div>
);

const LoadProblem = ({ offline, onRetry }) => (
  <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-5 mb-4 text-center">
    {offline
      ? <FiWifiOff className="w-8 h-8 mx-auto text-amber-500 mb-2" />
      : <FiAlertCircle className="w-8 h-8 mx-auto text-red-500 mb-2" />}
    <h3 className="font-bold text-gray-800 mb-1">{offline ? "You're offline" : "Couldn't load your school's classes"}</h3>
    <p className="text-sm text-gray-500 mb-3">
      {offline
        ? 'There is no saved copy of the classes and subjects yet. Connect to the internet, then try again.'
        : 'Check your internet connection, then try again.'}
    </p>
    <button onClick={onRetry} className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg text-sm font-semibold">
      Try again
    </button>
  </div>
);

export default function PupilHub() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const scope = String(user?._id || user?.id || user?.email || 'guest');

  const deviceInfo = useDeviceDetection();
  const responsive = useResponsiveClasses(deviceInfo);

  /* ---------- Slow-network gate ---------- */
  const slowNet = !!deviceInfo.isLowEnd && ['slow-2g', '2g'].includes(deviceInfo.networkType);

  const [activeTab, setActiveTab] = useState('assignments');
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  const [form, setForm] = useState({
    title: '', subject: '', class: '', type: 'assignment',
    description: '', dueDate: '', questions: [], fileUrl: ''
  });

  const [resourceForm, setResourceForm] = useState({
    title: '', subject: '', class: '', type: 'Revision Note',
    url: '', fileUrl: ''
  });

  const [feedbackForm, setFeedbackForm] = useState({
    pupilId: '', subject: '', comment: ''
  });

  /* ---------- Cached data: all requests start together, and the page never waits for them ---------- */
  // On a normal connection everything loads in parallel at once. On 2G only what is on screen loads.
  const wants = (tab) => !slowNet || activeTab === tab;

  const settingsKey = hubKey(scope, 'school-settings');
  const assignmentsKey = hubKey(scope, 'assignments');
  const resourcesKey = hubKey(scope, 'resources');
  const pupilsKey = hubKey(scope, 'my-students');

  const settingsQuery = useQuery({
    queryKey: settingsKey,
    queryFn: fetchSchoolSettings,
    ...cacheOptions(slowNet),
  });
  const assignmentsQuery = useQuery({
    queryKey: assignmentsKey,
    queryFn: fetchHubList('/teacher-hub/assignments'),
    enabled: wants('assignments'),
    ...cacheOptions(slowNet),
  });
  const resourcesQuery = useQuery({
    queryKey: resourcesKey,
    queryFn: fetchHubList('/teacher-hub/resources'),
    enabled: wants('resources'),
    ...cacheOptions(slowNet),
  });
  const pupilsQuery = useQuery({
    queryKey: pupilsKey,
    queryFn: fetchHubList('/teacher-hub/my-students'),
    enabled: wants('feedback'),
    ...cacheOptions(slowNet),
  });

  const schoolInfo = settingsQuery.data ?? null;
  const existingAssignments = assignmentsQuery.data ?? EMPTY_LIST;
  const existingResources = resourcesQuery.data ?? EMPTY_LIST;
  const pupils = pupilsQuery.data ?? EMPTY_LIST;

  const allQueries = [settingsQuery, assignmentsQuery, resourcesQuery, pupilsQuery];
  const refreshing = allQueries.some((q) => q.isFetching);
  const offline = allQueries.some((q) => q.isPaused) || isOffline();
  const classesUnavailable = settingsQuery.data === undefined && (settingsQuery.isError || settingsQuery.isPaused);
  const showSavedNotice = !classesUnavailable && allQueries.some((q) => q.isError || q.isPaused);
  const savedAt = oldest(...allQueries.filter((q) => q.data !== undefined).map((q) => q.dataUpdatedAt));
  const listUnavailable = (q) => q.data === undefined && (q.isError || q.isPaused);

  /* ---------- Classes and subjects (set up in School Settings, as on the results pages) ---------- */
  const classes = useMemo(() => {
    const active = sortByClassOrder((schoolInfo?.classes || []).filter((c) => c.isActive !== false).map((c) => c.name));
    if (active.length || !schoolInfo) return active;
    return sortByClassOrder(DEFAULT_CLASSES);
  }, [schoolInfo]);

  const publishedWork = useMemo(
    () => [...existingAssignments, ...existingResources],
    [existingAssignments, existingResources]
  );
  const assignmentSubjects = useMemo(
    () => subjectsForClass(schoolInfo, form.class, publishedWork),
    [schoolInfo, form.class, publishedWork]
  );
  const resourceSubjects = useMemo(
    () => subjectsForClass(schoolInfo, resourceForm.class, publishedWork),
    [schoolInfo, resourceForm.class, publishedWork]
  );

  // Feedback subject: still free text, with the chosen pupil's class subjects offered as suggestions
  const feedbackPupil = pupils.find((p) => p._id === feedbackForm.pupilId);
  const feedbackSubjects = useMemo(
    () => subjectsForClass(schoolInfo, feedbackPupil?.class, publishedWork),
    [schoolInfo, feedbackPupil?.class, publishedWork]
  );

  const classesLoading = settingsQuery.isLoading;
  const classPlaceholder = classesLoading ? 'Loading classes…' : 'Select Class';

  /* ---------- Refresh / retry ---------- */
  const handleRefresh = async () => {
    if (isOffline()) {
      toast.error("You're offline — showing saved data");
      return;
    }
    const active = [
      settingsQuery,
      ...[['assignments', assignmentsQuery], ['resources', resourcesQuery], ['feedback', pupilsQuery]]
        .filter(([tab]) => wants(tab))
        .map(([, q]) => q),
    ];
    const outcomes = await Promise.all(active.map((q) => q.refetch()));
    if (outcomes.some((r) => r.isError)) toast.error('Could not refresh — showing last saved data');
    else toast.success('Refreshed');
  };

  const handleRetry = () => {
    settingsQuery.refetch();
  };

  /* ---------- Changes ---------- */
  // A saved item shows at once, then the list is re-read to match the server
  const addToList = (key, saved) => {
    if (saved && typeof saved === 'object' && saved._id) {
      queryClient.setQueryData(key, (old) => [saved, ...(old || []).filter((x) => x._id !== saved._id)]);
    }
    queryClient.invalidateQueries({ queryKey: key });
  };

  const handleDelete = async (type, id) => {
    if (!window.confirm(`Are you sure you want to delete this ${type}?`)) return;
    if (isOffline()) {
      toast.error("You're offline — nothing was deleted. Reconnect and try again.");
      return;
    }
    try {
      await api.delete(`/teacher-hub/${type}/${id}`);
      toast.success(`${type === 'assignments' ? 'Assignment' : 'Resource'} deleted`);
      const key = type === 'assignments' ? assignmentsKey : resourcesKey;
      queryClient.setQueryData(key, (old) => (old || []).filter((x) => x._id !== id));
      queryClient.invalidateQueries({ queryKey: key });
    } catch (e) {
      toast.error('Failed to delete');
    }
  };

  // Choosing a class clears the subject; the subjects offered come from that class (see above)
  const handleClassChange = (selectedClass, isResource = false) => {
    if (isResource) setResourceForm(prev => ({ ...prev, class: selectedClass, subject: '' }));
    else setForm(prev => ({ ...prev, class: selectedClass, subject: '' }));
  };

  const handleFileUpload = async (e, isResource = false) => {
    const file = e.target.files[0];
    if (!file) return;
    if (isOffline()) {
      toast.error("You're offline — the file was NOT uploaded. Reconnect and try again.");
      return;
    }
    const formData = new FormData();
    formData.append('file', file);

    setUploading(true);
    try {
      const res = await api.post('/teacher-hub/upload', formData, { headers: { 'Content-Type': 'multipart/form-data' } });
      if (res.data.success) {
        toast.success('File uploaded successfully!');
        if (isResource) setResourceForm(prev => ({ ...prev, fileUrl: res.data.url, url: res.data.url }));
        else setForm(prev => ({ ...prev, fileUrl: res.data.url }));
      }
    } catch (err) { toast.error('File upload failed'); }
    finally { setUploading(false); }
  };

  const addQuestion = () => setForm(prev => ({ ...prev, questions: [...prev.questions, { questionText: '', options: ['', '', '', ''], correctAnswer: '' }] }));
  const updateQuestion = (index, field, value) => {
    setForm(prev => ({
      ...prev,
      questions: prev.questions.map((q, i) => {
        if (i !== index) return q;
        if (field === 'option') {
          const options = [...q.options];
          options[value[0]] = value[1];
          return { ...q, options };
        }
        return { ...q, [field]: value };
      }),
    }));
  };
  const removeQuestion = (index) => setForm(prev => ({ ...prev, questions: prev.questions.filter((_, i) => i !== index) }));

  const handleAssignmentSubmit = async (e) => {
    e.preventDefault();
    if (!form.title || !form.class || !form.subject) return toast.error('Please fill all required fields');
    if (form.type === 'test' && form.questions.length === 0) return toast.error('Please add at least one question');
    if (isOffline()) return toast.error("You're offline — NOT published. Your entries stay in the form; publish again when you're back online.");

    setSaving(true);
    try {
      const res = await api.post('/teacher-hub/assignments', form);
      toast.success('Published successfully!');
      setForm({ title: '', subject: '', class: '', type: 'assignment', description: '', dueDate: '', questions: [], fileUrl: '' });
      addToList(assignmentsKey, res?.data?.data);
    } catch (err) { toast.error('Failed to save'); }
    finally { setSaving(false); }
  };

  const handleResourceSubmit = async (e) => {
    e.preventDefault();
    if (!resourceForm.title || !resourceForm.class || !resourceForm.subject) return toast.error('Please fill all required fields');
    if (!resourceForm.url && !resourceForm.fileUrl) return toast.error('Please provide a URL or upload a file');
    if (isOffline()) return toast.error("You're offline — NOT saved. Your entries stay in the form; save again when you're back online.");

    setSaving(true);
    try {
      const res = await api.post('/teacher-hub/resources', resourceForm);
      toast.success('Resource saved!');
      setResourceForm({ title: '', subject: '', class: '', type: 'Revision Note', url: '', fileUrl: '' });
      addToList(resourcesKey, res?.data?.data);
    } catch (err) { toast.error('Failed to save'); }
    finally { setSaving(false); }
  };

  const handleFeedbackSubmit = async (e) => {
    e.preventDefault();
    if (!feedbackForm.pupilId || !feedbackForm.comment) return toast.error('Please select a student and write a comment');
    if (isOffline()) return toast.error("You're offline — feedback NOT sent. Your comment stays in the form; send again when you're back online.");
    setSaving(true);
    try {
      await api.post('/teacher-hub/feedback', feedbackForm);
      toast.success('Feedback sent to student!');
      setFeedbackForm({ pupilId: '', subject: '', comment: '' });
    } catch (err) { toast.error('Failed to send feedback'); }
    finally { setSaving(false); }
  };

  return (
    <Layout title="Pupil Learning Hub" subtitle="Manage assignments, tests, resources, and feedback">
      <div className={responsive.textDensity}>
        <div className="flex justify-end mb-3">
          <button
            onClick={handleRefresh}
            disabled={refreshing}
            className="bg-blue-600 hover:bg-blue-700 text-white rounded-lg flex items-center gap-2 px-3 py-1.5 text-xs disabled:opacity-50"
          >
            <FiRefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} /> {refreshing ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>

        {classesUnavailable && <LoadProblem offline={offline} onRetry={handleRetry} />}
        {showSavedNotice && <SavedDataNotice offline={offline} savedAt={savedAt} />}

        {/* TABS */}
        <div className="flex bg-white rounded-xl shadow-sm border border-gray-200 mb-6 p-1 overflow-x-auto">
          <button onClick={() => setActiveTab('assignments')}
            className={`flex items-center gap-2 ${responsive.buttonSize} rounded-lg font-semibold whitespace-nowrap ${activeTab === 'assignments' ? 'bg-indigo-600 text-white' : 'text-gray-600 hover:bg-gray-50'}`}>
            <FiFileText /> Tests & Assignments
          </button>
          <button onClick={() => setActiveTab('resources')}
            className={`flex items-center gap-2 ${responsive.buttonSize} rounded-lg font-semibold whitespace-nowrap ${activeTab === 'resources' ? 'bg-emerald-600 text-white' : 'text-gray-600 hover:bg-gray-50'}`}>
            <FiBookOpen /> Resources
          </button>
          <button onClick={() => setActiveTab('feedback')}
            className={`flex items-center gap-2 ${responsive.buttonSize} rounded-lg font-semibold whitespace-nowrap ${activeTab === 'feedback' ? 'bg-orange-500 text-white' : 'text-gray-600 hover:bg-gray-50'}`}>
            <FiMessageSquare /> Student Feedback
          </button>
        </div>

        {/* ================= ASSIGNMENTS TAB ================= */}
        {activeTab === 'assignments' && (
          <div className="space-y-6">
            <div className={`bg-white rounded-xl shadow-sm border ${responsive.cardPadding}`}>
              <h3 className="font-bold text-lg mb-4 text-indigo-700">Create New Assignment / Test</h3>
              <form onSubmit={handleAssignmentSubmit} className="space-y-4 max-w-3xl">
                <div className="flex gap-4 mb-4">
                  <label className={`flex-1 flex items-center justify-center gap-2 p-3 border rounded-lg cursor-pointer ${form.type === 'assignment' ? 'bg-indigo-50 border-indigo-500 text-indigo-700' : 'hover:bg-gray-50'}`}>
                    <input type="radio" value="assignment" checked={form.type === 'assignment'} onChange={e => setForm({ ...form, type: e.target.value })} className="hidden" />
                    <FiFileText /> Assignment (PDF/Doc)
                  </label>
                  <label className={`flex-1 flex items-center justify-center gap-2 p-3 border rounded-lg cursor-pointer ${form.type === 'test' ? 'bg-purple-50 border-purple-500 text-purple-700' : 'hover:bg-gray-50'}`}>
                    <input type="radio" value="test" checked={form.type === 'test'} onChange={e => setForm({ ...form, type: e.target.value })} className="hidden" />
                    <FiCheckCircle /> AI Test (Interactive)
                  </label>
                </div>

                <input required placeholder="Title" value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} className="w-full border p-3 rounded-lg" />

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <select required value={form.class} onChange={e => handleClassChange(e.target.value)} className="w-full border p-3 rounded-lg bg-white">
                    <option value="">{classPlaceholder}</option>
                    {classes.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                  <select required disabled={!form.class} value={form.subject} onChange={e => setForm({ ...form, subject: e.target.value })} className="w-full border p-3 rounded-lg bg-white disabled:bg-gray-100">
                    <option value="">{form.class ? 'Select Subject' : 'Select Class First'}</option>
                    {assignmentSubjects.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <input type="date" required value={form.dueDate} onChange={e => setForm({ ...form, dueDate: e.target.value })} className="w-full border p-3 rounded-lg text-gray-600" />
                  <div className="relative">
                    <input type="file" id="assignment-file" className="hidden" onChange={(e) => handleFileUpload(e, false)} />
                    <label htmlFor="assignment-file" className="flex items-center justify-center gap-2 w-full border p-3 rounded-lg bg-gray-50 cursor-pointer hover:bg-gray-100 text-gray-700">
                      {uploading ? <FiLoader className="animate-spin" /> : <FiUploadCloud />}
                      {uploading ? 'Uploading...' : form.fileUrl ? 'File Attached ✓' : 'Attach PDF / Doc'}
                    </label>
                  </div>
                </div>

                <textarea placeholder="Instructions..." value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} className="w-full border p-3 rounded-lg" rows="2" />

                {form.type === 'test' && (
                  <div className="mt-4 border-t pt-4">
                    <div className="flex justify-between items-center mb-4">
                      <h4 className="font-bold text-gray-800">Questions ({form.questions.length})</h4>
                      <button type="button" onClick={addQuestion} className="text-purple-600 font-bold text-sm flex items-center gap-1 hover:underline">
                        <FiPlus /> Add Question
                      </button>
                    </div>
                    {form.questions.map((q, qIndex) => (
                      <div key={qIndex} className="bg-gray-50 p-4 rounded-lg mb-3 relative">
                        <button type="button" onClick={() => removeQuestion(qIndex)} className="absolute top-3 right-3 text-red-500"><FiTrash2 /></button>
                        <input required placeholder="Question..." value={q.questionText} onChange={e => updateQuestion(qIndex, 'questionText', e.target.value)} className="w-full border p-2 rounded mb-2 text-sm" />
                        <div className="grid grid-cols-2 gap-2 mb-2">
                          {q.options.map((opt, oIndex) => (
                            <input key={oIndex} required placeholder={`Option ${oIndex + 1}`} value={opt} onChange={e => updateQuestion(qIndex, 'option', [oIndex, e.target.value])} className="border p-2 rounded text-sm" />
                          ))}
                        </div>
                        <select required value={q.correctAnswer} onChange={e => updateQuestion(qIndex, 'correctAnswer', e.target.value)} className="w-full border p-2 rounded text-sm bg-white">
                          <option value="">Select Correct Answer</option>
                          {q.options.map((opt, i) => opt && <option key={i} value={opt}>{opt}</option>)}
                        </select>
                      </div>
                    ))}
                  </div>
                )}

                <button type="submit" disabled={saving} className="bg-indigo-600 text-white px-4 py-3 rounded-lg font-bold w-full hover:bg-indigo-700 disabled:opacity-50">
                  {saving ? 'Publishing...' : 'Publish to Pupils'}
                </button>
              </form>
            </div>

            <div className={`bg-white rounded-xl shadow-sm border ${responsive.cardPadding}`}>
              <h3 className="font-bold text-lg mb-4 text-gray-800">Published Assignments</h3>
              {assignmentsQuery.isLoading ? (
                <p className="text-gray-400 text-sm">Loading…</p>
              ) : listUnavailable(assignmentsQuery) ? (
                <p className="text-amber-600 text-sm">Couldn't load your published assignments{offline ? " — you're offline" : ''}.</p>
              ) : existingAssignments.length === 0 ? (
                <p className="text-gray-500 text-sm">Nothing published yet.</p>
              ) : (
                <div className="space-y-3">
                  {existingAssignments.map(a => (
                    <div key={a._id} className="flex justify-between items-center p-3 border rounded-lg">
                      <div>
                        <p className="font-bold text-sm text-gray-800">
                          {a.title} <span className="text-xs bg-gray-100 px-2 py-0.5 rounded ml-2">{a.class} - {a.subject}</span>
                        </p>
                        <p className="text-xs text-gray-500">
                          {a.type === 'test' ? 'AI Test' : 'Document/PDF'} • Due: {new Date(a.dueDate).toLocaleDateString()}
                        </p>
                      </div>
                      <button onClick={() => handleDelete('assignments', a._id)} className="text-red-500 p-2 hover:bg-red-50 rounded"><FiTrash2 /></button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ================= RESOURCES TAB ================= */}
        {activeTab === 'resources' && (
          <div className="space-y-6">
            <div className={`bg-white rounded-xl shadow-sm border ${responsive.cardPadding}`}>
              <h3 className="font-bold text-lg mb-4 text-emerald-700">Upload Resource</h3>
              <form onSubmit={handleResourceSubmit} className="space-y-4 max-w-2xl">
                <input required placeholder="Resource Title" value={resourceForm.title} onChange={e => setResourceForm({ ...resourceForm, title: e.target.value })} className="w-full border p-3 rounded-lg" />
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <select required value={resourceForm.class} onChange={e => handleClassChange(e.target.value, true)} className="w-full border p-3 rounded-lg bg-white">
                    <option value="">{classPlaceholder}</option>
                    {classes.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                  <select required disabled={!resourceForm.class} value={resourceForm.subject} onChange={e => setResourceForm({ ...resourceForm, subject: e.target.value })} className="w-full border p-3 rounded-lg bg-white disabled:bg-gray-100">
                    <option value="">{resourceForm.class ? 'Select Subject' : 'Select Class First'}</option>
                    {resourceSubjects.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <select value={resourceForm.type} onChange={e => setResourceForm({ ...resourceForm, type: e.target.value })} className="w-full border p-3 rounded-lg bg-white">
                  <option value="Revision Note">Revision Note</option>
                  <option value="Past Paper">Past Paper</option>
                  <option value="Video">Video (YouTube Link)</option>
                  <option value="Book">Book / PDF</option>
                </select>
                <input type="url" placeholder="Paste Link (YouTube/Drive) OR upload below" value={resourceForm.url} onChange={e => setResourceForm({ ...resourceForm, url: e.target.value })} className="w-full border p-3 rounded-lg" />
                <input type="file" id="resource-file" className="hidden" onChange={(e) => handleFileUpload(e, true)} />
                <label htmlFor="resource-file" className="flex flex-col items-center justify-center border-2 border-dashed border-emerald-300 bg-emerald-50 p-6 rounded-lg cursor-pointer hover:bg-emerald-100">
                  {uploading ? <FiLoader className="animate-spin text-emerald-600 text-3xl mb-2" /> : <FiUploadCloud className="text-emerald-600 text-3xl mb-2" />}
                  <span className="text-sm font-bold text-emerald-700">{resourceForm.fileUrl ? 'File Attached ✓' : 'Upload File from Phone/PC'}</span>
                </label>
                <button type="submit" disabled={saving || uploading} className="bg-emerald-600 text-white px-4 py-3 rounded-lg font-bold w-full hover:bg-emerald-700 disabled:opacity-50">
                  Save Resource
                </button>
              </form>
            </div>

            <div className={`bg-white rounded-xl shadow-sm border ${responsive.cardPadding}`}>
              <h3 className="font-bold text-lg mb-4 text-gray-800">Uploaded Resources</h3>
              {resourcesQuery.isLoading ? (
                <p className="text-gray-400 text-sm">Loading…</p>
              ) : listUnavailable(resourcesQuery) ? (
                <p className="text-amber-600 text-sm">Couldn't load your uploaded resources{offline ? " — you're offline" : ''}.</p>
              ) : existingResources.length === 0 ? (
                <p className="text-gray-500 text-sm">No resources uploaded yet.</p>
              ) : (
                <div className="space-y-3">
                  {existingResources.map(r => (
                    <div key={r._id} className="flex justify-between items-center p-3 border rounded-lg">
                      <div>
                        <p className="font-bold text-sm text-gray-800">
                          {r.title} <span className="text-xs bg-gray-100 px-2 py-0.5 rounded ml-2">{r.class} - {r.subject}</span>
                        </p>
                        <a href={r.url || r.fileUrl} target="_blank" rel="noopener noreferrer" className="text-xs text-blue-500 hover:underline flex items-center gap-1 mt-1">
                          <FiExternalLink /> View Uploaded File
                        </a>
                      </div>
                      <button onClick={() => handleDelete('resources', r._id)} className="text-red-500 p-2 hover:bg-red-50 rounded"><FiTrash2 /></button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ================= FEEDBACK TAB ================= */}
        {activeTab === 'feedback' && (
          <div className={`bg-white rounded-xl shadow-sm border ${responsive.cardPadding}`}>
            <h3 className="font-bold text-lg mb-4 text-orange-600">Write Student Feedback</h3>
            <form onSubmit={handleFeedbackSubmit} className="space-y-4 max-w-xl">
              <div>
                <label className="block text-sm font-semibold text-gray-600 mb-1">Select Student</label>
                <select required value={feedbackForm.pupilId} onChange={e => setFeedbackForm({ ...feedbackForm, pupilId: e.target.value })} className="w-full border p-3 rounded-lg bg-white">
                  <option value="">{pupilsQuery.isLoading ? 'Loading students…' : 'Choose a student...'}</option>
                  {pupils.map(p => <option key={p._id} value={p._id}>{p.name} ({p.admNo})</option>)}
                </select>
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-600 mb-1">Subject (Optional)</label>
                <input
                  placeholder="e.g., Mathematics"
                  list="feedback-subjects"
                  value={feedbackForm.subject}
                  onChange={e => setFeedbackForm({ ...feedbackForm, subject: e.target.value })}
                  className="w-full border p-3 rounded-lg"
                />
                <datalist id="feedback-subjects">
                  {feedbackSubjects.map(s => <option key={s} value={s} />)}
                </datalist>
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-600 mb-1">Comment / Feedback</label>
                <textarea required rows="4" placeholder="Type your feedback here..." value={feedbackForm.comment} onChange={e => setFeedbackForm({ ...feedbackForm, comment: e.target.value })} className="w-full border p-3 rounded-lg" />
              </div>
              <button type="submit" disabled={saving} className="bg-orange-500 text-white px-4 py-3 rounded-lg font-bold w-full hover:bg-orange-600 disabled:opacity-50">
                {saving ? 'Sending...' : 'Send Feedback'}
              </button>
            </form>
          </div>
        )}
      </div>
    </Layout>
  );
}