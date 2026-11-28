/**
 * Pulse OS v7 - Notifications Hook
 * Expo Notifications with reminder scheduling.
 */

import { createContext, useContext, useEffect, useState, ReactNode, ReactElement } from 'react';
import * as React from 'react';
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import { Platform } from 'react-native';
import type { Reminder } from '@/types';
import { useStore } from '@/store';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

interface NotificationContextType {
  scheduleReminder: (reminder: Reminder) => Promise<string | null>;
  cancelReminder: (notificationId: string) => Promise<void>;
  getScheduled: () => Promise<Notifications.NotificationRequest[]>;
}

const NotificationContext = createContext<NotificationContextType | null>(null);

export function NotificationProvider({ children }: { children: ReactNode }): ReactElement {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    async function setup() {
      if (Device.isDevice) {
        const { status } = await Notifications.getPermissionsAsync();
        if (status !== 'granted') {
          await Notifications.requestPermissionsAsync();
        }
      }

      if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync('reminders', {
          name: 'Reminders',
          importance: Notifications.AndroidImportance.HIGH,
          sound: 'default',
          vibrationPattern: [0, 250, 250, 250],
        });
      }

      setReady(true);
    }

    setup();
  }, []);

  const scheduleReminder = async (reminder: Reminder): Promise<string | null> => {
    if (!ready) return null;

    try {
      let trigger: Notifications.NotificationTriggerInput = {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: new Date(reminder.when),
        channelId: 'reminders',
      };

      if (reminder.repeat !== 'none') {
        trigger = {
          ...trigger,
          repeats: true,
        } as Notifications.NotificationTriggerInput;

        switch (reminder.repeat) {
          case 'daily':
            (trigger as any).hour = new Date(reminder.when).getHours();
            (trigger as any).minute = new Date(reminder.when).getMinutes();
            break;
          case 'weekly':
            (trigger as any).weekday = new Date(reminder.when).getDay() + 1;
            (trigger as any).hour = new Date(reminder.when).getHours();
            (trigger as any).minute = new Date(reminder.when).getMinutes();
            break;
          case 'monthly':
            (trigger as any).day = new Date(reminder.when).getDate();
            (trigger as any).hour = new Date(reminder.when).getHours();
            (trigger as any).minute = new Date(reminder.when).getMinutes();
            break;
        }
      }

      const id = await Notifications.scheduleNotificationAsync({
        content: {
          title: 'Reminder',
          body: reminder.title,
          data: { reminderId: reminder.id },
          sound: 'default',
        },
        trigger,
      });

      return id;
    } catch (e) {
      console.error('Failed to schedule reminder:', e);
      return null;
    }
  };

  const cancelReminder = async (notificationId: string): Promise<void> => {
    try {
      await Notifications.cancelScheduledNotificationAsync(notificationId);
    } catch (e) {
      console.error('Failed to cancel reminder:', e);
    }
  };

  const getScheduled = async (): Promise<Notifications.NotificationRequest[]> => {
    return Notifications.getAllScheduledNotificationsAsync();
  };

  return React.createElement(
    NotificationContext.Provider,
    { value: { scheduleReminder, cancelReminder, getScheduled } },
    children
  );
}

export function useNotifications(): NotificationContextType {
  const ctx = useContext(NotificationContext);
  if (!ctx) throw new Error('useNotifications must be used within NotificationProvider');
  return ctx;
}