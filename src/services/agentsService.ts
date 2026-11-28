import {
  GuideRecommendation,
  IntentionTag,
  RuleSuggestion,
  SessionRecord,
} from '../types/focusAgents';

const GEMINI_API_KEY = (
  globalThis as { process?: { env?: Record<string, string | undefined> } }
).process?.env?.EXPO_PUBLIC_GEMINI_API_KEY;

// Cache curto para evitar chamadas duplicadas do mesmo agente em rajada
const recentResponses = new Map<string, { timestamp: number; data: unknown }>();
const CACHE_TTL_MS = 15000;

// Fila simples para não disparar os 3 agentes simultaneamente e estourar o limite 429
let requestQueue: Promise<unknown> = Promise.resolve();

function enqueueRequest<T>(task: () => Promise<T>): Promise<T> {
  const next = requestQueue.then(task, task);
  requestQueue = next.catch(() => {});
  return next;
}

async function callLlmOrFallback<T>(
  agentName: string,
  systemPrompt: string,
  userPayload: unknown,
  fallbackFn: () => T,
  validateFn?: (value: unknown) => value is T
): Promise<T> {
  if (!GEMINI_API_KEY) {
    console.log(`[FocusAgents | ${agentName}] Sem chave Gemini no .env, usando fallback.`);
    return fallbackFn();
  }

  const cacheKey = `${agentName}:${JSON.stringify(userPayload)}`;
  const cached = recentResponses.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
    console.log(`[FocusAgents | ${agentName}] Usando resposta recente em cache (economizando cota).`);
    return cached.data as T;
  }

  return enqueueRequest(async () => {
    // Checa cache novamente caso outra chamada idêntica tenha acabado de terminar na fila
    const cachedAfterQueue = recentResponses.get(cacheKey);
    if (cachedAfterQueue && Date.now() - cachedAfterQueue.timestamp < CACHE_TTL_MS) {
      return cachedAfterQueue.data as T;
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 25000);

    try {
      console.log(`[FocusAgents | ${agentName}] Chamando Google Gemini API...`);
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-lite-latest:generateContent?key=${GEMINI_API_KEY}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            systemInstruction: {
              parts: [{ text: systemPrompt }],
            },
            contents: [
              {
                role: 'user',
                parts: [{ text: JSON.stringify(userPayload) }],
              },
            ],
            generationConfig: {
              temperature: 0.4,
              responseMimeType: 'application/json',
            },
          }),
        }
      );

      clearTimeout(timeoutId);

    if (!response.ok) {
      const errText = await response.text();
      console.log(
        `[FocusAgents | ${agentName}] Erro HTTP ${response.status}:`,
        errText.slice(0, 200)
      );
      return fallbackFn();
    }

    const data = await response.json();

    if (data?.usageMetadata) {
      console.log(`[FocusAgents | ${agentName}] Tokens:`, {
        entrada: data.usageMetadata.promptTokenCount ?? 0,
        saida: data.usageMetadata.candidatesTokenCount ?? 0,
        total: data.usageMetadata.totalTokenCount ?? 0,
      });
      
    } else {
      console.log(
        `[FocusAgents | ${agentName}] Sem usageMetadata. Chaves recebidas:`,
        Object.keys(data || {})
      );
    }
      if (!response.ok) {
        console.log(`[FocusAgents | ${agentName}] Erro HTTP Gemini:`, response.status);
        return fallbackFn();
      }

      const rawText: string =
        data?.candidates?.[0]?.content?.parts?.[0]?.text ?? '';

      const cleanJson = rawText
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();

      if (!cleanJson) return fallbackFn();

      const parsed: unknown = JSON.parse(cleanJson);
      if (validateFn && !validateFn(parsed)) {
        console.log(`[FocusAgents | ${agentName}] JSON fora do formato, usando fallback.`);
        return fallbackFn();
      }

      recentResponses.set(cacheKey, { timestamp: Date.now(), data: parsed });
      return parsed as T;
    } catch (err) {
      clearTimeout(timeoutId);
      console.log(`[FocusAgents | ${agentName}] Falha ou timeout, usando fallback:`, err);
      return fallbackFn();
    }
  });
}

/**
 * 1. Agente Analista de Padrões: identifica padrões menos óbvios nas sessões.
 */
export async function analyzePatternsWithAgent(
  sessions: SessionRecord[]
): Promise<{ headline: string; insight: string }> {
  return callLlmOrFallback(
    'Agente Analista de Padrões',
    'Você é o Agente Analista de Padrões de um app de bem-estar digital. Responda em JSON com {"headline": string, "insight": string} em português, tom calmo e objetivo.',
    { sessions },
    () => ({
      headline: 'Picos de rolagem no fim da tarde e noite',
      insight:
        'Sessões curtas e repetidas aparecem com maior frequência entre 18h e 22h, associadas a picos de rolagem contínua.',
    }),
    (value): value is { headline: string; insight: string } => {
      if (!value || typeof value !== 'object') return false;
      const record = value as { headline?: unknown; insight?: unknown };
      return (
        typeof record.headline === 'string' &&
        typeof record.insight === 'string'
      );
    }
  );
}

/**
 * 2. Agente Orientador: interpreta a intenção do usuário e sugere alternativas sem julgamento.
 */
