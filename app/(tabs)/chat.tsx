/**
 * Pulse OS v7 — Chat Screen
 * Streaming chat with attachments, actions, voice input, local/cloud AI.
 */

import {
  View, Text, FlatList, TextInput, Pressable, KeyboardAvoidingView,
  Platform, StyleSheet, SafeAreaView, ScrollView, Modal, ActivityIndicator,
  Image, Animated, TouchableWithoutFeedback
} from 'react-native';
import { useColors } from '@/hooks/useTheme';
import { useStore } from '@/store';
import { runLocalAgent } from '@/services/ai';
import { streamGemini, completeGemini } from '@/services/ai';
import { speak, stopSpeaking, startListening, stopListening, ensureMic, haptic } from '@/services/voice';
import { uid } from '@/utils/id';
import { useEffect, useRef, useState, useCallback } from 'react';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import { useNotifications } from '@/hooks/useNotifications';

const MAX_ATTACHMENT_SIZE = 15 * 1024 * 1024;

export default function ChatScreen() {
  const colors = useColors();
  const messages = useStore((s) => s.messages);
  const settings = useStore((s) => s.settings);
  const profile = useStore((s) => s.profile);
  const memories = useStore((s) => s.memories);
  const knowledge = useStore((s) => s.knowledge);
  const reminders = useStore((s) => s.reminders);
  const tasks = useStore((s) => s.tasks);
  const addMessage = useStore((s) => s.addMessage);
  const updateMessage = useStore((s) => s.updateMessage);
  const pendingAttachment = useStore((s) => s.pendingAttachment);
  const setPendingAttachment = useStore((s) => s.setPendingAttachment);
  const activeTab = useStore((s) => s.activeTab);
  const voice = useStore((s) => s.voice);
  const setVoiceState = useStore((s) => s.setVoiceState);
  const { scheduleReminder } = useNotifications();

  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [showAttach, setShowAttach] = useState(false);
  const [attachBusy, setAttachBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const listRef = useRef<FlatList<any>>(null);
  const nearBottom = useRef(true);
  const abortRef = useRef<AbortController | null>(null);
  const finalTranscript = useRef('');

  // Scroll to bottom on new messages
  useEffect(() => {
    if (nearBottom.current && messages.length) {
      listRef.current?.scrollToEnd({ animated: true });
    }
  }, [messages.length]);

  // Voice input handlers
  useEffect(() => {
    if (voice.owner !== 'chat') return;

    const onResult = (transcript: string, isFinal: boolean) => {
      setInput(transcript);
      if (isFinal) finalTranscript.current = transcript;
    };

    const onError = (error: string) => {
      if (error !== 'aborted' && error !== 'no-speech') {
        setNotice(error);
      }
    };

    const onEnd = () => {
      setVoiceState({ listening: false, owner: null });
      const t = finalTranscript.current.trim();
      finalTranscript.current = '';
      if (t) send(t);
    };

    if (voice.listening) {
      startListening('chat', settings.voiceLang, onResult, onError, onEnd, { silenceMs: 1500 });
    }

    return () => {
      stopListening('chat', true);
    };
  }, [voice.listening, settings.voiceLang]);

  const send = useCallback(async (override?: string) => {
    const raw = (override ?? input).trim();
    const att = pendingAttachment;
    if ((!raw && !att) || busy) return;

    stopSpeaking();
    setNotice('');
    setInput('');
    setPendingAttachment(undefined);
    nearBottom.current = true;

    const text = raw || (att?.type === 'image' ? 'What is in this image?' : 'Summarize this file.');
    const userMsg = { id: uid(), role: 'user' as const, text, ts: Date.now(), attachment: att || undefined };
    addMessage(userMsg);

    // Quick handoff to computer
    if (!att && /\b(handoff|in browser|search (amazon|flipkart|youtube|wikipedia)|find deals on|compare prices on)\b/i.test(text)) {
      const goal = text.replace(/^handoff:?\s*/i, '').trim();
      const replyText = `⚡ **Handoff launched**\nDriving browser for: _"${goal}"_`;
      addMessage({ id: uid(), role: 'assistant', text: replyText, ts: Date.now() });
      useStore.getState().setActiveTab('computer');
      useStore.getState().setComputerState({ goal, status: 'running' });
      return;
    }

    // Local agent first (unless cloud mode)
    if (settings.agentMode === 'local') {
      const local = await runLocalAgent(text, {
        profile, memories, knowledge, reminders, tasks,
        history: messages, attachment: att ?? undefined, webEnabled: settings.webSearch !== 'off'
      }).catch(() => null);

      if (local?.text) {
        const actions = local.actions?.map(a => ({ ...a })) || [];
        if (local.card?.type === 'reminder') {
          addMessage({ id: uid(), role: 'assistant', text: local.text, ts: Date.now(), card: local.card });
        } else {
          addMessage({ id: uid(), role: 'assistant', text: local.text, ts: Date.now(), actions });
        }
        if (settings.voiceOn) speak(local.text, settings.voiceLang);
        return;
      }
    }

    // Cloud Gemini
    if (!settings.apiKey.trim()) {
      const fallback = await runLocalAgent(text, {
        profile, memories, knowledge, reminders, tasks,
        history: messages, attachment: att ?? undefined, webEnabled: settings.webSearch !== 'off'
      });
      addMessage({ id: uid(), role: 'assistant', text: fallback.text, ts: Date.now(), actions: fallback.actions });
      return;
    }

    const botId = uid();
    addMessage({ id: botId, role: 'assistant', text: '', ts: Date.now(), streaming: true });
    setBusy(true);

    const ctrl = new AbortController();
    abortRef.current = ctrl;

    const history = messages.slice(-20).map(m => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.text }]
    }));

    const knowledgeContext = knowledge.length
      ? 'User Knowledge:\n' + knowledge.slice(0, 3).map(k => `- ${k.title}: ${k.content}`).join('\n')
      : '';

    const memoryContext = memories.length
      ? 'Memory:\n' + memories.slice(0, 5).map(m => `- ${m.text}`).join('\n')
      : '';

    const system = `You are Pulse, a helpful assistant on Android (India, IST). Be concise, 1-3 sentences. Use markdown lightly. ${knowledgeContext} ${memoryContext}`.trim();

    try {
      let fullText = '';
      const search = settings.webSearch === 'on' || (settings.webSearch === 'auto' && !att);

      if (search) {
        await streamGemini(settings.apiKey, settings.model, system, [...history, { role: 'user', parts: [{ text }] }],
          (chunk) => {
            fullText = chunk;
            updateMessage(botId, { text: chunk });
          }, true
        );
      } else {
        const { text: result, sources } = await completeGemini(settings.apiKey, settings.model, system, [...history, { role: 'user', parts: [{ text }] }], false);
        fullText = result;
        updateMessage(botId, { text: result, sources });
      }

      updateMessage(botId, { streaming: false });
      if (!ctrl.signal.aborted && settings.voiceOn) speak(fullText, settings.voiceLang);

    } catch (e: any) {
      updateMessage(botId, { role: 'assistant', text: e.message || 'Request failed', streaming: false });
    } finally {
      setBusy(false);
      abortRef.current = null;
    }
  }, [input, pendingAttachment, busy, settings, profile, memories, knowledge, reminders, tasks, messages, addMessage, updateMessage]);

  const onMic = async () => {
    if (voice.listening && voice.owner === 'chat') {
      stopListening('chat', true);
      return;
    }
    stopSpeaking();
    const ok = await ensureMic();
    if (!ok.ok) {
      setNotice(ok.message || 'Microphone unavailable');
      return;
    }
    setVoiceState({ listening: true, owner: 'chat', transcript: '' });
    haptic('light');
  };

  const attach = async (type: 'camera' | 'gallery' | 'document') => {
    setShowAttach(false);
    setAttachBusy(true);
    try {
      let result: any;
      if (type === 'camera') {
        result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.8, base64: true });
      } else if (type === 'gallery') {
        result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8, base64: true });
      } else {
        result = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
      }

      if (!result.canceled && result.assets?.[0]) {
        const asset = result.assets[0];
        if (asset.fileSize && asset.fileSize > MAX_ATTACHMENT_SIZE) {
          setNotice('File too large (max 15 MB)');
          return;
        }
        setPendingAttachment({
          id: uid(),
          type: asset.mimeType?.startsWith('image/') ? 'image' : 'file',
          name: asset.fileName || asset.uri.split('/').pop() || 'file',
          mime: asset.mimeType || 'application/octet-stream',
          size: asset.fileSize || 0,
          uri: asset.uri,
          data: asset.base64 || undefined,
        });
      }
    } catch (e: any) {
      setNotice(e.message || 'Failed to attach');
    } finally {
      setAttachBusy(false);
    }
  };

  const confirmReminder = async (msgId: string, draft: any) => {
    const notificationId = await scheduleReminder({ id: uid(), ...draft, created: Date.now(), done: false });
    updateMessage(msgId, { card: { ...draft, type: 'reminder', status: 'set' } });
  };

  const renderItem = ({ item }: { item: any }) => (
    <MessageBubble
      item={item}
      colors={colors}
      onAction={async (a: any) => {
        if (a.type === 'remind' && item.card) {
          await confirmReminder(item.id, item.card.data);
        }
      }}
      onConfirmReminder={confirmReminder}
    />
  );

  const canSend = !busy && (input.trim() || pendingAttachment);

  return (
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <FlatList
        ref={listRef}
        data={messages}
        keyExtractor={m => m.id}
        renderItem={renderItem}
        contentContainerStyle={styles.listContent}
        onScroll={e => { nearBottom.current = e.nativeEvent.contentOffset.y > e.nativeEvent.contentSize.height - e.nativeEvent.layoutMeasurement.height - 100; }}
        scrollEventThrottle={32}
        removeClippedSubviews
        initialNumToRender={12}
        maxToRenderPerBatch={8}
        windowSize={9}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={<EmptyState profile={profile} onQuickSend={send} />}
      />

      {notice && <View style={[styles.notice, { backgroundColor: colors.warn + '20', borderColor: colors.warn }]}><Text style={{ color: colors.text }}>{notice}</Text></View>}

      {pendingAttachment && (
        <View style={[styles.attachBar, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          {pendingAttachment.type === 'image' ? <Image source={{ uri: pendingAttachment.uri }} style={styles.attachThumb} /> : <View style={styles.fileIcon}><Text style={{ color: colors.text, fontSize: 11, fontWeight: '700' }}>{pendingAttachment.name.split('.').pop()?.toUpperCase().slice(0, 4)}</Text></View>}
          <View style={{ flex: 1 }}><Text style={{ color: colors.text }}>{pendingAttachment.name}</Text><Text style={{ color: colors.muted, fontSize: 11 }}>{(pendingAttachment.size / 1024).toFixed(1)} KB</Text></View>
          <Pressable onPress={() => setPendingAttachment(null)}><Text style={{ color: colors.danger, fontWeight: '700' }}>✕</Text></Pressable>
        </View>
      )}

      <View style={styles.chipRow}>
        <Pressable onPress={() => useStore.getState().updateSettings({ agentMode: settings.agentMode === 'local' ? 'cloud' : 'local' })} style={[styles.chip, settings.agentMode === 'local' && styles.chipActive]}>
          <Text style={styles.chipText}>{settings.agentMode === 'local' ? '⚡ Local' : '☁️ Cloud'}</Text>
        </Pressable>
        <Pressable onPress={() => useStore.getState().updateSettings({ webSearch: settings.webSearch === 'auto' ? 'on' : settings.webSearch === 'on' ? 'off' : 'auto' })} style={[styles.chip, settings.webSearch === 'on' && styles.chipActive]}>
          <Text style={styles.chipText}>🌐 {settings.webSearch === 'auto' ? 'Auto' : settings.webSearch === 'on' ? 'On' : 'Off'}</Text>
        </Pressable>
        <Pressable onPress={() => { if (settings.voiceOn) stopSpeaking(); useStore.getState().updateSettings({ voiceOn: !settings.voiceOn }); }} style={[styles.chip, settings.voiceOn && styles.chipActive]}>
          <Text style={styles.chipText}>{settings.voiceOn ? '🔊 Read' : '🔇 Silent'}</Text>
        </Pressable>
      </View>

      <View style={styles.composer}>
        <Pressable onPress={() => setShowAttach(true)} disabled={attachBusy} style={styles.circleBtn}>
          {attachBusy ? <ActivityIndicator size="small" color={colors.text} /> : <Text style={styles.circleBtnText}>+</Text>}
        </Pressable>
        <TextInput
          value={input}
          onChangeText={setInput}
          placeholder={voice.listening && voice.owner === 'chat' ? 'Listening…' : 'Message Pulse…'}
          placeholderTextColor={voice.listening ? colors.danger : colors.muted}
          style={[styles.composerInput, { backgroundColor: colors.surface, borderColor: colors.border, color: colors.text }]}
          multiline
        />
        <Pressable onPress={onMic} style={[styles.circleBtn, voice.listening && voice.owner === 'chat' && { borderColor: colors.danger, backgroundColor: colors.danger + '20' }]}>
          <Text style={{ fontSize: 16, color: colors.text }}>{voice.listening && voice.owner === 'chat' ? '■' : '🎙'}</Text>
        </Pressable>
        {busy ? (
          <Pressable onPress={() => { abortRef.current?.abort(); stopSpeaking(); setBusy(false); }} style={[styles.sendBtn, { backgroundColor: colors.danger }]}>
            <Text style={styles.sendText}>■</Text>
          </Pressable>
        ) : (
          <Pressable onPress={() => send()} disabled={!canSend} style={[styles.sendBtn, !canSend && { opacity: 0.5 }]}>
            <Text style={styles.sendText}>↑</Text>
          </Pressable>
        )}
      </View>

      <Modal visible={showAttach} animationType="slide" transparent onRequestClose={() => setShowAttach(false)}>
        <TouchableWithoutFeedback onPress={() => setShowAttach(false)}>
          <View style={styles.modalBackdrop}>
            <View style={[styles.sheet, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={[styles.sheetTitle, { color: colors.text }]}>Attach (max 15 MB)</Text>
              <Pressable onPress={() => attach('camera')} style={styles.sheetRow}><Text style={[styles.sheetRowText, { color: colors.text }]}>📷  Take photo</Text></Pressable>
              <Pressable onPress={() => attach('gallery')} style={styles.sheetRow}><Text style={[styles.sheetRowText, { color: colors.text }]}>🖼  Photo library</Text></Pressable>
              <Pressable onPress={() => attach('document')} style={styles.sheetRow}><Text style={[styles.sheetRowText, { color: colors.text }]}>📄  Document</Text></Pressable>
              {messages.length > 0 && (
                <Pressable onPress={() => { stopSpeaking(); useStore.getState().clearMessages(); setShowAttach(false); }} style={styles.sheetRow}>
                  <Text style={[styles.sheetRowText, { color: colors.danger }]}>New chat (clear)</Text>
                </Pressable>
              )}
            </View>
          </View>
        </TouchableWithoutFeedback>
      </Modal>
    </KeyboardAvoidingView>
  );
}

function EmptyState({ profile, onQuickSend }: { profile: any; onQuickSend: (t: string) => void }) {
  const colors = useColors();
  const firstName = profile.name?.split(' ')[0] || '';
  return (
    <View style={styles.emptyWrap}>
      <Text style={[styles.emptyTitle, { color: colors.text }]}>Hi{firstName ? `, ${firstName}` : ''}</Text>
      <Text style={[styles.emptySub, { color: colors.muted }]}>Ask anything, attach a file, or set a reminder.</Text>
      <View style={styles.suggestions}>
        {['Weather in Hyderabad', 'Search Amazon for headphones', 'Remind me at 6pm to call', 'Define serendipity', '100 USD to INR'].map(ex => (
          <Pressable key={ex} onPress={() => onQuickSend(ex)} style={styles.suggestionPill}>
            <Text style={[styles.suggestionText, { color: colors.text }]}>{ex}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function MessageBubble({ item, colors, onAction, onConfirmReminder }: any) {
  const isUser = item.role === 'user';
  return (
    <View style={{ marginBottom: 10, alignItems: isUser ? 'flex-end' : 'flex-start' }}>
      <View style={[styles.bubble, isUser ? styles.userBubble : item.role === 'error' ? styles.errorBubble : styles.botBubble, { backgroundColor: isUser ? colors.accent : item.role === 'error' ? colors.danger + '20' : colors.surface, borderColor: colors.border }]}>
        {item.attachment?.type === 'image' && <Image source={{ uri: item.attachment.uri }} style={styles.msgImage} />}
        {item.attachment?.type === 'file' && (
          <View style={styles.fileChip}><Text style={{ color: colors.danger, fontSize: 10, fontWeight: '700', backgroundColor: colors.danger + '20', paddingHorizontal: 4, paddingVertical: 2, borderRadius: 4 }}>{item.attachment.name.split('.').pop()?.toUpperCase()}</Text><Text style={{ color: colors.text, fontSize: 12 }}>{item.attachment.name}</Text></View>
        )}
        {item.streaming && !item.text ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><ActivityIndicator size="small" color={colors.cyan} /><Text style={{ color: colors.muted, fontSize: 12 }}>Thinking…</Text></View>
        ) : isUser ? (
          <Text selectable style={[styles.bubbleText, { color: colors.text }]}>{item.text}</Text>
        ) : (
          <RichText text={item.text} color={colors.text} muted={colors.muted} />
        )}

        {item.card?.type === 'reminder' && (
          <View style={[styles.reminderCard, { backgroundColor: colors.surface2, borderColor: colors.border }]}>
            <Text style={[styles.reminderTitle, { color: colors.text }]}>⏰ {item.card.data.title}</Text>
            <Text style={[styles.mutedSmall, { color: colors.muted }]}>{new Date(item.card.data.when).toLocaleString('en-IN')}</Text>
            {item.card.status === 'pending' && (
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                <Pressable onPress={() => onConfirmReminder(item.id, item.card.data)} style={[styles.smallBtn, { backgroundColor: colors.good }]}><Text style={styles.smallBtnText}>Set</Text></Pressable>
                <Pressable onPress={() => onAction(item.id)} style={styles.smallBtn}><Text style={styles.smallBtnText}>Cancel</Text></Pressable>
              </View>
            )}
            {item.card.status === 'set' && <Text style={{ color: colors.good, fontSize: 12, marginTop: 6 }}>✓ Reminder set</Text>}
          </View>
        )}
      </View>

      {item.actions?.length && (
        <View style={styles.actionRow}>
          {item.actions.map((a: any, i: number) => (
            <Pressable key={i} onPress={() => onAction(a)} style={[styles.actionChip, { backgroundColor: colors.accent + '20', borderColor: colors.accent }]}>
              <Text style={[styles.actionText, { color: colors.text }]}>{a.label}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

function RichText({ text, color, muted }: { text: string; color: string; muted: string }) {
  const parts = text.split(/(\*\*[^*\n]+\*\*)/g);
  return (
    <Text selectable style={{ color, fontSize: 15, lineHeight: 21 }}>
      {parts.map((p, i) => /^\*\*[^*]+\*\*$/.test(p) ? (
        <Text key={i} style={{ fontWeight: '700', color }}>{p.slice(2, -2)}</Text>
      ) : (
        p.replace(/^\s*[-•]\s+/gm, '• ').replace(/^#{1,6}\s+/gm, '')
      ))}
    </Text>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#090C12' },
  listContent: { padding: 14, paddingBottom: 20, flexGrow: 1 },
  emptyWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 },
  emptyTitle: { fontSize: 26, fontWeight: '700', marginBottom: 8 },
  emptySub: { fontSize: 14, textAlign: 'center', lineHeight: 20, marginBottom: 20 },
  suggestions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 },
  suggestionPill: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 18, borderWidth: 1 },
  suggestionText: { fontSize: 12, fontWeight: '500' },
  bubble: { maxWidth: '86%', paddingHorizontal: 14, paddingVertical: 10, borderRadius: 16 },
  userBubble: { borderBottomRightRadius: 4 },
  botBubble: { borderWidth: 1, borderBottomLeftRadius: 4 },
  errorBubble: { borderWidth: 1, borderBottomLeftRadius: 4 },
  bubbleText: { fontSize: 15, lineHeight: 21 },
  msgImage: { width: 200, height: 150, borderRadius: 10, marginBottom: 6 },
  fileChip: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'rgba(0,0,0,0.2)', borderRadius: 8, padding: 6, marginBottom: 6, maxWidth: 240 },
  reminderCard: { marginTop: 8, padding: 10, borderRadius: 12, borderWidth: 1 },
  reminderTitle: { fontSize: 14, fontWeight: '700', marginBottom: 2 },
  mutedSmall: { fontSize: 11, marginTop: 2 },
  smallBtn: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8, borderWidth: 1 },
  smallBtnText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6, maxWidth: '92%' },
  actionChip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, borderWidth: 1 },
  actionText: { fontSize: 12, fontWeight: '600' },
  notice: { marginHorizontal: 12, marginBottom: 6, padding: 10, borderRadius: 10, borderWidth: 1 },
  attachBar: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 8, borderTopWidth: 1 },
  attachThumb: { width: 44, height: 44, borderRadius: 8 },
  fileIcon: { width: 44, height: 44, borderRadius: 8, backgroundColor: '#182032', alignItems: 'center', justifyContent: 'center' },
  chipRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 12, paddingTop: 6 },
  chip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 14, borderWidth: 1 },
  chipActive: { borderColor: '#6366F1', backgroundColor: 'rgba(99,102,241,0.16)' },
  chipText: { fontSize: 11, fontWeight: '600' },
  composer: { flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: 12, paddingVertical: 8, gap: 8, backgroundColor: '#090C12' },
  circleBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  circleBtnText: { color: '#F8FAFC', fontSize: 20, fontWeight: '500' },
  composerInput: { flex: 1, minHeight: 40, maxHeight: 120, borderRadius: 20, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 9, fontSize: 15 },
  sendBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: '#6366F1' },
  sendText: { color: '#fff', fontSize: 17, fontWeight: '700' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: '#111622', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, gap: 4, borderTopWidth: 1 },
  sheetTitle: { fontSize: 15, fontWeight: '700', marginBottom: 4 },
  sheetRow: { paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: '#1F293B' },
  sheetRowText: { fontSize: 15, fontWeight: '500' },
});