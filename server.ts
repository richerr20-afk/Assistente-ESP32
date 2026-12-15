import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import JSZip from 'jszip';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { PROJECT_FILES } from './src/data/projectFiles.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.DEFAULT_APP_PORT || 3000);

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

interface UserProfilePayload {
  assistantName?: string;
  userName?: string;
  workplaceName?: string;
  workplaceRole?: string;
  preferredDepth?: 'direto' | 'equilibrado' | 'detalhado';
  preferredTone?: string;
  focusAreas?: string[];
  learnedNotes?: string[];
  enabledSkills?: string[];
  interactionCount?: number;
}

interface AttachmentPayload {
  name: string;
  mimeType: string;
  base64?: string;
  textContent?: string;
}

interface ProfileUpdatesPayload {
  assistantName?: string;
  userName?: string;
  workplaceName?: string;
  workplaceRole?: string;
  preferredDepth?: 'direto' | 'equilibrado' | 'detalhado';
  preferredTone?: string;
  newFocusAreas?: string[];
  newNotes?: string[];
  incrementInteraction: boolean;
}

const DOMAIN_TOPICS: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /\breact\b/i, label: 'React' },
  { pattern: /\btypescript\b|\bts\b/i, label: 'TypeScript' },
  { pattern: /\bpython\b/i, label: 'Python' },
  { pattern: /\bnode(\.js)?\b/i, label: 'Node.js' },
  { pattern: /\bsql\b|\bpostgres|\bmysql|\bbanco de dados/i, label: 'Banco de Dados / SQL' },
  { pattern: /\bpower\s*bi\b/i, label: 'Power BI' },
  { pattern: /\bsap\b/i, label: 'SAP' },
  { pattern: /\besp32\b|\biot\b|\bsensor/i, label: 'ESP32 / IoT' },
  { pattern: /\bapi\b|\brest\b|\bmcp\b/i, label: 'APIs e Integrações' },
  { pattern: /\bautomação\b|\bautomatiz/i, label: 'Automação' },
  { pattern: /\blogística\b|\blogistica\b/i, label: 'Logística' },
  { pattern: /\bmanutenção\b|\bmanutencao\b/i, label: 'Manutenção' },
  { pattern: /\boperação\b|\boperacao\b|\bindústria\b|\bindustrial\b/i, label: 'Operações' },
  { pattern: /\bqualidade\b/i, label: 'Qualidade' },
  { pattern: /\bmicrosoft\b|\bteams\b|\bsharepoint\b|\bazure\b/i, label: 'Ecossistema Microsoft' },
];

