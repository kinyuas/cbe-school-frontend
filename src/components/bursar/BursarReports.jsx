// src/components/bursar/BursarReports.jsx
import React, { useState } from 'react';
import api from '../../services/api';
import toast from 'react-hot-toast';
import {
  FiDownload,
  FiPrinter,
  FiFilter,
  FiCalendar,
  FiDollarSign,
  FiAlertCircle,
  FiRefreshCw,
  FiWifiOff,
  FiCheckCircle,
} from 'react-icons/fi';
import * as XLSX from 'xlsx';
import {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell,
  WidthType, AlignmentType, BorderStyle, ImageRun, VerticalAlign
} from 'docx';
import { saveAs } from 'file-saver';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useDeviceDetection } from '../../hooks/useDeviceDetection';

const fmtMoney = (v) => `KSh ${Number(v || 0).toLocaleString()}`;
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString() : '-');

const A4_PAGE = {
  size: { width: 11906, height: 16838 },
  margin: { top: 720, right: 720, bottom: 720, left: 720 },
};

/* ============================================================
   Cache settings (same React Query approach as the other bursar pages)
   ============================================================ */
const STALE_TIME = 60_000;               // data counts as fresh for 1 minute
const CACHE_TIME = 24 * 60 * 60 * 1000;  // keep the last good copy in memory for 24 hours
const EMPTY_INFO = {};

// Query keys.
// - 'pupils' is shared with BursarPayments (same fetcher, same shape).
// - The raw fee records sit under ['bursar', 'fees-ledger', ...] on purpose:
//   BursarPayments and BursarClassFees already invalidate that prefix after a
//   payment or a fee change, so a report never reuses fee data from before it.
const QK = {
  schoolInfo: ['bursar', 'school-info'],
  pupils: ['bursar', 'pupils'],
  feesForYear: (year) => ['bursar', 'fees-ledger', 'raw', year],
};

// On very slow (2G) connections: load once, then refetch only on Refresh
// or after a change, instead of on every visit / window focus.
const cacheOptions = (slowNet) => ({
  staleTime: slowNet ? Infinity : STALE_TIME,
  gcTime: CACHE_TIME,
  refetchOnWindowFocus: !slowNet,
});

const isOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false;

const fmtSavedAt = (ts) =>
  ts ? new Date(ts).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '';

const oldest = (...stamps) => {
  const s = stamps.filter(Boolean);
  return s.length ? Math.min(...s) : 0;
};

// Printed on a report that was built from saved (not live) records
const savedDataNote = (savedAt) => `Prepared offline from records saved ${fmtSavedAt(savedAt)}`;

const reportErrorMessage = (err, fallback) =>
  err?.code === 'NO_SAVED_DATA'
    ? "You're offline and this year's records haven't been loaded on this device yet. Connect and try again."
    : fallback;

/* ============================================================
   Fetchers — throw on failure, so React Query keeps the last good copy
   ============================================================ */
const fetchSchoolInfo = async () => {
  const res = await api.get('/school/settings');
  if (!res.data?.success) throw new Error(res.data?.message || 'Failed to load school info');
  const d = res.data.data || {};
  return {
    name: d.schoolName || d.name || '',
    email: d.schoolEmail || d.email || '',
    phone: d.phoneNumber || d.phone || '',
    address: d.address || '',
    motto: d.motto || '',
    schoolLogo: d.schoolLogo || d.logo || '',
  };
};

const fetchPupils = async () => {
  const res = await api.get('/pupils');
  if (res.data?.success === false) throw new Error(res.data?.message || 'Failed to load students');
  return res.data?.data || [];
};

const fetchFeesForYear = async (year) => {
  const res = await api.get(`/fees?year=${year}`);
  if (res.data?.success === false) throw new Error(res.data?.message || 'Failed to load fee records');
  return res.data?.data || [];
};

