/**
 * Pulse OS v7 - Settings Modal
 * All settings in one scrollable screen.
 */

import { View, Text, TextInput, Pressable, ScrollView, StyleSheet, Switch, SafeAreaView, Modal, Alert } from 'react-native';
import { useColors } from '@/hooks/useTheme';
import { useStore } from '@/store';
import { Platform, Linking } from 'react-native';
import * as Application from 'expo-application';
import * as FileSystem from 'expo-file-system';
import * as IntentLauncher from 'expo-intent-launcher';
import { uid } from '@/utils/id';
import { useState } from 'react';

interface UpdateInfo {
  available: boolean;
  currentBuild: number;
  latestBuild: number;
  sizeBytes: number;
  notes?: string;
  downloadUrl?: string;
}

export default function SettingsModal() {
  const colors = useColors();
  const settings = useStore((s) => s.settings);
  const profile = useStore((s) => s.profile);
  const memories = useStore((s) => s.memories);
  const knowledge = useStore((s) => s.knowledge);
  const reminders = useStore((s) => s.reminders);
  const tasks = useStore((s) => s.tasks);
  const updateSettings = useStore((s) => s.updateSettings);
  const updateProfile = useStore((s) => s.updateProfile);
  const addMemory = useStore((s) => s.addMemory);
  const deleteMemory = useStore((s) => s.deleteMemory);
  const addKnowledge = useStore((s) => s.addKnowledge);
  const deleteKnowledge = useStore((s) => s.deleteKnowledge);
  const addReminder = useStore((s) => s.addReminder);
  const deleteReminder = useStore((s) => s.deleteReminder);
  const addTask = useStore((s) => s.addTask);
  const deleteTask = useStore((s) => s.deleteTask);
  const [modalVisible, setModalVisible] = useState(true);
  const [newMemory, setNewMemory] = useState('');
  const [noteTitle, setNoteTitle] = useState('');
  const [noteBody, setNoteBody] = useState('');
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);
  const [taskName, setTaskName] = useState('');
  const [taskTrigger, setTaskTrigger] = useState('');
  const [taskSteps, setTaskSteps] = useState<string[]>(['']);

  const version = Application.nativeApplicationVersion || '7.0.0';
  const build = Application.nativeBuildVersion || '37';

  const close = () => setModalVisible(false);

  const handleCheckUpdate = async () => {
    setCheckingUpdate(true);
    try {
      const res = await fetch('https://api.github.com/repos/yourusername/pulse-os/releases/latest');
      if (res.ok) {
        const data = await res.json();
        const latestBuild = parseInt(data.tag_name?.replace('v', '') || '0');
        if (latestBuild > parseInt(build)) {
          setUpdateInfo({
            available: true,
            currentBuild: parseInt(build),
            latestBuild,
            sizeBytes: data.assets?.[0]?.size || 0,
            notes: data.body,
            downloadUrl: data.assets?.[0]?.browser_download_url,
          });
        } else {
          setUpdateInfo({ available: false, currentBuild: parseInt(build), latestBuild: parseInt(build), sizeBytes: 0 });
        }
      }
    } catch (e) {
      console.error('Update check failed:', e);
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleUpdate = async () => {
    if (!updateInfo?.downloadUrl) return;
    try {
      const uri = `${FileSystem.cacheDirectory}update.apk`;
      await FileSystem.downloadAsync(updateInfo.downloadUrl, uri);
      if (Platform.OS === 'android') {
        await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
          data: uri,
          type: 'application/vnd.android.package-archive',
        });
      }
    } catch (e: any) {
      Alert.alert('Update failed', e.message);
    }
  };

  const MODELS = [
    { id: 'gemini-1.5-flash-latest', label: 'Flash' },
    { id: 'gemini-1.5-flash-8b-latest', label: 'Flash 8B' },
    { id: 'gemini-flash-lite-latest', label: 'Flash Lite' },
  ];

  return (
    <Modal visible={modalVisible} animationType="slide" onRequestClose={close}>
      <SafeAreaView style={[styles.root, { backgroundColor: colors.bg }]}>
        <View style={styles.header}>
          <Text style={[styles.title, { color: colors.text }]}>Settings</Text>
          <Pressable onPress={close} style={styles.closeBtn}>
            <Text style={[styles.closeBtnText, { color: colors.text }]}>Done</Text>
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {/* AI Settings */}
          <Section title="AI Assistant">
            <LabeledInput label="Gemini API Key" value={settings.apiKey} onChange={t => updateSettings({ apiKey: t })} placeholder="AIza..." secure />

            <Label style={styles.label}>Model</Label>
            <View style={styles.chipRow}>
              {MODELS.map(m => (
                <Pressable key={m.id} onPress={() => updateSettings({ model: m.id })} style={[styles.chip, settings.model === m.id && styles.chipActive]}>
                  <Text style={styles.chipText}>{m.label}</Text>
                </Pressable>
              ))}
            </View>

            <Label style={styles.label}>Mode</Label>
            <View style={styles.chipRow}>
              {(['local', 'cloud'] as const).map((m: 'local' | 'cloud') => (
                <Pressable key={m} onPress={() => updateSettings({ agentMode: m })} style={[styles.chip, settings.agentMode === m && styles.chipActive]}>
                  <Text style={styles.chipText}>{m === 'local' ? 'Local' : 'Cloud'}</Text>
                </Pressable>
              ))}
            </View>

            <Label style={styles.label}>Web Search</Label>
            <View style={styles.chipRow}>
              {(['auto', 'on', 'off'] as const).map((m: 'auto' | 'on' | 'off') => (
                <Pressable key={m} onPress={() => updateSettings({ webSearch: m })} style={[styles.chip, settings.webSearch === m && styles.chipActive]}>
                  <Text style={styles.chipText}>{m === 'auto' ? 'Auto' : m === 'on' ? 'Always' : 'Off'}</Text>
                </Pressable>
              ))}
            </View>
          </Section>

          {/* Voice Settings */}
          <Section title="Voice">
            <Row>
              <Text style={[styles.rowLabel, { color: colors.text }]}>Read replies aloud</Text>
              <Switch value={settings.voiceOn} onValueChange={v => { if (!v) useStore.getState().setVoiceState({ speaking: false }); updateSettings({ voiceOn: v }); }} thumbColor="#fff" trackColor={{ false: colors.border, true: colors.accent }} />
            </Row>
            <Label style={styles.label}>Language</Label>
            <View style={styles.chipRow}>
              {(['auto', 'en-IN', 'te-IN'] as const).map((m: 'auto' | 'en-IN' | 'te-IN') => (
                <Pressable key={m} onPress={() => updateSettings({ voiceLang: m })} style={[styles.chip, settings.voiceLang === m && styles.chipActive]}>
                  <Text style={styles.chipText}>{m === 'auto' ? 'Auto' : m === 'en-IN' ? 'English' : 'Telugu'}</Text>
                </Pressable>
              ))}
            </View>
            <Row>
              <Text style={[styles.rowLabel, { color: colors.text }]}>Haptics</Text>
              <Switch value={settings.haptics} onValueChange={v => updateSettings({ haptics: v })} thumbColor="#fff" trackColor={{ false: colors.border, true: colors.accent }} />
            </Row>
          </Section>

          {/* Memory */}
          <Section title={`Memory (${memories.length})`}>
            <Row>
              <Text style={[styles.rowLabel, { color: colors.text }]}>Auto-learn from chat</Text>
              <Switch value={settings.memoryAuto} onValueChange={v => updateSettings({ memoryAuto: v })} thumbColor="#fff" trackColor={{ false: colors.border, true: colors.accent }} />
            </Row>
            <Text style={[styles.helpText, { color: colors.muted }]}>Pulse remembers facts you mention. Stored locally on device.</Text>
            <View style={styles.inputRow}>
              <TextInput value={newMemory} onChangeText={setNewMemory} placeholder="Add a fact (e.g. I am vegetarian)" placeholderTextColor={colors.muted} style={[styles.input, { flex: 1, backgroundColor: colors.surface2, borderColor: colors.border, color: colors.text }]} />
              <Pressable onPress={() => { if (newMemory.trim()) { addMemory({ id: uid(), text: newMemory.trim(), tags: [], source: 'manual', confidence: 1, created: Date.now(), updated: Date.now() }); setNewMemory(''); }} } style={[styles.addBtn, { backgroundColor: colors.accent }]}>
                <Text style={styles.addBtnText}>Add</Text>
              </Pressable>
            </View>
            {memories.slice(0, 10).map(m => (
              <View key={m.id} style={styles.listItem}>
                <Text style={[styles.listItemText, { color: colors.text }]}>{m.text}</Text>
                <Pressable onPress={() => deleteMemory(m.id)} style={styles.deleteBtn}>
                  <Text style={{ color: colors.danger, fontSize: 11 }}>Delete</Text>
                </Pressable>
              </View>
            ))}
            {memories.length > 10 && <Text style={{ color: colors.cyan, fontSize: 12, marginTop: 8 }}>+ {memories.length - 10} more</Text>}
          </Section>

          {/* Knowledge / Notes */}
          <Section title={`Saved Notes (${knowledge.length})`}>
            <TextInput value={noteTitle} onChangeText={setNoteTitle} placeholder="Note title" placeholderTextColor={colors.muted} style={[styles.input, { backgroundColor: colors.surface2, borderColor: colors.border, color: colors.text }]} />
            <TextInput value={noteBody} onChangeText={setNoteBody} placeholder="Details..." placeholderTextColor={colors.muted} style={[styles.input, { backgroundColor: colors.surface2, borderColor: colors.border, color: colors.text, minHeight: 80 }]} multiline />
            <Pressable onPress={() => { if (noteTitle.trim() && noteBody.trim()) { addKnowledge({ id: uid(), title: noteTitle.trim(), content: noteBody.trim(), tags: [], source: 'note', created: Date.now() }); setNoteTitle(''); setNoteBody(''); }} } style={[styles.addBtn, { backgroundColor: colors.good }]}>
              <Text style={styles.addBtnText}>Save Note</Text>
            </Pressable>
            {knowledge.slice(0, 5).map(k => (
              <View key={k.id} style={styles.listItem}>
                <Text style={[styles.listItemText, { color: colors.text }]}>{k.title}</Text>
                <Pressable onPress={() => deleteKnowledge(k.id)} style={styles.deleteBtn}>
                  <Text style={{ color: colors.danger, fontSize: 11 }}>Delete</Text>
                </Pressable>
              </View>
            ))}
          </Section>

          {/* Reminders */}
          <Section title={`Reminders (${reminders.filter(r => !r.done).length})`}>
            {reminders.filter(r => !r.done).slice(0, 5).map(r => (
              <View key={r.id} style={styles.listItem}>
                <View>
                  <Text style={[styles.listItemText, { color: colors.text }]}>{r.title}</Text>
                  <Text style={{ color: colors.muted, fontSize: 11 }}>{new Date(r.when).toLocaleString('en-IN')}</Text>
                </View>
                <Pressable onPress={() => deleteReminder(r.id)} style={styles.deleteBtn}>
                  <Text style={{ color: colors.danger, fontSize: 11 }}>Cancel</Text>
                </Pressable>
              </View>
            ))}
            {reminders.filter(r => !r.done).length === 0 && <Text style={{ color: colors.muted }}>No upcoming reminders</Text>}
          </Section>

          {/* Workflows */}
          <Section title={`Workflows (${tasks.length})`}>
            <TextInput value={taskName} onChangeText={setTaskName} placeholder="Workflow name" placeholderTextColor={colors.muted} style={[styles.input, { backgroundColor: colors.surface2, borderColor: colors.border, color: colors.text }]} />
            <TextInput value={taskTrigger} onChangeText={setTaskTrigger} placeholder='Trigger phrase (e.g. "morning briefing")' placeholderTextColor={colors.muted} style={[styles.input, { backgroundColor: colors.surface2, borderColor: colors.border, color: colors.text }]} />
            <Text style={[styles.helpText, { color: colors.muted }]}>Steps (one per line, e.g. "open youtube", "search music", "remind me in 45 min to stretch")</Text>
            <TextInput value={taskSteps.join('\n')} onChangeText={t => setTaskSteps(t.split('\n'))} placeholder="Step 1\nStep 2\n..." placeholderTextColor={colors.muted} style={[styles.input, { backgroundColor: colors.surface2, borderColor: colors.border, color: colors.text, minHeight: 80 }]} multiline />
            <Pressable onPress={() => { if (taskName.trim() && taskTrigger.trim()) { addTask({ id: uid(), title: taskName.trim(), trigger: taskTrigger.trim(), steps: taskSteps.filter(s => s.trim()).map((s, i) => ({ type: 'open' as const, label: s.trim(), config: { query: s.trim() } })), runs: 0, created: Date.now() }); setTaskName(''); setTaskTrigger(''); setTaskSteps(['']); }} } style={[styles.addBtn, { backgroundColor: colors.accent }]}>
              <Text style={styles.addBtnText}>Create Workflow</Text>
            </Pressable>
            {tasks.map(t => (
              <View key={t.id} style={styles.listItem}>
                <View>
                  <Text style={[styles.listItemText, { color: colors.text }]}>{t.title}</Text>
                  <Text style={{ color: colors.muted, fontSize: 11 }}>Trigger: "{t.trigger}" · {t.steps.length} steps</Text>
                </View>
                <Pressable onPress={() => deleteTask(t.id)} style={styles.deleteBtn}>
                  <Text style={{ color: colors.danger, fontSize: 11 }}>Delete</Text>
                </Pressable>
              </View>
            ))}
          </Section>

          {/* Profile */}
          <Section title="Profile">
            <LabeledInput label="Name" value={profile.name} onChange={t => updateProfile({ name: t })} placeholder="Your name" />
            <LabeledInput label="Email" value={profile.email} onChange={t => updateProfile({ email: t })} placeholder="Email" keyboardType="email-address" />
            <LabeledInput label="Phone" value={profile.phone} onChange={t => updateProfile({ phone: t })} placeholder="Phone" keyboardType="phone-pad" />
            <LabeledInput label="Address" value={profile.address} onChange={t => updateProfile({ address: t })} placeholder="City, Area" />
          </Section>

          {/* Updates */}
          <Section title="App Updates">
            <Row>
              <View style={{ flex: 1 }}>
                <Text style={[styles.rowLabel, { color: colors.text }]}>Version</Text>
                <Text style={{ color: colors.muted, fontSize: 12 }}>{version} (build {build})</Text>
              </View>
              <Pressable onPress={handleCheckUpdate} disabled={checkingUpdate} style={[styles.checkBtn, { backgroundColor: colors.surface2, borderColor: colors.border }]}>
                <Text style={styles.checkBtnText}>{checkingUpdate ? 'Checking...' : 'Check Updates'}</Text>
              </Pressable>
            </Row>
            {updateInfo?.available && (
              <View style={styles.updateCard}>
                <Text style={[styles.updateTitle, { color: colors.text }]}>Update Available!</Text>
                <Text style={{ color: colors.muted }}>Build {updateInfo.latestBuild} (current: {updateInfo.currentBuild})</Text>
                {updateInfo.notes && <Text style={{ color: colors.muted, fontSize: 12, marginTop: 4 }}>{updateInfo.notes.slice(0, 200)}</Text>}
                <Pressable onPress={handleUpdate} style={[styles.addBtn, { backgroundColor: colors.good, marginTop: 8 }]}>
                  <Text style={styles.addBtnText}>Download & Install</Text>
                </Pressable>
              </View>
            )}
            {updateInfo && !updateInfo.available && <Text style={{ color: colors.good }}>You're on the latest version.</Text>}
            <Row>
              <Text style={[styles.rowLabel, { color: colors.text }]}>Auto-check updates</Text>
              <Switch value={settings.autoUpdates} onValueChange={v => updateSettings({ autoUpdates: v })} thumbColor="#fff" trackColor={{ false: colors.border, true: colors.accent }} />
            </Row>
          </Section>

          {/* Danger Zone */}
          <Section title="Danger Zone">
            <Pressable onPress={() => Alert.alert('Reset all data?', 'This deletes everything. Cannot be undone.', [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Reset Everything', style: 'destructive', onPress: async () => { await useStore.getState().clearMessages(); useStore.getState().clearMemories(); useStore.getState().clearKnowledge(); useStore.getState().clearReminders(); useStore.getState().clearTasks(); Alert.alert('Done', 'All data cleared'); } }
            ])} style={[styles.dangerBtn, { backgroundColor: colors.danger + '20', borderColor: colors.danger }]}>
              <Text style={{ color: colors.danger, fontWeight: '600' }}>Reset All Data</Text>
            </Pressable>
          </Section>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const colors = useColors();
  return (
    <View style={styles.section}>
      <Text style={[styles.sectionTitle, { color: colors.text }]}>{title}</Text>
      {children}
    </View>
  );
}

function Row({ children }: { children: React.ReactNode }) {
  return <View style={styles.row}>{children}</View>;
}

function Label({ children, style }: { children: React.ReactNode; style?: any }) {
  const colors = useColors();
  return <Text style={[{ color: colors.muted, fontSize: 11, fontWeight: '600', marginBottom: 4 }, style]}>{children}</Text>;
}

interface LabeledInputProps {
  label: string;
  value: string;
  onChange: (t: string) => void;
  placeholder?: string;
  secure?: boolean;
  keyboardType?: 'default' | 'email-address' | 'phone-pad' | 'numeric';
}
function LabeledInput({ label, value, onChange, placeholder, secure, keyboardType }: LabeledInputProps) {
  const colors = useColors();
  return (
    <View style={styles.labeledInput}>
      <Label>{label}</Label>
      <TextInput value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={colors.muted} secureTextEntry={secure} keyboardType={keyboardType} style={[styles.input, { backgroundColor: colors.surface2, borderColor: colors.border, color: colors.text }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#1F293B' },
  title: { fontSize: 18, fontWeight: '700' },
  closeBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20, backgroundColor: '#182032', borderWidth: 1, borderColor: '#1F293B' },
  closeBtnText: { fontSize: 13, fontWeight: '600' },
  content: { padding: 16, gap: 20, paddingBottom: 40 },
  section: { gap: 12 },
  sectionTitle: { fontSize: 16, fontWeight: '700', marginBottom: 4 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rowLabel: { fontSize: 14, fontWeight: '500' },
  labeledInput: { gap: 6 },
  input: { borderRadius: 10, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20, borderWidth: 1, borderColor: '#1F293B', backgroundColor: '#182032' },
  chipActive: { borderColor: '#6366F1', backgroundColor: 'rgba(99,102,241,0.16)' },
  chipText: { fontSize: 12, fontWeight: '600' },
  label: { color: '#8B9BB4', fontSize: 11, fontWeight: '600', marginBottom: 4 },
  helpText: { fontSize: 12, lineHeight: 18 },
  inputRow: { flexDirection: 'row', gap: 8 },
  addBtn: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10, alignItems: 'center' },
  addBtnText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  listItem: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#1F293B' },
  listItemText: { fontSize: 14, flex: 1, marginRight: 12 },
  deleteBtn: { paddingHorizontal: 8, paddingVertical: 4 },
  updateCard: { padding: 12, borderRadius: 10, backgroundColor: '#064E3B', borderWidth: 1, borderColor: '#10B981', marginTop: 8 },
  updateTitle: { fontSize: 14, fontWeight: '700' },
  checkBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8, borderWidth: 1 },
  checkBtnText: { fontSize: 12, fontWeight: '600' },
  dangerBtn: { padding: 14, borderRadius: 10, borderWidth: 1, alignItems: 'center' },
});