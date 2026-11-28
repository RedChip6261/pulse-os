/**
 * Pulse OS v7 — Storage Service
 * AsyncStorage wrappers with compression, migration, and type safety.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { compressToBase64, decompressFromBase64 } from 'fflate';
import type {
  Message,
  Memory,
  KnowledgeItem,
  Reminder,
  Task,
  UserProfile,
  Settings,
  ComputerState,
  BrowserTab,
  DEFAULT_SETTINGS,
  STORAGE,
} from '@/types';

// ============================================================================
// GENERIC HELPERS
// ============================================================================

async function getRaw<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await AsyncStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

async function setRaw<T>(key: string, value: T): Promise<void> {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(value));
  } catch (e) {
    console.warn(`Storage set failed for ${key}:`, e);
  }
}

async function setCompressed<T>(key: string, value: T): Promise<void> {
  try {
    const json = JSON.stringify(value);
    const compressed = compressToBase64(json);
    await AsyncStorage.setItem(key, compressed);
  } catch (e) {
    console.warn(`Compressed storage failed for ${key}:`, e);
  }
}

async function getCompressed<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await AsyncStorage.getItem(key);
    if (!raw) return fallback;
    const json = decompressFromBase64(raw);
    return JSON.parse(json);
  } catch {
    return fallback;
  }
}

// ============================================================================
// SPECIFIC STORAGE FUNCTIONS
// ============================================================================

// Settings
export async function loadSettings(): Promise<Settings> {
  return getRaw(STORAGE.SETTINGS, DEFAULT_SETTINGS);
}

export async function saveSettings(settings: Settings): Promise<void> {
  await setRaw(STORAGE.SETTINGS, settings);
}

// Profile
export async function loadProfile(): Promise<UserProfile> {
  return getRaw(STORAGE.PROFILE, { name: '', email: '', phone: '', address: '' });
}

export async function saveProfile(profile: UserProfile): Promise<void> {
  await setRaw(STORAGE.PROFILE, profile);
}

// Messages (compressed, keep last 200)
export async function loadMessages(): Promise<Message[]> {
  return getCompressed(STORAGE.MESSAGES, []);
}

export async function saveMessages(messages: Message[]): Promise<void> {
  await setCompressed(STORAGE.MESSAGES, messages.slice(-200));
}

// Memories
export async function loadMemories(): Promise<Memory[]> {
  return getRaw(STORAGE.MEMORY, []);
}

export async function saveMemories(memories: Memory[]): Promise<void> {
  await setRaw(STORAGE.MEMORY, memories.slice(0, 500));
}

// Knowledge
export async function loadKnowledge(): Promise<KnowledgeItem[]> {
  return getRaw(STORAGE.KNOWLEDGE, []);
}

export async function saveKnowledge(items: KnowledgeItem[]): Promise<void> {
  await setRaw(STORAGE.KNOWLEDGE, items.slice(0, 200));
}

// Reminders
export async function loadReminders(): Promise<Reminder[]> {
  return getRaw(STORAGE.REMINDERS, []);
}

export async function saveReminders(reminders: Reminder[]): Promise<void> {
  await setRaw(STORAGE.REMINDERS, reminders);
}

// Tasks
export async function loadTasks(): Promise<Task[]> {
  return getRaw(STORAGE.TASKS, []);
}

export async function saveTasks(tasks: Task[]): Promise<void> {
  await setRaw(STORAGE.TASKS, tasks);
}

// Computer/Browser
export async function loadComputer(): Promise<ComputerState> {
  return getRaw(STORAGE.COMPUTER, {
    status: 'idle',
    goal: '',
    url: 'https://www.google.com',
    title: 'Google',
    steps: [],
    answer: '',
  });
}

export async function saveComputer(state: ComputerState): Promise<void> {
  await setRaw(STORAGE.COMPUTER, state);
}

export async function loadBrowserTabs(): Promise<BrowserTab[]> {
  return getRaw(STORAGE.COMPUTER + '_tabs', [
    { id: 1, title: 'Google', url: 'https://www.google.com' },
    { id: 2, title: 'Amazon', url: 'https://www.amazon.in' },
    { id: 3, title: 'YouTube', url: 'https://m.youtube.com' },
  ]);
}

export async function saveBrowserTabs(tabs: BrowserTab[], activeId: number): Promise<void> {
  await setRaw(STORAGE.COMPUTER + '_tabs', tabs);
  await setRaw(STORAGE.COMPUTER + '_active', activeId);
}

// ============================================================================
// MIGRATION
// ============================================================================

export async function migrateFromV6(): Promise<void> {
  try {
    // Check if old v6 keys exist
    const oldKeys = [
      'pulseos.settings.v3',
      'pulseos.convos.v2',
      'pulseos.user_auth.v2',
      'pulseos.memory.v1',
      'pulseos.rag_knowledge_index.v5',
      'pulseos.reminders.v1',
      'pulseos.workflows.v1',
      'pulseos.computer.v1',
    ];

    const existing = await AsyncStorage.multiGet(oldKeys);
    const hasOldData = existing.some(([, v]) => v !== null);

    if (!hasOldData) return;

    console.log('Migrating from Pulse OS v6...');

    // Settings
    const oldSettings = await getRaw('pulseos.settings.v3', null);
    if (oldSettings) {
      await saveSettings({
        ...DEFAULT_SETTINGS,
        apiKey: oldSettings.apiKey || '',
        model: oldSettings.model || DEFAULT_SETTINGS.model,
        agentMode: oldSettings.agentMode || 'local',
        voiceOn: oldSettings.voiceOn ?? false,
        voiceLang: oldSettings.voiceLang || 'auto',
        ragEnabled: oldSettings.ragEnabled ?? true,
        autoCheckUpdates: oldSettings.autoCheckUpdates ?? true,
        webSearch: oldSettings.webSearch || 'auto',
        memoryAuto: oldSettings.memoryAuto ?? true,
      });
    }

    // Messages
    const oldMessages = await getRaw('pulseos.convos.v2', []);
    if (Array.isArray(oldMessages) && oldMessages.length) {
      const migrated: Message[] = oldMessages
        .filter((m: any) => m && typeof m.text === 'string' && m.id)
        .map((m: any) => ({
          id: m.id,
          role: m.role === 'error' ? 'assistant' : m.role,
          text: m.text,
          ts: m.ts || Date.now(),
          attachment: m.attachment,
          actions: m.actions,
          sources: m.sources,
          card: m.card,
          streaming: false,
        }))
        .slice(-200);
      await saveMessages(migrated);
    }

    // Memories
    const oldMemories = await getRaw('pulseos.memory.v1', []);
    if (Array.isArray(oldMemories) && oldMemories.length) {
      const migrated: Memory[] = oldMemories
        .filter((m: any) => m && m.text)
        .map((m: any) => ({
          id: m.id || `mem_${Date.now()}_${Math.random().toString(36).slice(2)}`,
          text: m.text,
          tags: m.category ? [m.category] : [],
          source: m.source || 'manual',
          confidence: m.confidence ?? 1,
          created: m.createdAt || Date.now(),
          updated: m.updatedAt || Date.now(),
        }))
        .slice(0, 500);
      await saveMemories(migrated);
    }

    // Knowledge (RAG)
    const oldRag = await getRaw('pulseos.rag_knowledge_index.v5', []);
    if (Array.isArray(oldRag) && oldRag.length) {
      const migrated: KnowledgeItem[] = oldRag
        .filter((c: any) => c && c.title && c.content)
        .map((c: any) => ({
          id: c.id || `know_${Date.now()}_${Math.random().toString(36).slice(2)}`,
          title: c.title,
          content: c.content,
          tags: c.keywords || [],
          source: c.category === 'note' ? 'note' : c.category === 'document' ? 'doc' : 'web',
          created: c.createdAt || Date.now(),
        }))
        .slice(0, 200);
      await saveKnowledge(migrated);
    }

    // Reminders
    const oldReminders = await getRaw('pulseos.reminders.v1', []);
    if (Array.isArray(oldReminders) && oldReminders.length) {
      const migrated: Reminder[] = oldReminders
        .filter((r: any) => r && r.title && r.at)
        .map((r: any) => ({
          id: r.id || `rem_${Date.now()}_${Math.random().toString(36).slice(2)}`,
          title: r.title,
          when: r.at,
          repeat: r.repeat || 'none',
          created: r.createdAt || Date.now(),
          done: r.done ?? false,
        }));
      await saveReminders(migrated);
    }

    // Tasks (from workflows)
    const oldWorkflows = await getRaw('pulseos.workflows.v1', []);
    if (Array.isArray(oldWorkflows) && oldWorkflows.length) {
      const migrated: Task[] = oldWorkflows
        .filter((w: any) => w && w.name && w.steps)
        .map((w: any) => ({
          id: w.id || `task_${Date.now()}_${Math.random().toString(36).slice(2)}`,
          title: w.name,
          trigger: w.trigger,
          steps: w.steps.map((s: any, i: number) => ({
            type: s.kind,
            label: s.label,
            config: { target: s.target, query: s.query },
          })),
          runs: 0,
          created: w.createdAt || Date.now(),
        }));
      await saveTasks(migrated);
    }

    // Computer
    const oldComputer = await getRaw('pulseos.computer.v1', null);
    if (oldComputer) {
      await saveComputer({
        status: 'idle',
        goal: '',
        url: oldComputer.url || 'https://www.google.com',
        title: oldComputer.title || 'Google',
        steps: [],
        answer: '',
      });
    }

    // Clear old keys
    await AsyncStorage.multiRemove(oldKeys);
    console.log('Migration complete!');
  } catch (e) {
    console.error('Migration failed:', e);
  }
}

// ============================================================================
// CLEAR ALL
// ============================================================================

export async function clearAllData(): Promise<void> {
  const keys = Object.values(STORAGE);
  await AsyncStorage.multiRemove(keys);
}