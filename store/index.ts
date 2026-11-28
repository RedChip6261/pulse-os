/**
 * Pulse OS v7 — Unified State Store
 * Single Zustand store with modular slices, no prop drilling.
 */

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type {
  TabId,
  Settings,
  Message,
  Memory,
  KnowledgeItem,
  Reminder,
  Task,
  UserProfile,
  ComputerState,
  BrowserTab,
  VoiceState,
  Attachment,
  Action,
  DEFAULT_SETTINGS,
  STORAGE,
} from '@/types';

// ============================================================================
// STORE SHAPE
// ============================================================================

interface PulseState {
  // UI
  activeTab: TabId;
  setActiveTab: (tab: TabId) => void;

  // Settings
  settings: Settings;
  updateSettings: (patch: Partial<Settings>) => void;
  resetSettings: () => void;

  // Profile
  profile: UserProfile;
  updateProfile: (patch: Partial<UserProfile>) => void;

  // Chat
  messages: Message[];
  addMessage: (msg: Message) => void;
  updateMessage: (id: string, patch: Partial<Message>) => void;
  deleteMessage: (id: string) => void;
  clearMessages: () => void;
  pendingAttachment: Attachment | null;
  setPendingAttachment: (att: Attachment | null | undefined) => void;

  // Memory
  memories: Memory[];
  addMemory: (mem: Memory) => void;
  updateMemory: (id: string, patch: Partial<Memory>) => void;
  deleteMemory: (id: string) => void;
  clearMemories: () => void;

  // Knowledge
  knowledge: KnowledgeItem[];
  addKnowledge: (item: KnowledgeItem) => void;
  deleteKnowledge: (id: string) => void;
  clearKnowledge: () => void;

  // Reminders
  reminders: Reminder[];
  addReminder: (rem: Reminder) => void;
  updateReminder: (id: string, patch: Partial<Reminder>) => void;
  deleteReminder: (id: string) => void;
  clearReminders: () => void;

  // Tasks/Workflows
  tasks: Task[];
  addTask: (task: Task) => void;
  updateTask: (id: string, patch: Partial<Task>) => void;
  deleteTask: (id: string) => void;
  incrementTaskRuns: (id: string) => void;
  clearTasks: () => void;

  // Computer/Browser
  computer: ComputerState;
  setComputerState: (state: Partial<ComputerState>) => void;
  browserTabs: BrowserTab[];
  activeBrowserTab: number;
  addBrowserTab: (tab: Omit<BrowserTab, 'id'>) => void;
  updateBrowserTab: (id: number, patch: Partial<BrowserTab>) => void;
  removeBrowserTab: (id: number) => void;
  setActiveBrowserTab: (id: number) => void;

  // Voice
  voice: VoiceState;
  setVoiceState: (patch: Partial<VoiceState>) => void;

  // System
  initialized: boolean;
  setInitialized: (v: boolean) => void;
  error: string | null;
  setError: (err: string | null) => void;
}

// ============================================================================
// INITIAL STATE
// ============================================================================

const initialComputer: ComputerState = {
  status: 'idle',
  goal: '',
  url: 'https://www.google.com',
  title: 'Google',
  steps: [],
  answer: '',
};

const initialBrowserTabs: BrowserTab[] = [
  { id: 1, title: 'Google', url: 'https://www.google.com' },
  { id: 2, title: 'Amazon', url: 'https://www.amazon.in' },
  { id: 3, title: 'YouTube', url: 'https://m.youtube.com' },
];

const initialVoice: VoiceState = {
  listening: false,
  speaking: false,
  owner: null,
  transcript: '',
};

// ============================================================================
// STORE CREATION
// ============================================================================

