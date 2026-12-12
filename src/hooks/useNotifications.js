// src/hooks/useNotifications.js
import { useEffect, useRef, useState, useCallback } from 'react';
import { Capacitor } from '@capacitor/core';
import api from '../services/api';

// Safely import the badge plugin
let Badge = null;
try {
  Badge = require('@capawesome/capacitor-badge').Badge;
} catch (err) {
  console.warn('Badge plugin not available');
}

// 🆕 Reduced to 3 seconds for WhatsApp-like speed
const POLL_MS = 3000; 

export default function useNotifications({ enabled = true } = {}) {
  const [unread, setUnread] = useState(0);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const timerRef = useRef(null);

  const updateBadge = async (count) => {
    if (!Badge || !Capacitor.isNativePlatform()) return;
    try {
      if (count === 0) await Badge.clear();
      else await Badge.set({ count });
    } catch (err) {}
  };

  // 🆕 Renamed to fetchData to handle both count and list
  const fetchData = useCallback(async () => {
    if (!enabled) return;
    try {
      const [countRes, listRes] = await Promise.all([
        api.get('/notifications/count', { timeout: 10000 }),
        api.get('/notifications?limit=30', { timeout: 10000 })
      ]);
      
      if (countRes.data?.success) {
        const count = countRes.data.unread || 0;
        setUnread(count);
        updateBadge(count);
      }
      
      if (listRes.data?.success) {
        const list = (listRes.data.data || []).filter(n => !n.read);
        setItems(list);
      }
    } catch (_) {}
  }, [enabled]);

  const fetchList = useCallback(async (limit = 30) => {
    if (!enabled) return;
    setLoading(true);
    try {
      const res = await api.get(`/notifications?limit=${limit}`, { timeout: 15000 });
      if (res.data?.success) {
        const list = (res.data.data || []).filter(n => !n.read);
        setItems(list);
        setUnread(list.length);
        updateBadge(list.length);
      }
    } catch (_) {}
    finally { setLoading(false); }
  }, [enabled]);

  const markRead = useCallback(async (id) => {
    setItems((prev) => prev.filter((n) => n._id !== id));
    setUnread((u) => {
      const newCount = Math.max(0, u - 1);
      updateBadge(newCount);
      return newCount;
    });
    try {
      await api.patch(`/notifications/${id}/read`);
    } catch (_) {}
  }, []);

  const markAllRead = useCallback(async () => {
    setItems([]);
    setUnread(0);
    updateBadge(0);
    try {
      await api.patch('/notifications/read-all');
    } catch (_) {}
  }, []);

  useEffect(() => {
    if (!enabled) return;
    fetchData(); // 🆕 Fetch immediately on mount
    timerRef.current = setInterval(fetchData, POLL_MS); // 🆕 Fast polling
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [enabled, fetchData]);

  return { unread, items, loading, fetchCount: fetchData, fetchList, markRead, markAllRead };
}