export async function guideUserWithAgent(params: {
  intention: IntentionTag;
  customText?: string;
  appName: string;
}): Promise<GuideRecommendation> {
  const { intention, customText, appName } = params;

  return callLlmOrFallback(
    'Agente Orientador',
    'Você é o Agente Orientador. Nunca julgue ou bloqueie. Responda em JSON com {"acknowledgment": string, "alternatives": [{"id": string, "title": string, "subtitle": string}]} em português (exatamente 2 alternativas curtas).',
    { intention, customText, appName },
    () => {
      if (customText && customText.trim().length > 0) {
        return {
          acknowledgment: `Entendi: "${customText.trim()}". Se quiser dar uma pausa antes de seguir no ${appName}, aqui vão duas opções leves:`,
          alternatives: [
            {
              id: 'breath-2m',
              title: 'Respiração de 2 min',
              subtitle: 'Desacelere os ombros e o olhar.',
            },
            {
              id: 'save-note',
              title: 'Anotar 1 ideia',
              subtitle: 'Registre o que veio à mente e feche o feed.',
            },
          ],
        };
      }

      if (intention === 'Relaxar') {
        return {
          acknowledgment:
            'Buscar descanso faz sentido. Um feed rápido nem sempre relaxa tanto quanto uma pausa curta:',
          alternatives: [
            {
              id: 'saved-article',
              title: 'Ler artigo salvo',
              subtitle: 'Uma leitura com mais calma.',
            },
            {
              id: 'reset-5m',
              title: 'Pausa de 5 min',
              subtitle: 'Respire. Alongue. Volte.',
            },
          ],
        };
      }

      if (intention === 'Inspiração') {
        return {
          acknowledgment:
            'Ótimo querer buscar repertório. Que tal uma micro-pausa para clarear o que você quer encontrar?',
          alternatives: [
            {
              id: 'mood-sketch',
              title: 'Rascunho rápido',
              subtitle: 'Escreva 3 palavras do que busca.',
            },
            {
              id: 'reset-5m',
              title: 'Pausa de 5 min',
              subtitle: 'Olhe para longe da tela por um instante.',
            },
          ],
        };
      }

      return {
        acknowledgment:
          'O tédio costuma disparar o scrolling automático. Você está no comando da sua escolha:',
        alternatives: [
          {
            id: 'saved-article',
            title: 'Ler artigo salvo',
            subtitle: 'Uma leitura com mais calma.',
          },
          {
            id: 'reset-5m',
            title: 'Pausa de 5 min',
            subtitle: 'Respire. Alongue. Volte.',
          },
        ],
      };
    },
    (value): value is GuideRecommendation => {
      if (!value || typeof value !== 'object') return false;
      const record = value as GuideRecommendation;
      return (
        typeof record.acknowledgment === 'string' &&
        Array.isArray(record.alternatives) &&
        record.alternatives.length > 0 &&
        record.alternatives.every(
          (item) =>
            typeof item?.id === 'string' &&
            typeof item?.title === 'string' &&
            typeof item?.subtitle === 'string'
        )
      );
    }
  );
}

type ReflectiveResult = {
  summary: string;
  suggestion: RuleSuggestion | null;
};

/**
 * 3. Agente Reflexivo: gera síntese e sugestão estruturada de ajuste de regra (exige aprovação).
 */
export async function generateReflectiveSuggestion(
  currentEveningLimit: number,
  sessions: SessionRecord[]
): Promise<ReflectiveResult> {
  return callLlmOrFallback<ReflectiveResult>(
    'Agente Reflexivo',
    'Você é o Agente Reflexivo. Gere um resumo semanal acolhedor e, se fizer sentido, uma sugestão de ajuste de regra em JSON: {"summary": string, "suggestion": {"id": string, "title": string, "description": string, "target": "eveningLimitMinutes", "currentValue": number, "suggestedValue": number, "reason": string} | null}.',
    { currentEveningLimit, sessionsCount: sessions.length },
    () => {
      const targetLimit = Math.max(10, currentEveningLimit - 10);
      return {
        summary:
          'Sua rolagem noturna caiu nesta semana e você manteve pausas mais conscientes nos horários de pico.',
        suggestion:
          currentEveningLimit > 15
            ? {
                id: 'sug-evening-1',
                title: `Reduzir limite noturno para ${targetLimit}m?`,
                description: `De ${currentEveningLimit}m para ${targetLimit}m · Só com sua autorização.`,
                target: 'eveningLimitMinutes',
                currentValue: currentEveningLimit,
                suggestedValue: targetLimit,
                reason: 'Suas sessões à noite têm sido mais curtas nos últimos dias.',
              }
            : null,
      };
    },
    (value): value is ReflectiveResult => {
      if (!value || typeof value !== 'object') return false;
      const record = value as { summary?: unknown; suggestion?: unknown };
      if (typeof record.summary !== 'string') return false;
      if (record.suggestion == null) return true;
      const suggestion = record.suggestion as RuleSuggestion;
      return (
        typeof suggestion.id === 'string' &&
        typeof suggestion.title === 'string' &&
        typeof suggestion.description === 'string' &&
        (suggestion.target === 'eveningLimitMinutes' ||
          suggestion.target === 'appScrollLimit') &&
        typeof suggestion.currentValue === 'number' &&
        typeof suggestion.suggestedValue === 'number' &&
        typeof suggestion.reason === 'string'
      );
    }
  );
}