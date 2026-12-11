// src/components/common/Sidebar.jsx
import React, { useEffect } from 'react';
import { NavLink } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import {
  FiHome,
  FiUsers,
  FiBookOpen,
  FiCalendar,
  FiBarChart2,
  FiUserCheck,
  FiBell,
  FiLogOut,
  FiRefreshCw,
  FiEdit3,
  FiSettings,
  FiAward,
  FiDollarSign,
  FiX,
  FiTarget,
  FiHeart,
  FiShield,
  FiPieChart,
  FiFileText,
  FiSmartphone,
} from 'react-icons/fi';

// ============================================================
// ROLE → DISPLAY LABEL MAPS
// ============================================================
const MENU_LABELS = {
  admin: 'ADMIN MENU',
  teacher: 'TEACHER MENU',
  bursar: 'BURSAR MENU',
  parent: 'PARENT MENU',
  pupil: 'PUPIL MENU',
  superadmin: 'SUPER ADMIN MENU',
};

const ROLE_LABELS = {
  admin: 'Administrator',
  teacher: 'Teacher',
  bursar: 'Bursar',
  parent: 'Parent / Guardian',
  pupil: 'Pupil',
  superadmin: 'Super Admin',
};

const PORTAL_TITLES = {
  admin: 'School Manager',
  teacher: 'Teacher Portal',
  bursar: 'Bursar Portal',
  parent: 'Parent Portal',
  pupil: 'Pupil Portal',
  superadmin: 'Super Admin Portal',
};

// ============================================================
// SUPER ADMIN
// The super admin signs in apart from the schools (/sys-admin-login, token 'superAdminToken'), so it may
// have no profile in the app context. It is recognised by its role (superadmin, super_admin, sysadmin ...)
// or by its address (/sys-admin-dashboard, /sys-admin/...). Every other role is used exactly as it comes.
//
// To change where a super admin link goes, or to add one, edit SUPER_ADMIN_MENU below.
// ============================================================
const PORTAL_ROLES = ['admin', 'teacher', 'bursar', 'parent', 'pupil'];
const SUPER_ADMIN_ROLES = ['superadmin', 'sysadmin', 'systemadmin', 'platformadmin', 'superadministrator'];
const SUPER_ADMIN_AREA = /^\/sys-admin(?:-dashboard)?(?:\/|$)/i;   // /sys-admin-dashboard, /sys-admin/scholarships ... (not /sys-admin-login)
const SUPER_ADMIN_LOGIN = '/sys-admin-login';
const SUPER_ADMIN_HOME = '/sys-admin-dashboard';
const SUPER_ADMIN_NAME = 'Engineer Stanzo';       // shown when no name is known (same as in Header.jsx)

const currentPath = () => (typeof window !== 'undefined' && window.location ? window.location.pathname || '' : '');
const effectiveRole = (role, path) => {
  const spelled = typeof role === 'string' ? role.toLowerCase().replace(/[^a-z]/g, '') : '';
  if (SUPER_ADMIN_ROLES.includes(spelled)) return 'superadmin';
  if (!PORTAL_ROLES.includes(role) && SUPER_ADMIN_AREA.test(path)) return 'superadmin';
  return role;
};

const textOf = (value) => (typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '');

// Menu groups. Each link has a short line under it saying what is on that page.
const SUPER_ADMIN_MENU = [
  {
    heading: 'OVERVIEW',
    items: [
      { path: SUPER_ADMIN_HOME, icon: FiHome, label: 'Dashboard', hint: 'Schools, SMS balance and payments' },
    ],
  },
  {
    heading: 'OPPORTUNITIES',
    items: [
      { path: '/sys-admin/scholarships', icon: FiAward, label: 'Scholarships & Events', hint: 'Shared with every school' },
    ],
  },
];

// ============================================================
// MENU PIECES (the same list is drawn in the mobile and the desktop sidebar)
// ============================================================
const NAV_STYLES = {
  mobile: {
    heading: 'px-3 mb-2',
    headingText: 'text-[8px]',
    link: 'px-3 py-2.5 mx-1.5',
    label: 'text-xs',
    hint: 'text-[9px]',
  },
  desktop: {
    heading: 'px-4 mb-3',
    headingText: 'text-[10px]',
    link: 'px-4 py-2.5 mx-2',
    label: 'text-sm',
    hint: 'text-[10px]',
  },
};

