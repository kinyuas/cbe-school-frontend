// src/hooks/usePushNotifications.js
import { useEffect, useRef } from 'react';
import { PushNotifications } from '@capacitor/push-notifications';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Capacitor } from '@capacitor/core';
import api from '../services/api';

export default function usePushNotifications({ user = null, onNavigate = null } = {}) {
  const tokenRef = useRef(null);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    if (!user) return; // Only run if logged in (works for teacher, parent, pupil)

    let cancelled = false;
    let listeners = [];

    const init = async () => {
      try {
        let perm = await PushNotifications.checkPermissions();
        if (perm.receive !== 'granted') {
          perm = await PushNotifications.requestPermissions();
        }
        if (perm.receive !== 'granted') return;

        let localPerm = await LocalNotifications.checkPermissions();
        if (localPerm.display !== 'granted') {
          await LocalNotifications.requestPermissions();
        }

        if (Capacitor.getPlatform() === 'android') {
          await PushNotifications.createChannel({
            id: 'cbe_default',
            name: 'CBE Notifications',
            description: 'Alerts for messages, exams, events, marks and fees',
            importance: 5,
            visibility: 1,
            sound: 'default',
            vibration: true,
            lights: true,
            lightColor: '#4F46E5',
          });
        }

        if (cancelled) return;
        await PushNotifications.register();
      } catch (e) {
        console.warn('⚠️ usePushNotifications init error:', e?.message || e);
      }
    };

    const onRegistration = async (token) => {
      tokenRef.current = token.value;
      try { localStorage.setItem('fcmToken', token.value); } catch (_) {}
      try {
        await api.post('/notifications/register-device', {
          token: token.value,
          platform: Capacitor.getPlatform(),
          deviceInfo: navigator.userAgent.slice(0, 150),
        });
      } catch (e) {
        console.warn('⚠️ Failed to register device token:', e.message);
      }
    };

    const onRegistrationError = (err) => {
      console.error('❌ FCM registration error:', err);
    };

    const onPushReceived = async (notification) => {
      console.log('🔔 Push received (foreground):', notification);
      // 🆕 WhatsApp-style Foreground Pop-up
      try {
        await LocalNotifications.schedule({
          notifications: [
            {
              title: notification.title,
              body: notification.body,
              id: Math.floor(Math.random() * 10000),
              channelId: 'cbe_default',
              extra: notification.data,
            }
          ]
        });
      } catch (err) {
        console.warn('Local notification failed:', err);
      }
    };

    const onPushActionPerformed = (action) => {
      const link = action?.notification?.data?.link;
      if (link && onNavigate) onNavigate(link);
    };

    const onLocalActionPerformed = (action) => {
      const link = action?.notification?.extra?.link;
      if (link && onNavigate) onNavigate(link);
    };

    PushNotifications.addListener('registration', onRegistration).then(l => listeners.push(l));
    PushNotifications.addListener('registrationError', onRegistrationError).then(l => listeners.push(l));
    PushNotifications.addListener('pushNotificationReceived', onPushReceived).then(l => listeners.push(l));
    PushNotifications.addListener('pushNotificationActionPerformed', onPushActionPerformed).then(l => listeners.push(l));
    LocalNotifications.addListener('localNotificationActionPerformed', onLocalActionPerformed).then(l => listeners.push(l));

    init();

    return () => {
      cancelled = true;
      listeners.forEach((l) => {
        try { l.remove(); } catch (_) {}
      });
    };
  }, [user, onNavigate]);
}