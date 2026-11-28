/**
 * Pulse OS v7 — Voice Service
 * Single-owner microphone policy, streaming recognition, natural TTS.
 */

import { Platform, PermissionsAndroid } from 'react-native';
import * as Speech from 'expo-speech';
import * as SpeechRecognition from 'expo-speech-recognition';
import * as Haptics from 'expo-haptics';
import type { VoiceLang, VoiceState, MicCheck } from '@/types';
import { useStore } from '@/store';

// ============================================================================
// MICROPHONE OWNERSHIP
// ============================================================================

type VoiceOwner = 'chat' | 'voice' | null;
let currentOwner: VoiceOwner = null;

export function getVoiceOwner(): VoiceOwner {
  return currentOwner;
}

export function claimMic(owner: VoiceOwner): boolean {
  if (currentOwner && currentOwner !== owner) return false;
  currentOwner = owner;
  return true;
}

export function releaseMic(owner: VoiceOwner): void {
  if (currentOwner === owner) {
    currentOwner = null;
  }
}

// ============================================================================
// PERMISSIONS & AVAILABILITY
// ============================================================================

export async function ensureMic(): Promise<MicCheck> {
  try {
    if (Platform.OS === 'android') {
      const granted = await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
      if (!granted) {
        const res = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO, {
          title: 'Microphone Permission',
          message: 'Pulse OS needs microphone access for voice commands.',
          buttonPositive: 'Allow',
          buttonNegative: 'Deny',
        });
        if (res === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) {
          return { ok: false, reason: 'blocked', message: 'Mic permission blocked. Enable in Settings.' };
        }
        if (res !== PermissionsAndroid.RESULTS.GRANTED) {
          return { ok: false, reason: 'permission', message: 'Microphone permission required.' };
        }
      }
    }

    const available = await SpeechRecognition.isRecognitionAvailable();
    if (!available) {
      return { ok: false, reason: 'unavailable', message: 'Speech recognition not available. Install Google Speech Services.' };
    }

    const perm = await SpeechRecognition.getPermissionsAsync();
    if (perm.granted) return { ok: true };
    if (!perm.canAskAgain) return { ok: false, reason: 'blocked', message: 'Permission blocked. Enable in Settings.' };

    const req = await SpeechRecognition.requestPermissionsAsync();
    return req.granted ? { ok: true } : { ok: false, reason: 'permission', message: 'Permission denied.' };
  } catch (e: any) {
    return { ok: false, reason: 'unavailable', message: e?.message || 'Speech recognition failed.' };
  }
}

// ============================================================================
// SPEECH RECOGNITION
// ============================================================================

function recognitionLang(mode: VoiceLang): string {
  return mode === 'te-IN' ? 'te-IN' : 'en-IN';
}

export function startListening(
  owner: VoiceOwner,
  mode: VoiceLang,
  onResult: (transcript: string, isFinal: boolean) => void,
  onError: (error: string) => void,
  onEnd: () => void,
  options: { silenceMs?: number; continuous?: boolean } = {}
): void {
  if (!claimMic(owner)) {
    onError('Mic busy');
    return;
  }

  Speech.stop(); // Stop TTS before listening

  SpeechRecognition.start({
    lang: recognitionLang(mode),
    interimResults: true,
    continuous: options.continuous ?? false,
    maxAlternatives: 1,
    addsPunctuation: true,
    androidIntentOptions: {
      EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS: options.silenceMs ?? 1200,
      EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS: options.silenceMs ?? 1200,
      EXTRA_LANGUAGE_MODEL: 'free_form',
    },
  });

  const listener = SpeechRecognition.addListener('result', (e: any) => {
    const transcript = e.results?.[0]?.transcript || '';
    const isFinal = e.isFinal ?? false;
    if (getVoiceOwner() === owner) {
      onResult(transcript, isFinal);
    }
  });

  const errorListener = SpeechRecognition.addListener('error', (e: any) => {
    if (getVoiceOwner() === owner) {
      onError(e.error || e.message || 'Speech error');
    }
  });

  const endListener = SpeechRecognition.addListener('end', () => {
    if (getVoiceOwner() === owner) {
      onEnd();
    }
  });

  // Store cleanup on the owner for later
  (globalThis as any).__pulse_voice_listeners = {
    [owner]: { listener, errorListener, endListener }
  };
}

export function stopListening(owner: VoiceOwner, abort = true): void {
  try {
    if (abort) SpeechRecognition.abort();
    else SpeechRecognition.stop();
  } catch {}

  const listeners = (globalThis as any).__pulse_voice_listeners?.[owner];
  if (listeners) {
    listeners.listener?.remove();
    listeners.errorListener?.remove();
    listeners.endListener?.remove();
    delete (globalThis as any).__pulse_voice_listeners[owner];
  }

  releaseMic(owner);
}

// ============================================================================
// TEXT-TO-SPEECH
// ============================================================================

function cleanForSpeech(text: string): string {
  return text
    .replace(/\n?\s*ACTIONS:[\s\S]*$/, '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[*_#>`|]/g, '')
    .replace(/^\s*[-•]\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function ttsLang(text: string, mode: VoiceLang): string {
  if (mode === 'te-IN') return 'te-IN';
  if (mode === 'en-IN') return 'en-IN';
  return /[ఀ-౿]/.test(text) ? 'te-IN' : 'en-IN';
}

export function speak(
  text: string,
  mode: VoiceLang,
  callbacks?: { onDone?: () => void; onStopped?: () => void; onError?: () => void },
  speed = 1.05
): void {
  const clean = cleanForSpeech(text);
  if (!clean) {
    callbacks?.onDone?.();
    return;
  }

  Speech.speak(clean.slice(0, 3900), {
    language: ttsLang(clean, mode),
    rate: Platform.OS === 'android' ? speed : 1.0,
    pitch: 1.0,
    onDone: callbacks?.onDone,
    onStopped: callbacks?.onStopped,
    onError: callbacks?.onError,
  });
}

export function stopSpeaking(): void {
  Speech.stop().catch(() => {});
}

// ============================================================================
// HAPTICS
// ============================================================================

export async function haptic(type: 'light' | 'medium' | 'heavy' | 'success' | 'warning' | 'error' = 'light'): Promise<void> {
  const { haptics } = useStore.getState().settings;
  if (!haptics) return;

  try {
    switch (type) {
      case 'light': await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); break;
      case 'medium': await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); break;
      case 'heavy': await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy); break;
      case 'success': await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); break;
      case 'warning': await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning); break;
      case 'error': await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error); break;
    }
  } catch {}
}