// Generates the exact same Word header used in Admin Reports
const buildWordLogoParagraph = (schoolInfo = {}) => {
  const logoBase64 = schoolInfo?.schoolLogo || schoolInfo?.logo || '';
  const schoolName = (schoolInfo?.name || 'School').toUpperCase();
  const motto = schoolInfo?.motto || '';
  const address = schoolInfo?.address || '';
  const phone = schoolInfo?.phone || '';
  const email = schoolInfo?.email || '';

  let imageType = 'png';
  if (typeof logoBase64 === 'string' && logoBase64.startsWith('data:image/')) {
    const m = logoBase64.match(/^data:image\/([a-zA-Z0-9+]+)/);
    if (m) {
      let t = m[1].toLowerCase();
      if (t === 'jpeg') t = 'jpg';
      if (['png', 'jpg', 'gif', 'bmp', 'svg'].includes(t)) imageType = t;
    }
  }

  const logoChildren = [];
  if (logoBase64 && typeof logoBase64 === 'string' && logoBase64.startsWith('data:image/')) {
    try {
      const base64Data = logoBase64.split(',')[1];
      const bin = atob(base64Data);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);

      logoChildren.push(new Paragraph({
        alignment: AlignmentType.LEFT,
        spacing: { before: 0, after: 0 },
        children: [new ImageRun({
          type: imageType, data: bytes,
          transformation: { width: 80, height: 80 },
        })],
      }));
    } catch (e) {
      console.warn('⚠️ Logo embed failed:', e.message);
    }
  }
  if (logoChildren.length === 0) {
    logoChildren.push(new Paragraph({ children: [new TextRun({ text: '', size: 2 })] }));
  }

  const infoChildren = [];
  infoChildren.push(new Paragraph({
    alignment: AlignmentType.LEFT,
    spacing: { before: 0, after: 40 },
    children: [new TextRun({ text: schoolName, bold: true, size: 28, color: '1a365d' })],
  }));
  if (motto) {
    infoChildren.push(new Paragraph({
      alignment: AlignmentType.LEFT,
      spacing: { before: 0, after: 40 },
      children: [new TextRun({ text: `"${motto}"`, italics: true, size: 18, color: '6b7280' })],
    }));
  }
  if (address) {
    infoChildren.push(new Paragraph({
      alignment: AlignmentType.LEFT,
      spacing: { before: 0, after: 0 },
      children: [new TextRun({ text: address, size: 16, color: '4b5563' })],
    }));
  }
  const contactLine = [phone, email].filter(Boolean).join(' · ');
  if (contactLine) {
    infoChildren.push(new Paragraph({
      alignment: AlignmentType.LEFT,
      spacing: { before: 0, after: 0 },
      children: [new TextRun({ text: contactLine, size: 16, color: '4b5563' })],
    }));
  }

  const noBorder = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
  const noBorders = {
    top: noBorder, bottom: noBorder, left: noBorder, right: noBorder,
    insideHorizontal: noBorder, insideVertical: noBorder,
  };

  const innerTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: noBorders,
    alignment: AlignmentType.CENTER,
    rows: [new TableRow({
      children: [
        new TableCell({
          width: { size: 25, type: WidthType.PERCENTAGE },
          borders: noBorders, verticalAlign: VerticalAlign.CENTER,
          margins: { top: 0, bottom: 0, left: 0, right: 200 },
          children: logoChildren,
        }),
        new TableCell({
          width: { size: 75, type: WidthType.PERCENTAGE },
          borders: noBorders, verticalAlign: VerticalAlign.CENTER,
          margins: { top: 0, bottom: 0, left: 0, right: 0 },
          children: infoChildren,
        }),
      ],
    })],
  });

  const outerTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: noBorders,
    alignment: AlignmentType.CENTER,
    rows: [new TableRow({
      children: [
        new TableCell({
          width: { size: 18, type: WidthType.PERCENTAGE },
          borders: noBorders,
          children: [new Paragraph({ children: [new TextRun({ text: '', size: 2 })] })],
        }),
        new TableCell({
          width: { size: 64, type: WidthType.PERCENTAGE },
          borders: noBorders, verticalAlign: VerticalAlign.CENTER,
          children: [innerTable],
        }),
        new TableCell({
          width: { size: 18, type: WidthType.PERCENTAGE },
          borders: noBorders,
          children: [new Paragraph({ children: [new TextRun({ text: '', size: 2 })] })],
        }),
      ],
    })],
  });

  return [outerTable];
};

