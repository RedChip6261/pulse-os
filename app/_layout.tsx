/**
 * Pulse OS v7 — Root Layout
 * Expo Router with tab navigation and global providers.
 */

import { Stack } from 'expo-router';
import { Providers } from '@/components/Providers';
import { useStore } from '@/store';
import { useEffect } from 'react';
import { migrateFromV6 } from '@/services/storage';
import * as SplashScreen from 'expo-splash-screen';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const initialized = useStore((s) => s.initialized);
  const setInitialized = useStore((s) => s.setInitialized);
  const setError = useStore((s) => s.setError);

  useEffect(() => {
    let mounted = true;

    async function init() {
      try {
        await migrateFromV6();

        // Load persisted data into store
        const { loadSettings, loadProfile, loadMessages, loadMemories, loadKnowledge, loadReminders, loadTasks, loadComputer, loadBrowserTabs } = await import('@/services/storage');

        const [settings, profile, messages, memories, knowledge, reminders, tasks, computer, browserTabs] = await Promise.all([
          loadSettings(),
          loadProfile(),
          loadMessages(),
          loadMemories(),
          loadKnowledge(),
          loadReminders(),
          loadTasks(),
          loadComputer(),
          loadBrowserTabs(),
        ]);

        if (!mounted) return;

        useStore.getState().updateSettings(settings);
        useStore.getState().updateProfile(profile);
        // Messages, memories etc are loaded via persist middleware
        // but we need to set computer state manually
        useStore.getState().setComputerState(computer);

        // Set browser tabs
        const { activeBrowserTab } = useStore.getState();
        const activeTab = browserTabs.find(t => t.id === activeBrowserTab) || browserTabs[0];
        if (activeTab) {
          useStore.getState().setActiveBrowserTab(activeTab.id);
        }

        setInitialized(true);
        await SplashScreen.hideAsync();
      } catch (e: any) {
        if (mounted) {
          setError(e.message || 'Failed to initialize');
          await SplashScreen.hideAsync();
        }
      }
    }

    init();

    return () => { mounted = false; };
  }, [setInitialized, setError]);

  if (!initialized) {
    return null;
  }

  return (
    <Providers>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="modal" options={{ presentation: 'modal' }} />
      </Stack>
    </Providers>
  );
}