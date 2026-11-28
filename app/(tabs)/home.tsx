/**
 * Pulse OS v7 — Home Screen
 * Ambient dashboard: greeting, weather, quick actions, tasks, knowledge.
 */

import { View, Text, ScrollView, Pressable, StyleSheet, Image, SafeAreaView } from 'react-native';
import { useColors } from '@/hooks/useTheme';
import { useStore } from '@/store';
import { format } from 'date-fns';
import { useEffect } from 'react';
import * as Haptics from 'expo-haptics';

export default function HomeScreen() {
  const colors = useColors();
  const profile = useStore((s) => s.profile);
  const reminders = useStore((s) => s.reminders);
  const tasks = useStore((s) => s.tasks);
  const knowledge = useStore((s) => s.knowledge);
  const memories = useStore((s) => s.memories);
  const activeTab = useStore((s) => s.activeTab);
  const setActiveTab = useStore((s) => s.setActiveTab);
  const settings = useStore((s) => s.settings);
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [loadingWeather, setLoadingWeather] = useState(true);

  useEffect(() => {
    fetchWeather();
  }, []);

  async function fetchWeather() {
    try {
      const city = profile.address?.split(',')[0]?.trim() || 'Hyderabad';
      const geo = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=en&format=json`).then(r => r.json());
      const place = geo?.results?.[0];
      if (!place) return;

      const wx = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,relative_humidity_2m,apparent_temperature,wind_speed_10m,weather_code&daily=temperature_2m_max,temperature_2m_min&timezone=auto`).then(r => r.json());
      setWeather({ place, current: wx.current, daily: wx.daily });
    } catch {}
    finally { setLoadingWeather(false); }
  }

  const firstName = profile.name?.split(' ')[0] || '';
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const now = format(new Date(), 'EEEE, MMMM d');

  const nextReminder = reminders.filter(r => !r.done && r.when > Date.now())[0];
  const activeTasks = tasks.slice(0, 3);

  return (
    <SafeAreaView style={styles.root}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* Greeting + Weather */}
        <View style={styles.card}>
          <View style={styles.greetingRow}>
            <View>
              <Text style={[styles.greeting, { color: colors.text }]}>{greeting}{firstName ? `, ${firstName}` : ''}</Text>
              <Text style={[styles.date, { color: colors.muted }]}>{now}</Text>
            </View>
            {loadingWeather ? (
              <View style={styles.weatherLoading} />
            ) : weather ? (
              <View style={styles.weather}>
                <Text style={[styles.weatherTemp, { color: colors.text }]}>{Math.round(weather.current.temperature_2m)}°</Text>
                <Text style={[styles.weatherDesc, { color: colors.muted }]}>{weatherDesc(weather.current.weather_code)}</Text>
                <Text style={[styles.weatherPlace, { color: colors.muted }]}>{weather.place.name}</Text>
              </View>
            ) : null}
          </View>
        </View>

        {/* Quick Actions */}
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Quick Actions</Text>
          <View style={styles.actionGrid}>
            {QUICK_ACTIONS.map(a => (
              <Pressable key={a.id} onPress={() => handleAction(a)} style={styles.actionCard} onPressIn={() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)}>
                <Text style={styles.actionIcon}>{a.icon}</Text>
                <Text style={[styles.actionLabel, { color: colors.text }]}>{a.label}</Text>
              </Pressable>
            ))}
          </View>
        </View>

        {/* Next Reminder */}
        {nextReminder && (
          <View style={styles.card}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>Next Reminder</Text>
            <View style={styles.reminderRow}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.reminderTitle, { color: colors.text }]}>{nextReminder.title}</Text>
                <Text style={[styles.reminderTime, { color: colors.muted }]}>{format(new Date(nextReminder.when), 'MMM d, h:mm a')}</Text>
              </View>
              <Pressable onPress={() => setActiveTab('chat')} style={styles.pill}>
                <Text style={styles.pillText}>Open</Text>
              </Pressable>
            </View>
          </View>
        )}

        {/* Active Tasks */}
        {activeTasks.length > 0 && (
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>Your Workflows</Text>
            <View style={styles.taskList}>
              {activeTasks.map(t => (
                <Pressable key={t.id} onPress={() => runTask(t)} style={styles.taskCard} onPressIn={() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)}>
                  <Text style={[styles.taskTitle, { color: colors.text }]}>{t.title}</Text>
                  <Text style={[styles.taskMeta, { color: colors.muted }]}>{t.steps.length} steps · Used {t.runs}×</Text>
                  <Text style={[styles.taskTrigger, { color: colors.accent }]}>Say "{t.trigger}"</Text>
                </Pressable>
              ))}
            </View>
          </View>
        )}

        {/* Stats */}
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Your Pulse</Text>
          <View style={styles.statsGrid}>
            <StatItem label="Memories" value={memories.length} color={colors.cyan} />
            <StatItem label="Notes" value={knowledge.length} color={colors.good} />
            <StatItem label="Reminders" value={reminders.filter(r => !r.done).length} color={colors.warn} />
            <StatItem label="Workflows" value={tasks.length} color={colors.accent} />
          </View>
        </View>

        {/* Recent Knowledge */}
        {knowledge.length > 0 && (
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>Recent Notes</Text>
            <View style={styles.knowledgeList}>
              {knowledge.slice(0, 3).map(k => (
                <Pressable key={k.id} style={styles.knowledgeCard}>
                  <Text style={[styles.knowledgeTitle, { color: colors.text }]}>{k.title}</Text>
                  <Text style={[styles.knowledgePreview, { color: colors.muted }]}>{k.content.slice(0, 80)}...</Text>
                </Pressable>
              ))}
            </View>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function handleAction(a: QuickAction) {
  const { setActiveTab } = useStore.getState();
  switch (a.id) {
    case 'chat': setActiveTab('chat'); break;
    case 'voice': setActiveTab('voice'); break;
    case 'computer': setActiveTab('computer'); break;
    case 'reminder':
      setActiveTab('chat');
      // Could trigger reminder creation
      break;
  }
}

async function runTask(task: any) {
  // Navigate to chat and trigger the task
  const { setActiveTab, addMessage } = useStore.getState();
  setActiveTab('chat');
  addMessage({
    id: `msg_${Date.now()}`,
    role: 'user',
    text: task.trigger,
    ts: Date.now(),
  });
}

interface WeatherData {
  place: { name: string; admin1?: string };
  current: { temperature_2m: number; apparent_temperature: number; weather_code: number; relative_humidity_2m: number; wind_speed_10m: number };
  daily: { temperature_2m_max: number[]; temperature_2m_min: number[] };
}

function weatherDesc(code: number): string {
  const map: Record<number, string> = {
    0: 'Clear skies', 1: 'Partly cloudy', 2: 'Partly cloudy', 3: 'Cloudy',
    45: 'Foggy', 48: 'Foggy', 51: 'Light drizzle', 53: 'Drizzle', 55: 'Heavy drizzle',
    61: 'Light rain', 63: 'Rain', 65: 'Heavy rain', 71: 'Snow', 73: 'Snow', 75: 'Heavy snow',
    80: 'Rain showers', 81: 'Rain showers', 82: 'Heavy showers', 95: 'Thunderstorm',
  };
  return map[code] || 'Unknown';
}

interface QuickAction { id: string; icon: string; label: string; }
const QUICK_ACTIONS: QuickAction[] = [
  { id: 'chat', icon: '💬', label: 'Chat' },
  { id: 'voice', icon: '🎙️', label: 'Voice' },
  { id: 'computer', icon: '🌐', label: 'Computer' },
  { id: 'reminder', icon: '⏰', label: 'Reminder' },
];

function StatItem({ label, value, color }: { label: string; value: number; color: string }) {
  const colors = useColors();
  return (
    <View style={styles.statCard}>
      <Text style={[styles.statValue, { color }]}>{value}</Text>
      <Text style={[styles.statLabel, { color: colors.muted }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#090C12' },
  content: { padding: 16, gap: 16, paddingBottom: 100 },
  card: { backgroundColor: '#111622', borderRadius: 16, padding: 16, borderWidth: 1, borderColor: '#1F293B' },
  greetingRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  greeting: { fontSize: 28, fontWeight: '700' },
  date: { fontSize: 14, marginTop: 4 },
  weather: { alignItems: 'flex-end' },
  weatherTemp: { fontSize: 36, fontWeight: '700' },
  weatherDesc: { fontSize: 13, textAlign: 'right' },
  weatherPlace: { fontSize: 11, textAlign: 'right', opacity: 0.7 },
  weatherLoading: { width: 60, height: 60 },
  section: { gap: 12 },
  sectionTitle: { fontSize: 16, fontWeight: '700', marginBottom: 4 },
  actionGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  actionCard: { width: '47%', aspectRatio: 1, borderRadius: 14, backgroundColor: '#182032', borderWidth: 1, borderColor: '#1F293B', alignItems: 'center', justifyContent: 'center', gap: 6 },
  actionIcon: { fontSize: 28 },
  actionLabel: { fontSize: 13, fontWeight: '600' },
  reminderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  reminderTitle: { fontSize: 15, fontWeight: '600' },
  reminderTime: { fontSize: 12, marginTop: 2 },
  pill: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: 20, backgroundColor: '#6366F1' },
  pillText: { color: '#fff', fontSize: 12, fontWeight: '600' },
  taskList: { gap: 8 },
  taskCard: { backgroundColor: '#182032', borderRadius: 12, padding: 12, borderWidth: 1, borderColor: '#1F293B' },
  taskTitle: { fontSize: 14, fontWeight: '600' },
  taskMeta: { fontSize: 11, marginTop: 2 },
  taskTrigger: { fontSize: 11, marginTop: 4, fontWeight: '600' },
  statsGrid: { flexDirection: 'row', gap: 12 },
  statCard: { flex: 1, backgroundColor: '#182032', borderRadius: 12, padding: 14, alignItems: 'center', borderWidth: 1, borderColor: '#1F293B' },
  statValue: { fontSize: 24, fontWeight: '700' },
  statLabel: { fontSize: 11, marginTop: 2 },
  knowledgeList: { gap: 8 },
  knowledgeCard: { backgroundColor: '#182032', borderRadius: 12, padding: 12, borderWidth: 1, borderColor: '#1F293B' },
  knowledgeTitle: { fontSize: 14, fontWeight: '600' },
  knowledgePreview: { fontSize: 12, marginTop: 4, lineHeight: 18 },
});

import { useState } from 'react';