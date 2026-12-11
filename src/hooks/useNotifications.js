// src/hooks/useNotifications.js
import { useEffect, useRef, useState, useCallback } from 'react';
import api from '../services/api';

const POLL_MS = 10000; 

export default function useNotifications({ enabled = true } = {}) {
  const [unread, setUnread] = useState(0);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const timerRef = useRef(null);

  const fetchCount = useCallback(async () => {
    if (!enabled) return;
    try {
      const res = await api.get('/notifications/count', { timeout: 10000 });
      if (res.data?.success) {
        setUnread(res.data.unread || 0);
      }
    } catch (_) {}
  }, [enabled]);

  const fetchList = useCallback(async (limit = 50) => {
    if (!enabled) return;
    setLoading(true);
    try {
      const res = await api.get(`/notifications?limit=${limit}`, { timeout: 15000 });
      if (res.data?.success) {
        const list = (res.data.data || []).filter(n => !n.read);
        setItems(list);
        setUnread(list.length);
      }
    } catch (_) {}
    finally { setLoading(false); }
  }, [enabled]);

  const markRead = useCallback(async (id) => {
    setItems((prev) => prev.filter((n) => n._id !== id));
    setUnread((u) => Math.max(0, u - 1));
    try {
      await api.patch(`/notifications/${id}/read`);
    } catch (_) {}
  }, []);

  const markAllRead = useCallback(async () => {
    setItems([]);
    setUnread(0);
    try {
      await api.patch('/notifications/read-all');
    } catch (_) {}
  }, []);

  useEffect(() => {
    if (!enabled) return;
    fetchCount();
    timerRef.current = setInterval(fetchCount, POLL_MS);
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [enabled, fetchCount]);

  return { unread, items, loading, fetchCount, fetchList, markRead, markAllRead };
}