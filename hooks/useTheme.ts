/**
 * Pulse OS v7 - Theme Hook
 * Dark/light/system with persistence.
 */

import { createContext, useContext, useEffect, useMemo, useState, ReactNode, ReactElement } from 'react';
import * as React from 'react';
import { useColorScheme } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useStore } from '@/store';

type ThemeMode = 'dark' | 'light' | 'system';

interface ThemeContextType {
  theme: ThemeMode;
  resolved: 'dark' | 'light';
  setTheme: (mode: ThemeMode) => void;
  colors: ColorScheme;
}

interface ColorScheme {
  bg: string;
  surface: string;
  surface2: string;
  border: string;
  text: string;
  muted: string;
  accent: string;
  accentSoft: string;
  cyan: string;
  good: string;
  warn: string;
  danger: string;
}

const DARK: ColorScheme = {
  bg: '#090C12',
  surface: '#111622',
  surface2: '#182032',
  border: '#1F293B',
  text: '#F8FAFC',
  muted: '#8B9BB4',
  accent: '#6366F1',
  accentSoft: 'rgba(99, 102, 241, 0.16)',
  cyan: '#38BDF8',
  good: '#10B981',
  warn: '#F59E0B',
  danger: '#EF4444',
};

const LIGHT: ColorScheme = {
  bg: '#F8FAFC',
  surface: '#FFFFFF',
  surface2: '#F1F5F9',
  border: '#E2E8F0',
  text: '#0F172A',
  muted: '#64748B',
  accent: '#6366F1',
  accentSoft: 'rgba(99, 102, 241, 0.12)',
  cyan: '#0EA5E9',
  good: '#059669',
  warn: '#D97706',
  danger: '#DC2626',
};

const STORAGE_KEY = 'pulse.theme.mode';

const ThemeContext = createContext<ThemeContextType | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }): ReactElement {
  const system = useColorScheme();
  const [mode, setMode] = useState<ThemeMode>('system');
  const [loaded, setLoaded] = useState(false);
  const { settings } = useStore();

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY).then(v => {
      if (v) setMode(v as ThemeMode);
      setLoaded(true);
    });
  }, []);

  useEffect(() => {
    if (loaded) {
      AsyncStorage.setItem(STORAGE_KEY, mode);
      useStore.getState().updateSettings({ theme: mode });
    }
  }, [mode, loaded]);

  const resolved = mode === 'system' ? (system || 'dark') : mode;
  const colors = useMemo(() => (resolved === 'dark' ? DARK : LIGHT), [resolved]);

  const setTheme = (m: ThemeMode) => setMode(m);

  return React.createElement(
    ThemeContext.Provider,
    { value: { theme: mode, resolved, setTheme, colors } },
    children
  );
}

export function useTheme(): ThemeContextType {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider');
  return ctx;
}

export function useColors(): ColorScheme {
  return useTheme().colors;
}