// src/components/bursar/BursarLayout.jsx
import React from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import Layout from '../common/Layout';

// ============================================================
// BURSAR LAYOUT
// The bursar now has the same frame as every other portal: the common Layout, with the common
// Sidebar (its links are the bursarMenu in common/Sidebar.jsx) and the common Header.
//
// On the dashboard the header shows the bursar's greeting:
//     Good Morning, <bursar's name>
//     <School name> • Managing Fees, SMS, and School Finances
// (it is built in common/Header.jsx, from the signed-in bursar and the school record).
//
// The header needs a title for each page. The dashboard sends "Dashboard", which the header turns
// into the greeting above; every other page shows the title listed here, with the page content below.
// Sign out is the one in the sidebar (common/Sidebar.jsx).
// ============================================================
const SUBTITLE = 'Bursar Portal';

const BURSAR_PAGES = [
  { path: '/bursar/payments', title: 'Record Payments' },
  { path: '/bursar/class-fees', title: 'Class Fee Structures' },
  { path: '/bursar/reports', title: 'Financial Reports' },
  { path: '/bursar/mpesa-settings', title: 'M-PESA Settings' },
];

const titleFor = (pathname) => {
  const page = BURSAR_PAGES.find(
    (p) => pathname === p.path || pathname.startsWith(`${p.path}/`)
  );
  return page ? page.title : 'Dashboard';
};

const BursarLayout = () => {
  const { pathname } = useLocation();

  return (
    <Layout title={titleFor(pathname)} subtitle={SUBTITLE}>
      <Outlet />
    </Layout>
  );
};

export default BursarLayout;