// Italic line under the Word report title when it was built from saved records
const buildSavedDataParagraph = (savedAt) => new Paragraph({
  alignment: AlignmentType.CENTER,
  spacing: { after: 200 },
  children: [new TextRun({ text: savedDataNote(savedAt), italics: true, size: 16, color: 'B45309' })],
});

/* ============================================================
   Status line under the filters: are this year's records ready?
   ============================================================ */
const RecordsStatus = ({ year, ready, loading, problem, offline, savedAt, slowNet }) => {
  let icon = null;
  let text = '';
  let cls = 'text-gray-500';

  if (loading) {
    icon = <FiRefreshCw className="animate-spin" />;
    text = `Loading ${year} records…`;
  } else if (ready && !problem) {
    icon = <FiCheckCircle />;
    text = `${year} records ready · updated ${fmtSavedAt(savedAt)}`;
    cls = 'text-green-700';
  } else if (ready) {
    icon = <FiWifiOff />;
    text = `${offline ? "You're offline" : "Couldn't reach the server"} — reports will use records saved ${fmtSavedAt(savedAt)}`;
    cls = 'text-amber-700';
  } else if (problem) {
    icon = <FiAlertCircle />;
    text = `${year} records not loaded — ${offline ? "you're offline" : "couldn't reach the server"}. Reports for ${year} need a connection.`;
    cls = 'text-red-600';
  } else if (slowNet) {
    icon = <FiWifiOff />;
    text = 'Slow connection — records load when you generate a report.';
  } else {
    return null;
  }

  return <p className={`w-full text-xs flex items-center gap-1.5 ${cls}`}>{icon} {text}</p>;
};

