// src/components/common/Header.jsx
import React, { useState, useEffect } from 'react';
import { FiMenu, FiWifiOff, FiBookOpen } from 'react-icons/fi';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import NotificationBell from './NotificationBell';
import useOnlineStatus from '../../hooks/useOnlineStatus';

// ============================================================
// ROLE → DISPLAY LABEL
// ============================================================
const ROLE_LABELS = {
  admin: 'Administrator',
  teacher: 'Teacher',
  bursar: 'Bursar',
  parent: 'Parent / Guardian',
  pupil: 'Pupil',
  superadmin: 'Super Admin',
};

const BELL_ROLES = ['teacher', 'parent', 'pupil'];

const PORTAL_ROLES = ['admin', 'teacher', 'bursar', 'parent', 'pupil'];
const SUPER_ADMIN_ROLES = ['superadmin', 'sysadmin', 'systemadmin', 'platformadmin', 'superadministrator'];
const SUPER_ADMIN_AREA = /^\/sys-admin(?:-dashboard)?(?:\/|$)/i;
const currentPath = () => (typeof window !== 'undefined' && window.location ? window.location.pathname || '' : '');
const effectiveRole = (role, path) => {
  const spelled = typeof role === 'string' ? role.toLowerCase().replace(/[^a-z]/g, '') : '';
  if (SUPER_ADMIN_ROLES.includes(spelled)) return 'superadmin';
  if (!PORTAL_ROLES.includes(role) && SUPER_ADMIN_AREA.test(path)) return 'superadmin';
  return role;
};

// ============================================================
// PORTAL HEADINGS
// ============================================================
const GREETING_TITLE = /^Good (Morning|Afternoon|Evening)\b/;
const GREETING_LIKE = /^(good (morning|afternoon|evening)|welcome)\b/i;

