/**
 * Pulse OS v7 — Modern Type Definitions
 * Fresh architecture: modular, type-safe, zero legacy baggage.
 */

// ============================================================================
// CORE APP STATE
// ============================================================================

export type TabId = 'home' | 'chat' | 'voice' | 'computer';
export type AgentMode = 'local' | 'cloud';
export type VoiceLang = 'auto' | 'en-IN' | 'te-IN';

export interface UserProfile {
  name: string;
  email: string;
  phone: string;
  address: string;
}

// ============================================================================
// CHAT SYSTEM
// ============================================================================

export interface Attachment {
  id: string;
  type: 'image' | 'file';
  name: string;
  mime: string;
  size: number;
  uri: string;
  data?: string; // base64 for images, text for files
}

export interface Message {
  id: string;
  role: 'user' | 'assistant' | 'system';
  text: string;
  ts: number;
  attachment?: Attachment;
  actions?: Action[];
  sources?: Source[];
  card?: Card;
  streaming?: boolean;
}

export interface Action {
  type: 'open' | 'maps' | 'call' | 'msg' | 'email' | 'remind' | 'web' | 'setting';
  label: string;
  payload: Record<string, any>;
}

export interface Source {
  title: string;
  url: string;
}

export interface Card {
  type: 'reminder' | 'confirm' | 'result';
  data: any;
}

// ============================================================================
// MEMORY & KNOWLEDGE
// ============================================================================

export interface Memory {
  id: string;
  text: string;
  tags: string[];
  source: 'auto' | 'manual' | 'voice';
  confidence: number;
  created: number;
  updated: number;
}

export interface KnowledgeItem {
  id: string;
  title: string;
  content: string;
  tags: string[];
  source: 'note' | 'doc' | 'web' | 'screen';
  created: number;
}

// ============================================================================
// REMINDERS & TASKS
// ============================================================================

export interface Reminder {
  id: string;
  title: string;
  when: number;
  repeat: 'none' | 'daily' | 'weekly' | 'monthly';
  created: number;
  done: boolean;
}

export interface Task {
  id: string;
  title: string;
  steps: TaskStep[];
  trigger: string;
  runs: number;
  created: number;
}

export interface TaskStep {
  type: 'open' | 'search' | 'remind' | 'remember' | 'speak' | 'wait' | 'command';
  label: string;
  config: Record<string, any>;
}

// ============================================================================
// SETTINGS
// ============================================================================

export interface Settings {
  // AI
  apiKey: string;
  model: string;
  agentMode: AgentMode;

  // Voice
  voiceOn: boolean;
  voiceLang: VoiceLang;
  voiceSpeed: number;

  // Features
  webSearch: 'auto' | 'on' | 'off';
  memoryAuto: boolean;
  knowledgeEnabled: boolean;
  haptics: boolean;

  // System
  autoUpdates: boolean;
  theme: 'dark' | 'light' | 'system';
  version: number;
}

export const DEFAULT_SETTINGS: Settings = {
  apiKey: '',
  model: 'gemini-1.5-flash-latest',
  agentMode: 'local',
  voiceOn: false,
  voiceLang: 'auto',
  voiceSpeed: 1.05,
  webSearch: 'auto',
  memoryAuto: true,
  knowledgeEnabled: true,
  haptics: true,
  autoUpdates: true,
  theme: 'dark',
  version: 7,
};

// ============================================================================
// COMPUTER / CLOUD BROWSER
// ============================================================================

export type BrowserMode = 'local' | 'cloud';

export interface BrowserTab {
  id: number;
  title: string;
  url: string;
  favicon?: string;
}

export interface ComputerState {
  status: 'idle' | 'running' | 'waiting' | 'done' | 'error';
  goal: string;
  url: string;
  title: string;
  steps: BrowserStep[];
  answer: string;
  question?: string;
  error?: string;
}

export interface BrowserStep {
  n: number;
  action: string;
  detail: string;
  ts: number;
}

// ============================================================================
// VOICE
// ============================================================================

export type VoiceOwner = 'chat' | 'voice' | null;

export interface VoiceState {
  listening: boolean;
  speaking: boolean;
  owner: VoiceOwner;
  transcript: string;
  error?: string;
}

// ============================================================================
// STORAGE KEYS
// ============================================================================

export const STORAGE = {
  SETTINGS: 'pulse.settings.v7',
  MESSAGES: 'pulse.messages.v7',
  MEMORY: 'pulse.memory.v7',
  KNOWLEDGE: 'pulse.knowledge.v7',
  REMINDERS: 'pulse.reminders.v7',
  TASKS: 'pulse.tasks.v7',
  PROFILE: 'pulse.profile.v7',
  COMPUTER: 'pulse.computer.v7',
  SESSIONS: 'pulse.sessions.v7',
} as const;