const BursarReports = () => {
  const currentYear = new Date().getFullYear();
  const YEARS = [currentYear - 2, currentYear - 1, currentYear, currentYear + 1];
  const TERMS = ['Term 1', 'Term 2', 'Term 3'];
  const queryClient = useQueryClient();

  // Which report is being built, e.g. 'collection-excel' (null = idle)
  const [generating, setGenerating] = useState(null);
  const loading = generating !== null;
  const [selectedYear, setSelectedYear] = useState(currentYear);
  const [selectedTerm, setSelectedTerm] = useState('Term 1');

  /* ---------- Slow-network gate ---------- */
  const { isLowEnd, networkType } = useDeviceDetection();
  const slowNet = isLowEnd && ['slow-2g', '2g'].includes(networkType);

  /* ---------- Cached data ---------- */
  // School info for the report headers (replaces the old useEffect)
  const schoolInfoQuery = useQuery({
    queryKey: QK.schoolInfo,
    queryFn: fetchSchoolInfo,
    ...cacheOptions(slowNet),
    placeholderData: (prev) => prev,
  });

  // The selected year's records load in the background, so reports build
  // instantly and still work offline later. On 2G they load only when a
  // report is generated, to save data.
  // No placeholderData on the fee records: the key holds the year.
  const feesQuery = useQuery({
    queryKey: QK.feesForYear(selectedYear),
    queryFn: () => fetchFeesForYear(selectedYear),
    ...cacheOptions(slowNet),
    enabled: !slowNet,
  });

  const pupilsQuery = useQuery({
    queryKey: QK.pupils,
    queryFn: fetchPupils,
    ...cacheOptions(slowNet),
    enabled: !slowNet,
    placeholderData: (prev) => prev,
  });

  const recordsReady = feesQuery.data !== undefined && pupilsQuery.data !== undefined;
  const recordsLoading = !recordsReady && (feesQuery.isFetching || pupilsQuery.isFetching);
  const recordsProblem = feesQuery.isError || pupilsQuery.isError || feesQuery.isPaused || pupilsQuery.isPaused;
  const recordsOffline = feesQuery.isPaused || pupilsQuery.isPaused || isOffline();
  const recordsSavedAt = oldest(feesQuery.dataUpdatedAt, pupilsQuery.dataUpdatedAt);
  const isFetching = schoolInfoQuery.isFetching || feesQuery.isFetching || pupilsQuery.isFetching;

  // ============================================================
  // DATA FOR A REPORT
  // Online: a fresh copy (re-used if under a minute old).
  // Offline or server unreachable: the last saved copy, with its time.
  // ============================================================
  const loadForReport = async (queryKey, queryFn) => {
    const savedCopy = () => {
      const state = queryClient.getQueryState(queryKey);
      return state?.data !== undefined ? { data: state.data, savedAt: state.dataUpdatedAt } : null;
    };

    if (!isOffline()) {
      try {
        const data = await queryClient.fetchQuery({
          queryKey, queryFn,
          staleTime: STALE_TIME,
          gcTime: CACHE_TIME,
          networkMode: 'always', // fail fast instead of waiting for the connection
        });
        return { data, savedAt: null };
      } catch (err) {
        const saved = savedCopy();
        if (saved) return saved;
        throw err;
      }
    }

    const saved = savedCopy();
    if (saved) return saved;
    const err = new Error('No saved records on this device');
    err.code = 'NO_SAVED_DATA';
    throw err;
  };

  // The header is optional: use the cached copy, else try once, else a blank header.
  const getSchoolInfo = async () => {
    if (schoolInfoQuery.data) return schoolInfoQuery.data;
    try {
      return (await loadForReport(QK.schoolInfo, fetchSchoolInfo)).data || EMPTY_INFO;
    } catch {
      return EMPTY_INFO;
    }
  };

  // ============================================================
  // FETCH & GENERATE COLLECTION REPORT
  // ============================================================
  const generateCollectionReport = async (format = 'excel') => {
    setGenerating(`collection-${format}`);
    try {
      // Fee docs for the year (cached / fresh) + school header
      const [{ data: fees, savedAt }, schoolInfo] = await Promise.all([
        loadForReport(QK.feesForYear(selectedYear), () => fetchFeesForYear(selectedYear)),
        getSchoolInfo(),
      ]);

      const rows = [];
      fees.forEach(fee => {
        const student = fee.studentId;
        // Number(): a payment's year may be stored as text
        const termPayments = (fee.payments || []).filter(p => Number(p.year) === Number(selectedYear) && p.term === selectedTerm);
        termPayments.forEach(p => {
          rows.push({
            student: student?.name || 'Unknown',
            admNo: student?.admNo || '-',
            class: student?.class || fee.class || '-',
            amount: Number(p.amount) || 0,
            method: p.paymentMethod || 'Cash',
            receipt: p.receiptNumber || '-',
            date: p.date,
          });
        });
      });

      if (rows.length === 0) {
        toast.error('No payments found for this criteria');
        return;
      }

      const fromSaved = savedAt ? ' (from saved data)' : '';

      if (format === 'excel') {
        const headers = ['Date', 'Student', 'Adm No', 'Class', 'Amount', 'Method', 'Receipt #'];
        const data = rows.map(r => [
          fmtDate(r.date), r.student, r.admNo, r.class, r.amount, r.method, r.receipt
        ]);
        const total = rows.reduce((sum, r) => sum + r.amount, 0);

        const wsData = [
          [schoolInfo.name || 'School'],
          [`Termly Collection Report — ${selectedTerm} ${selectedYear}`],
          savedAt ? [savedDataNote(savedAt)] : [],
          headers,
          ...data,
          [],
          ['TOTAL COLLECTED', '', '', '', total]
        ];
        const ws = XLSX.utils.aoa_to_sheet(wsData);
        ws['!cols'] = headers.map((_, i) => ({ wch: i === 1 ? 25 : 15 }));
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Collection');
        XLSX.writeFile(wb, `Collection_${selectedTerm}_${selectedYear}.xlsx`);
        toast.success(`Collection Excel downloaded${fromSaved}`);
      } else {
        // WORD
        const thinBorder = { style: BorderStyle.SINGLE, size: 4, color: '999999' };
        const cellBorders = { top: thinBorder, bottom: thinBorder, left: thinBorder, right: thinBorder };
        const children = [];

        children.push(...buildWordLogoParagraph(schoolInfo));

        children.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 300, after: 100 },
            children: [new TextRun({ text: `TERMLY COLLECTION REPORT`, bold: true, size: 24 })],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 200 },
            children: [new TextRun({ text: `${selectedTerm} | ${selectedYear}`, size: 20 })],
          }),
        );
        if (savedAt) children.push(buildSavedDataParagraph(savedAt));

        const headers = ['Date', 'Student', 'Adm No', 'Class', 'Method', 'Amount'];
        const headerRow = new TableRow({
          children: headers.map(h => new TableCell({
            borders: cellBorders, shading: { fill: 'F0F0F0' },
            children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: h, bold: true, size: 18 })] })]
          }))
        });

        const bodyRows = rows.map(r => new TableRow({
          children: [
            fmtDate(r.date), r.student, r.admNo, r.class, r.method, fmtMoney(r.amount)
          ].map((v, i) => new TableCell({
            borders: cellBorders,
            children: [new Paragraph({ alignment: i === 5 ? AlignmentType.RIGHT : AlignmentType.LEFT, children: [new TextRun({ text: String(v), size: 18 })] })]
          }))
        }));

        const totalAmount = rows.reduce((sum, r) => sum + r.amount, 0);
        const totalRow = new TableRow({
          children: [
            new TableCell({ borders: cellBorders, shading: { fill: 'F5F5F5' }, columnSpan: 5, children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: 'TOTAL COLLECTED:', bold: true, size: 18 })] })] }),
            new TableCell({ borders: cellBorders, shading: { fill: 'F5F5F5' }, children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: fmtMoney(totalAmount), bold: true, size: 18 })] })] }),
          ]
        });

        children.push(new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [headerRow, ...bodyRows, totalRow]
        }));

        const doc = new Document({
          sections: [{ properties: { page: { size: A4_PAGE.size, margin: A4_PAGE.margin } }, children }],
        });
        const blob = await Packer.toBlob(doc);
        saveAs(blob, `Collection_${selectedTerm}_${selectedYear}.docx`);
        toast.success(`Collection Word downloaded${fromSaved}`);
      }
    } catch (err) {
      console.error(err);
      toast.error(reportErrorMessage(err, 'Failed to generate collection report'));
    } finally {
      setGenerating(null);
    }
  };

  // ============================================================
  // FETCH & GENERATE OUTSTANDING REPORT
  // ============================================================
  const generateOutstandingReport = async (format = 'excel') => {
    setGenerating(`outstanding-${format}`);
    try {
      const [feesResult, pupilsResult, schoolInfo] = await Promise.all([
        loadForReport(QK.feesForYear(selectedYear), () => fetchFeesForYear(selectedYear)),
        loadForReport(QK.pupils, fetchPupils),
        getSchoolInfo(),
      ]);

      const fees = feesResult.data || [];
      const pupils = pupilsResult.data || [];
      const savedAt = oldest(feesResult.savedAt, pupilsResult.savedAt);

      const rows = [];
      pupils.forEach(pupil => {
        const feeDoc = fees.find(f => (f.studentId?._id || f.studentId) === pupil._id);
        if (!feeDoc) return; // Skip students without fee records

        const t1 = feeDoc.feeStructure?.term1 || 0;
        const t2 = feeDoc.feeStructure?.term2 || 0;
        const t3 = feeDoc.feeStructure?.term3 || 0;
        const expected = t1 + t2 + t3;

        const paid = (feeDoc.payments || [])
          .filter(p => Number(p.year) === Number(selectedYear))
          .reduce((s, p) => s + (Number(p.amount) || 0), 0);

        const balance = expected - paid;

        if (balance > 0) {
          rows.push({
            name: pupil.name,
            admNo: pupil.admNo,
            class: pupil.class,
            expected,
            paid,
            balance
          });
        }
      });

      if (rows.length === 0) {
        toast.error('No outstanding balances found');
        return;
      }

      // Sort by highest balance
      rows.sort((a, b) => b.balance - a.balance);

      const fromSaved = savedAt ? ' (from saved data)' : '';

      if (format === 'excel') {
        const headers = ['Student', 'Adm No', 'Class', 'Expected', 'Paid', 'Balance Due'];
        const data = rows.map(r => [r.name, r.admNo, r.class, r.expected, r.paid, r.balance]);
        const total = rows.reduce((sum, r) => sum + r.balance, 0);

        const wsData = [
          [schoolInfo.name || 'School'],
          [`Outstanding Balances — ${selectedYear}`],
          savedAt ? [savedDataNote(savedAt)] : [],
          headers,
          ...data,
          [],
          ['TOTAL OUTSTANDING', '', '', '', '', total]
        ];
        const ws = XLSX.utils.aoa_to_sheet(wsData);
        ws['!cols'] = [{ wch: 25 }, { wch: 12 }, { wch: 12 }, { wch: 15 }, { wch: 15 }, { wch: 15 }];
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Outstanding');
        XLSX.writeFile(wb, `Outstanding_${selectedYear}.xlsx`);
        toast.success(`Outstanding Excel downloaded${fromSaved}`);
      } else {
        // WORD
        const thinBorder = { style: BorderStyle.SINGLE, size: 4, color: '999999' };
        const cellBorders = { top: thinBorder, bottom: thinBorder, left: thinBorder, right: thinBorder };
        const children = [];

        children.push(...buildWordLogoParagraph(schoolInfo));

        children.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 300, after: 100 },
            children: [new TextRun({ text: `OUTSTANDING BALANCES REPORT`, bold: true, size: 24 })],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 200 },
            children: [new TextRun({ text: `Year ${selectedYear}`, size: 20 })],
          }),
        );
        if (savedAt) children.push(buildSavedDataParagraph(savedAt));

        const headers = ['Student', 'Adm No', 'Class', 'Expected', 'Paid', 'Balance Due'];
        const headerRow = new TableRow({
          children: headers.map(h => new TableCell({
            borders: cellBorders, shading: { fill: 'F0F0F0' },
            children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: h, bold: true, size: 18 })] })]
          }))
        });

        const bodyRows = rows.map(r => new TableRow({
          children: [
            r.name, r.admNo, r.class, fmtMoney(r.expected), fmtMoney(r.paid), fmtMoney(r.balance)
          ].map((v, i) => new TableCell({
            borders: cellBorders,
            children: [new Paragraph({ alignment: i > 2 ? AlignmentType.RIGHT : AlignmentType.LEFT, children: [new TextRun({ text: String(v), size: 18, bold: i === 5 })] })]
          }))
        }));

        const totalAmount = rows.reduce((sum, r) => sum + r.balance, 0);
        const totalRow = new TableRow({
          children: [
            new TableCell({ borders: cellBorders, shading: { fill: 'F5F5F5' }, columnSpan: 5, children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: 'TOTAL OUTSTANDING:', bold: true, size: 18 })] })] }),
            new TableCell({ borders: cellBorders, shading: { fill: 'F5F5F5' }, children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: fmtMoney(totalAmount), bold: true, size: 18 })] })] }),
          ]
        });

        children.push(new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [headerRow, ...bodyRows, totalRow]
        }));

        const doc = new Document({
          sections: [{ properties: { page: { size: A4_PAGE.size, margin: A4_PAGE.margin } }, children }],
        });
        const blob = await Packer.toBlob(doc);
        saveAs(blob, `Outstanding_${selectedYear}.docx`);
        toast.success(`Outstanding Word downloaded${fromSaved}`);
      }
    } catch (err) {
      console.error(err);
      toast.error(reportErrorMessage(err, 'Failed to generate outstanding report'));
    } finally {
      setGenerating(null);
    }
  };

  // ============================================================
  // REFRESH
  // ============================================================
  const handleRefresh = async () => {
    if (isOffline()) return toast.error("You're offline — reports will use saved data");
    const results = await Promise.all([
      schoolInfoQuery.refetch(),
      feesQuery.refetch(),
      pupilsQuery.refetch(),
    ]);
    if (results.some(r => r.isError)) toast.error('Could not refresh — reports will use last saved data');
    else toast.success('Refreshed');
  };

  const spinnerOr = (key, icon) => (generating === key ? <FiRefreshCw className="animate-spin" /> : icon);

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Financial Reports</h1>
          <p className="text-sm text-gray-500 mt-1">Generate and print official financial documents.</p>
        </div>
        <button
          onClick={handleRefresh}
          disabled={isFetching}
          className="bg-white border border-gray-300 text-gray-700 px-3 py-2 rounded-lg text-sm font-semibold hover:bg-gray-50 transition-colors flex items-center gap-1.5 disabled:opacity-50"
        >
          <FiRefreshCw className={`w-4 h-4 ${isFetching ? 'animate-spin' : ''}`} />
          {isFetching ? 'Refreshing...' : 'Refresh'}
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white p-4 rounded-xl shadow-sm border border-gray-200 flex flex-wrap gap-4 items-end">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1 flex items-center gap-1"><FiCalendar /> Year</label>
          <select
            value={selectedYear}
            onChange={e => setSelectedYear(parseInt(e.target.value))}
            className="px-3 py-2 border border-gray-300 rounded-lg outline-none focus:ring-2 focus:ring-blue-500"
          >
            {YEARS.map(y => <option key={y} value={y}>{y}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1 flex items-center gap-1"><FiFilter /> Term</label>
          <select
            value={selectedTerm}
            onChange={e => setSelectedTerm(e.target.value)}
            className="px-3 py-2 border border-gray-300 rounded-lg outline-none focus:ring-2 focus:ring-blue-500"
          >
            {TERMS.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>

        <RecordsStatus
          year={selectedYear}
          ready={recordsReady}
          loading={recordsLoading}
          problem={recordsProblem}
          offline={recordsOffline}
          savedAt={recordsSavedAt}
          slowNet={slowNet}
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Collection Report Card */}
        <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-200 flex flex-col justify-between">
          <div>
            <h3 className="font-bold text-lg mb-2 flex items-center gap-2"><FiDollarSign className="text-green-600"/> Termly Collection Report</h3>
            <p className="text-sm text-gray-500 mb-6">Download a detailed report of all payments received in {selectedTerm} {selectedYear}.</p>
          </div>
          <div className="flex gap-3">
            <button
              onClick={() => generateCollectionReport('excel')}
              disabled={loading}
              className="flex-1 bg-green-50 text-green-700 px-4 py-2 rounded-lg flex items-center justify-center gap-2 hover:bg-green-100 text-sm font-medium transition-colors disabled:opacity-50"
            >
              {spinnerOr('collection-excel', <FiDownload />)} Excel
            </button>
            <button
              onClick={() => generateCollectionReport('word')}
              disabled={loading}
              className="flex-1 bg-gray-50 text-gray-700 px-4 py-2 rounded-lg flex items-center justify-center gap-2 hover:bg-gray-100 text-sm font-medium transition-colors disabled:opacity-50"
            >
              {spinnerOr('collection-word', <FiPrinter />)} Print Word
            </button>
          </div>
        </div>

        {/* Outstanding Report Card */}
        <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-200 flex flex-col justify-between">
          <div>
            <h3 className="font-bold text-lg mb-2 flex items-center gap-2"><FiAlertCircle className="text-red-600"/> Outstanding Balances</h3>
            <p className="text-sm text-gray-500 mb-6">Generate a list of students with outstanding fee balances for {selectedYear}.</p>
          </div>
          <div className="flex gap-3">
            <button
              onClick={() => generateOutstandingReport('excel')}
              disabled={loading}
              className="flex-1 bg-red-50 text-red-700 px-4 py-2 rounded-lg flex items-center justify-center gap-2 hover:bg-red-100 text-sm font-medium transition-colors disabled:opacity-50"
            >
              {spinnerOr('outstanding-excel', <FiDownload />)} Excel
            </button>
            <button
              onClick={() => generateOutstandingReport('word')}
              disabled={loading}
              className="flex-1 bg-gray-50 text-gray-700 px-4 py-2 rounded-lg flex items-center justify-center gap-2 hover:bg-gray-100 text-sm font-medium transition-colors disabled:opacity-50"
            >
              {spinnerOr('outstanding-word', <FiPrinter />)} Print Word
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default BursarReports;