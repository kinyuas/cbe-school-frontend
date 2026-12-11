// Results.js - Updated to use API
import React, { useState } from 'react';
import Layout from '../common/Layout';
import api from '../../services/api';
import toast from 'react-hot-toast';
import { FiSearch, FiEye, FiAward, FiRefreshCw, FiWifiOff, FiAlertCircle } from 'react-icons/fi';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../context/AuthContext';
import { useDeviceDetection as useNetworkInfo } from '../../hooks/useDeviceDetection';

/* ============================================================
   Cache settings (same React Query approach as the other pages)
   ============================================================ */
const STALE_TIME = 60_000;               // data counts as fresh for 1 minute
const CACHE_TIME = 24 * 60 * 60 * 1000;  // keep the last good copy in memory for 24 hours
const EMPTY_LIST = [];

// Same cache entries as the Students, Reports and Modify Results pages,
// so whichever page opens first fills them for the others.
const adminKey = (scope, ...parts) => ['admin', scope, ...parts];
const useCacheScope = () => {
  const { user } = useAuth();
  return String(user?._id || user?.id || user?.email || 'guest');
};

// On very slow (2G) connections: load once, then refetch only on Refresh.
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

// Same requests as before; they throw on failure so the last good copy is kept.
const fetchPupils = async () => {
  const res = await api.get('/pupils');
  if (!res.data?.success) throw new Error(res.data?.message || 'Failed to load students');
  return res.data.data || [];
};

const fetchResults = async () => {
  const res = await api.get('/results');
  if (!res.data?.success) throw new Error(res.data?.message || 'Failed to load results');
  return res.data.data || [];
};

const SavedDataNotice = ({ offline, savedAt }) => (
  <div className="bg-amber-50 border border-amber-200 text-amber-800 rounded-lg px-4 py-2 text-sm flex items-center gap-2 mb-4">
    <FiWifiOff className="w-4 h-4 flex-shrink-0" />
    <span>
      {`${offline ? "You're offline." : "Couldn't reach the server."} Showing saved data${savedAt ? ` from ${fmtSavedAt(savedAt)}` : ''}. The latest changes may not be included.`}
    </span>
  </div>
);

const LoadProblem = ({ offline, onRetry }) => (
  <div className="text-center py-16 bg-white rounded-xl shadow-md">
    {offline
      ? <FiWifiOff className="w-14 h-14 mx-auto text-amber-500 mb-3" />
      : <FiAlertCircle className="w-14 h-14 mx-auto text-red-500 mb-3" />}
    <h3 className="font-bold text-gray-800 mb-1">{offline ? "You're offline" : 'Could not load learning outcomes'}</h3>
    <p className="text-sm text-gray-500 mb-4">
      {offline
        ? 'There is no saved copy of the learners and results yet. Connect to the internet, then try again.'
        : 'Check your internet connection, then try again.'}
    </p>
    <button onClick={onRetry} className="bg-green-600 hover:bg-green-700 text-white px-4 py-2 rounded-lg text-sm font-semibold">
      Try again
    </button>
  </div>
);

// ... (keep your existing competence levels and learning areas) ...