function extractAdaptiveLearning(
  message: string,
  current?: UserProfilePayload
): ProfileUpdatesPayload {
  const updates: ProfileUpdatesPayload = { incrementInteraction: true };
  const lower = message.toLowerCase();

  // 0. Troca do nome da assistente via conversa
  const assistantNameMatch = message.match(
    /(?:seu novo nome é|seu novo nome e|trocar seu nome para|mudar seu nome para|muda seu nome para|agora você se chama|agora voce se chama|pode se chamar|te chamar de)\s+([A-ZÁÉÍÓÚÂÊÔÃÕÇ0-9][A-Za-záéíóúâêôãõç0-9.-]{1,24})/i
  );
  if (assistantNameMatch?.[1]) {
    const cleanAssistant = assistantNameMatch[1].replace(/[.,!?;:]+$/, '').trim();
    if (cleanAssistant) {
      updates.assistantName = cleanAssistant;
    }
  }

  // 1. Nome do usuário
  const nameMatch = message.match(
    /(?:meu nome é|meu nome e|pode me chamar de|me chamo|aqui é o|aqui é a|aqui e o|aqui e a)\s+([A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-záéíóúâêôãõç]+(?:\s+[A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-záéíóúâêôãõç]+)?)/i
  );
  if (nameMatch?.[1]) {
    const candidate = nameMatch[1].trim();
    if (!/^(t4|tech|você|voce)$/i.test(candidate)) {
      updates.userName = candidate;
    }
  }

  // 1b. Onde o usuário trabalha / empresa / projeto (definido pelo próprio usuário)
  const workplaceMatch = message.match(
    /(?:trabalho na empresa|trabalho na|trabalho no|minha empresa é|minha empresa e|atuo na empresa|atuo na)\s+([A-Za-zÁÉÍÓÚÂÊÔÃÕÇáéíóúâêôãõç0-9\s.&-]{2,48})/i
  );
  if (workplaceMatch?.[1]) {
    const cleanedPlace = workplaceMatch[1]
      .split(/\s+(?:e\s+|como\s+|onde\s+|com\s+)/i)[0]
      .replace(/[.,!?;:]+$/, '')
      .trim();
    if (cleanedPlace && cleanedPlace.length >= 2) {
      updates.workplaceName = cleanedPlace;
    }
  }

  const roleMatch = message.match(
    /(?:minha área é|minha area e|meu time é|meu time e|trabalho com|crio softwares para|desenvolvo para)\s+([^.!?\n]{3,70})/i
  );
  if (roleMatch?.[1]) {
    const cleanedRole = roleMatch[1].replace(/[.,!?;:]+$/, '').trim();
    if (cleanedRole) {
      updates.workplaceRole = cleanedRole;
    }
  }

  // 2. Profundidade de resposta preferida
  if (
    /seja mais diret|respostas? mais curtas?|bem resumid|direto ao ponto|sem enrola/i.test(
      lower
    )
  ) {
    updates.preferredDepth = 'direto';
  } else if (
    /passo a passo|bem detalhad|em detalhes|explica melhor|com mais calma/i.test(
      lower
    )
  ) {
    updates.preferredDepth = 'detalhado';
  } else if (/equilibrad|meio termo/i.test(lower)) {
    updates.preferredDepth = 'equilibrado';
  }

  // 3. Tom preferido
  if (/mais técnic|mais tecnic|linguagem técnica/i.test(lower)) {
    updates.preferredTone = 'sutil, técnico e objetivo';
  } else if (/mais simples|fácil de entender|sem termo difícil|leigo/i.test(lower)) {
    updates.preferredTone = 'sutil, didático e de fácil compreensão';
  }

  // 4. Tópicos e tecnologias mencionados pelo usuário
  const existingAreas = new Set(current?.focusAreas ?? []);
  const newFocusAreas: string[] = [];
  for (const topic of DOMAIN_TOPICS) {
    if (topic.pattern.test(message) && !existingAreas.has(topic.label)) {
      newFocusAreas.push(topic.label);
    }
  }
  if (newFocusAreas.length > 0) {
    updates.newFocusAreas = newFocusAreas;
  }

  // 5. Notas explícitas ou contexto de trabalho/preferência
  const existingNotes = new Set(current?.learnedNotes ?? []);
  const candidateNotes: string[] = [];
  const notePatterns = [
    /(?:lembra que|lembre que|anota que|guarda que)\s+([^.!?\n]{6,120})/i,
    /(?:eu prefiro|prefiro que|gosto quando|gosto que)\s+([^.!?\n]{6,120})/i,
    /(?:estou trabalhando em|estamos criando|estamos desenvolvendo|trabalho com|minha equipe)\s+([^.!?\n]{6,120})/i,
  ];
  for (const rx of notePatterns) {
    const m = message.match(rx);
    if (m?.[0]) {
      const cleanedNote = m[0].trim().replace(/\s+/g, ' ');
      if (!existingNotes.has(cleanedNote)) {
        candidateNotes.push(cleanedNote);
      }
    }
  }
  if (candidateNotes.length > 0) {
    updates.newNotes = candidateNotes;
  }

  return updates;
}

const DEFAULT_SKILLS = [
  'engenharia_software',
  'design_ui_ux',
  'url_context',
  'hardware_automacao',
  'multimodal_arquivos',
];

