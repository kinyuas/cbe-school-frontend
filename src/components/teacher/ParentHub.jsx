// src/components/teacher/ParentHub.jsx
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import Layout from '../common/Layout';
import api from '../../services/api';
import toast from 'react-hot-toast';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useDeviceDetection, useResponsiveClasses } from '../../hooks/useDeviceDetection';
import {
  FiCheckCircle, FiMessageSquare, FiSend, FiUser,
  FiRefreshCw, FiSearch, FiAlertCircle, FiArrowLeft,
  FiEdit2, FiTrash2, FiX, FiCheck
} from 'react-icons/fi';

/* ============================================================
   Fetchers (safe to cache)
   ============================================================ */
const fetchPendingSkills = async () => {
  const r = await api.get('/teacher-hub/pending-skills');
  return r.data?.data || [];
};

const fetchMyStudents = async () => {
  const r = await api.get('/teacher-hub/my-students');
  return r.data?.data || [];
};

export default function ParentHub() {
  const deviceInfo = useDeviceDetection();
  const responsive = useResponsiveClasses(deviceInfo);
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  // Deep-link support: /teacher/parent-hub?tab=messages
  const urlTab = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState(urlTab === 'messages' ? 'messages' : 'approvals');

  // Mobile: show list vs chat
  const [mobileView, setMobileView] = useState('list'); // 'list' | 'chat'

  const [selectedParent, setSelectedParent] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [replyText, setReplyText] = useState('');

  // Live chat state
  const [messages, setMessages] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);

  // Inline edit state
  const [editingId, setEditingId] = useState(null);
  const [editText, setEditText] = useState('');

  // Context menu
  const [menuFor, setMenuFor] = useState(null); // message id
  const longPressTimerRef = useRef(null);

  const chatEndRef = useRef(null);

  // Keep URL in sync when tab changes.
  // NOTE: deps are intentionally [activeTab] only — adding searchParams here
  // would re-trigger this effect on every URL update and loop.
  useEffect(() => {
    const next = new URLSearchParams(searchParams);
    if (activeTab === 'messages') next.set('tab', 'messages');
    else next.delete('tab');
    setSearchParams(next, { replace: true });
  }, [activeTab]);

  /* ============================================================
     CACHED QUERIES
     ============================================================ */
  const { data: pendingSkills = [], isLoading: pendingSkillsLoading, refetch: refetchPendingSkills } = useQuery({
    queryKey: ['teacher', 'pending-skills'],
    queryFn: fetchPendingSkills,
    staleTime: 30_000,
    enabled: activeTab === 'approvals',
    placeholderData: (prev) => prev,
  });

  const { data: parents = [], isLoading: parentsLoading, refetch: refetchParents } = useQuery({
    queryKey: ['teacher', 'my-students'],
    queryFn: fetchMyStudents,
    staleTime: 60_000,
    enabled: activeTab === 'messages',
    placeholderData: (prev) => prev,
  });

  /* ============================================================
     LIVE CHAT POLLING (unchanged pattern)
     ============================================================ */
  const fetchMessagesAndParents = useCallback(async () => {
    try {
      const [msgRes, parentRes] = await Promise.all([
        api.get('/teacher-hub/messages').catch(() => ({ data: { data: [] } })),
        api.get('/teacher-hub/my-students').catch(() => ({ data: { data: [] } })),
      ]);
      setMessages(msgRes.data.data || []);
      queryClient.setQueryData(['teacher', 'my-students'], parentRes.data.data || []);
    } catch (e) {
      console.error('Failed to load chat', e);
    }
  }, [queryClient]);

  const fetchUnread = useCallback(async () => {
    try {
      const r = await api.get('/teacher-hub/messages/unread-count');
      setUnreadCount(r.data?.count || 0);
    } catch { /* silent */ }
  }, []);

  useEffect(() => {
    fetchUnread();
    const t = setInterval(fetchUnread, 10000);
    return () => clearInterval(t);
  }, [fetchUnread]);

  useEffect(() => {
    if (activeTab !== 'messages') return;
    fetchMessagesAndParents();
    const interval = setInterval(fetchMessagesAndParents, 5000);
    return () => clearInterval(interval);
  }, [activeTab, fetchMessagesAndParents]);

  /* ============================================================
     MUTATIONS
     ============================================================ */
  const approveSkillMutation = useMutation({
    mutationFn: (id) => api.put(`/teacher-hub/approve-skill/${id}`),
    onSuccess: (_, id) => {
      toast.success('Skill approved!');
      queryClient.setQueryData(['teacher', 'pending-skills'], (old = []) => old.filter(s => s._id !== id));
      queryClient.invalidateQueries({ queryKey: ['teacher', 'pending-skills'] });
    },
    onError: (e) => toast.error(e.response?.data?.message || 'Failed to approve'),
  });

  const sendMessageMutation = useMutation({
    mutationFn: ({ pupilId, body }) => api.post('/teacher-hub/messages', { pupilId, body }),
    onSuccess: () => {
      setReplyText('');
      fetchMessagesAndParents();
    },
    onError: () => toast.error('Failed to send message'),
  });

  const editMessageMutation = useMutation({
    mutationFn: ({ id, body }) => api.patch(`/teacher-hub/messages/${id}`, { body }),
    onSuccess: (res) => {
      const updated = res.data?.data;
      setMessages(prev => prev.map(m => m._id === updated?._id ? { ...m, ...updated } : m));
      setEditingId(null);
      setEditText('');
      toast.success('Message edited');
    },
    onError: (e) => toast.error(e.response?.data?.message || 'Failed to edit'),
  });

  const deleteMessageMutation = useMutation({
    mutationFn: (id) => api.delete(`/teacher-hub/messages/${id}`),
    onSuccess: (_, id) => {
      setMessages(prev => prev.filter(m => m._id !== id));
      setMenuFor(null);
      toast.success('Message deleted');
    },
    onError: (e) => toast.error(e.response?.data?.message || 'Failed to delete'),
  });

  /* ============================================================
     HANDLERS
     ============================================================ */
  const handleRefresh = async () => {
    setRefreshing(true);
    await Promise.all([fetchMessagesAndParents(), fetchUnread(), refetchPendingSkills(), refetchParents()]);
    toast.success('Refreshed');
    setRefreshing(false);
  };

  const handleApprove = (id) => approveSkillMutation.mutate(id);

  const handleSendMessage = (e) => {
    e.preventDefault();
    if (!replyText.trim() || !selectedParent) return;
    const pupilId = selectedParent.pupils[0]?._id;
    if (!pupilId) return toast.error('No pupil assigned to this parent');
    sendMessageMutation.mutate({ pupilId, body: replyText });
  };

  const openConversation = (parent) => {
    setSelectedParent(parent);
    setMobileView('chat');
    setMenuFor(null);
    setEditingId(null);
  };

  const closeConversation = () => {
    setMobileView('list');
    setSelectedParent(null);
    setMenuFor(null);
    setEditingId(null);
  };

  // Long-press (mobile) / right-click (desktop) to open context menu
  const startLongPress = (id) => {
    clearTimeout(longPressTimerRef.current);
    longPressTimerRef.current = setTimeout(() => setMenuFor(id), 450);
  };
  const cancelLongPress = () => {
    clearTimeout(longPressTimerRef.current);
  };

  const beginEdit = (msg) => {
    setMenuFor(null);
    setEditingId(msg._id);
    setEditText(msg.body);
  };

  const saveEdit = () => {
    if (!editText.trim()) return toast.error('Message cannot be empty');
    editMessageMutation.mutate({ id: editingId, body: editText.trim() });
  };

  const confirmDelete = (id) => {
    if (!window.confirm('Delete this message for everyone?')) return;
    deleteMessageMutation.mutate(id);
  };

  /* ============================================================
     AUTO-SCROLL
     ============================================================ */
  useEffect(() => {
    if (chatEndRef.current) chatEndRef.current.scrollIntoView({ behavior: 'smooth' });
  }, [messages, selectedParent]);

  /* ============================================================
     MARK-AS-READ
     ============================================================ */
  useEffect(() => {
    if (!selectedParent || activeTab !== 'messages') return;
    const pupilIds = selectedParent.pupils.map(p => String(p._id));
    const unreadMsgs = messages.filter(m => {
      if (m.senderRole !== 'parent' || m.isRead) return false;
      const msgPupilId = String(m.pupilId?._id || m.pupilId);
      return pupilIds.includes(msgPupilId);
    });

    if (unreadMsgs.length > 0) {
      setMessages(prev => prev.map(m => unreadMsgs.find(u => u._id === m._id) ? { ...m, isRead: true } : m));
      Promise.all(unreadMsgs.map(m => api.put(`/teacher-hub/messages/${m._id}/read`)))
        .then(() => { fetchUnread(); setTimeout(() => fetchMessagesAndParents(), 500); })
        .catch(err => console.error('Failed to mark messages as read:', err));
    }
  }, [selectedParent, messages, activeTab, fetchUnread, fetchMessagesAndParents]);

  /* ============================================================
     DERIVED
     ============================================================ */
  const filteredParents = useMemo(() => {
    const q = searchQuery.toLowerCase();
    return parents.filter(p =>
      (p.parentName || '').toLowerCase().includes(q) ||
      p.pupils.some(pupil => (pupil.name || '').toLowerCase().includes(q))
    );
  }, [parents, searchQuery]);

  const activeChatMessages = useMemo(() => {
    if (!selectedParent) return [];
    const pupilIds = selectedParent.pupils.map(p => String(p._id));
    return messages
      .filter(m => {
        const msgPupilId = String(m.pupilId?._id || m.pupilId);
        return pupilIds.includes(msgPupilId);
      })
      .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
  }, [messages, selectedParent]);

  const isMobile = deviceInfo.isMobile;

  /* ============================================================
     RENDER
     ============================================================ */
  return (
    <Layout title="Parent Collaboration Hub" subtitle="Approve skills and communicate with parents">
      <div className={responsive.textDensity}>
        {/* Tabs */}
        <div className="flex bg-white rounded-xl shadow-sm border border-gray-200 mb-6 p-1">
          <button
            onClick={() => setActiveTab('approvals')}
            className={`flex items-center gap-2 ${responsive.buttonSize} rounded-lg font-semibold ${
              activeTab === 'approvals' ? 'bg-indigo-600 text-white' : 'text-gray-600 hover:bg-gray-50'
            }`}
          >
            <FiCheckCircle /> Skill Approvals
            {pendingSkills.length > 0 && (
              <span className="bg-red-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full">
                {pendingSkills.length}
              </span>
            )}
          </button>
          <button
            onClick={() => setActiveTab('messages')}
            className={`flex items-center gap-2 ${responsive.buttonSize} rounded-lg font-semibold ${
              activeTab === 'messages' ? 'bg-indigo-600 text-white' : 'text-gray-600 hover:bg-gray-50'
            }`}
          >
            <FiMessageSquare /> Messages
            {unreadCount > 0 && (
              <span className="bg-red-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full animate-pulse">
                {unreadCount}
              </span>
            )}
          </button>
          <button
            onClick={handleRefresh}
            disabled={refreshing}
            className="ml-auto flex items-center gap-1 px-3 py-2 text-xs text-blue-600 hover:bg-blue-50 rounded-lg disabled:opacity-50"
          >
            <FiRefreshCw className={refreshing ? 'animate-spin' : ''} /> Refresh
          </button>
        </div>

        {/* APPROVALS TAB */}
        {activeTab === 'approvals' && (
          <div className="bg-white rounded-xl shadow-sm border p-4">
            <h2 className="font-bold mb-4">Pending Parent Submissions</h2>
            {pendingSkillsLoading ? (
              <div className="flex items-center justify-center py-8">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600" />
              </div>
            ) : pendingSkills.length === 0 ? (
              <p className="text-gray-500 text-sm">No pending skills.</p>
            ) : (
              <div className="space-y-3">
                {pendingSkills.map(s => (
                  <div key={s._id} className="border rounded-lg p-3 flex justify-between items-center bg-gray-50">
                    <div>
                      <p className="font-bold text-sm">{s.pupilId?.name} ({s.pupilId?.class})</p>
                      <p className="text-xs text-indigo-600 font-medium">{s.category} - {s.skill}</p>
                      <p className="text-xs text-gray-500 italic">"{s.evidence}"</p>
                    </div>
                    <button
                      onClick={() => handleApprove(s._id)}
                      disabled={approveSkillMutation.isPending}
                      className="bg-green-600 text-white px-3 py-1.5 rounded text-xs font-bold hover:bg-green-700 disabled:opacity-50"
                    >
                      {approveSkillMutation.isPending ? '...' : 'Approve'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* MESSAGES TAB — responsive split-pane */}
        {activeTab === 'messages' && (
          <div
            className="bg-white rounded-xl shadow-sm border overflow-hidden flex"
            style={{ height: isMobile ? 'calc(100dvh - 240px)' : '70vh', minHeight: 380 }}
          >
            {/* LEFT PANE: student list */}
            {(!isMobile || mobileView === 'list') && (
              <div className={`${isMobile ? 'w-full' : 'w-1/3'} border-r bg-gray-50 flex flex-col`}>
                <div className="p-3 border-b bg-white">
                  <div className="relative">
                    <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input
                      type="text"
                      placeholder="Search parent or child..."
                      value={searchQuery}
                      onChange={e => setSearchQuery(e.target.value)}
                      className="w-full pl-9 pr-3 py-2 bg-gray-100 border-none rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                    />
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto overscroll-contain">
                  {parentsLoading ? (
                    <div className="flex items-center justify-center py-8">
                      <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-indigo-600" />
                    </div>
                  ) : filteredParents.length === 0 ? (
                    <p className="p-4 text-center text-sm text-gray-500">No parents found.</p>
                  ) : (
                    filteredParents.map(p => {
                      const isSelected = selectedParent?.parentIdNumber === p.parentIdNumber;
                      const pupilIds = p.pupils.map(pupil => String(pupil._id));
                      const hasUnread = messages.some(m => {
                        if (m.senderRole !== 'parent' || m.isRead) return false;
                        const msgPupilId = String(m.pupilId?._id || m.pupilId);
                        return pupilIds.includes(msgPupilId);
                      });

                      return (
                        <button
                          key={p.parentIdNumber || p.parentId}
                          onClick={() => openConversation(p)}
                          className={`w-full text-left p-4 border-b transition-colors flex items-center gap-3 ${
                            isSelected ? 'bg-indigo-50 border-indigo-100' : 'hover:bg-gray-100 border-gray-100'
                          }`}
                        >
                          <div className="w-10 h-10 rounded-full bg-indigo-100 flex items-center justify-center flex-shrink-0 text-indigo-600">
                            <FiUser className="w-5 h-5" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex justify-between items-start">
                              <p className="font-bold text-sm text-gray-800 truncate">{p.parentName}</p>
                              {hasUnread && <span className="w-2.5 h-2.5 bg-red-500 rounded-full flex-shrink-0 mt-1" />}
                            </div>
                            <p className="text-xs text-gray-500 truncate">
                              Child: {p.pupils.map(pupil => pupil.name).join(', ')}
                            </p>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {/* RIGHT PANE: chat */}
            {(!isMobile || mobileView === 'chat') && (
              <div className={`${isMobile ? 'w-full' : 'w-2/3'} flex flex-col bg-white`}>
                {!selectedParent ? (
                  <div className="flex-1 flex flex-col items-center justify-center text-gray-400">
                    <FiMessageSquare className="w-12 h-12 mb-3 text-gray-300" />
                    <p>Select a parent from the list to view messages</p>
                  </div>
                ) : (
                  <>
                    <div className="p-4 border-b bg-gray-50 flex items-center justify-between">
                      <div className="flex items-center gap-2 min-w-0">
                        {isMobile && (
                          <button onClick={closeConversation} className="p-1 text-gray-600">
                            <FiArrowLeft className="w-5 h-5" />
                          </button>
                        )}
                        <div className="min-w-0">
                          <h3 className="font-bold text-gray-800 truncate">{selectedParent.parentName}</h3>
                          <p className="text-xs text-gray-500 truncate">
                            Regarding: {selectedParent.pupils.map(p => p.name).join(', ')}
                            {selectedParent.pupils[0]?.admNo && ` (${selectedParent.pupils[0].admNo})`}
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="flex-1 overflow-y-auto overscroll-contain p-4 space-y-4 bg-gray-50/50">
                      {activeChatMessages.length === 0 ? (
                        <p className="text-center text-sm text-gray-400 mt-10">No messages yet. Say hello!</p>
                      ) : (
                        activeChatMessages.map(m => {
                          const isMe = m.senderRole === 'teacher';
                          const isEditing = editingId === m._id;
                          const menuOpen = menuFor === m._id;

                          return (
                            <div key={m._id} className={`flex ${isMe ? 'justify-end' : 'justify-start'}`}>
                              <div
                                className={`relative max-w-[75%] rounded-xl p-3 shadow-sm ${
                                  isMe ? 'bg-indigo-600 text-white rounded-tr-sm' : 'bg-white border text-gray-800 rounded-tl-sm'
                                }`}
                                onContextMenu={(e) => {
                                  if (!isMe) return;
                                  e.preventDefault();
                                  setMenuFor(menuOpen ? null : m._id);
                                }}
                                onTouchStart={() => isMe && startLongPress(m._id)}
                                onTouchEnd={cancelLongPress}
                                onTouchCancel={cancelLongPress}
                                onMouseDown={() => isMe && startLongPress(m._id)}
                                onMouseUp={cancelLongPress}
                                onMouseLeave={cancelLongPress}
                              >
                                {isEditing ? (
                                  <div className="flex items-start gap-2">
                                    <textarea
                                      value={editText}
                                      onChange={(e) => setEditText(e.target.value)}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); saveEdit(); }
                                        if (e.key === 'Escape') { setEditingId(null); setEditText(''); }
                                      }}
                                      autoFocus
                                      rows={2}
                                      className="flex-1 bg-white/90 text-gray-900 rounded-md px-2 py-1 text-sm outline-none"
                                    />
                                    <button onClick={saveEdit} className="text-green-300 hover:text-green-100 p-1" title="Save">
                                      <FiCheck />
                                    </button>
                                    <button onClick={() => { setEditingId(null); setEditText(''); }} className="text-red-300 hover:text-red-100 p-1" title="Cancel">
                                      <FiX />
                                    </button>
                                  </div>
                                ) : (
                                  <p className="text-sm whitespace-pre-wrap break-words">{m.body}</p>
                                )}

                                <p className={`text-[10px] mt-1 text-right ${isMe ? 'text-indigo-200' : 'text-gray-400'}`}>
                                  {m.editedAt && <span className="italic mr-1">edited</span>}
                                  {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                </p>

                                {isMe && menuOpen && (
                                  <div className="absolute z-20 right-0 top-full mt-1 bg-white border border-gray-200 rounded-lg shadow-lg py-1 w-32">
                                    <button
                                      onClick={() => beginEdit(m)}
                                      className="w-full text-left px-3 py-1.5 text-xs text-gray-700 hover:bg-gray-100 flex items-center gap-2"
                                    >
                                      <FiEdit2 className="w-3.5 h-3.5" /> Edit
                                    </button>
                                    <button
                                      onClick={() => confirmDelete(m._id)}
                                      className="w-full text-left px-3 py-1.5 text-xs text-red-600 hover:bg-red-50 flex items-center gap-2"
                                    >
                                      <FiTrash2 className="w-3.5 h-3.5" /> Delete
                                    </button>
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })
                      )}
                      <div ref={chatEndRef} />
                    </div>

                    <div className="p-3 border-t bg-white">
                      <form onSubmit={handleSendMessage} className="flex gap-2">
                        <input
                          type="text"
                          value={replyText}
                          onChange={e => setReplyText(e.target.value)}
                          placeholder="Type your reply..."
                          className="flex-1 border rounded-full px-4 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none bg-gray-50"
                        />
                        <button
                          type="submit"
                          disabled={!replyText.trim() || sendMessageMutation.isPending}
                          className="bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white p-2.5 rounded-full flex-shrink-0 transition-colors"
                        >
                          {sendMessageMutation.isPending ? <FiAlertCircle className="w-5 h-5 animate-pulse" /> : <FiSend className="w-5 h-5" />}
                        </button>
                      </form>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </Layout>
  );
}