const Results = () => {
  const scope = useCacheScope();
  const { isLowEnd, networkType } = useNetworkInfo();
  const slowNet = isLowEnd && ['slow-2g', '2g'].includes(networkType);

  // Learners and results (cached — replaces loadData)
  const pupilsQuery = useQuery({
    queryKey: adminKey(scope, 'pupils'),
    queryFn: fetchPupils,
    ...cacheOptions(slowNet),
    placeholderData: (prev) => prev,
  });
  const resultsQuery = useQuery({
    queryKey: adminKey(scope, 'results'),
    queryFn: fetchResults,
    ...cacheOptions(slowNet),
    placeholderData: (prev) => prev,
  });
  const pupils = pupilsQuery.data ?? EMPTY_LIST;
  const results = resultsQuery.data ?? EMPTY_LIST;

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedPupil, setSelectedPupil] = useState(null);

  const queries = [pupilsQuery, resultsQuery];
  const loading = queries.some((q) => q.isLoading);
  const refreshing = queries.some((q) => q.isFetching);
  const offline = queries.some((q) => q.isPaused) || isOffline();
  const dataUnavailable = !loading && queries.some((q) => q.data === undefined && (q.isError || q.isPaused));
  const showSavedNotice = !dataUnavailable && queries.some((q) => q.data !== undefined && (q.isError || q.isPaused));
  const savedAt = oldest(...queries.map((q) => q.dataUpdatedAt));

  const handleRefresh = async () => {
    if (isOffline()) {
      toast.error("You're offline — showing saved data");
      return;
    }
    const outcomes = await Promise.all(queries.map((q) => q.refetch()));
    if (outcomes.some((r) => r.isError)) toast.error('Failed to load data');
  };

  const handleRetry = () => {
    queries.forEach((q) => q.refetch());
  };

  const getCompetenceLevel = (marks) => {
    for (const level of competenceLevels) {
      if (marks >= level.score) {
        return level;
      }
    }
    return competenceLevels[competenceLevels.length - 1];
  };

  const filteredPupils = pupils.filter(pupil =>
    pupil.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    pupil.admNo?.includes(searchTerm) ||
    (pupil.upi && pupil.upi.includes(searchTerm))
  );

  const getPupilResults = (pupilId) => {
    return results.filter(r => {
      const rPupilId = r.pupilId?._id || r.pupilId || r.pupil_id;
      return rPupilId === pupilId;
    });
  };

  if (loading) {
    return (
      <Layout title="CBE Learning Outcomes" subtitle="Competency Based Assessment Results">
        <div className="flex justify-center items-center h-64">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-green-600"></div>
        </div>
      </Layout>
    );
  }

  if (dataUnavailable) {
    return (
      <Layout title="CBE Learning Outcomes" subtitle="Competency Based Assessment Results">
        <LoadProblem offline={offline} onRetry={handleRetry} />
      </Layout>
    );
  }

  return (
    <Layout title="CBE Learning Outcomes" subtitle="Competency Based Assessment Results">
      {/* Competence Level Guide */}
      <div className="bg-gradient-to-r from-blue-50 to-green-50 rounded-xl p-4 mb-6">
        <h3 className="text-md font-bold text-gray-800 mb-2 flex items-center gap-2">
          <FiAward className="text-blue-600" /> Competency Level Guide (CBE)
        </h3>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
          {competenceLevels.map((level) => (
            <div key={level.level} className="text-center">
              <div className={`w-3 h-3 rounded-full bg-${level.color}-500 mx-auto mb-1`}></div>
              <p className="text-xs font-semibold">{level.level}</p>
              <p className="text-xs text-gray-500">{level.score}+%</p>
            </div>
          ))}
        </div>
      </div>

      {/* Refresh + saved-data notice */}
      <div className="flex justify-end mb-3">
        <button
          onClick={handleRefresh}
          disabled={refreshing}
          className="flex items-center gap-1 text-sm text-blue-600 hover:text-blue-800 disabled:opacity-50"
        >
          <FiRefreshCw className={refreshing ? 'animate-spin' : ''} /> {refreshing ? 'Refreshing...' : 'Refresh'}
        </button>
      </div>
      {showSavedNotice && <SavedDataNotice offline={offline} savedAt={savedAt} />}

      {/* Search Bar */}
      <div className="bg-white rounded-xl shadow-md p-4 mb-6">
        <div className="relative">
          <FiSearch className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            placeholder="Search by learner name, admission number, or UPI..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
      </div>

      {/* Results List */}
      <div className="grid gap-4">
        {filteredPupils.map(pupil => {
          const pupilResults = getPupilResults(pupil._id);
          const averageScore = pupilResults.length > 0 
            ? pupilResults.reduce((sum, r) => sum + (r.marks || r.score || 0), 0) / pupilResults.length
            : 0;
          const competence = getCompetenceLevel(averageScore);
          
          return (
            <div key={pupil._id} className="bg-white rounded-xl shadow-md p-6 hover:shadow-lg transition-shadow">
              <div className="flex justify-between items-start">
                <div>
                  <h3 className="text-lg font-bold text-gray-800">{pupil.name}</h3>
                  <p className="text-sm text-gray-500">
                    Adm: {pupil.admNo} | UPI: {pupil.upi || 'N/A'} | Grade: {pupil.grade || pupil.class}
                  </p>
                  <div className="flex items-center gap-2 mt-2">
                    <span className="text-sm font-medium">Competency Level:</span>
                    <span className={`px-2 py-1 text-xs rounded-full bg-${competence.color}-100 text-${competence.color}-800`}>
                      {competence.level}
                    </span>
                    <span className="text-sm text-gray-500">({averageScore.toFixed(1)}%)</span>
                  </div>
                </div>
                <button
                  onClick={() => setSelectedPupil(selectedPupil === pupil._id ? null : pupil._id)}
                  className="text-blue-600 hover:text-blue-800"
                >
                  <FiEye />
                </button>
              </div>
              
              {selectedPupil === pupil._id && (
                <div className="mt-4 pt-4 border-t">
                  <h4 className="font-semibold mb-3">Learning Areas Assessment</h4>
                  {pupilResults.length > 0 ? (
                    <div className="space-y-3">
                      {pupilResults.map(result => {
                        const resultCompetence = getCompetenceLevel(result.marks || result.score || 0);
                        return (
                          <div key={result._id || result.id} className="p-3 bg-gray-50 rounded-lg">
                            <div className="flex justify-between items-center mb-2">
                              <span className="font-medium">{result.subject || result.examName || 'Assessment'}</span>
                              <div className="flex items-center gap-2">
                                <span className="text-sm">{result.marks || result.score || 0}%</span>
                                <span className={`px-2 py-0.5 text-xs rounded-full bg-${resultCompetence.color}-100 text-${resultCompetence.color}-800`}>
                                  {resultCompetence.level}
                                </span>
                              </div>
                            </div>
                            <div className="w-full bg-gray-200 rounded-full h-2">
                              <div 
                                className={`bg-${resultCompetence.color}-500 rounded-full h-2 transition-all`}
                                style={{ width: `${result.marks || result.score || 0}%` }}
                              ></div>
                            </div>
                            <p className="text-xs text-gray-500 mt-1">{result.examName || 'Assessment'} - {result.term || ''}</p>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-gray-500 text-center py-4">No learning outcomes recorded yet</p>
                  )}
                </div>
              )}
            </div>
          );
        })}
        
        {filteredPupils.length === 0 && (
          <div className="bg-white rounded-xl shadow-md p-12 text-center">
            <p className="text-gray-500">No learners found matching your search</p>
          </div>
        )}
      </div>
    </Layout>
  );
};

export default Results;