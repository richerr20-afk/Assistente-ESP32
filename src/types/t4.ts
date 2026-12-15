export type EspEyeState =
  | 'IDLE'
  | 'LISTENING'
  | 'THINKING'
  | 'EXECUTING'
  | 'SPEAKING'
  | 'HAPPY'
  | 'ANGRY'
  | 'SLEEPING';

export interface ToolActionRecord {
  name: string;
  args: Record<string, unknown>;
  result: string;
}

export type T4SkillId =
  | 'engenharia_software'
  | 'design_ui_ux'
  | 'url_context'
  | 'google_search'
  | 'hardware_automacao'
  | 'multimodal_arquivos';

export interface T4SkillDefinition {
  id: T4SkillId;
  name: string;
  description: string;
}

export type T4DisplayMode = 'esp32' | 'pc';

export const T4_AVAILABLE_SKILLS: T4SkillDefinition[] = [
  {
    id: 'engenharia_software',
    name: 'Engenharia de Software & Código',
    description: 'Arquitetura, React, TypeScript, Python, SQL, APIs e depuração para projetos e equipes.',
  },
  {
    id: 'design_ui_ux',
    name: 'Design de Interface & UX',
    description: 'Estrutura visual de telas, dashboards, formulários e fluxos acessíveis.',
  },
  {
    id: 'url_context',
    name: 'Leitura de Links (URL Context)',
    description: 'Lê e resume páginas web ou documentações quando você envia um link no chat.',
  },
  {
    id: 'multimodal_arquivos',
    name: 'Análise de Imagens e Arquivos',
    description: 'Interpreta prints de tela, diagramas e arquivos de código anexados na conversa.',
  },
  {
    id: 'hardware_automacao',
    name: 'Hardware ESP32 & Automação',
    description: 'Comandos de expressão no visor, PowerShell, atalhos e ajustes do dispositivo.',
  },
  {
    id: 'google_search',
    name: 'Pesquisa Google em Tempo Real',
    description: 'Consulta atualidades na web via Search Grounding (requer cota ativa na API).',
  },
];

export interface T4Attachment {
  name: string;
  mimeType: string;
  base64?: string;
  textContent?: string;
}

export interface T4SourceCitation {
  url: string;
  title?: string;
}

export interface T4UserProfile {
  assistantName: string;
  userName: string;
  workplaceName: string;
  workplaceRole: string;
  preferredDepth: 'direto' | 'equilibrado' | 'detalhado';
  preferredTone: string;
  focusAreas: string[];
  learnedNotes: string[];
  enabledSkills: T4SkillId[];
  interactionCount: number;
  lastInteractionAt?: string;
}

export interface T4ProfileUpdates {
  assistantName?: string;
  userName?: string;
  workplaceName?: string;
  workplaceRole?: string;
  preferredDepth?: 'direto' | 'equilibrado' | 'detalhado';
  preferredTone?: string;
  newFocusAreas?: string[];
  newNotes?: string[];
  incrementInteraction?: boolean;
}

export interface ChatTurn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  attachmentName?: string;
  toolActions?: ToolActionRecord[];
  sources?: T4SourceCitation[];
  learnedSummary?: string[];
  error?: string;
}

export interface T4SettingsState {
  wifiEnabled: boolean;
  wifiSsid: string;
  wifiStatus: 'disconnected' | 'connecting' | 'connected';
  bluetoothEnabled: boolean;
  bluetoothDeviceName: string;
  bluetoothStatus: 'off' | 'advertising' | 'paired';
  aiEngine: 'gemini' | 'claude-pc';
}

export const ESP_STATE_LABELS: Record<
  EspEyeState,
  { label: string; description: string; ledLabel: string }
> = {
  IDLE: {
    label: 'Em espera',
    description: 'Olhos verdes piscando a cada 8s e olhando ao redor (dorme após 5 min)',
    ledLabel: 'LED traseiro apagado',
  },
  LISTENING: {
    label: 'Ouvindo',
    description: 'Olhos bem abertos e atentos aguardando seu comando',
    ledLabel: 'LED verde aceso (GPIO 16)',
  },
  THINKING: {
    label: 'Pensando',
    description: 'Olhar azul focado pensando com agilidade',
    ledLabel: 'LED azul aceso (GPIO 17)',
  },
  EXECUTING: {
    label: 'Executando',
    description: 'Olhos âmbar executando ação solicitada',
    ledLabel: 'LED âmbar aceso (GPIO 4 + 16)',
  },
  SPEAKING: {
    label: 'Falando',
    description: 'Olhos verdes pulsando em sincronia com a fala',
    ledLabel: 'LED verde pulsando (GPIO 16)',
  },
  HAPPY: {
    label: 'Sorrindo',
    description: 'Olhos em arco feliz saltitando com brilho verde',
    ledLabel: 'LED verde brilhante (GPIO 16)',
  },
  ANGRY: {
    label: 'Bravo',
    description: 'Sobrancelhas cerradas e olhos vermelhos vibrando',
    ledLabel: 'LED vermelho aceso (GPIO 4)',
  },
  SLEEPING: {
    label: 'Dormindo',
    description: 'Modo ociosidade (5 min): pálpebras fechadas com Zzz flutuando',
    ledLabel: 'LED traseiro apagado',
  },
};
