/**
 * Pulse OS v7 — Tab Layout
 * Four tabs: Home, Chat, Voice, Computer.
 */

import { Tabs } from 'expo-router';
import { useColors } from '@/hooks/useTheme';
import { useStore } from '@/store';
import { View, Text } from 'react-native';

const TAB_ICONS = {
  home: '🏠',
  chat: '💬',
  voice: '🎙️',
  computer: '🌐',
} as const;

export default function TabLayout() {
  const colors = useColors();
  const activeTab = useStore((s) => s.activeTab);
  const setActiveTab = useStore((s) => s.setActiveTab);

  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: {
          backgroundColor: colors.bg,
          borderTopWidth: 1,
          borderTopColor: colors.border,
          height: 60,
          paddingBottom: 4,
        },
        tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
      }}
    >
      <Tabs.Screen
        name="home"
        options={{
          title: 'Home',
          tabBarIcon: ({ focused }) => (
            <TabIcon icon={TAB_ICONS.home} focused={focused} color={colors.accent} muted={colors.muted} />
          ),
        }}
      />
      <Tabs.Screen
        name="chat"
        options={{
          title: 'Chat',
          tabBarIcon: ({ focused }) => (
            <TabIcon icon={TAB_ICONS.chat} focused={focused} color={colors.accent} muted={colors.muted} />
          ),
        }}
      />
      <Tabs.Screen
        name="voice"
        options={{
          title: 'Voice',
          tabBarIcon: ({ focused }) => (
            <TabIcon icon={TAB_ICONS.voice} focused={focused} color={colors.accent} muted={colors.muted} />
          ),
        }}
      />
      <Tabs.Screen
        name="computer"
        options={{
          title: 'Computer',
          tabBarIcon: ({ focused }) => (
            <TabIcon icon={TAB_ICONS.computer} focused={focused} color={colors.accent} muted={colors.muted} />
          ),
        }}
      />
    </Tabs>
  );
}

function TabIcon({ icon, focused, color, muted }: { icon: string; focused: boolean; color: string; muted: string }) {
  return (
    <View style={{ alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ fontSize: focused ? 26 : 22, color: focused ? color : muted }}>{icon}</Text>
      {focused && <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: color, marginTop: 2 }} />}
    </View>
  );
}