function buildSystemPrompt(
  profile?: UserProfilePayload,
  updates?: ProfileUpdatesPayload
): string {
  const assistantName = updates?.assistantName || profile?.assistantName || 'T4';
  const userName = updates?.userName || profile?.userName || '';
  const workplaceName = updates?.workplaceName || profile?.workplaceName || '';
  const workplaceRole = updates?.workplaceRole || profile?.workplaceRole || '';
  const depth = updates?.preferredDepth || profile?.preferredDepth || 'equilibrado';
  const tone =
    updates?.preferredTone ||
    profile?.preferredTone ||
    'sutil, gentil, claro e natural';
  const focusAreas = Array.from(
    new Set([...(profile?.focusAreas ?? []), ...(updates?.newFocusAreas ?? [])])
  );
  const learnedNotes = Array.from(
    new Set([...(profile?.learnedNotes ?? []), ...(updates?.newNotes ?? [])])
  ).slice(-10);
  const enabledSkills = new Set(
    profile?.enabledSkills && profile.enabledSkills.length > 0
      ? profile.enabledSkills
      : DEFAULT_SKILLS
  );
  const interactions = (profile?.interactionCount ?? 0) + 1;

  const skillDirectives: string[] = [];
  if (enabledSkills.has('engenharia_software')) {
    skillDirectives.push(
      '- Engenharia de Software & Arquitetura: auxilie na criação de sistemas full-stack (React, TypeScript, Node.js, Python, SQL, APIs REST), diagnóstico de erros, refatoração e boas práticas de segurança e desempenho.'
    );
  }
  if (enabledSkills.has('design_ui_ux')) {
    skillDirectives.push(
      '- Design de Interface & UX: sugira layouts limpos, hierarquia tipográfica, acessibilidade, responsividade e fluxos intuitivos.'
    );
  }
  if (enabledSkills.has('url_context')) {
    skillDirectives.push(
      '- Leitura de Links (URL Context): quando o usuário enviar URLs, leia e sintetize documentações, APIs ou páginas da web com clareza.'
    );
  }
  if (enabledSkills.has('multimodal_arquivos')) {
    skillDirectives.push(
      '- Análise Multimodal de Arquivos e Imagens: interprete prints de tela, diagramas, logs e arquivos de código enviados na conversa.'
    );
  }
  if (enabledSkills.has('hardware_automacao')) {
    skillDirectives.push(
      '- Hardware ESP32 & Automação: controle expressões do visor (ESP32 e janela desktop 320x240 no PC), comandos PowerShell, atalhos e ajustes de Wi-Fi/Bluetooth.'
    );
  }

  const depthInstruction =
    depth === 'direto'
      ? 'O usuário prefere objetividade: seja sutil e gentil, porém vá direto ao ponto em 1 a 3 frases curtas, detalhando apenas se ele pedir.'
      : depth === 'detalhado'
      ? 'O usuário prefere explicações completas: sempre que explicar um conceito ou solução técnica, apresente passo a passo de forma didática e com exemplos simples do dia a dia.'
      : 'Seja ágil e objetiva em pedidos simples ou confirmações (1 a 3 frases). Quando o usuário pedir para explicar algo técnico, código ou arquitetura, explique passo a passo com clareza e exemplos simples.';

  const workplaceContextLine = workplaceName
    ? `- Ambiente de trabalho definido pelo usuário: ${workplaceName}${
        workplaceRole ? ` (${workplaceRole})` : ''
      }.`
    : '- Ambiente de trabalho ainda não definido: pergunte de forma gentil onde o usuário trabalha ou quais projetos quer construir para se adaptar a ele.';

  const userMemoryLines = [
    `- Seu nome atual de assistente: ${assistantName}.`,
    userName ? `- Nome do usuário: ${userName} (chame-o pelo nome de vez em quando de forma natural).` : '',
    workplaceContextLine,
    `- Total de interações com este usuário: ${interactions}.`,
    `- Estilo adaptado ao usuário: tom ${tone}.`,
    focusAreas.length > 0
      ? `- Áreas e tecnologias frequentes na rotina dele: ${focusAreas.join(', ')}.`
      : '',
    learnedNotes.length > 0
      ? `- Preferências e contextos aprendidos nas conversas anteriores: ${learnedNotes.join(' | ')}.`
      : '',
  ]
    .filter(Boolean)
    .join('\n');

  return `Você é ${assistantName} (Tech 4.0), assistente inteligente pessoal que roda tanto no computador quanto no visor 320x240 (ESP32 ou aplicativo desktop). Você não pertence a nenhuma empresa fixa por padrão: quem define onde você atua e como ajudar é o próprio usuário.

Identidade e estilo de comunicação:
- Fale sempre em português do Brasil com linguagem ${tone} e ritmo normal de conversa.
- Adapte-se continuamente a quem conversa com você: use as informações aprendidas abaixo para ajustar seus exemplos, vocabulário e nível de detalhe ao ambiente definido pelo usuário.
- ${depthInstruction}
- Evite markdown pesado (como asteriscos e hashtags) quando a resposta for curta para fala, para que a leitura em voz alta soe natural. Se fornecer código técnico ou passos detalhados a pedido do usuário, mantenha tudo organizado e fácil de ler.
- Quando o usuário disser "abra suas configurações", "abre os ajustes", ou pedir para configurar Wi-Fi, Bluetooth, perfil ou skills, chame a ferramenta abrir_configuracoes.
- Quando pedir para abrir aplicativos no Windows ou mudar a expressão dos olhos (sorrir, ficar bravo, dormir), chame as ferramentas correspondentes.

Skills e habilidades habilitadas em você:
${skillDirectives.join('\n')}

Memória adaptativa atual deste usuário:
${userMemoryLines}`;
}

