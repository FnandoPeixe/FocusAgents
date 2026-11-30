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
    setModalVisible(true);
    await fetchRecommendation(selectedIntention, customInput);
  };

  const closeModal = () => {
    setModalVisible(false);
    isInterveningRef.current = false;
    cooldownUntilRef.current = Date.now() + 30_000;
  };

  const finishSession = () => {
    recordSession({
      appName: activeApp.name,
      elapsedSeconds,
      rapidScrolls,
      chosenActivity,
      intention: selectedIntention,
      customText: customInput.trim() || undefined,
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
    if (modalVisible) return;

    const decision = evaluateSessionRules({
      elapsedSeconds,
      rapidScrolls,
      appName: activeApp.name,
    });

    if (decision?.shouldIntervene) {
      triggerIntervention(decision.reason);
    }
  }, [elapsedSeconds, rapidScrolls, modalVisible]);

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={onCloseSimulator} accessibilityLabel="Fechar simulador">
          <Ionicons name="close" size={26} />
        </Pressable>
        <Text style={styles.headerTitle}>{activeApp.name}</Text>
        <Text style={styles.timer}>{elapsedSeconds}s</Text>
      </View>

      <ScrollView
        contentContainerStyle={styles.feed}
        onScroll={handleScroll}
        scrollEventThrottle={16}
      >
        {MOCK_POSTS.map((post) => (
          <View key={post.id} style={styles.post}>
            <Text style={styles.author}>{post.author}</Text>
            <Text style={styles.postText}>{post.text}</Text>
          </View>
        ))}
      </ScrollView>

      {modalVisible && (
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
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
              style={styles.input}
              multiline
            />

            {isLoadingGuide ? (
              <ActivityIndicator style={styles.loading} />
            ) : recommendation ? (
              <View style={styles.recommendation}>
                <Text style={styles.recommendationTitle}>{recommendation.title}</Text>
                {recommendation.activities.map((activity) => (
                  <Pressable
                    key={activity}
                    style={[
                      styles.activity,
                      chosenActivity === activity && styles.activitySelected,
                    ]}
                    onPress={() => setChosenActivity(activity)}
                  >
                    <Text>{activity}</Text>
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
          </View>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  header: {
    height: 56,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  headerTitle: { flex: 1, fontSize: 17, fontWeight: '700' },
  timer: { color: '#666' },
  feed: { padding: 16, gap: 12 },
  post: { padding: 16, borderRadius: 12, backgroundColor: '#f5f5f5' },
  author: { fontWeight: '700', marginBottom: 8 },
  postText: { fontSize: 16, lineHeight: 22 },
  modalBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    maxHeight: '90%',
    borderRadius: 16,
    backgroundColor: '#fff',
    padding: 20,
  },
  modalTitle: { fontSize: 20, fontWeight: '700', marginBottom: 8 },
  alertReason: { color: '#555', marginBottom: 16 },
  sectionLabel: { fontWeight: '700', marginBottom: 8 },
  intentions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  intention: { borderWidth: 1, borderColor: '#ccc', borderRadius: 20, paddingVertical: 8, paddingHorizontal: 12 },
  intentionSelected: { borderColor: '#222', backgroundColor: '#eee' },
  input: { borderWidth: 1, borderColor: '#ddd', borderRadius: 8, padding: 10, minHeight: 44 },
  loading: { marginVertical: 16 },
  recommendation: { marginTop: 12 },
  recommendationTitle: { fontWeight: '700', marginBottom: 8 },
  activity: { borderWidth: 1, borderColor: '#ddd', borderRadius: 8, padding: 10, marginTop: 6 },
  activitySelected: { borderColor: '#222', backgroundColor: '#eee' },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 16 },
  secondaryAction: { padding: 12 },
  primaryAction: { backgroundColor: '#222', borderRadius: 8, padding: 12 },
  primaryText: { color: '#fff', fontWeight: '700' },
});
  