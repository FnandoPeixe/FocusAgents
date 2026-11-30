# FocusAgents

Aplicativo mobile desenvolvido como projeto acadêmico para monitorar hábitos de uso em redes sociais, identificar padrões de *scrolling automático* e oferecer intervenções leves e personalizadas — ajudando o usuário a reduzir o tempo de tela sem precisar abandonar as redes sociais completamente.

---

## Arquitetura de Agentes (Lógica Tradicional + IA)

O sistema separa regras determinísticas (rápidas, previsíveis e executadas localmente) da camada de Inteligência Artificial (Google Gemini API):

1. **Agente Analista de Padrões (`src/services/rulesEngine.ts` + `src/services/agentsService.ts`)**
   - Monitora frequência, horários e duração das sessões.
   - Verifica limites configurados pelo usuário e ritmo de rolagem contínua por lógica determinística.
   - Utiliza análise comportamental via LLM para identificar padrões menos óbvios de uso.

2. **Agente Orientador (`src/services/agentsService.ts` + `src/screens/FeedSimulatorScreen.tsx`)**
   - Recebe os alertas disparados pelo Analista de Padrões durante o uso.
   - Pergunta ao usuário qual é a sua intenção naquele momento (via tags rápidas ou texto livre).
   - Interpreta a resposta com o Gemini (com *fallback* local) e recomenda atividades alternativas leves, respeitando integralmente a decisão caso o usuário escolha continuar navegando.

3. **Agente Reflexivo (`src/services/agentsService.ts` + `src/screens/MainTabsScreens.tsx`)**
   - Analisa o histórico semanal de sessões e identifica evoluções nos hábitos.
   - Gera resumos claros e personalizados sobre frequência, duração e horários de pico.
   - Propõe ajustes nas regras e limites, aplicando mudanças **somente após autorização explícita** do usuário.

---

## Estrutura de Pastas

```text
FocusAgents/
├── App.tsx                         # Ponto de entrada e navegação inferior
├── app.json                        # Configurações do Expo e permissões Android
├── eas.json                        # Perfis de build (APK preview / production)
├── .env.example                    # Exemplo de variáveis de ambiente
├── .gitignore                      # Arquivos e pastas ignorados pelo Git
├── modules/                        # Módulo nativo Android (UsageStatsModule.kt)
└── src/
    ├── components/
    │   └── ui.tsx                  # Componentes visuais reutilizáveis
    ├── types/
    │   └── focusAgents.ts          # Interfaces e tipos do domínio
    ├── services/
    │   ├── rulesEngine.ts          # Regras determinísticas de tempo e rolagem
    │   └── agentsService.ts        # Lógica dos 3 agentes (Gemini API + cache/fila + fallback)
    ├── context/
    │   └── AppContext.tsx          # Estado global persistido com AsyncStorage
    └── screens/
        ├── MainTabsScreens.tsx     # Telas: Início, Agentes, Insights e Regras
        └── FeedSimulatorScreen.tsx # Simulador de feed com detecção de scroll e overlay de intervenção
```
      
### Como executar

## Pré-requisitos

- Node.js instalado na máquina

- Expo Go no celular (Android/iOS) para testes rápidos ou EAS CLI (npm install -g eas-cli) para gerar APK Android

- Chave da Google Gemini API (opcional — sem chave ou sem internet, o app utiliza respostas locais de fallback)

## Como executar localmente (Expo Go / Web)

Clone o repositório e entre na pasta do projeto:

```Bash
git clone [https://github.com/FnandoPeixe/FocusAgents.git](https://github.com/FnandoPeixe/FocusAgents.git)
cd FocusAgents
```

Instale as dependências:

```Bash
npm install
```

Configure a variável de ambiente (opcional para IA real):

```Bash
EXPO_PUBLIC_GEMINI_API_KEY=sua_chave_aqui
```
- Caso o .env não seja criado ou o aparelho esteja offline, os três agentes continuam funcionando normalmente usando as respostas locais de contingência (fallback).

Inicie o servidor do Expo:

```Bash
npx expo start
```
- No celular: abra o Expo Go e escaneie o QR Code exibido no terminal.

- No navegador: aperte w no terminal (ou rode npx expo start --web).

- Se o celular não estiver conectado na mesma rede local: rode npx expo start --tunnel.

Como gerar o APK Android (EAS Build)
Para testar em dispositivos Android fora do Expo Go:

Configure a chave do Gemini no ambiente preview do EAS:

```Bash
eas env:set --name EXPO_PUBLIC_GEMINI_API_KEY --value "sua_chave_aqui" --environment preview
```

Gere o APK de teste

```Bash
eas build --profile preview --platform android
```
Ao final do processo, o EAS disponibilizará o link e o QR Code para baixar e instalar o .apk diretamente no Android.

## Limitações desta versão (Protótipo Acadêmico)

1. Simulador integrado vs. monitoramento externo: Em sistemas mobile reais, monitorar o uso de outros aplicativos exige permissões específicas do sistema operacional (como PACKAGE_USAGE_STATS no Android). Esta versão conta com um simulador de feed integrado para demonstração imediata e inicia a integração nativa via módulo Kotlin (modules/).

2. Métricas iniciais ilustrativas: Parte dos dados exibidos nos gráficos diários e semanais começa com valores pré-carregados para facilitar a demonstração imediata, somando-se às novas sessões registradas durante o uso.

3. Uso de API externa: Quando a EXPO_PUBLIC_GEMINI_API_KEY está configurada e há conexão com a internet, o contexto resumido das sessões e intenções é enviado à API do Google Gemini. Sem chave ou offline, o sistema recorre ao fallback local.

## Próximas evoluções

- Cálculo 100% dinâmico de métricas: Atualizar os gráficos de horário, picos de rolagem e médias semanais exclusivamente a partir do histórico real de sessões e interações do usuário.

- Integração nativa completa no Android: Conectar periodicamente o histórico real de uso (UsageStatsManager) ao contexto do aplicativo e adicionar notificações suaves disparadas pelas regras locais.

- Testes com usuários e pesquisa nativa: Avaliar a clareza e a não invasividade das intervenções com colegas/usuários-teste e investigar viabilidade de módulos nativos no sistema alvo.