export const useStore = create<PulseState>()(
  persist(
    (set, get) => ({
      // UI
      activeTab: 'home',
      setActiveTab: (tab) => set({ activeTab: tab }),

      // Settings
      settings: DEFAULT_SETTINGS,
      updateSettings: (patch) => set((s) => ({ settings: { ...s.settings, ...patch } })),
      resetSettings: () => set({ settings: DEFAULT_SETTINGS }),

      // Profile
      profile: { name: '', email: '', phone: '', address: '' },
      updateProfile: (patch) => set((s) => ({ profile: { ...s.profile, ...patch } })),

      // Chat
      messages: [],
      addMessage: (msg) => set((s) => ({ messages: [...s.messages, msg] })),
      updateMessage: (id, patch) => set((s) => ({
        messages: s.messages.map((m) => (m.id === id ? { ...m, ...patch } : m))
      })),
      deleteMessage: (id) => set((s) => ({ messages: s.messages.filter((m) => m.id !== id) })),
      clearMessages: () => set({ messages: [] }),
      pendingAttachment: null,
      setPendingAttachment: (att: Attachment | null | undefined) => set({ pendingAttachment: att ?? null }),

      // Memory
      memories: [],
      addMemory: (mem) => set((s) => ({ memories: [mem, ...s.memories] })),
      updateMemory: (id, patch) => set((s) => ({
        memories: s.memories.map((m) => (m.id === id ? { ...m, ...patch } : m))
      })),
      deleteMemory: (id) => set((s) => ({ memories: s.memories.filter((m) => m.id !== id) })),
      clearMemories: () => set({ memories: [] }),

      // Knowledge
      knowledge: [],
      addKnowledge: (item) => set((s) => ({ knowledge: [item, ...s.knowledge] })),
      deleteKnowledge: (id) => set((s) => ({ knowledge: s.knowledge.filter((k) => k.id !== id) })),
      clearKnowledge: () => set({ knowledge: [] }),

      // Reminders
      reminders: [],
      addReminder: (rem) => set((s) => ({ reminders: [...s.reminders, rem].sort((a, b) => a.when - b.when) })),
      updateReminder: (id, patch) => set((s) => ({
        reminders: s.reminders.map((r) => (r.id === id ? { ...r, ...patch } : r))
      })),
      deleteReminder: (id) => set((s) => ({ reminders: s.reminders.filter((r) => r.id !== id) })),
      clearReminders: () => set({ reminders: [] }),

      // Tasks
      tasks: [],
      addTask: (task) => set((s) => ({ tasks: [task, ...s.tasks] })),
      updateTask: (id, patch) => set((s) => ({
        tasks: s.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t))
      })),
      deleteTask: (id) => set((s) => ({ tasks: s.tasks.filter((t) => t.id !== id) })),
      incrementTaskRuns: (id) => set((s) => ({
        tasks: s.tasks.map((t) => (t.id === id ? { ...t, runs: t.runs + 1 } : t))
      })),
      clearTasks: () => set({ tasks: [] }),

      // Computer
      computer: initialComputer,
      setComputerState: (patch: Partial<ComputerState>) => set((s) => ({ computer: { ...s.computer, ...patch } })),
      browserTabs: initialBrowserTabs,
      activeBrowserTab: 1,
      addBrowserTab: (tab) => set((s) => ({
        browserTabs: [...s.browserTabs, { ...tab, id: Date.now() }]
      })),
      updateBrowserTab: (id, patch) => set((s) => ({
        browserTabs: s.browserTabs.map((t) => (t.id === id ? { ...t, ...patch } : t))
      })),
      removeBrowserTab: (id) => set((s) => ({
        browserTabs: s.browserTabs.filter((t) => t.id !== id),
        activeBrowserTab: s.activeBrowserTab === id ? s.browserTabs[0]?.id ?? 1 : s.activeBrowserTab
      })),
      setActiveBrowserTab: (id) => set({ activeBrowserTab: id }),

      // Voice
      voice: initialVoice,
      setVoiceState: (patch) => set((s) => ({ voice: { ...s.voice, ...patch } })),

      // System
      initialized: false,
      setInitialized: (v) => set({ initialized: v }),
      error: null,
      setError: (err) => set({ error: err }),
    }),
    {
      name: 'pulse-store',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({
        settings: state.settings,
        profile: state.profile,
        messages: state.messages.slice(-100),
        memories: state.memories,
        knowledge: state.knowledge,
        reminders: state.reminders,
        tasks: state.tasks,
        browserTabs: state.browserTabs,
        activeBrowserTab: state.activeBrowserTab,
      }),
      version: 7,
      migrate: (persisted: any, version: number) => {
        if (version < 7) {
          return {
            ...persisted,
            settings: { ...DEFAULT_SETTINGS, ...persisted.settings },
          };
        }
        return persisted;
      },
    }
  )
);

// ============================================================================
// SELECTORS (for performance)
// ============================================================================

export const selectors = {
  activeTab: () => useStore.getState().activeTab,
  settings: () => useStore.getState().settings,
  profile: () => useStore.getState().profile,
  messages: () => useStore.getState().messages,
  memories: () => useStore.getState().memories,
  knowledge: () => useStore.getState().knowledge,
  reminders: () => useStore.getState().reminders,
  tasks: () => useStore.getState().tasks,
  computer: () => useStore.getState().computer,
  browserTabs: () => useStore.getState().browserTabs,
  activeBrowserTab: () => useStore.getState().activeBrowserTab,
  voice: () => useStore.getState().voice,
  initialized: () => useStore.getState().initialized,
  pendingAttachment: () => useStore.getState().pendingAttachment,
  error: () => useStore.getState().error,
};

// Hook versions for reactive components
export const useActiveTab = () => useStore((s) => s.activeTab);
export const useSettings = () => useStore((s) => s.settings);
export const useProfile = () => useStore((s) => s.profile);
export const useMessages = () => useStore((s) => s.messages);
export const useMemories = () => useStore((s) => s.memories);
export const useKnowledge = () => useStore((s) => s.knowledge);
export const useReminders = () => useStore((s) => s.reminders);
export const useTasks = () => useStore((s) => s.tasks);
export const useComputer = () => useStore((s) => s.computer);
export const useBrowserTabs = () => useStore((s) => s.browserTabs);
export const useActiveBrowserTab = () => useStore((s) => s.activeBrowserTab);
export const useVoice = () => useStore((s) => s.voice);
export const useInitialized = () => useStore((s) => s.initialized);
export const usePendingAttachment = () => useStore((s) => s.pendingAttachment);
export const useError = () => useStore((s) => s.error);