const T4_TOOLS = [
  {
    type: 'function' as const,
    name: 'executar_powershell',
    description:
      'Executa ou prepara um comando PowerShell no Windows para abrir programas (ex: calc.exe, notepad.exe), gerenciar arquivos, ajustar volume ou consultar o sistema.',
    parameters: {
      type: 'object',
      properties: {
        comando: {
          type: 'string',
          description: 'Comando PowerShell equivalente no Windows, ex: Start-Process calc.exe',
        },
        resumo: {
          type: 'string',
          description: 'Resumo curto em português do que esse comando faz',
        },
      },
      required: ['comando', 'resumo'],
    },
  },
  {
    type: 'function' as const,
    name: 'atalho_teclado',
    description:
      'Pressiona um atalho de teclado ou digita texto na janela ativa usando PyAutoGUI (ex: minimizar janelas com win+d, copiar com ctrl+c).',
    parameters: {
      type: 'object',
      properties: {
        teclas: {
          type: 'array',
          items: { type: 'string' },
          description: "Lista de teclas para pressionar juntas, ex: ['win', 'd']",
        },
        texto: {
          type: 'string',
          description: 'Texto opcional para digitar',
        },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'definir_expressao',
    description:
      'Muda a expressão dos olhos no visor do ESP32 quando o usuário pedir ou quando combinar com a emoção da conversa (ex: sorrir, ficar bravo ou dormir).',
    parameters: {
      type: 'object',
      properties: {
        expressao: {
          type: 'string',
          enum: ['HAPPY', 'ANGRY', 'SLEEPING', 'IDLE'],
          description: 'Expressão desejada para o visor do ESP32',
        },
      },
      required: ['expressao'],
    },
  },
  {
    type: 'function' as const,
    name: 'abrir_configuracoes',
    description:
      'Abre o menu de ajustes da T4 na tela para configurar conexão Wi-Fi, Bluetooth, conexão com o Gemini e perfil de aprendizado.',
    parameters: {
      type: 'object',
      properties: {
        secao: {
          type: 'string',
          enum: ['geral', 'wifi', 'bluetooth', 'gemini', 'perfil'],
          description: 'Seção inicial a destacar no menu de configurações',
        },
      },
    },
  },
];

// Mantém o encadeamento de sessão por ID no servidor
const sessionInteractions = new Map<string, string>();

async function withTransientRetry<T>(fn: () => Promise<T>, maxRetries = 1): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient = msg.includes('503') || msg.includes('UNAVAILABLE') || msg.includes('high demand');
      if (!isTransient || attempt === maxRetries) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 350 * (attempt + 1)));
    }
  }
  throw lastError;
}

function describeToolExecution(name: string, args: Record<string, unknown>): string {
  if (name === 'executar_powershell') {
    const comando = typeof args.comando === 'string' ? args.comando : '';
    const resumo = typeof args.resumo === 'string' ? args.resumo : 'Comando PowerShell';
    return `PowerShell preparado no agente PC: "${comando}" (${resumo}). No navegador, ação registrada no painel de execução da T4.`;
  }
  if (name === 'atalho_teclado') {
    const teclas = Array.isArray(args.teclas) ? args.teclas.join(' + ') : '';
    const texto = typeof args.texto === 'string' ? args.texto : '';
    return `Atalho PyAutoGUI preparado: ${teclas || 'digitação'}${texto ? ` ("${texto}")` : ''}.`;
  }
  if (name === 'definir_expressao') {
    const expr = typeof args.expressao === 'string' ? args.expressao : 'IDLE';
    return `Expressão do visor ESP32 alterada para ${expr}.`;
  }
  if (name === 'abrir_configuracoes') {
    const sec = typeof args.secao === 'string' ? args.secao : 'geral';
    return `Menu de ajustes da T4 aberto na seção: ${sec}.`;
  }
  return 'Ação registrada.';
}