const NavGroups = ({ groups, variant, onNavigate, isPathActive }) => {
  const s = NAV_STYLES[variant];
  return groups.map((group, groupIndex) => (
    <div key={group.heading} className={groupIndex > 0 ? 'mt-4' : undefined}>
      <div className={s.heading}>
        <p className={`${s.headingText} text-blue-300 uppercase tracking-wider font-semibold`}>
          {group.heading}
        </p>
      </div>
      {group.items.map((item) => (
        <NavLink
          key={item.path}
          to={item.path}
          onClick={onNavigate}
          className={({ isActive }) =>
            `flex items-center gap-3 ${s.link} rounded-lg transition-all duration-200 ${
              isPathActive(isActive, item.path)
                ? 'bg-gradient-to-r from-green-600 to-blue-600 text-white shadow-lg'
                : 'text-blue-100 hover:bg-white/10 hover:text-white'
            }`
          }
        >
          <item.icon className="w-4 h-4 flex-shrink-0" />
          {item.hint ? (
            <span className="min-w-0">
              <span className={`block ${s.label} font-medium`}>{item.label}</span>
              <span className={`block ${s.hint} leading-tight text-blue-200/80 mt-0.5`}>{item.hint}</span>
            </span>
          ) : (
            <span className={`${s.label} font-medium`}>{item.label}</span>
          )}
        </NavLink>
      ))}
    </div>
  ));
};

