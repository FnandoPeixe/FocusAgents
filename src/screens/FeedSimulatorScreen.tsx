import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppContext } from '../context/AppContext';
import { evaluateSessionRules } from '../services/rulesEngine';
import { guideUserWithAgent } from '../services/agentsService';
import { GuideRecommendation, IntentionTag } from '../types/focusAgents';

const MOCK_POSTS = [
  { id: '1', author: 'estudiocalmo', text: 'Luz da tarde entrando na sala e um café coado sem pressa.' },
  { id: '2', author: 'notasdedesign', text: 'Pequenos espaços de respiro mudam como você lê o que está ao redor.' },
  { id: '3', author: 'leituras.curtas', text: 'Você não precisa terminar o feed inteiro para saber o que importa hoje.' },
  { id: '4', author: 'ritmo.diario', text: 'Atenção plena não é rigidez — é perceber quando o piloto automático ligou.' },
  { id: '5', author: 'caderno.aberto', text: 'Qual foi a última coisa que você abriu este app para fazer?' },
];

const INTENTIONS: IntentionTag[] = ['Relaxar', 'Inspiração', 'Tédio'];

export const FeedSimulatorScreen: React.FC<{ onCloseSimulator: () => void }> = ({
  onCloseSimulator,
}) => {
  const { apps, rules, recordSession } = useAppContext();
  const activeApp = apps.find((a) => a.monitored) || apps[0];

  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [rapidScrolls, setRapidScrolls] = useState(0);
  const [modalVisible, setModalVisible] = useState(false);
  const [alertReason, setAlertReason] = useState('');
  const [selectedIntention, setSelectedIntention] = useState<IntentionTag>('Relaxar');
  const [customInput, setCustomInput] = useState('');
  const [recommendation, setRecommendation] = useState<GuideRecommendation | null>(null);
  const [chosenActivity, setChosenActivity] = useState<string | null>(null);
  const [isLoadingGuide, setIsLoadingGuide] = useState(false);

  const lastScrollTimeRef = useRef<number>(Date.now());
  const isInterveningRef = useRef<boolean>(false);
  const requestIdRef = useRef<number>(0);
  const cooldownUntilRef = useRef<number>(0);

  useEffect(() => {
    if (modalVisible) return;
    const timer = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [modalVisible]);

  const fetchRecommendation = async (intent: IntentionTag, text: string) => {
    const currentReqId = ++requestIdRef.current;
    setIsLoadingGuide(true);
    try {
      const rec = await guideUserWithAgent({
        intention: intent,
        customText: text.trim() || undefined,
        appName: activeApp.name,
      });
      if (currentReqId === requestIdRef.current) {
        setRecommendation(rec);
      }
    } finally {
      if (currentReqId === requestIdRef.current) {
        setIsLoadingGuide(false);
      }
    }
  };

  const triggerIntervention = async (customReason?: string) => {
    if (isInterveningRef.current || modalVisible) return;
    if (Date.now() < cooldownUntilRef.current) return;

    isInterveningRef.current = true;

    const hour = new Date().getHours();
    const period = hour < 12 ? 'esta manhã' : hour < 18 ? 'esta tarde' : 'nesta noite';
    setAlertReason(
      customReason ||
        `Você está rolando há ${elapsedSeconds} segundo${elapsedSeconds === 1 ? '' : 's'} ${period}. Que tal pausar um instante?`
    );
    setChosenActivity(null);
    setModalVisible(true);
    await fetchRecommendation(selectedIntention, customInput);
  };

  const closeModal = () => {
    setRapidScrolls(0);
    setModalVisible(false);
    isInterveningRef.current = false;
    cooldownUntilRef.current = Date.now() + 30_000;
  };

  const finishSession = () => {
    const hour = new Date().getHours();
    const period = hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening';

    recordSession({
      appId: activeApp.id,
      appName: activeApp.name,
      durationMinutes: Math.max(1, Math.ceil(elapsedSeconds / 60)),
      scrollSpikes: Math.max(1, Math.floor(rapidScrolls / 3)),
      period,
    });
    closeModal();
    onCloseSimulator();
  };

  const handleScroll = () => {
    const now = Date.now();
    if (now - lastScrollTimeRef.current < 650) {
      setRapidScrolls((previous) => previous + 1);
    }
    lastScrollTimeRef.current = now;
  };

  useEffect(() => {
    if (modalVisible || isInterveningRef.current) return;
    if (Date.now() < cooldownUntilRef.current) return;

    const hour = new Date().getHours();
    const isEvening = hour >= 19 || hour < 5;

    const decision = evaluateSessionRules({
      app: activeApp,
      elapsedSeconds,
      rapidScrollCount: rapidScrolls,
      rules,
      isEvening,
    });

    if (decision.shouldIntervene) {
      triggerIntervention(decision.reason);
    }
  }, [elapsedSeconds, rapidScrolls, modalVisible, activeApp, rules]);

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={onCloseSimulator} accessibilityLabel="Fechar simulador">
          <Ionicons name="close" size={26} color="#1E2A24" />
        </Pressable>
        <Text style={styles.headerTitle}>{activeApp.name}</Text>
        <Text style={styles.timer}>{elapsedSeconds}s</Text>
      </View>

      <Pressable
        style={styles.demoTriggerBtn}
        onPress={() => triggerIntervention('Você está rolando o feed há 20 min.')}
      >
        <Ionicons name="compass-outline" size={16} color="#234832" />
        <Text style={styles.demoTriggerText}>Testar intervenção do Agente Orientador agora</Text>
      </Pressable>

      <ScrollView
        contentContainerStyle={styles.feed}
        onScroll={handleScroll}
        scrollEventThrottle={16}
      >
        {[...MOCK_POSTS, ...MOCK_POSTS].map((post, idx) => (
          <View key={`${post.id}-${idx}`} style={styles.post}>
            <Text style={styles.author}>@{post.author}</Text>
            <Text style={styles.postText}>{post.text}</Text>
          </View>
        ))}
      </ScrollView>

      {modalVisible && (
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <Text style={styles.modalTitle}>Hora de fazer uma pausa</Text>
              <Text style={styles.alertReason}>{alertReason}</Text>

              <Text style={styles.sectionLabel}>Por que você abriu o feed?</Text>
              <View style={styles.intentions}>
                {INTENTIONS.map((intention) => (
                  <Pressable
                    key={intention}
                    style={[
                      styles.intention,
                      selectedIntention === intention && styles.intentionSelected,
                    ]}
                    onPress={() => {
                      setSelectedIntention(intention);
                      setChosenActivity(null);
                      fetchRecommendation(intention, customInput);
                    }}
                  >
                    <Text>{intention}</Text>
                  </Pressable>
                ))}
              </View>

              <TextInput
                value={customInput}
                onChangeText={setCustomInput}
                onBlur={() => fetchRecommendation(selectedIntention, customInput)}
                placeholder="Conte mais, se quiser"
                placeholderTextColor="#8B9590"
                style={styles.input}
                multiline
              />

              {isLoadingGuide ? (
                <ActivityIndicator style={styles.loading} color="#4A7C59" />
              ) : recommendation ? (
                <View style={styles.recommendation}>
                  <Text style={styles.recommendationTitle}>{recommendation.acknowledgment}</Text>
                  {recommendation.alternatives.map((alt) => (
                    <Pressable
                      key={alt.id}
                      style={[
                        styles.activity,
                        chosenActivity === alt.title && styles.activitySelected,
                      ]}
                      onPress={() => setChosenActivity(alt.title)}
                    >
                      <Text style={styles.activityTitle}>{alt.title}</Text>
                      <Text style={styles.activitySub}>{alt.subtitle}</Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}

              <View style={styles.actions}>
                <Pressable style={styles.secondaryAction} onPress={closeModal}>
                  <Text>Continuar por enquanto</Text>
                </Pressable>
                <Pressable style={styles.primaryAction} onPress={finishSession}>
                  <Text style={styles.primaryText}>Encerrar sessão</Text>
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F6F7F5', paddingTop: 40 },
  header: {
    height: 56,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  headerTitle: { flex: 1, fontSize: 17, fontWeight: '700', color: '#1E2A24' },
  timer: { color: '#666', fontWeight: '600' },
  demoTriggerBtn: {
    marginHorizontal: 16,
    marginBottom: 8,
    backgroundColor: '#EAF2EC',
    borderColor: '#BFD3C4',
    borderWidth: 1,
    padding: 10,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  demoTriggerText: { color: '#2F5B3E', fontWeight: '600', fontSize: 13 },
  feed: { padding: 16, gap: 12 },
  post: { padding: 16, borderRadius: 12, backgroundColor: '#FFFFFF' },
  author: { fontWeight: '700', marginBottom: 8, color: '#24312B' },
  postText: { fontSize: 16, lineHeight: 22, color: '#4A5550' },
  modalBackdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 999,
    elevation: 20,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    maxHeight: '88%',
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    padding: 20,
  },
  modalTitle: { fontSize: 20, fontWeight: '700', marginBottom: 8, color: '#1E2A24' },
  alertReason: { color: '#555', marginBottom: 16 },
  sectionLabel: { fontWeight: '700', marginBottom: 8, color: '#1E2A24' },
  intentions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  intention: { borderWidth: 1, borderColor: '#ccc', borderRadius: 20, paddingVertical: 8, paddingHorizontal: 12 },
  intentionSelected: { borderColor: '#4A7C59', backgroundColor: '#EAF2EC' },
  input: { borderWidth: 1, borderColor: '#ddd', borderRadius: 8, padding: 10, minHeight: 44, color: '#1E2A24' },
  loading: { marginVertical: 16 },
  recommendation: { marginTop: 12 },
  recommendationTitle: { fontSize: 13, color: '#4A5550', lineHeight: 18, marginBottom: 8 },
  activity: { borderWidth: 1, borderColor: '#E3EAE5', backgroundColor: '#F4F7F5', borderRadius: 10, padding: 10, marginTop: 6 },
  activitySelected: { borderColor: '#4A7C59', backgroundColor: '#EAF2EC' },
  activityTitle: { fontWeight: '700', color: '#1E2A24', fontSize: 14 },
  activitySub: { fontSize: 12, color: '#6D7873', marginTop: 2 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 16 },
  secondaryAction: { padding: 12 },
  primaryAction: { backgroundColor: '#4A7C59', borderRadius: 8, padding: 12 },
  primaryText: { color: '#FFFFFF', fontWeight: '700' },
});