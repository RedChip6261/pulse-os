/**
 * Pulse OS v7 — Global Providers
 * Theme, Gesture Handler, Reanimated, Notifications.
 */

import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { StatusBar } from 'expo-status-bar';
import { useStore } from '@/store';
import { ThemeProvider, useTheme } from '@/hooks/useTheme';
import { NotificationProvider } from '@/hooks/useNotifications';

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ThemeProvider>
        <AppContent>{children}</AppContent>
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}

function AppContent({ children }: { children: React.ReactNode }) {
  const theme = useTheme();

  return (
    <>
      <StatusBar
        style={theme.resolved === 'dark' ? 'light' : 'dark'}
        backgroundColor={theme.resolved === 'dark' ? '#090C12' : '#F8FAFC'}
        translucent
      />
      <NotificationProvider>
        {children}
      </NotificationProvider>
    </>
  );
}