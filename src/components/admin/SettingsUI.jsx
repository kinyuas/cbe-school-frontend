// src/components/admin/SettingsUI.jsx
// Small building blocks shared by the School Settings page and its editors.
import React from 'react';
import { FiInfo, FiAlertTriangle, FiAlertCircle, FiCheckCircle } from 'react-icons/fi';

export const TONE = {
  green: 'bg-green-50 text-green-600',
  blue: 'bg-blue-50 text-blue-600',
  teal: 'bg-teal-50 text-teal-600',
  cyan: 'bg-cyan-50 text-cyan-600',
  pink: 'bg-pink-50 text-pink-600',
  orange: 'bg-orange-50 text-orange-600',
  purple: 'bg-purple-50 text-purple-600',
  indigo: 'bg-indigo-50 text-indigo-600',
  gray: 'bg-gray-100 text-gray-500',
};

export const BADGE = {
  gray: 'bg-gray-100 text-gray-700',
  green: 'bg-green-100 text-green-700',
  amber: 'bg-amber-100 text-amber-800',
  red: 'bg-red-100 text-red-700',
  blue: 'bg-blue-100 text-blue-700',
  purple: 'bg-purple-100 text-purple-700',
  cyan: 'bg-cyan-100 text-cyan-800',
};

export const BTN_BASE = 'inline-flex items-center justify-center gap-2 rounded-lg font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50';
export const BTN = {
  primary: `${BTN_BASE} bg-green-600 px-4 py-2 text-sm text-white hover:bg-green-700`,
  secondary: `${BTN_BASE} border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 hover:bg-gray-50`,
  small: `${BTN_BASE} px-3 py-1.5 text-xs`,
};

export const Section = ({ icon: Icon, tone = 'green', title, description, actions, children }) => (
  <section className="rounded-xl border border-gray-100 bg-white shadow-sm">
    <header className="flex flex-col gap-3 border-b border-gray-100 px-4 py-4 sm:flex-row sm:items-start sm:justify-between sm:px-5">
      <div className="flex min-w-0 items-start gap-3">
        {Icon && (
          <span className={`flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg ${TONE[tone]}`}>
            <Icon className="h-5 w-5" />
          </span>
        )}
        <div className="min-w-0">
          <h3 className="font-semibold leading-tight text-gray-900">{title}</h3>
          {description && <p className="mt-1 text-xs text-gray-500">{description}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 sm:justify-end">{actions}</div>}
    </header>
    <div className="p-4 sm:p-5">{children}</div>
  </section>
);

export const Field = ({ label, hint, error, required, children }) => (
  <label className="block">
    <span className="mb-1 block text-sm font-medium text-gray-700">
      {label}{required && <span className="text-red-500"> *</span>}
    </span>
    {children}
    {error
      ? <span className="mt-1 block text-[11px] text-red-600">{error}</span>
      : hint && <span className="mt-1 block text-[11px] text-gray-400">{hint}</span>}
  </label>
);

export const MiniLabel = ({ children }) => (
  <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-gray-500">{children}</span>
);

export const FieldError = ({ children }) =>
  children ? <span className="mt-1 block text-[11px] text-red-600">{children}</span> : null;

export const Badge = ({ tone = 'gray', children }) => (
  <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${BADGE[tone]}`}>
    {children}
  </span>
);

export const CALLOUT = {
  info: ['border-blue-200 bg-blue-50 text-blue-800', FiInfo],
  warn: ['border-amber-200 bg-amber-50 text-amber-800', FiAlertTriangle],
  error: ['border-red-200 bg-red-50 text-red-700', FiAlertCircle],
  success: ['border-green-200 bg-green-50 text-green-800', FiCheckCircle],
};
export const Callout = ({ type = 'info', className = '', children }) => {
  const [cls, Icon] = CALLOUT[type];
  return (
    <div className={`flex gap-2 rounded-lg border px-3 py-2.5 text-xs ${cls} ${className}`}>
      <Icon className="mt-px h-4 w-4 flex-shrink-0" />
      <div className="min-w-0">{children}</div>
    </div>
  );
};

export const EmptyState = ({ icon: Icon, title, text, action }) => (
  <div className="rounded-xl border border-dashed border-gray-200 bg-gray-50 px-4 py-8 text-center">
    {Icon && <Icon className="mx-auto mb-2 h-8 w-8 text-gray-300" />}
    <p className="text-sm font-semibold text-gray-700">{title}</p>
    {text && <p className="mx-auto mt-1 max-w-sm text-xs text-gray-500">{text}</p>}
    {action && <div className="mt-4">{action}</div>}
  </div>
);

export const Switch = ({ checked, onChange, label, description }) => (
  <button
    type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)}
    className="flex w-full items-center justify-between gap-4 py-3 text-left"
  >
    <span className="min-w-0">
      <span className="block text-sm font-medium text-gray-800">{label}</span>
      {description && <span className="mt-0.5 block text-xs text-gray-500">{description}</span>}
    </span>
    <span className={`relative inline-flex h-6 w-11 flex-shrink-0 rounded-full transition-colors ${checked ? 'bg-green-600' : 'bg-gray-300'}`}>
      <span className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-5' : ''}`} />
    </span>
  </button>
);

export const Segmented = ({ value, onChange, options }) => (
  <div className="inline-flex flex-wrap rounded-lg border border-gray-200 bg-gray-50 p-1" role="radiogroup">
    {options.map((o) => (
      <button
        key={o.value} type="button" role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)}
        className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
          value === o.value ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-800'
        }`}
      >
        {o.label}
      </button>
    ))}
  </div>
);