const HOME_TITLES = {
  admin: [/control panel$/i, /^dashboard$/i],
  parent: [/^parent('?s)? (portal|dashboard)$/i, /^(my )?dashboard$/i, GREETING_LIKE],
  pupil: [/^(pupil|student)('?s)? (portal|dashboard)$/i, /^(my )?dashboard$/i, /^my learning journey$/i, GREETING_LIKE],
  bursar: [/bursar (portal|dashboard)$/i, /^financial overview$/i, /^fees?( (management|overview))?$/i, /^(my )?dashboard$/i, GREETING_LIKE],
  superadmin: [/^super[\s-]?admin( (portal|dashboard))?$/i, /^(platform|system) (overview|dashboard)$/i, /^(my )?dashboard$/i, GREETING_LIKE],
};

const PORTAL_HEADING_ROLES = ['admin', 'pupil', 'parent', 'bursar', 'superadmin'];
const isHomeTitle = (role, titleText) =>
  !!titleText && (HOME_TITLES[role] || []).some((pattern) => pattern.test(titleText));

const HOME_PATHS = {
  bursar: /^\/bursar(\/(dashboard|home|overview))?\/?$/i,
  superadmin: /^\/sys-admin-dashboard\/?$/i,
};
const OTHER_PAGES = {
  bursar: /^\/bursar\//i,
  superadmin: /^\/sys-admin\/scholarships/i,
};
const isHomePage = (role, titleText, path) => {
  if (HOME_PATHS[role]) {
    if (HOME_PATHS[role].test(path)) return true;
    if (OTHER_PAGES[role].test(path)) return false;
  }
  return isHomeTitle(role, titleText);
};

const timeGreeting = () => {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good Morning';
  if (hour < 17) return 'Good Afternoon';
  return 'Good Evening';
};

const text = (value) => (typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '');
const properCase = (word) => {
  if (!word) return '';
  if (word !== word.toLowerCase() && word !== word.toUpperCase()) return word;
  return word.toLowerCase().split(/([-'’])/).map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join('');
};
const fullName = (raw) => text(raw).split(/\s+/).filter(Boolean).map(properCase).join(' ');

const TITLE_WORDS = new Map([
  ['mr', 'Mr.'], ['mrs', 'Mrs.'], ['ms', 'Ms.'], ['miss', 'Miss'], ['madam', 'Madam'], ['mdm', 'Madam'],
  ['dr', 'Dr.'], ['prof', 'Prof.'], ['sir', 'Sir'], ['rev', 'Rev.'], ['eng', 'Eng.'], ['engineer', 'Engineer'], ['hon', 'Hon.'],
]);
const MALE_WORDS = ['m', 'male', 'man', 'boy', 'father', 'dad', 'daddy', 'baba', 'papa', 'uncle', 'brother', 'grandfather', 'grandpa'];
const FEMALE_WORDS = ['f', 'female', 'woman', 'girl', 'mother', 'mum', 'mummy', 'mom', 'mama', 'aunt', 'auntie', 'aunty', 'sister', 'grandmother', 'grandma'];

const titleFromValue = (value) => {
  const key = text(value).toLowerCase().replace(/\.$/, '');
  if (!key) return null;
  if (TITLE_WORDS.has(key)) return TITLE_WORDS.get(key);
  if (MALE_WORDS.includes(key)) return 'Mr.';
  if (FEMALE_WORDS.includes(key)) return 'Ms.';
  return null;
};

const titleFromSources = (sources, keys) => {
  for (const source of sources) {
    if (!source || typeof source !== 'object') continue;
    for (const key of keys) {
      const found = titleFromValue(source[key]);
      if (found) return found;
    }
  }
  return null;
};

const splitTitle = (raw) => {
  const words = text(raw).split(/\s+/).filter(Boolean);
  const lead = words.length > 1 ? words[0].replace(/\.$/, '').toLowerCase() : '';
  if (lead && TITLE_WORDS.has(lead)) return { title: TITLE_WORDS.get(lead), words: words.slice(1) };
  return { title: null, words };
};

const NAME_WORDS_SHOWN = 2;
const addressName = (raw, sources, keys) => {
  const { title: titleInName, words } = splitTitle(raw);
  if (!words.length) return '';
  const title = titleInName || titleFromSources(sources, keys);
  const shown = words.slice(0, NAME_WORDS_SHOWN).map(properCase).join(' ');
  return title ? `${title} ${shown}` : shown;
};

const DESIGNATIONS = new Map([
  ['mr', 'Mr.'], ['mrs', 'Mrs.'], ['ms', 'Ms.'], ['miss', 'Miss'], ['madam', 'Madam'],
  ['mwalimu', 'Mwalimu'], ['teacher', 'Teacher'],
  ['head_teacher', 'Head Teacher'], ['headteacher', 'Head Teacher'],
  ['deputy_head_teacher', 'Deputy Head Teacher'], ['deputy_headteacher', 'Deputy Head Teacher'],
  ['principal', 'Principal'], ['deputy_principal', 'Deputy Principal'],
  ['hod', 'HOD'], ['head_of_department', 'HOD'], ['head_of_department_hod', 'HOD'],
  ['senior_teacher', 'Senior Teacher'],
]);
const DESIGNATION_KEYS = ['title', 'designation', 'salutation'];

const designationFromValue = (value) => {
  const raw = text(value);
  if (!raw) return null;
  const key = raw.toLowerCase().replace(/[()]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  if (DESIGNATIONS.has(key)) {
    const label = DESIGNATIONS.get(key);
    return { label, hod: label === 'HOD' };
  }
  const title = titleFromValue(raw);
  if (title) return { label: title, hod: false };
  if (/^[A-Za-z][A-Za-z .'-]{1,27}$/.test(raw)) return { label: fullName(raw), hod: false };
  return null;
};

const designationFromSources = (sources) => {
  for (const source of sources) {
    if (!source || typeof source !== 'object') continue;
    for (const key of DESIGNATION_KEYS) {
      const found = designationFromValue(source[key]);
      if (found) return found;
    }
  }
  return null;
};

const firstNameOf = (words) => {
  const usable = words.find((word) => word.replace(/[.'’-]/g, '').length > 1);
  return properCase(usable || words[0] || '');
};

const TEACHER_TITLE_KEYS = ['title', 'salutation', 'gender', 'sex'];
const PARENT_TITLE_KEYS = [
  'parentTitle', 'parentSalutation', 'guardianTitle', 'title', 'salutation',
  'parentGender', 'guardianGender', 'parentSex',
  'parentRelationship', 'guardianRelationship', 'relationship', 'relation',
];

const classLabelOf = (source) => {
  if (!source || typeof source !== 'object') return '';
  const cls = text(source.class) || text(source.className) || text(source.grade);
  if (!cls) return '';
  const stream = text(source.stream);
  return stream ? `${cls} (${stream})` : cls;
};

const PLACEHOLDER_SCHOOL = /^(school manager|school|dashboard|loading\.*)$/i;
const SCHOOL_TITLE_PATTERNS = {
  admin: /^(.*?)\s*[-–—|:]\s*control panel$/i,
  bursar: /^(.*?)\s*[-–—|:]\s*bursar(?:\s+(?:portal|dashboard))?$/i,
};
const schoolNameFromTitle = (titleText, role) => {
  const pattern = SCHOOL_TITLE_PATTERNS[role];
  const match = pattern ? pattern.exec(titleText || '') : null;
  const name = match ? match[1].trim() : '';
  return name && !PLACEHOLDER_SCHOOL.test(name) ? name : '';
};

const safe = (build) => {
  try { return build(); } catch (error) { return null; }
};

const teacherHeading = (user, record) => {
  const { title: titleInName, words } = splitTitle(user?.name || record?.name);
  const sources = [record, user];
  const found = designationFromSources(sources);
  const designation = found
    ? found.label
    : titleInName || titleFromSources(sources, ['gender', 'sex']) || 'Teacher';
  const firstName = firstNameOf(words);
  const callName = firstName ? `${designation} ${firstName}` : designation;
  const lead = `${timeGreeting()},`;
  const hodDepartment = found && found.hod
    ? text(record?.department) || text(user?.department)
    : '';
  const cls = text(record?.classAssigned);
  const stream = text(record?.streamAssigned);
  return {
    lead,
    callName,
    greeting: `${lead} ${callName}`,
    classLabel: cls ? (stream ? `${cls} (${stream})` : cls) : null,
    department: hodDepartment || null,
  };
};

const SUPER_ADMIN_FALLBACK = { title: 'Engineer', name: 'Stanzo' };
const KEPT_TITLES = ['Dr.', 'Prof.'];
const NOT_A_NAME = /^(super[\s_-]*admin(istrator)?|sys(tem)?[\s_-]*admin(istrator)?|platform[\s_-]*admin(istrator)?|admin(istrator)?|owner|user)$/i;
const superAdminHeading = (user) => {
  const raw = text(user?.name);
  const usable = raw && !raw.includes('@') && !NOT_A_NAME.test(raw) ? raw : '';
  const { title: titleInName, words } = splitTitle(usable);
  const nameWords = words.filter((word) => !TITLE_WORDS.has(word.replace(/\.$/, '').toLowerCase()));
  const title = KEPT_TITLES.includes(titleInName) ? titleInName : SUPER_ADMIN_FALLBACK.title;
  const firstName = firstNameOf(nameWords) || SUPER_ADMIN_FALLBACK.name;
  return {
    greeting: `Welcome, ${title} ${firstName}`,
    details: ['Super Admin', 'Overseeing the CBE Education System'],
  };
};

const portalHeading = ({ role, user, record, schoolName }) => {
  if (role === 'admin') {
    if (!schoolName) return null;
    return {
      greeting: `Welcome back, ${schoolName}`,
      details: ['School Administrator', 'Managing Quality Education for All'],
    };
  }
  if (role === 'pupil') {
    const name = fullName(user?.name) || fullName(record?.name) || 'Pupil';
    const cls = classLabelOf(user) || classLabelOf(record);
    return {
      greeting: `${timeGreeting()}, ${name}`,
      details: [cls, 'My Learning Journey', 'Learn, grow, and discover your potential'].filter(Boolean),
    };
  }
  if (role === 'parent') {
    const name = addressName(user?.name || record?.parentName, [user, record], PARENT_TITLE_KEYS) || 'Parent';
    return {
      greeting: `${timeGreeting()}, ${name}`,
      details: ['Parent Portal', "Tracking your child's CBE journey"],
    };
  }
  if (role === 'bursar') {
    const name = addressName(user?.name, [user], TEACHER_TITLE_KEYS) || 'Bursar';
    return {
      greeting: `${timeGreeting()}, ${name}`,
      details: [schoolName, 'Managing Fees, SMS, and School Finances'].filter(Boolean),
    };
  }
  if (role === 'superadmin') return superAdminHeading(user);
  return null;
};

const dedupeSubtitle = (value) => {
  if (typeof value !== 'string') return value;
  const seen = new Set();
  return value
    .split('·')
    .map((part) => part.trim())
    .filter((part) => {
      const key = part.toLowerCase();
      if (!part || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .join(' · ');
};

const POPPINS_URL = 'https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600&display=swap';
const GREETING_FONT = {
  fontFamily: "'Harlow Solid Italic', 'Harlow', Georgia, 'Times New Roman', serif",
  fontStyle: 'italic',
  fontWeight: 400,
};
const DETAIL_FONT = {
  fontFamily: "'Poppins', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
};

const MEMORY_TTL = 30 * 60 * 1000;
const PROFILE_WAIT_MS = 2500;
const memory = new Map();
const inFlight = new Map();

const remembered = (key) => {
  const hit = key ? memory.get(key) : undefined;
  return hit && Date.now() - hit.at < MEMORY_TTL ? hit.value : undefined;
};

const lookup = (key, fetcher) => {
  const known = remembered(key);
  if (known !== undefined) return Promise.resolve(known);
  if (inFlight.has(key)) return inFlight.get(key);
  const request = Promise.resolve()
    .then(fetcher)
    .then((value) => {
      const stored = value === undefined ? null : value;
      memory.set(key, { value: stored, at: Date.now() });
      return stored;
    })
    .then(
      (stored) => { inFlight.delete(key); return stored; },
      (error) => { inFlight.delete(key); throw error; }
    );
  inFlight.set(key, request);
  return request;
};

const useLookup = (key, fetcher, enabled) => {
  const [state, setState] = useState({ key: null, value: undefined });

  useEffect(() => {
    if (!enabled || !key) return undefined;
    let cancelled = false;
    lookup(key, fetcher)
      .then((value) => { if (!cancelled) setState({ key, value }); })
      .catch(() => { if (!cancelled) setState({ key, value: undefined }); });
    return () => { cancelled = true; };
  }, [enabled, key]);

  const cached = key ? remembered(key) : undefined;
  if (cached !== undefined) return { value: cached, settled: true };
  if (key && state.key === key) return { value: state.value, settled: true };
  return { value: undefined, settled: false };
};

const fetchTeacherRecord = (email) => async () => {
  const res = await api.get('/teachers');
  if (!res?.data?.success) throw new Error('Could not load teacher record');
  return (res.data.data || []).find((t) => t.email === email) || null;
};

const fetchMyPupilRecord = async () => {
  const res = await api.get('/pupils/me');
  if (!res?.data?.success || !res.data.data) throw new Error('Could not load pupil record');
  return res.data.data;
};

const fetchSchoolName = async () => {
  const res = await api.get('/school');
  const name = text(res?.data?.data?.name);
  if (!res?.data?.success || !name) throw new Error('Could not load school name');
  return name;
};

class HeadingBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

const GreetingTitle = ({ children, accent }) => {
  const length = `${children || ''}${accent || ''}`.length;
  return (
    <h1
      style={GREETING_FONT}
      className={`${length > 30 ? 'text-xl' : 'text-2xl'} sm:text-3xl leading-tight text-slate-800 whitespace-normal break-words`}
    >
      {children}
      {accent && (
        <>
          {' '}
          <span className="inline-block max-w-full align-top text-indigo-600">{accent}</span>
        </>
      )}
    </h1>
  );
};

const TeacherBlock = ({ view, portalLabel }) => (
  <>
    <GreetingTitle accent={view.callName}>{view.lead}</GreetingTitle>
    {view.classLabel && (
      <p style={DETAIL_FONT} className="mt-1 flex flex-wrap items-center text-sm font-medium">
        <span className="text-blue-600">{view.classLabel}</span>
        <span aria-hidden="true" className="mx-1.5 text-blue-300">•</span>
        <span className="text-slate-700">Class Teacher</span>
      </p>
    )}
    <p
      style={DETAIL_FONT}
      className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-medium uppercase tracking-wider text-slate-400"
    >
      <span className="inline-flex items-center gap-1.5">
        <FiBookOpen className="w-3.5 h-3.5 flex-shrink-0" />
        <span>{portalLabel || 'Teacher Portal'}</span>
      </span>
      {view.department && ' '}
      {view.department && (
        <span className="rounded border border-purple-200 bg-purple-50 px-1.5 py-0.5 text-[10px] font-semibold tracking-normal text-purple-700 normal-case">
          {view.department}
        </span>
      )}
    </p>
  </>
);

const DETAIL_COLORS = ['text-blue-600', 'text-slate-700', 'text-slate-500'];
const SHORT_DETAIL = 28;

const PortalBlock = ({ view }) => (
  <>
    <GreetingTitle>{view.greeting}</GreetingTitle>
    <p style={DETAIL_FONT} className="mt-1 text-sm font-medium leading-snug whitespace-normal break-words">
      {view.details.map((detail, index) => (
        <React.Fragment key={detail}>
          {index > 0 && (
            <>
              <span aria-hidden="true" className="text-blue-300">{'\u00A0•'}</span>
              {' '}
            </>
          )}
          <span
            className={`${DETAIL_COLORS[Math.min(index, DETAIL_COLORS.length - 1)]}${index < view.details.length - 1 && detail.length <= SHORT_DETAIL ? ' whitespace-nowrap' : ''}`}
          >
            {detail}
          </span>
        </React.Fragment>
      ))}
    </p>
  </>
);

// ============================================================
// MENU BUTTON HAND-OVER (Simplified)
// ============================================================
const Header = ({ title, subtitle, isMobile, onMenuToggle }) => {
  const { user } = useAuth();
  const isOnline = useOnlineStatus();

  const pageTitle = title || 'Dashboard';
  const titleText = typeof pageTitle === 'string' ? pageTitle.trim() : '';
  const path = currentPath();
  const role = effectiveRole(user?.role, path);
  const email = text(user?.email);
  const who = text(user?._id) || text(user?.id) || email || text(user?.name);

  const isTeacher = role === 'teacher';
  const showTeacherHeading = isTeacher && (titleText === 'Dashboard' || GREETING_TITLE.test(titleText));
  const needsTeacherRecord = showTeacherHeading;
  const teacher = useLookup(email ? `teacher:${email}` : null, fetchTeacherRecord(email), needsTeacherRecord && !!email);

  const isPortalHome = PORTAL_HEADING_ROLES.includes(role) && isHomePage(role, titleText, path);

  const usesSchool = role === 'admin' || role === 'bursar';
  const schoolFromTitle = usesSchool && isPortalHome ? schoolNameFromTitle(titleText, role) : '';
  const needsSchool = usesSchool && isPortalHome && !schoolFromTitle;
  const school = useLookup(who ? `school:${who}` : null, fetchSchoolName, needsSchool && !!who);

  const needsProfile = !!who && isPortalHome && (
    role === 'pupil'
      ? !classLabelOf(user)
      : role === 'parent'
        ? !(splitTitle(user?.name).title || titleFromSources([user], PARENT_TITLE_KEYS))
        : false
  );
  const profile = useLookup(who ? `me:${who}` : null, fetchMyPupilRecord, needsProfile && !!who);

  const teacherView = showTeacherHeading && teacher.value !== undefined
    ? safe(() => teacherHeading(user, teacher.value))
    : null;

  const [gaveUp, setGaveUp] = useState(false);
  const needsWait = needsProfile || (role === 'bursar' && needsSchool && !!who);
  useEffect(() => {
    if (!needsWait) return undefined;
    setGaveUp(false);
    const timer = setTimeout(() => setGaveUp(true), PROFILE_WAIT_MS);
    return () => clearTimeout(timer);
  }, [needsWait, who]);
  const waitingForData = needsWait && !(needsProfile ? profile.settled : school.settled) && !gaveUp;
  const portalView = isPortalHome && !waitingForData
    ? safe(() => portalHeading({
      role,
      user,
      record: profile.value && typeof profile.value === 'object' ? profile.value : null,
      schoolName: schoolFromTitle || (typeof school.value === 'string' ? school.value : ''),
    }))
    : null;

  const subtitleText = dedupeSubtitle(subtitle);

  const wantsPoppins = showTeacherHeading || isPortalHome;
  useEffect(() => {
    if (!wantsPoppins || document.getElementById('header-font-poppins')) return;
    const link = document.createElement('link');
    link.id = 'header-font-poppins';
    link.rel = 'stylesheet';
    link.href = POPPINS_URL;
    document.head.appendChild(link);
  }, [wantsPoppins]);

  const roleLabel = ROLE_LABELS[role] || 'User';
  const showBell = !!user && BELL_ROLES.includes(role);

  const showProfile = !!user || role === 'superadmin';
  const profileName = text(user?.name) || (role === 'superadmin' ? `${SUPER_ADMIN_FALLBACK.title} ${SUPER_ADMIN_FALLBACK.name}` : 'User');
  const profileInitial = text(user?.name).charAt(0) || text(user?.role).charAt(0) || (role === 'superadmin' ? SUPER_ADMIN_FALLBACK.title.charAt(0) : 'U');

  const plainTitle = (
    <>
      <h1 className="text-lg font-semibold text-gray-800 whitespace-normal break-words leading-snug">
        {pageTitle}
      </h1>
      {subtitleText && (
        <p className="text-xs text-gray-500 whitespace-normal break-words mt-0.5">
          {subtitleText}
        </p>
      )}
    </>
  );

  return (
    <header className="bg-white shadow-sm border-b border-gray-200 flex-shrink-0">
      {/* 🆕 Offline Banner */}
      {!isOnline && (
        <div className="bg-yellow-50 border-b border-yellow-200 px-4 py-1.5 flex items-center gap-2 text-xs text-yellow-800">
          <FiWifiOff className="w-3.5 h-3.5 flex-shrink-0" />
          <span>You are offline. Showing previously loaded data.</span>
        </div>
      )}

      <div className="flex items-start justify-between px-4 py-3 gap-2 sm:gap-4">
        
        {/* Left side: Menu + Icon + Greeting */}
        <div className="flex items-center gap-3 min-w-0 flex-1">
          {isMobile && (
            <button
              onClick={onMenuToggle}
              className="p-2 hover:bg-gray-100 rounded-lg transition-colors flex-shrink-0"
              aria-label="Toggle menu"
            >
              <FiMenu className="w-5 h-5 text-gray-700" />
            </button>
          )}
          
          <div className="hidden sm:flex items-center justify-center w-10 h-10 rounded-xl bg-gradient-to-br from-green-100 to-emerald-200 text-green-700 flex-shrink-0">
            <FiBookOpen className="w-5 h-5" />
          </div>

          <div className="min-w-0 flex-1">
            {teacherView ? (
              <HeadingBoundary fallback={plainTitle}>
                <TeacherBlock view={teacherView} portalLabel={subtitleText} />
              </HeadingBoundary>
            ) : portalView ? (
              <HeadingBoundary fallback={plainTitle}>
                <PortalBlock view={portalView} />
              </HeadingBoundary>
            ) : (
              plainTitle
            )}
          </div>
        </div>

        {/* Right side: Notifications + Profile */}
        <div className="flex items-center gap-2 sm:gap-3 flex-shrink-0 mt-0.5">
          {showBell && <NotificationBell />}
          {!isMobile && showProfile && (
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-full bg-gradient-to-r from-green-500 to-blue-500 flex items-center justify-center shadow-md">
                <span className="text-xs font-bold text-white">
                  {profileInitial}
                </span>
              </div>
              <div className="hidden md:block">
                <p className="text-sm font-medium text-gray-800">
                  {profileName}
                </p>
                <p className="text-xs text-gray-500">{roleLabel}</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};

export default Header;