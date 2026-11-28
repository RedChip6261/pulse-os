/**
 * Pulse OS v7 - Computer Screen
 * On-device browser with cloud fallback. WebView-based, no MJPEG stream needed.
 */

import { View, Text, TextInput, Pressable, ScrollView, StyleSheet, SafeAreaView, Platform, ActivityIndicator } from 'react-native';
import { WebView } from 'react-native-webview';
import { useColors } from '@/hooks/useTheme';
import { useStore } from '@/store';
import { useEffect, useRef, useState, useCallback } from 'react';

export default function ComputerScreen() {
  const colors = useColors();
  const computer = useStore((s) => s.computer);
  const browserTabs = useStore((s) => s.browserTabs);
  const activeBrowserTab = useStore((s) => s.activeBrowserTab);
  const setComputerState = useStore((s) => s.setComputerState);
  const setActiveBrowserTab = useStore((s) => s.setActiveBrowserTab);
  const addBrowserTab = useStore((s) => s.addBrowserTab);
  const removeBrowserTab = useStore((s) => s.removeBrowserTab);
  const updateBrowserTab = useStore((s) => s.updateBrowserTab);

  const webViewRef = useRef<WebView>(null);
  const [loading, setLoading] = useState(false);
  const [canGoBack, setCanGoBack] = useState(false);
  const [canGoForward, setCanGoForward] = useState(false);
  const [showTabs, setShowTabs] = useState(false);
  const [webViewKey, setWebViewKey] = useState(0);

  // Load pending goal from chat handoff
  useEffect(() => {
    if (computer.goal && computer.status === 'running') {
      runLocalTask(computer.goal);
    }
  }, [computer.goal]);

  const runLocalTask = async (goal: string) => {
    setLoading(true);
    setComputerState({ status: 'running', goal, steps: [] });

    try {
      const parsed = parseGoal(goal);
      let url = parsed.startUrl;

      // Determine starting site
      if (url.includes('google.com')) {
        if (/\b(play|watch|video|song|trailer|music)\b/i.test(goal)) url = 'https://m.youtube.com';
        else if (/\b(price|deal|shop|headphones|laptop|phone|shoes|sneakers)\b/i.test(goal)) url = 'https://www.amazon.in';
        else if (/\b(flipkart)\b/i.test(goal)) url = 'https://www.flipkart.com';
      }

      addStep('navigate', `Opening ${new URL(url).hostname}`);
      await navigateTo(url);

      if (parsed.searchQuery) {
        await searchOnPage(parsed.searchQuery);
      }

      if (parsed.wantsOpenResult) {
        await clickFirstResult(parsed.clickHint);
      }

      const summary = await extractSummary();
      setComputerState({
        status: 'done',
        answer: summary,
        steps: [...computer.steps, { n: computer.steps.length + 1, action: 'done', detail: 'Task complete', ts: Date.now() }]
      });
    } catch (e: any) {
      setComputerState({ status: 'error', error: e.message });
    } finally {
      setLoading(false);
    }
  };

  const parseGoal = (goal: string) => {
    const lower = goal.toLowerCase();
    let startUrl = 'https://www.google.com';
    let searchQuery = '';
    let wantsOpenResult = false;
    let clickHint = '';

    if (/\b(open|go to|visit)\s+(\S+)/i.test(goal)) {
      const match = goal.match(/\b(open|go to|visit)\s+(\S+)/i);
      if (match) startUrl = match[2].includes('.') ? `https://${match[2]}` : `https://www.google.com/search?q=${encodeURIComponent(match[2])}`;
    }

    if (/\b(search|find|look up)\s+(?:for\s+)?(.+?)(?:\s+(?:on|in)\s+(\S+))?$/i.test(goal)) {
      const match = goal.match(/\b(search|find|look up)\s+(?:for\s+)?(.+?)(?:\s+(?:on|in)\s+(\S+))?$/i);
      if (match) {
        searchQuery = match[2].trim();
        if (match[3]) {
          const site = match[3].toLowerCase();
          if (site.includes('amazon')) startUrl = 'https://www.amazon.in';
          else if (site.includes('youtube')) startUrl = 'https://m.youtube.com';
          else if (site.includes('flipkart')) startUrl = 'https://www.flipkart.com';
          else if (site.includes('wikipedia')) startUrl = 'https://en.wikipedia.org';
        }
      }
    }

    wantsOpenResult = /\b(open|click|select)\s+(?:the\s+)?(?:first|result|link)/i.test(lower) || !!searchQuery;
    clickHint = goal;

    return { startUrl, searchQuery, wantsOpenResult, clickHint };
  };

  const navigateTo = (url: string): Promise<void> => {
    return new Promise((resolve) => {
      webViewRef.current?.injectJavaScript(`window.location.href = "${url}"`);
      const checkLoad = setInterval(() => {
        // URL tracking is done via onNavigationStateChange
        // We'll just wait a reasonable time and resolve
      }, 200);
      setTimeout(() => { clearInterval(checkLoad); resolve(); }, 8000);
    });
  };

  const searchOnPage = async (query: string) => {
    addStep('search', `Searching for "${query}"`);

    // Try direct search URL first
    const currentUrl = computer.url || 'https://www.google.com';
    let searchUrl = currentUrl;

    if (currentUrl.includes('amazon.')) searchUrl = `https://www.amazon.in/s?k=${encodeURIComponent(query)}`;
    else if (currentUrl.includes('flipkart.')) searchUrl = `https://www.flipkart.com/search?q=${encodeURIComponent(query)}`;
    else if (currentUrl.includes('youtube.')) searchUrl = `https://m.youtube.com/results?search_query=${encodeURIComponent(query)}`;
    else if (currentUrl.includes('wikipedia.')) searchUrl = `https://en.wikipedia.org/w/index.php?search=${encodeURIComponent(query)}`;
    else searchUrl = `https://www.google.com/search?q=${encodeURIComponent(query)}`;

    await navigateTo(searchUrl);
    addStep('navigate', `Loaded results for "${query}"`);
  };

  const clickFirstResult = async (hint: string) => {
    addStep('click', 'Selecting first result');

    const js = `
      (function() {
        const links = Array.from(document.querySelectorAll('a[href]'));
        const keywords = "${hint}".toLowerCase().split(/\\s+/).filter(w => w.length > 2);
        const best = links.find(a =>
          a.offsetParent !== null &&
          keywords.some(k => a.textContent.toLowerCase().includes(k))
        ) || links.find(a => a.offsetParent !== null && a.textContent.length > 10);
        if (best) {
          best.click();
          return true;
        }
        return false;
      })();
    `;

    await webViewRef.current?.injectJavaScript(js);
    await new Promise(r => setTimeout(r, 2000));
    addStep('navigate', 'Opened result');
  };

  const extractSummary = async (): Promise<string> => {
    const js = `
      (function() {
        const text = document.body.innerText || '';
        const lines = text.split('\\n').map(l => l.trim()).filter(l => l.length > 20);
        return lines.slice(0, 10).join('\\n');
      })();
    `;

    return new Promise((resolve) => {
      webViewRef.current?.injectJavaScript(`window.ReactNativeWebView.postMessage(JSON.stringify({type: 'summary', text: ${js}}))`);
      setTimeout(() => resolve('Page loaded'), 3000);
    });
  };

  const addStep = (action: string, detail: string) => {
    const computer = useStore.getState().computer;
    setComputerState({
      ...computer,
      steps: [...computer.steps, { n: computer.steps.length + 1, action, detail, ts: Date.now() }]
    });
  };

  const onNavigationChange = (nav: any) => {
    if (nav.url) {
      updateBrowserTab(activeBrowserTab, { url: nav.url, title: nav.title || new URL(nav.url).hostname });
      setComputerState({ url: nav.url, title: nav.title || new URL(nav.url).hostname });
    }
    if (nav.canGoBack !== undefined) setCanGoBack(nav.canGoBack);
    if (nav.canGoForward !== undefined) setCanGoForward(nav.canGoForward);
  };

  const onLoadStart = () => setLoading(true);
  const onLoadEnd = () => setLoading(false);

  const handleTaskSubmit = (e?: any) => {
    const text = e?.nativeEvent?.text || '';
    if (text.trim()) {
      setComputerState({ goal: text.trim(), status: 'running' });
    }
  };

  const quickTask = (task: string) => {
    setComputerState({ goal: task, status: 'running' });
  };

  const currentTab = browserTabs.find(t => t.id === activeBrowserTab) || browserTabs[0];

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.bg }]}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <View style={[styles.statusDot, { backgroundColor: computer.status === 'running' ? colors.warn : computer.status === 'done' ? colors.good : computer.status === 'error' ? colors.danger : colors.muted }]} />
            <Text style={[styles.headerTitle, { color: colors.text }]}>Computer</Text>
            <Text style={[styles.headerStatus, { color: colors.muted }]}>{computer.status}</Text>
          </View>
          <Pressable onPress={() => setShowTabs(!showTabs)} style={styles.tabsBtn}>
            <Text style={[styles.tabsBtnText, { color: colors.text }]}>{browserTabs.length} Tabs</Text>
          </Pressable>
        </View>

        {/* Tabs Bar */}
        {showTabs && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabsContainer}>
            {browserTabs.map(tab => (
              <Pressable key={tab.id} onPress={() => {
                setActiveBrowserTab(tab.id);
                setWebViewKey(k => k + 1);
                setShowTabs(false);
              }} style={[styles.tabChip, tab.id === activeBrowserTab && styles.tabChipActive]}>
                <Text style={[styles.tabChipText, { color: tab.id === activeBrowserTab ? colors.accent : colors.text }]}>{tab.title}</Text>
                {browserTabs.length > 1 && (
                  <Pressable onPress={(e) => { e.stopPropagation(); removeBrowserTab(tab.id); }} style={styles.tabClose}>
                    <Text style={{ color: colors.muted }}>x</Text>
                  </Pressable>
                )}
              </Pressable>
            ))}
            <Pressable onPress={() => {
              const newId = Date.now();
              addBrowserTab({ title: 'New Tab', url: 'https://www.google.com' });
              setActiveBrowserTab(newId);
              setShowTabs(false);
            }} style={styles.tabChip}>
              <Text style={{ color: colors.accent }}>+ New</Text>
            </Pressable>
          </ScrollView>
        )}

        {/* Task Input */}
        <View style={styles.card}>
          <TextInput
            value={computer.goal}
            onChangeText={t => setComputerState({ goal: t })}
            onSubmitEditing={handleTaskSubmit}
            placeholder='Command: "Search Amazon for headphones", "Open YouTube and play music", "Read this page"'
            placeholderTextColor={colors.muted}
            style={[styles.taskInput, { backgroundColor: colors.surface2, borderColor: colors.border, color: colors.text }]}
            multiline
          />
          <View style={styles.taskButtons}>
            <Pressable onPress={handleTaskSubmit} disabled={loading || computer.status === 'running'} style={[styles.primaryBtn, { backgroundColor: colors.accent }, loading && { opacity: 0.5 }]}>
              <Text style={styles.btnText}>{loading ? 'Working...' : computer.status === 'running' ? 'Running...' : 'Run'}</Text>
            </Pressable>
            {computer.status === 'running' && (
              <Pressable onPress={() => { webViewRef.current?.stopLoading?.(); setComputerState({ status: 'idle' }); }} style={[styles.secondaryBtn, { backgroundColor: colors.danger }]}>
                <Text style={styles.btnText}>Stop</Text>
              </Pressable>
            )}
          </View>
        </View>

        {/* Quick Tasks */}
        <View style={styles.quickTasks}>
          {QUICK_TASKS.map(q => (
            <Pressable key={q.label} onPress={() => quickTask(q.task)} style={styles.quickChip}>
              <Text style={[styles.quickChipText, { color: colors.text }]}>{q.label}</Text>
            </Pressable>
          ))}
        </View>

        {/* WebView */}
        <View style={styles.webviewContainer}>
          {loading && <ActivityIndicator style={styles.loadingOverlay} color={colors.accent} size="large" />}
          <WebView
            ref={webViewRef}
            key={webViewKey}
            source={{ uri: currentTab?.url || 'https://www.google.com' }}
            onNavigationStateChange={onNavigationChange}
            onLoadStart={onLoadStart}
            onLoadEnd={onLoadEnd}
            onMessage={e => {}}
            style={{ flex: 1 }}
            javaScriptEnabled
            domStorageEnabled
            allowsBackForwardNavigationGestures
            mixedContentMode="always"
            androidLayerType="hardware"
            originWhitelist={['*']}
          />
        </View>

        {/* Navigation Bar */}
        <View style={styles.navBar}>
          <Pressable onPress={() => webViewRef.current?.goBack?.()} disabled={!canGoBack} style={[styles.navBtn, !canGoBack && { opacity: 0.4 }]}>
            <Text style={[styles.navBtnText, { color: colors.text }]}>&#60;</Text>
          </Pressable>
          <Pressable onPress={() => webViewRef.current?.goForward?.()} disabled={!canGoForward} style={[styles.navBtn, !canGoForward && { opacity: 0.4 }]}>
            <Text style={[styles.navBtnText, { color: colors.text }]}>&#62;</Text>
          </Pressable>
          <Pressable onPress={() => webViewRef.current?.reload()} style={styles.navBtn}>
            <Text style={[styles.navBtnText, { color: colors.text }]}>↻</Text>
          </Pressable>
        </View>

        {/* Status / Answer */}
        {computer.status === 'done' && computer.answer && (
          <View style={[styles.answerCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.answerTitle, { color: colors.text }]}>Result</Text>
            <Text style={[styles.answerText, { color: colors.text }]}>{computer.answer}</Text>
          </View>
        )}

        {computer.status === 'error' && computer.error && (
          <View style={[styles.answerCard, { backgroundColor: colors.danger + '20', borderColor: colors.danger }]}>
            <Text style={[styles.answerTitle, { color: colors.danger }]}>Error</Text>
            <Text style={[styles.answerText, { color: colors.text }]}>{computer.error}</Text>
          </View>
        )}

        {/* Steps */}
        {computer.steps.length > 0 && (
          <View style={[styles.stepsCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.stepsTitle, { color: colors.text }]}>Steps</Text>
            {computer.steps.slice(-10).map(s => (
              <Text key={s.n} style={[styles.step, { color: colors.muted }]}>
                <Text style={{ color: colors.accent, fontWeight: '600' }}>{s.action}</Text> {s.detail}
              </Text>
            ))}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const QUICK_TASKS = [
  { label: 'Amazon Headphones', task: 'Search Amazon for wireless headphones deals' },
  { label: 'YouTube AI Demos', task: 'Open YouTube and search AI agent demos' },
  { label: 'Flipkart Phones', task: 'Search Flipkart for best 5G smartphones' },
  { label: 'Wikipedia AI', task: 'Search Wikipedia for autonomous agents' },
  { label: 'Tech News', task: 'Search Google News for latest AI technology' },
];

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { padding: 14, gap: 12, paddingBottom: 40 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  headerTitle: { fontSize: 18, fontWeight: '700' },
  headerStatus: { fontSize: 12, fontWeight: '600', textTransform: 'capitalize' },
  tabsBtn: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, borderWidth: 1, borderColor: '#1F293B', backgroundColor: '#182032' },
  tabsBtnText: { fontSize: 11, fontWeight: '600' },
  tabsContainer: { flexDirection: 'row', gap: 8, paddingBottom: 8 },
  tabChip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 16, borderWidth: 1, borderColor: '#1F293B', backgroundColor: '#182032' },
  tabChipActive: { borderColor: '#6366F1', backgroundColor: 'rgba(99,102,241,0.16)' },
  tabChipText: { fontSize: 12, fontWeight: '600', maxWidth: 120 },
  tabClose: { padding: 2 },
  card: { backgroundColor: '#111622', borderRadius: 14, borderWidth: 1, borderColor: '#1F293B', padding: 12, gap: 8 },
  taskInput: { borderRadius: 10, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, minHeight: 80 },
  taskButtons: { flexDirection: 'row', gap: 8 },
  primaryBtn: { flex: 1, borderRadius: 10, paddingVertical: 11, alignItems: 'center' },
  secondaryBtn: { flex: 1, borderRadius: 10, paddingVertical: 11, alignItems: 'center', borderWidth: 1 },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  quickTasks: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  quickChip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20, borderWidth: 1, borderColor: '#1F293B', backgroundColor: '#182032' },
  quickChipText: { fontSize: 12, fontWeight: '600' },
  webviewContainer: { height: 500, borderRadius: 14, overflow: 'hidden', borderWidth: 1, borderColor: '#1F293B', position: 'relative' },
  loadingOverlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(9,12,18,0.8)', zIndex: 10 },
  navBar: { flexDirection: 'row', gap: 8, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: '#111622', borderRadius: 12, borderWidth: 1, borderColor: '#1F293B', marginTop: 8 },
  navBtn: { width: 44, height: 44, borderRadius: 10, backgroundColor: '#182032', borderWidth: 1, borderColor: '#1F293B', alignItems: 'center', justifyContent: 'center' },
  navBtnText: { fontSize: 18, fontWeight: '700' },
  answerCard: { padding: 14, borderRadius: 12, borderWidth: 1, marginTop: 8 },
  answerTitle: { fontSize: 14, fontWeight: '700', marginBottom: 6 },
  answerText: { fontSize: 14, lineHeight: 20 },
  stepsCard: { padding: 14, borderRadius: 12, borderWidth: 1, marginTop: 8 },
  stepsTitle: { fontSize: 14, fontWeight: '700', marginBottom: 8 },
  step: { fontSize: 12, lineHeight: 18, marginTop: 3 },
});