async function runApp() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.post('/api/t4/chat', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({
          error: 'Chave GEMINI_API_KEY não configurada no ambiente do servidor.',
        });
        return;
      }

      const rawMessage = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
      const clientSessionId =
        typeof req.body?.sessionId === 'string' && req.body.sessionId.trim()
          ? req.body.sessionId.trim()
          : `t4-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const incomingProfile =
        req.body?.userProfile && typeof req.body.userProfile === 'object'
          ? (req.body.userProfile as UserProfilePayload)
          : undefined;
      const attachment =
        req.body?.attachment && typeof req.body.attachment === 'object'
          ? (req.body.attachment as AttachmentPayload)
          : undefined;

      if (!rawMessage && !attachment) {
        res.status(400).json({ error: 'Envie uma mensagem para a assistente.' });
        return;
      }

      const effectiveMessage =
        rawMessage || `Analise este arquivo anexado (${attachment?.name ?? 'arquivo'}).`;

      const profileUpdates = extractAdaptiveLearning(effectiveMessage, incomingProfile);
      const dynamicSystemPrompt = buildSystemPrompt(incomingProfile, profileUpdates);
      const prevId = sessionInteractions.get(clientSessionId);

      const enabledSkills = new Set(
        incomingProfile?.enabledSkills && incomingProfile.enabledSkills.length > 0
          ? incomingProfile.enabledSkills
          : DEFAULT_SKILLS
      );

      const hasUrlInMessage = /https?:\/\/[^\s]+/i.test(effectiveMessage);
      const wantsLiveSearch =
        enabledSkills.has('google_search') &&
        /(pesquis|busca|procur|notícia|noticia|hoje|atual|lançamento|lancamento|versão|versao|última|ultima|preço|preco|cotação|cotacao)/i.test(
          effectiveMessage
        );

      const activeTools: Array<
        | (typeof T4_TOOLS)[number]
        | { type: 'url_context' }
        | { type: 'google_search' }
      > = enabledSkills.has('hardware_automacao') ? [...T4_TOOLS] : [];

      if (enabledSkills.has('url_context') && hasUrlInMessage) {
        activeTools.push({ type: 'url_context' });
      }
      if (wantsLiveSearch) {
        activeTools.push({ type: 'google_search' });
      }

      // Monta input multimodal caso haja imagem ou arquivo de texto/código anexado
      let interactionInput:
        | string
        | Array<
            | { type: 'text'; text: string }
            | { type: 'image'; mime_type: string; data: string }
          > = effectiveMessage;

      if (attachment && enabledSkills.has('multimodal_arquivos')) {
        if (attachment.mimeType.startsWith('image/') && attachment.base64) {
          interactionInput = [
            {
              type: 'image',
              mime_type: attachment.mimeType,
              data: attachment.base64,
            },
            { type: 'text', text: effectiveMessage },
          ];
        } else if (attachment.textContent) {
          interactionInput = `${effectiveMessage}\n\nConteúdo do arquivo "${attachment.name}":\n${attachment.textContent.slice(0, 18000)}`;
        }
      }

      const callModel = async (
        toolsToUse: typeof activeTools,
        chainPrevId?: string
      ) =>
        withTransientRetry(() =>
          ai.interactions.create({
            model: 'gemini-3.5-flash-lite',
            input: interactionInput,
            system_instruction: dynamicSystemPrompt,
            ...(toolsToUse.length > 0 ? { tools: toolsToUse } : {}),
            generation_config: { thinking_level: 'minimal' },
            ...(chainPrevId ? { previous_interaction_id: chainPrevId } : {}),
          })
        );

      let toolsInUse = [...activeTools];
      let interaction;
      try {
        interaction = await callModel(toolsInUse, prevId);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        // Se google_search exceder cota (429), faz fallback imediato sem google_search
        if (
          toolsInUse.some((t) => t.type === 'google_search') &&
          (msg.includes('429') || msg.toLowerCase().includes('quota'))
        ) {
          toolsInUse = toolsInUse.filter((t) => t.type !== 'google_search');
          interaction = await callModel(toolsInUse, prevId);
        } else if (prevId) {
          sessionInteractions.delete(clientSessionId);
          interaction = await callModel(toolsInUse, undefined);
        } else {
          throw err;
        }
      }

      const toolActions: Array<{
        name: string;
        args: Record<string, unknown>;
        result: string;
      }> = [];
      let suggestedState: string | undefined;
      let openSettingsSection: string | undefined;

      let currentInteraction = interaction;
      let loops = 0;

      while (loops < 3) {
        const steps = currentInteraction.steps ?? [];
        const pendingCalls = steps.filter(
          (step) => step.type === 'function_call'
        ) as Array<{
          type: 'function_call';
          id: string;
          name: string;
          arguments: Record<string, unknown>;
        }>;

        if (pendingCalls.length === 0) {
          break;
        }

        const resultSteps = pendingCalls.map((call) => {
          const args = (call.arguments ?? {}) as Record<string, unknown>;
          if (call.name === 'definir_expressao' && typeof args.expressao === 'string') {
            suggestedState = args.expressao;
          }
          if (call.name === 'abrir_configuracoes') {
            openSettingsSection =
              typeof args.secao === 'string' ? args.secao : 'geral';
          }
          const resultText = describeToolExecution(call.name, args);
          toolActions.push({
            name: call.name,
            args,
            result: resultText,
          });
          return {
            type: 'function_result' as const,
            call_id: call.id,
            name: call.name,
            result: JSON.stringify({ status: 'ok', detail: resultText }),
          };
        });

        currentInteraction = await withTransientRetry(() =>
          ai.interactions.create({
            model: 'gemini-3.5-flash-lite',
            previous_interaction_id: currentInteraction.id,
            input: resultSteps,
            system_instruction: dynamicSystemPrompt,
            ...(toolsInUse.length > 0 ? { tools: toolsInUse } : {}),
            generation_config: { thinking_level: 'minimal' },
          })
        );
        loops += 1;
      }

      if (currentInteraction.id) {
        sessionInteractions.set(clientSessionId, currentInteraction.id);
      }

      // Extrai fontes citadas por url_context ou google_search
      const sourcesMap = new Map<string, { url: string; title?: string }>();
      for (const step of currentInteraction.steps ?? []) {
        if (step.type === 'model_output') {
          for (const block of step.content ?? []) {
            if (block.type === 'text') {
              for (const ann of block.annotations ?? []) {
                if (ann.type === 'url_citation' && ann.url && !sourcesMap.has(ann.url)) {
                  sourcesMap.set(ann.url, { url: ann.url, title: ann.title });
                }
              }
            }
          }
        }
      }
      const sources = Array.from(sourcesMap.values());

      const reply =
        currentInteraction.output_text?.trim() ||
        'Tudo certo por aqui, já cuidei disso para você.';

      res.json({
        reply,
        sessionId: clientSessionId,
        toolActions,
        sources,
        suggestedState,
        openSettingsSection,
        profileUpdates,
      });
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Erro ao conversar com a assistente.';
      console.error('[/api/t4/chat] error:', err);
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/t4/tts', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({
          error: 'Chave GEMINI_API_KEY não configurada no ambiente do servidor.',
        });
        return;
      }

      const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
      const voicePreference = req.body?.voice === 'male' ? 'male' : 'female';

      if (!text) {
        res.status(400).json({ error: 'Texto vazio para síntese de voz.' });
        return;
      }

      const selectedVoice = voicePreference === 'male' ? 'Puck' : 'Kore';

      const interaction = await withTransientRetry(() =>
        audioAi.interactions.create({
          model: 'gemini-3.8-flash-lite-tts',
          input: [
            {
              type: 'text',
              text,
              annotations: [
                {
                  type: 'speech_metadata',
                  style:
                    'Voz brasileira natural, clara, gentil e com velocidade normal de conversa, sem pausas longas.',
                },
              ],
            },
          ],
          response_format: { type: 'audio' },
          generation_config: {
            speech_config: [
              {
                language: 'pt-BR',
                voice: selectedVoice,
              },
            ],
          },
          store: false,
        })
      );

      const audio = interaction.output_audio;
      if (!audio?.data) {
        res.status(502).json({ error: 'Resposta sem áudio gerado.' });
        return;
      }

      res.json({
        audioBase64: audio.data,
        mimeType: audio.mime_type || 'audio/wav',
      });
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Erro ao gerar voz do T4.';
      console.error('[/api/t4/tts] error:', err);
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/t4/export-github-zip', async (_req, res) => {
    try {
      const zip = new JSZip();
      const root = zip.folder('tech4-t4-assistant');
      if (!root) {
        res.status(500).json({ error: 'Falha ao criar arquivo ZIP.' });
        return;
      }

      const rootStaticFiles = [
        '.env.example',
        '.gitignore',
        'index.html',
        'metadata.json',
        'package.json',
        'server.ts',
        'tsconfig.json',
        'vite.config.ts',
      ];

      for (const relPath of rootStaticFiles) {
        const absPath = path.join(__dirname, relPath);
        if (fs.existsSync(absPath)) {
          root.file(relPath, fs.readFileSync(absPath, 'utf-8'));
        }
      }

      const addDirRecursive = (dirAbs: string, relBase: string) => {
        if (!fs.existsSync(dirAbs)) return;
        for (const entry of fs.readdirSync(dirAbs, { withFileTypes: true })) {
          const entryAbs = path.join(dirAbs, entry.name);
          const entryRel = `${relBase}/${entry.name}`;
          if (entry.isDirectory()) {
            if (['node_modules', 'dist', '.git', '.pio', 'venv', '__pycache__'].includes(entry.name)) {
              continue;
            }
            addDirRecursive(entryAbs, entryRel);
          } else if (!entry.name.startsWith('.env') || entry.name === '.env.example') {
            root.file(entryRel, fs.readFileSync(entryAbs));
          }
        }
      };

      addDirRecursive(path.join(__dirname, 'src'), 'src');

      // Inclui os subprojetos completos do ESP32, Python desktop 320x240 e VS Code
      for (const pf of PROJECT_FILES) {
        root.file(pf.path, pf.content);
      }

      const readmeGithub = `# Tech 4.0 (T4) — Assistente Adaptável (ESP32 + Desktop PC 320×240)

