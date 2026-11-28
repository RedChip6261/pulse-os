/**
 * Pulse OS v7 — Voice Screen
 * Hands-free continuous voice loop with visual orb.
 */

import { View, Text, Pressable, StyleSheet, SafeAreaView, Animated, Easing } from 'react-native';
import { useColors } from '@/hooks/useTheme';
import { useStore } from '@/store';
import { runLocalAgent } from '@/services/ai';
import { speak, stopSpeaking, startListening, stopListening, ensureMic, claimMic, releaseMic, haptic } from '@/services/voice';
import { useNotifications } from '@/hooks/useNotifications';
import { uid } from '@/utils/id';
import { useEffect, useRef, useState, useCallback } from 'react';

const ORB_SIZE = 140;
const ORB_COLORS = {
  idle: '#6366F1',
  listening: '#EF4444',
  thinking: '#F59E0B',
  speaking: '#10B981',
  error: '#EF4444',
};

export default function VoiceScreen() {
  const colors = useColors();
  const settings = useStore((s) => s.settings);
  const profile = useStore((s) => s.profile);
  const memories = useStore((s) => s.memories);
  const knowledge = useStore((s) => s.knowledge);
  const reminders = useStore((s) => s.reminders);
  const tasks = useStore((s) => s.tasks);
  const voice = useStore((s) => s.voice);
  const setVoiceState = useStore((s) => s.setVoiceState);
  const activeTab = useStore((s) => s.activeTab);
  const addMessage = useStore((s) => s.addMessage);
  const { scheduleReminder } = useNotifications();

  const [state, setState] = useState<'idle' | 'listening' | 'thinking' | 'speaking' | 'error'>('idle');
  const [lastReply, setLastReply] = useState('');
  const [error, setError] = useState<string | null>(null);
  const scaleAnim = useRef(new Animated.Value(1)).current;
  const pulseAnim = useRef(new Animated.Value(0)).current;
  const listeningAnim = useRef(new Animated.Value(0)).current;
  const genRef = useRef(0);
  const continuous = useRef(false);

  // Auto-start when tab becomes active
  useEffect(() => {
    if (activeTab === 'voice') {
      continuous.current = true;
      startLoop();
    } else {
      continuous.current = false;
      stopListening('voice', true);
      stopSpeaking();
      setState('idle');
    }
    return () => {
      continuous.current = false;
    };
  }, [activeTab]);

  const startLoop = async () => {
    if (!continuous.current) return;
    const ok = await ensureMic();
    if (!ok.ok) {
      setState('error');
      setError(ok.message || 'Mic unavailable');
      return;
    }
    listen();
  };

  const listen = () => {
    if (!continuous.current) return;
    setState('listening');
    setError(null);
    haptic('light');

    const thisGen = ++genRef.current;
    finalTranscript.current = '';

    const onResult = (transcript: string, isFinal: boolean) => {
      if (thisGen !== genRef.current) return;
      finalTranscript.current = transcript;
    };

    const onError = (err: string) => {
      if (thisGen !== genRef.current) return;
      if (err !== 'aborted' && err !== 'no-speech') {
        setError(err);
        setState('error');
        setTimeout(() => continuous.current && listen(), 2000);
      } else if (continuous.current) {
        listen(); // Retry on silence
      }
    };

    const onEnd = async () => {
      if (thisGen !== genRef.current) return;
      const text = finalTranscript.current.trim();
      finalTranscript.current = '';
      if (text) {
        await process(text);
      } else if (continuous.current) {
        listen();
      }
    };

    startListening('voice', settings.voiceLang, onResult, onError, onEnd, { silenceMs: 1500, continuous: false });
  };

  const process = async (text: string) => {
    if (!continuous.current) return;
    setState('thinking');
    setError(null);

    try {
      const result = await runLocalAgent(text, {
        profile, memories, knowledge, reminders, tasks,
        history: [], attachment: undefined, webEnabled: settings.webSearch !== 'off'
      });

      if (result.card?.type === 'reminder') {
        await scheduleReminder({ id: uid(), ...result.card.data, created: Date.now(), done: false });
        speak(`Reminder set for ${result.card.data.title}`, settings.voiceLang, { onDone: () => continuous.current && listen() });
        return;
      }

      if (result.text) {
        setLastReply(result.text);
        setState('speaking');
        speak(result.text, settings.voiceLang, {
          onDone: () => continuous.current && listen(),
          onStopped: () => continuous.current && listen(),
        });
      } else if (continuous.current) {
        listen();
      }
    } catch (e: any) {
      setError(e.message);
      setState('error');
      setTimeout(() => continuous.current && listen(), 2000);
    }
  };

  const onPressOrb = () => {
    if (state === 'speaking') {
      stopSpeaking();
      setState('thinking');
      genRef.current++;
    } else if (state === 'listening') {
      stopListening('voice', true);
      genRef.current++;
      setState('thinking');
    }
    haptic('medium');
  };

  // Animations
  useEffect(() => {
    if (state === 'listening') {
      Animated.loop(
        Animated.timing(listeningAnim, { toValue: 1, duration: 1000, easing: Easing.inOut(Easing.sin), useNativeDriver: true })
      ).start();
      Animated.loop(
        Animated.timing(scaleAnim, { toValue: 1.08, duration: 500, easing: Easing.inOut(Easing.sin), useNativeDriver: true })
      ).start();
    } else {
      listeningAnim.stopAnimation();
      listeningAnim.setValue(0);
      Animated.timing(scaleAnim, { toValue: state === 'speaking' ? 1.05 : 1, duration: 300, useNativeDriver: true }).start();
    }
  }, [state]);

  useEffect(() => {
    if (state === 'speaking') {
      Animated.loop(
        Animated.timing(pulseAnim, { toValue: 1, duration: 800, easing: Easing.inOut(Easing.sin), useNativeDriver: true })
      ).start();
    } else {
      pulseAnim.stopAnimation();
      pulseAnim.setValue(0);
    }
  }, [state]);

  const orbStyle = {
    transform: [
      { scale: scaleAnim },
      { scale: pulseAnim.interpolate({ inputRange: [0, 1], outputRange: [1, 1.08] }) },
    ],
    backgroundColor: ORB_COLORS[state],
    shadowColor: ORB_COLORS[state],
    shadowOpacity: 0.5,
    shadowRadius: 20,
    elevation: 10,
  };

  const waveStyle = (delay: number) => ({
    position: 'absolute' as const,
    top: -20,
    left: -20,
    right: -20,
    bottom: -20,
    borderRadius: (ORB_SIZE + 40) / 2,
    borderWidth: 2,
    borderColor: ORB_COLORS[state],
    opacity: listeningAnim.interpolate({ inputRange: [0, 1], outputRange: [0.4, 0] }),
    transform: [{ scale: listeningAnim.interpolate({ inputRange: [0, 1], outputRange: [1, 1.5] }) }],
  });

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.bg }]}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.text }]}>Hands-Free</Text>
        <Pressable onPress={() => { continuous.current = false; stopListening('voice', true); stopSpeaking(); setState('idle'); }}>
          <Text style={[styles.stopBtn, { color: colors.muted }]}>Stop</Text>
        </Pressable>
      </View>

      <View style={styles.center}>
        <Animated.View style={[styles.orb, orbStyle]}>
          {state === 'listening' && (
            <>
              <Animated.View style={waveStyle(0)} />
              <Animated.View style={waveStyle(200)} />
              <Animated.View style={waveStyle(400)} />
            </>
          )}
          <View style={styles.orbContent}>
            <Text style={[styles.orbIcon, { color: '#fff' }]}>
              {state === 'listening' ? '🎙' : state === 'thinking' ? '⚡' : state === 'speaking' ? '🔊' : state === 'error' ? '⚠' : '💤'}
            </Text>
            <Text style={[styles.orbLabel, { color: '#fff' }]}>
              {state === 'idle' ? 'Tap to start' : state === 'listening' ? 'Listening…' : state === 'thinking' ? 'Thinking…' : state === 'speaking' ? 'Speaking…' : 'Error'}
            </Text>
          </View>
        </Animated.View>

        {error && (
          <View style={[styles.errorBox, { backgroundColor: colors.danger + '20', borderColor: colors.danger }]}>
            <Text style={{ color: colors.danger }}>{error}</Text>
            <Pressable onPress={startLoop} style={styles.retryBtn}>
              <Text style={{ color: colors.text }}>Retry</Text>
            </Pressable>
          </View>
        )}

        {lastReply && state !== 'listening' && (
          <View style={[styles.replyBox, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.replyLabel, { color: colors.muted }]}>Last reply</Text>
            <Text style={[styles.replyText, { color: colors.text }]}>{lastReply}</Text>
          </View>
        )}

        <View style={[styles.hintBox, { backgroundColor: colors.surface2, borderColor: colors.border }]}>
          <Text style={{ color: colors.muted, fontSize: 13, textAlign: 'center' }}>
            Say things like: "Weather in Mumbai", "Remind me at 6pm to call", "Open YouTube", "Define serendipity", "100 USD to INR"
          </Text>
        </View>
      </View>

      <View style={styles.langRow}>
        <Text style={[styles.langLabel, { color: colors.muted }]}>Language</Text>
        <Pressable onPress={() => useStore.getState().updateSettings({ voiceLang: settings.voiceLang === 'auto' ? 'en-IN' : settings.voiceLang === 'en-IN' ? 'te-IN' : 'auto' })} style={[styles.langChip, settings.voiceLang === 'auto' && styles.langChipActive]}>
          <Text style={styles.langChipText}>Auto</Text>
        </Pressable>
        <Pressable onPress={() => useStore.getState().updateSettings({ voiceLang: 'en-IN' })} style={[styles.langChip, settings.voiceLang === 'en-IN' && styles.langChipActive]}>
          <Text style={styles.langChipText}>English</Text>
        </Pressable>
        <Pressable onPress={() => useStore.getState().updateSettings({ voiceLang: 'te-IN' })} style={[styles.langChip, settings.voiceLang === 'te-IN' && styles.langChipActive]}>
          <Text style={styles.langChipText}>Telugu</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#1F293B' },
  title: { fontSize: 18, fontWeight: '700' },
  stopBtn: { fontSize: 14, fontWeight: '600' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 },
  orb: { width: ORB_SIZE, height: ORB_SIZE, borderRadius: ORB_SIZE / 2, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  orbContent: { alignItems: 'center', zIndex: 10 },
  orbIcon: { fontSize: 40, marginBottom: 8 },
  orbLabel: { fontSize: 16, fontWeight: '600', textAlign: 'center' },
  errorBox: { marginTop: 20, padding: 16, borderRadius: 12, borderWidth: 1, width: '100%', maxWidth: 300, alignItems: 'center', gap: 10 },
  retryBtn: { paddingHorizontal: 20, paddingVertical: 8, borderRadius: 8, backgroundColor: '#EF4444' },
  replyBox: { marginTop: 20, padding: 16, borderRadius: 12, borderWidth: 1, width: '100%', maxWidth: 300 },
  replyLabel: { fontSize: 11, fontWeight: '600', marginBottom: 4 },
  replyText: { fontSize: 14, lineHeight: 20 },
  hintBox: { marginTop: 16, padding: 14, borderRadius: 12, borderWidth: 1, width: '100%', maxWidth: 300 },
  langRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingBottom: 20 },
  langLabel: { fontSize: 12, fontWeight: '600', marginRight: 8 },
  langChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20, borderWidth: 1, borderColor: '#1F293B', backgroundColor: '#182032' },
  langChipActive: { borderColor: '#6366F1', backgroundColor: 'rgba(99,102,241,0.16)' },
  langChipText: { fontSize: 11, fontWeight: '600' },
});

let finalTranscript = { current: '' };