const Sidebar = ({ isMobile, isOpen, onClose }) => {
  const { user, logout } = useAuth();
  const role = effectiveRole(user?.role, currentPath());
  const isSuperAdmin = role === 'superadmin';

  // Close sidebar when clicking outside on mobile
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (isMobile && isOpen) {
        const sidebar = document.getElementById('sidebar');
        if (sidebar && !sidebar.contains(e.target)) {
          onClose();
        }
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isMobile, isOpen, onClose]);

  // ============================================================
  // MENUS PER ROLE
  // ============================================================
  const adminMenu = [
    { path: '/admin/dashboard', icon: FiHome, label: 'Dashboard' },
    { path: '/admin/pupils', icon: FiUsers, label: 'Students' },
    { path: '/admin/teachers', icon: FiUserCheck, label: 'Teachers' },

    // ✅ COMBINED: Events & Exams (single nav item, single page with tabs)
    { path: '/admin/events-exams', icon: FiCalendar, label: 'Events & Exams' },

    // ✅ COMBINED: Transferred / Alumni (single nav item, single page with tabs)
    { path: '/admin/transferred-alumni', icon: FiRefreshCw, label: 'Transferred / Alumni' },

    { path: '/admin/modify-results', icon: FiEdit3, label: 'Modify Results' },
    { path: '/admin/reports', icon: FiBarChart2, label: 'Reports/Results' },
    // { path: '/admin/fees', icon: FiDollarSign, label: 'Fees' },
    { path: '/admin/settings', icon: FiSettings, label: 'Settings' },
  ];

  const teacherMenu = [
    { path: '/teacher/dashboard', icon: FiHome, label: 'Dashboard' },
    { path: '/teacher/students', icon: FiUsers, label: 'My Students' },
    { path: '/teacher/results', icon: FiBookOpen, label: 'Update Results' },
    { path: '/teacher/performance', icon: FiBarChart2, label: 'Performance' },
    { path: '/teacher/announcements', icon: FiBell, label: 'Exams/Events' },

    // 👇 Consolidated Hubs
    { path: '/teacher/parent-hub', icon: FiHeart, label: 'Parent Collaboration' },
    { path: '/teacher/pupil-hub', icon: FiTarget, label: 'Pupil Learning' },
  ];

  const bursarMenu = [
    { path: '/bursar/dashboard', icon: FiPieChart, label: 'Dashboard' },
    { path: '/bursar/payments', icon: FiDollarSign, label: 'Record Payments' },
    { path: '/bursar/class-fees', icon: FiSettings, label: 'Class Fee Structures' },
    { path: '/bursar/reports', icon: FiFileText, label: 'Financial Reports' },
    { path: '/bursar/mpesa-settings', icon: FiSmartphone, label: 'M-PESA Settings' },
  ];

  const parentMenu = [
    { path: '/parent/dashboard', icon: FiHome, label: 'Dashboard' },
  ];

  const pupilMenu = [
    { path: '/pupil/dashboard', icon: FiHome, label: 'My Learning Journey' },
  ];

  // ============================================================
  // PICK MENU + LABELS BY ROLE
  // ============================================================
  const menuItems =
    role === 'admin'
      ? adminMenu
      : role === 'bursar'
      ? bursarMenu
      : role === 'parent'
      ? parentMenu
      : role === 'pupil'
      ? pupilMenu
      : teacherMenu;

  const menuLabel = MENU_LABELS[role] || 'MENU';
  const roleLabel = ROLE_LABELS[role] || 'User';
  const portalTitle = PORTAL_TITLES[role] || 'Portal';

  // Every menu is a list of groups; the other portals have one group, headed by their menu label.
  const menuGroups = isSuperAdmin ? SUPER_ADMIN_MENU : [{ heading: menuLabel, items: menuItems }];

  // Who is shown in the user card at the bottom
  const userName = textOf(user?.name) || (isSuperAdmin ? SUPER_ADMIN_NAME : 'User');
  const userInitial =
    textOf(user?.name).charAt(0) || textOf(user?.role).charAt(0) || (isSuperAdmin ? SUPER_ADMIN_NAME.charAt(0) : 'U');

  // ============================================================
  // LOGOUT
  // Everyone else signs out through the app context, as before. The super admin has its own session
  // (token + login page): both tokens are removed and the login page is opened with a full page load, so
  // nothing saved on screen for this session is left behind for the next person to sign in.
  // ============================================================
  const handleSuperAdminSignOut = () => {
    try {
      localStorage.removeItem('superAdminToken');
      localStorage.removeItem('token');
    } catch (e) {
      // storage is blocked: still leave
    }
    if (user && typeof logout === 'function') {
      try {
        const result = logout();
        if (result && typeof result.catch === 'function') result.catch(() => {});
      } catch (e) {
        // the context has nothing to end for this session
      }
    }
    window.location.assign(SUPER_ADMIN_LOGIN);
  };
  const handleLogout = isSuperAdmin ? handleSuperAdminSignOut : logout;

  // ============================================================
  // NAV LINK ACTIVE RESOLVER
  // Extends active-state detection to legacy URLs for combined routes,
  // so the sidebar highlight stays correct during redirects.
  // ============================================================
  const isPathActive = (isActive, itemPath) => {
    if (isActive) return true;

    // Combined Events/Exams — treat legacy URLs as active
    if (itemPath === '/admin/events-exams') {
      const legacy = ['/admin/events', '/admin/exams'];
      return legacy.some(
        (p) =>
          window.location.pathname === p ||
          window.location.pathname.startsWith(p + '/')
      );
    }

    // Combined Transferred/Alumni — treat legacy URLs as active
    if (itemPath === '/admin/transferred-alumni') {
      const legacy = ['/admin/transferred-learners', '/admin/alumni'];
      return legacy.some(
        (p) =>
          window.location.pathname === p ||
          window.location.pathname.startsWith(p + '/')
      );
    }

    return false;
  };

  // ============================================================
  // MOBILE SIDEBAR
  // ============================================================
  if (isMobile) {
    return (
      <>
        {isOpen && (
          <div
            className="fixed inset-0 bg-black/50 z-40"
            onClick={onClose}
          />
        )}

        <aside
          id="sidebar"
          className={`fixed top-0 left-0 h-full w-72 flex flex-col bg-gradient-to-b from-blue-900 via-blue-800 to-green-800 text-white z-50 transform transition-transform duration-300 ease-in-out shadow-2xl ${
            isOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          {/* Logo */}
          <div className="relative p-4 border-b border-blue-700/50 flex-shrink-0">
            <div className="flex items-center gap-2">
              <div className="bg-gradient-to-r from-green-500 to-blue-500 rounded-lg p-1.5 shadow-lg flex-shrink-0">
                {isSuperAdmin ? <FiShield className="w-4 h-4 text-white" /> : <FiAward className="w-4 h-4 text-white" />}
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-bold tracking-tight text-white truncate">
                  {portalTitle}
                </h2>
                <p className="text-[8px] text-blue-200">CBE Education System</p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="absolute top-3 right-3 p-1.5 hover:bg-white/10 rounded-lg transition-colors"
            >
              <FiX className="w-4 h-4 text-blue-300" />
            </button>
          </div>

          {/* Menu */}
          <nav className="flex-1 min-h-0 py-3 overflow-y-auto">
            <NavGroups
              groups={menuGroups}
              variant="mobile"
              onNavigate={onClose}
              isPathActive={isPathActive}
            />
          </nav>

          {/* User info */}
          <div className="p-3 border-t border-blue-700/50 flex-shrink-0">
            <div className="flex items-center gap-2 px-2 py-1.5 rounded-lg bg-blue-800/40 backdrop-blur-sm border border-blue-700/30">
              <div className="w-6 h-6 rounded-full bg-gradient-to-r from-green-500 to-blue-500 flex items-center justify-center shadow-md flex-shrink-0">
                <span className="text-[10px] font-bold text-white">
                  {userInitial}
                </span>
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-[10px] font-medium truncate text-white">
                  {userName}
                </p>
                <p className="text-[8px] text-blue-300">{roleLabel}</p>
              </div>
              {!isSuperAdmin && (
                <button
                  onClick={handleLogout}
                  className="p-1.5 hover:bg-red-500/20 rounded-lg transition-colors flex-shrink-0"
                  title="Logout"
                >
                  <FiLogOut className="w-3 h-3 text-blue-300 hover:text-red-400" />
                </button>
              )}
            </div>
            {isSuperAdmin && (
              <button
                onClick={handleLogout}
                className="mt-2 w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-red-500/30 border border-red-300/40 text-white text-xs font-medium hover:bg-red-500/30 transition-colors"
              >
                <FiLogOut className="w-3.5 h-3.5" />
                Sign out
              </button>
            )}
          </div>
        </aside>
      </>
    );
  }

  // ============================================================
  // DESKTOP SIDEBAR
  // ============================================================
  return (
    <aside className="w-64 bg-gradient-to-b from-blue-900 via-blue-800 to-green-800 text-white min-h-screen flex flex-col shadow-xl flex-shrink-0">
      {/* Logo */}
      <div className="p-5 border-b border-blue-700/50">
        <div className="flex items-center gap-2 mb-2">
          <div className="bg-gradient-to-r from-green-500 to-blue-500 rounded-lg p-1.5 shadow-lg flex-shrink-0">
            {isSuperAdmin ? <FiShield className="w-5 h-5 text-white" /> : <FiAward className="w-5 h-5 text-white" />}
          </div>
          <div className="min-w-0">
            <h2 className="text-lg font-bold tracking-tight text-white truncate">
              {portalTitle}
            </h2>
            <p className="text-[10px] text-blue-200">CBE Education System</p>
          </div>
        </div>
      </div>

      {/* Menu */}
      <nav className="flex-1 py-4 overflow-y-auto">
        <NavGroups
          groups={menuGroups}
          variant="desktop"
          isPathActive={isPathActive}
        />
      </nav>

      {/* User info */}
      <div className="p-4 border-t border-blue-700/50">
        <div className="flex items-center gap-2 px-2 py-1.5 rounded-lg bg-blue-800/40 backdrop-blur-sm border border-blue-700/30">
          <div className="w-7 h-7 rounded-full bg-gradient-to-r from-green-500 to-blue-500 flex items-center justify-center shadow-md flex-shrink-0">
            <span className="text-xs font-bold text-white">
              {userInitial}
            </span>
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-medium truncate text-white">
              {userName}
            </p>
            <p className="text-[9px] text-blue-300">{roleLabel}</p>
          </div>
          {!isSuperAdmin && (
            <button
              onClick={handleLogout}
              className="p-1.5 hover:bg-red-500/20 rounded-lg transition-colors flex-shrink-0"
              title="Logout"
            >
              <FiLogOut className="w-3.5 h-3.5 text-blue-300 hover:text-red-400" />
            </button>
          )}
        </div>
        {isSuperAdmin && (
          <button
            onClick={handleLogout}
            className="mt-2 w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-red-500/30 border border-red-300/40 text-white text-sm font-medium hover:bg-red-500/30 transition-colors"
          >
            <FiLogOut className="w-4 h-4" />
            Sign out
          </button>
        )}
      </div>
    </aside>
  );
};

export default Sidebar;