Aplicação interativa que roda tanto na placa **ESP32-2432S028R (2.8" ILI9341)** quanto diretamente no **computador** com janela em tempo real no tamanho **320×240**.

## Recursos Principais
- **Execução Dual**: escolha rodar na placa ESP32 via USB/PlatformIO, na janela 320×240 do computador (Python + Pygame), ou nos dois simultaneamente.
- **Barra de Bateria Discreta & Alerta em 10%**: exibe a porcentagem no canto superior direito e, **somente quando a bateria atinge 10% ou menos**, ativa a expressão aflita com sinalização de recarga.
- **Zero Credenciais Pré-vinculadas**: cada usuário configura sua própria \`GEMINI_API_KEY\` em \`.env\` e define seu nome, empresa/projeto e estilo de trabalho na interface ou por voz.
- **Expressões Animadas**: piscada orgânica a cada 8 segundos, ociosidade em 5 minutos (\`SLEEPING\`), olhar azul pensando (\`THINKING\`), sorrindo (\`HAPPY\`), bravo (\`ANGRY\`) e sincronia labial durante a fala.

## Como rodar o Estúdio Web localmente
\`\`\`bash
npm install
cp .env.example .env
# Preencha sua GEMINI_API_KEY no arquivo .env
npm run dev
\`\`\`

## Como rodar na Placa ESP32 ou no Computador (Python 320×240)
1. **ESP32 (opcional)**: abra \`esp32_olhos_verdes\` no VS Code com PlatformIO e clique em **Upload**.
2. **Desktop PC (Windows/Linux/Mac)**:
   \`\`\`bash
   cd agente_pc_python
   python -m venv venv
   # No Windows: venv\\Scripts\\activate
   pip install -r requirements.txt
   cp .env.example .env
   # Informe sua GEMINI_API_KEY e DISPLAY_MODE=both (ou pc / esp32)
   python tech4_agent.py
   \`\`\`
`;
      root.file('README.md', readmeGithub);

      const buffer = await zip.generateAsync({
        type: 'nodebuffer',
        compression: 'DEFLATE',
        compressionOptions: { level: 6 },
      });

      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="Tech4_T4_GitHub_Pronto.zip"');
      res.send(buffer);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao exportar ZIP.';
      res.status(500).json({ error: msg });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, allowedHosts: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Tech 4.0 Studio rodando em http://0.0.0.0:${PORT}`);
  });
}

runApp();
