import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ExternalLink,
  Mic,
  MicOff,
  Paperclip,
  Play,
  PlayCircle,
  Send,
  SlidersHorizontal,
  Terminal,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  ChatTurn,
  EspEyeState,
  T4Attachment,
  T4ProfileUpdates,
  T4SourceCitation,
  T4UserProfile,
  ToolActionRecord,
} from '../types/t4';
import type { SettingsSection } from './SettingsModal';

interface VoiceChatPanelProps {
  onStateChange: (state: EspEyeState) => void;
  onAudioLevel: (level: number) => void;
  voiceGender: 'female' | 'male';
  onChangeVoiceGender: (voice: 'female' | 'male') => void;
  onOpenSettings: (section?: SettingsSection) => void;
  userProfile: T4UserProfile;
  onMergeProfileUpdates: (updates: T4ProfileUpdates) => string[];
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
  resultIndex: number;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

const WAKE_VARIATIONS = [
  'tech 4.0',
  'tech quatro ponto zero',
  'tec 4.0',
  't4',
  't 4',
  'tê quatro',
  'te quatro',
];

const QUICK_PROMPTS = [
  'T4, abra suas configurações',
  'T4, quero definir meu perfil e onde eu trabalho',
  'Tech 4.0, explica passo a passo o que é uma API REST',
];

function detectLocalSettingsIntent(text: string): SettingsSection | null {
  const lower = text.toLowerCase();
  const asksSettings =
    lower.includes('configuraç') ||
    lower.includes('configurac') ||
    lower.includes('ajustes') ||
    lower.includes('menu de ajustes');
  if (!asksSettings) return null;
  if (lower.includes('wi-fi') || lower.includes('wifi')) return 'wifi';
  if (lower.includes('bluetooth')) return 'bluetooth';
  if (lower.includes('gemini')) return 'gemini';
  if (lower.includes('perfil') || lower.includes('aprendizado') || lower.includes('memória')) return 'perfil';
  return 'geral';
}

function extractCommandAfterWake(
  text: string,
  assistantName?: string
): string | null {
  const lower = text.toLowerCase().trim();
  const customWake = assistantName?.trim().toLowerCase();
  const candidates =
    customWake && !WAKE_VARIATIONS.includes(customWake)
      ? [customWake, ...WAKE_VARIATIONS]
      : WAKE_VARIATIONS;

  for (const wake of candidates) {
    if (lower.includes(wake)) {
      const escaped = wake.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(`.*?\\b${escaped}\\b[,:\\s]*`, 'i');
      const cmd = text.replace(regex, '').trim();
      return cmd || '__APENAS_CHAMOU__';
    }
  }
  return null;
}

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export default function VoiceChatPanel({
  onStateChange,
  onAudioLevel,
  voiceGender,
  onChangeVoiceGender,
  onOpenSettings,
  userProfile,
  onMergeProfileUpdates,
}: VoiceChatPanelProps) {
  const assistantName = userProfile.assistantName.trim() || 'T4';

  const [turns, setTurns] = useState<ChatTurn[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: userProfile.userName
        ? `Olá, ${userProfile.userName}. Sou ${assistantName}, sua assistente inteligente${
            userProfile.workplaceName.trim()
              ? ` conectada ao seu trabalho em ${userProfile.workplaceName.trim()}`
              : ''
          }. Já estou adaptada ao seu perfil e pronta para ajudar.`
        : `Olá. Sou ${assistantName}, sua assistente inteligente para ESP32 e PC. Diga onde você trabalha e o que precisa criar para que eu me adapte ao seu dia a dia.`,
      timestamp: new Date().toLocaleTimeString('pt-BR', {
        hour: '2-digit',
        minute: '2-digit',
      }),
    },
  ]);
  const [input, setInput] = useState('');
  const [attachment, setAttachment] = useState<T4Attachment | null>(null);
  const [busy, setBusy] = useState(false);
  const [muted, setMuted] = useState(false);
  const [wakeMode, setWakeMode] = useState(false);
  const [pushTalking, setPushTalking] = useState(false);
  const [transcriptPreview, setTranscriptPreview] = useState('');
  const [micError, setMicError] = useState<string | null>(null);
  const [runningDemo, setRunningDemo] = useState(false);

  const sessionIdRef = useRef<string>(
    `t4-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  );
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const listEndRef = useRef<HTMLDivElement | null>(null);
  const wakeActiveRef = useRef(false);
  const awaitingWakeCommandRef = useRef(false);

  const speechSupported = Boolean(getSpeechRecognitionCtor());

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [turns]);

  const speakBrowserFallback = useCallback(
    (text: string): Promise<void> => {
      return new Promise((resolve) => {
        if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
          resolve();
          return;
        }
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(text);
        utter.lang = 'pt-BR';
        utter.rate = 1.0;
        utter.pitch = voiceGender === 'female' ? 1.04 : 0.96;
        const interval = window.setInterval(() => {
          onAudioLevel(0.45 + Math.random() * 0.45);
        }, 90);
        utter.onend = () => {
          window.clearInterval(interval);
          onAudioLevel(0);
          resolve();
        };
        utter.onerror = () => {
          window.clearInterval(interval);
          onAudioLevel(0);
          resolve();
        };
        window.speechSynthesis.speak(utter);
      });
    },
    [onAudioLevel, voiceGender]
  );

  const speakText = useCallback(
    async (text: string, postState: EspEyeState = 'IDLE') => {
      if (muted || !text.trim()) {
        onStateChange(postState);
        return;
      }

      onStateChange('SPEAKING');

      try {
        const res = await fetch('/api/t4/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text, voice: voiceGender }),
        });

        if (!res.ok) {
          throw new Error('TTS fallback');
        }

        const data = (await res.json()) as {
          audioBase64?: string;
          mimeType?: string;
        };

        if (!data.audioBase64) {
          throw new Error('Áudio ausente');
        }

        await new Promise<void>((resolve) => {
          if (audioElRef.current) {
            audioElRef.current.pause();
          }
          const audio = new Audio(
            `data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`
          );
          audioElRef.current = audio;

          const levelTimer = window.setInterval(() => {
            onAudioLevel(0.45 + Math.random() * 0.5);
          }, 85);

          const cleanup = () => {
            window.clearInterval(levelTimer);
            onAudioLevel(0);
            resolve();
          };

          audio.onended = cleanup;
          audio.onerror = () => {
            window.clearInterval(levelTimer);
            onAudioLevel(0);
            void speakBrowserFallback(text).then(resolve);
          };

          audio.play().catch(() => {
            window.clearInterval(levelTimer);
            onAudioLevel(0);
            void speakBrowserFallback(text).then(resolve);
          });
        });
      } catch {
        await speakBrowserFallback(text);
      } finally {
        onStateChange(postState);
      }
    },
    [muted, onAudioLevel, onStateChange, speakBrowserFallback, voiceGender]
  );

  const sendToT4 = useCallback(
    async (rawText: string, attachedFile?: T4Attachment | null) => {
      const cleaned = rawText.trim();
      if ((!cleaned && !attachedFile) || busy) return;

      const userTurn: ChatTurn = {
        id: `u-${Date.now()}`,
        role: 'user',
        text: cleaned || `Arquivo anexado: ${attachedFile?.name}`,
        attachmentName: attachedFile?.name,
        timestamp: new Date().toLocaleTimeString('pt-BR', {
          hour: '2-digit',
          minute: '2-digit',
        }),
      };

      setTurns((prev) => [...prev, userTurn]);
      setBusy(true);
      onStateChange('THINKING');

      try {
        const res = await fetch('/api/t4/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: cleaned,
            sessionId: sessionIdRef.current,
            userProfile,
            attachment: attachedFile ?? undefined,
          }),
        });

        const payload = (await res.json()) as {
          reply?: string;
          sessionId?: string;
          toolActions?: ToolActionRecord[];
          sources?: T4SourceCitation[];
          suggestedState?: EspEyeState;
          openSettingsSection?: SettingsSection;
          profileUpdates?: T4ProfileUpdates;
          error?: string;
        };

        if (!res.ok) {
          throw new Error(payload.error || 'Falha na resposta do servidor.');
        }

        if (payload.sessionId) {
          sessionIdRef.current = payload.sessionId;
        }

        const learnedSummary = payload.profileUpdates
          ? onMergeProfileUpdates(payload.profileUpdates)
          : [];

        const fallbackSection = detectLocalSettingsIntent(cleaned);
        const settingsSectionToOpen =
          payload.openSettingsSection ?? fallbackSection;

        if (settingsSectionToOpen) {
          onOpenSettings(settingsSectionToOpen);
        }

        const replyText =
          payload.reply ||
          'Tudo certo, sua solicitação foi processada com tranquilidade.';

        const assistantTurn: ChatTurn = {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: replyText,
          timestamp: new Date().toLocaleTimeString('pt-BR', {
            hour: '2-digit',
            minute: '2-digit',
          }),
          toolActions: payload.toolActions,
          sources:
            payload.sources && payload.sources.length > 0
              ? payload.sources
              : undefined,
          learnedSummary: learnedSummary.length > 0 ? learnedSummary : undefined,
        };

        setTurns((prev) => [...prev, assistantTurn]);
        setBusy(false);
        void speakText(replyText, payload.suggestedState ?? 'IDLE');
      } catch (err: unknown) {
        const fallbackSection = detectLocalSettingsIntent(cleaned);
        if (fallbackSection) {
          onOpenSettings(fallbackSection);
          const replyText =
            'Abri o menu de ajustes para você configurar o Wi-Fi, o Bluetooth, o perfil de aprendizado e verificar a conexão com o Gemini.';
          setTurns((prev) => [
            ...prev,
            {
              id: `a-${Date.now()}`,
              role: 'assistant',
              text: replyText,
              timestamp: new Date().toLocaleTimeString('pt-BR', {
                hour: '2-digit',
                minute: '2-digit',
              }),
            },
          ]);
          setBusy(false);
          void speakText(replyText, 'IDLE');
          return;
        }
        const errMsg =
          err instanceof Error ? err.message : 'Erro ao consultar a T4.';
        setTurns((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: 'assistant',
            text: `Peço desculpas, não consegui concluir agora: ${errMsg}`,
            error: errMsg,
            timestamp: new Date().toLocaleTimeString('pt-BR', {
              hour: '2-digit',
              minute: '2-digit',
            }),
          },
        ]);
        onStateChange('IDLE');
        setBusy(false);
      }
    },
    [busy, onMergeProfileUpdates, onOpenSettings, onStateChange, speakText, userProfile]
  );

  const stopRecognition = useCallback(() => {
    wakeActiveRef.current = false;
    awaitingWakeCommandRef.current = false;
    setWakeMode(false);
    setPushTalking(false);
    setTranscriptPreview('');
    if (recognitionRef.current) {
      recognitionRef.current.onend = null;
      recognitionRef.current.abort();
      recognitionRef.current = null;
    }
    if (!busy) {
      onStateChange('IDLE');
    }
  }, [busy, onStateChange]);

  const startWakeListening = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setMicError('Reconhecimento de voz não suportado neste navegador.');
      return;
    }
    setMicError(null);
    stopRecognition();

    const rec = new Ctor();
    rec.lang = 'pt-BR';
    rec.continuous = true;
    rec.interimResults = true;
    wakeActiveRef.current = true;
    setWakeMode(true);

    rec.onresult = (event) => {
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const spoken = result[0]?.transcript?.trim() ?? '';
        if (!spoken) continue;
        setTranscriptPreview(spoken);

        if (!result.isFinal) continue;
        setTranscriptPreview('');

        if (awaitingWakeCommandRef.current) {
          awaitingWakeCommandRef.current = false;
          void sendToT4(spoken);
          continue;
        }

        const extracted = extractCommandAfterWake(spoken, assistantName);
        if (extracted === '__APENAS_CHAMOU__') {
          awaitingWakeCommandRef.current = true;
          onStateChange('LISTENING');
          void speakText('Estou ouvindo com atenção. Pode dizer o que precisa.');
        } else if (extracted) {
          onStateChange('LISTENING');
          void sendToT4(extracted);
        }
      }
    };

    rec.onerror = (ev) => {
      if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
        setMicError('Permissão de microfone negada no navegador.');
        stopRecognition();
      }
    };

    rec.onend = () => {
      if (wakeActiveRef.current) {
        try {
          rec.start();
        } catch {
          stopRecognition();
        }
      }
    };

    try {
      rec.start();
      recognitionRef.current = rec;
    } catch {
      setMicError('Não foi possível iniciar o microfone.');
      stopRecognition();
    }
  }, [assistantName, onStateChange, sendToT4, speakText, stopRecognition]);

  const startSingleUtterance = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setMicError('Reconhecimento de voz não suportado neste navegador.');
      return;
    }
    setMicError(null);
    stopRecognition();

    const rec = new Ctor();
    rec.lang = 'pt-BR';
    rec.continuous = false;
    rec.interimResults = true;
    setPushTalking(true);
    onStateChange('LISTENING');

    rec.onresult = (event) => {
      const last = event.results[event.results.length - 1];
      const spoken = last?.[0]?.transcript?.trim() ?? '';
      setTranscriptPreview(spoken);
      if (last?.isFinal && spoken) {
        setTranscriptPreview('');
        setPushTalking(false);
        const cmd = extractCommandAfterWake(spoken, assistantName);
        const finalText =
          cmd && cmd !== '__APENAS_CHAMOU__' ? cmd : spoken;
        void sendToT4(finalText);
      }
    };

    rec.onerror = (ev) => {
      setPushTalking(false);
      onStateChange('IDLE');
      if (ev.error === 'not-allowed') {
        setMicError('Permissão de microfone negada no navegador.');
      }
    };

    rec.onend = () => {
      setPushTalking(false);
      setTranscriptPreview('');
    };

    try {
      rec.start();
      recognitionRef.current = rec;
    } catch {
      setPushTalking(false);
      onStateChange('IDLE');
    }
  }, [onStateChange, sendToT4, stopRecognition]);

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        recognitionRef.current.onend = null;
        recognitionRef.current.abort();
      }
      if (audioElRef.current) {
        audioElRef.current.pause();
      }
    };
  }, []);

  const playVoiceSample = useCallback(async () => {
    if (busy || runningDemo) return;
    if (muted) setMuted(false);
    setBusy(true);
    const sampleLine =
      voiceGender === 'female'
        ? `Olá. Eu sou ${assistantName}, sua assistente pessoal do projeto Tech 4.0. Minha voz está em ritmo natural de conversa para ajudar você tanto na placa ESP32 quanto no computador.`
        : `Olá. Eu sou ${assistantName}, seu assistente pessoal do projeto Tech 4.0. Minha voz está em ritmo natural de conversa para ajudar você tanto na placa ESP32 quanto no computador.`;

    setTurns((prev) => [
      ...prev,
      {
        id: `sample-${Date.now()}`,
        role: 'assistant',
        text: sampleLine,
        timestamp: new Date().toLocaleTimeString('pt-BR', {
          hour: '2-digit',
          minute: '2-digit',
        }),
      },
    ]);

    try {
      onStateChange('SPEAKING');
      const res = await fetch('/api/t4/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: sampleLine, voice: voiceGender }),
      });

      if (!res.ok) throw new Error('TTS fallback');
      const data = (await res.json()) as {
        audioBase64?: string;
        mimeType?: string;
      };
      if (!data.audioBase64) throw new Error('Sem áudio');

      await new Promise<void>((resolve) => {
        if (audioElRef.current) {
          audioElRef.current.pause();
        }
        const audio = new Audio(
          `data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`
        );
        audioElRef.current = audio;

        const levelTimer = window.setInterval(() => {
          onAudioLevel(0.45 + Math.random() * 0.5);
        }, 85);

        const done = () => {
          window.clearInterval(levelTimer);
          onAudioLevel(0);
          resolve();
        };

        audio.onended = done;
        audio.onerror = () => {
          window.clearInterval(levelTimer);
          onAudioLevel(0);
          void speakBrowserFallback(sampleLine).then(resolve);
        };
        audio.play().catch(() => {
          window.clearInterval(levelTimer);
          onAudioLevel(0);
          void speakBrowserFallback(sampleLine).then(resolve);
        });
      });
    } catch {
      await speakBrowserFallback(sampleLine);
    } finally {
      onStateChange('IDLE');
      setBusy(false);
    }
  }, [
    busy,
    muted,
    onAudioLevel,
    onStateChange,
    runningDemo,
    speakBrowserFallback,
    voiceGender,
  ]);

  const runInteractionTest = useCallback(async () => {
    if (busy || runningDemo) return;
    if (muted) setMuted(false);
    setRunningDemo(true);

    const timeNow = () =>
      new Date().toLocaleTimeString('pt-BR', {
        hour: '2-digit',
        minute: '2-digit',
      });

    try {
      // 1. Ouvindo usuário
      onStateChange('LISTENING');
      setTurns((prev) => [
        ...prev,
        {
          id: `demo-u-${Date.now()}`,
          role: 'user',
          text: 'Tech 4.0, faz um teste completo de voz e mostra suas expressões no visor!',
          timestamp: timeNow(),
        },
      ]);
      await new Promise((r) => setTimeout(r, 900));

      // 2. Pensando com olhar azul focado
      onStateChange('THINKING');
      await new Promise((r) => setTimeout(r, 1700));

      // 3. Executando ação no sistema
      onStateChange('EXECUTING');
      await new Promise((r) => setTimeout(r, 700));

      // 4. Resposta falada com voz real
      const reply =
        'Teste concluído com sucesso. Observe que, enquanto reflito sobre sua pergunta, meus olhos ficam em um tom azul sereno. Agora vou sorrir, demonstrar uma expressão brava e voltar a piscar suavemente em espera.';
      setTurns((prev) => [
        ...prev,
        {
          id: `demo-a-${Date.now()}`,
          role: 'assistant',
          text: reply,
          timestamp: timeNow(),
          toolActions: [
            {
              name: 'teste_interacao_t4',
              args: { modo: 'completo' },
              result:
                'Sequência executada: LISTENING -> THINKING (olhar azul focado) -> SPEAKING -> HAPPY -> ANGRY -> IDLE.',
            },
          ],
        },
      ]);

      await speakText(reply, 'HAPPY');
      await new Promise((r) => setTimeout(r, 1300));
      onStateChange('ANGRY');
      await new Promise((r) => setTimeout(r, 1200));
      onStateChange('IDLE');
    } finally {
      setRunningDemo(false);
    }
  }, [busy, muted, onStateChange, runningDemo, speakText]);

  const handleSelectFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (file.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onload = () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        const base64 = result.includes(',') ? result.split(',')[1] : result;
        setAttachment({
          name: file.name,
          mimeType: file.type,
          base64,
        });
      };
      reader.readAsDataURL(file);
    } else {
      const reader = new FileReader();
      reader.onload = () => {
        const textContent = typeof reader.result === 'string' ? reader.result : '';
        setAttachment({
          name: file.name,
          mimeType: file.type || 'text/plain',
          textContent,
        });
      };
      reader.readAsText(file);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if ((!input.trim() && !attachment) || busy || runningDemo) return;
    const msg = input.trim();
    const attached = attachment;
    setInput('');
    setAttachment(null);
    const cmd = msg ? extractCommandAfterWake(msg, assistantName) : null;
    void sendToT4(
      cmd && cmd !== '__APENAS_CHAMOU__' ? cmd : msg,
      attached
    );
  };

  return (
    <section
      aria-label={`Assistente de Voz ${assistantName}`}
      className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-4 h-full"
    >
      {/* Cabeçalho de controles de voz */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Assistente de Voz {assistantName}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {userProfile.workplaceName.trim()
              ? userProfile.workplaceName.trim()
              : 'Assistente adaptável ao seu perfil'}
            {userProfile.userName ? ` · ${userProfile.userName}` : ''}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div
            role="group"
            aria-label="Selecionar voz do T4"
            className="flex items-center p-0.5 bg-slate-100 rounded-lg"
          >
            <button
              type="button"
              onClick={() => onChangeVoiceGender('female')}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                voiceGender === 'female'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Voz Feminina
            </button>
            <button
              type="button"
              onClick={() => onChangeVoiceGender('male')}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                voiceGender === 'male'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Voz Masculina
            </button>
          </div>

          <button
            type="button"
            onClick={() => onOpenSettings('geral')}
            aria-label="Abrir configurações do T4"
            title="Configurações"
            className="p-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <SlidersHorizontal className="w-4 h-4 text-slate-600" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => {
              if (!muted && audioElRef.current) {
                audioElRef.current.pause();
                onAudioLevel(0);
                onStateChange('IDLE');
              }
              setMuted((m) => !m);
            }}
            aria-label={muted ? 'Ativar áudio do T4' : 'Silenciar áudio do T4'}
            className="p-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
          >
            {muted ? (
              <VolumeX className="w-4 h-4 text-slate-400" aria-hidden="true" />
            ) : (
              <Volume2 className="w-4 h-4 text-emerald-600" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Controles de Microfone e Testes */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={!speechSupported || busy || runningDemo}
          onClick={() =>
            pushTalking ? stopRecognition() : startSingleUtterance()
          }
          className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
            pushTalking
              ? 'bg-emerald-600 text-white hover:bg-emerald-700'
              : 'bg-slate-900 text-white hover:bg-slate-800'
          }`}
        >
          {pushTalking ? (
            <MicOff className="w-3.5 h-3.5" aria-hidden="true" />
          ) : (
            <Mic className="w-3.5 h-3.5" aria-hidden="true" />
          )}
          {pushTalking ? 'Ouvindo comando...' : 'Falar agora'}
        </button>

        <button
          type="button"
          disabled={!speechSupported || busy || runningDemo}
          onClick={() => (wakeMode ? stopRecognition() : startWakeListening())}
          className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
            wakeMode
              ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          {wakeMode ? 'Desativar escuta contínua' : 'Modo Wake-Word ("T4")'}
        </button>

        <button
          type="button"
          disabled={busy || runningDemo}
          onClick={() => void playVoiceSample()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <Play className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
          Ouvir exemplo de voz
        </button>

        <button
          type="button"
          disabled={busy || runningDemo}
          onClick={() => void runInteractionTest()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <PlayCircle className="w-3.5 h-3.5" aria-hidden="true" />
          {runningDemo ? 'Testando interação...' : 'Testar interação completa'}
        </button>

        {transcriptPreview && (
          <span className="text-xs text-slate-500 truncate max-w-xs">
            "{transcriptPreview}"
          </span>
        )}
      </div>

      {micError && (
        <p className="text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
          {micError}
        </p>
      )}

      {/* Histórico de conversa */}
      <div className="flex-1 min-h-[260px] max-h-[380px] overflow-y-auto space-y-3 pr-1">
        {turns.map((turn) => (
          <div
            key={turn.id}
            className={`flex flex-col gap-1.5 ${
              turn.role === 'user' ? 'items-end' : 'items-start'
            }`}
          >
            <div
              className={`max-w-[88%] rounded-xl px-4 py-2.5 text-sm leading-relaxed ${
                turn.role === 'user'
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-50 border border-slate-200 text-slate-800'
              }`}
            >
              <p className="whitespace-pre-wrap">{turn.text}</p>

              {turn.attachmentName && (
                <div className="mt-1.5 text-[11px] opacity-80">
                  Anexo: {turn.attachmentName}
                </div>
              )}

              {turn.learnedSummary && turn.learnedSummary.length > 0 && (
                <div className="mt-2 pt-2 border-t border-slate-200/80 text-[11px] text-emerald-700">
                  Perfil adaptado: {turn.learnedSummary.join(' · ')}
                </div>
              )}

              {turn.sources && turn.sources.length > 0 && (
                <div className="mt-2 pt-2 border-t border-slate-200/80 space-y-1">
                  <div className="text-[11px] font-medium text-slate-500">
                    Fontes consultadas:
                  </div>
                  {turn.sources.map((src) => (
                    <a
                      key={src.url}
                      href={src.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-1.5 text-xs text-emerald-700 hover:underline truncate"
                    >
                      <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                      <span className="truncate">{src.title || src.url}</span>
                    </a>
                  ))}
                </div>
              )}

              {turn.toolActions && turn.toolActions.length > 0 && (
                <div className="mt-2.5 pt-2 border-t border-slate-200 space-y-1.5">
                  {turn.toolActions.map((act, idx) => (
                    <div
                      key={`${turn.id}-act-${idx}`}
                      className="flex items-start gap-2 text-xs font-mono text-slate-600 bg-white border border-slate-200 rounded-md px-2.5 py-1.5"
                    >
                      <Terminal
                        className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <div className="font-medium text-slate-800">
                          {act.name}
                        </div>
                        <div className="text-slate-600 break-words">
                          {act.result}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <span className="text-[11px] text-slate-400 px-1 tabular-nums">
              {turn.role === 'user' ? 'Você' : assistantName} · {turn.timestamp}
            </span>
          </div>
        ))}
        <div ref={listEndRef} />
      </div>

      {/* Sugestões rápidas de comando */}
      <div className="flex flex-wrap gap-1.5">
        {QUICK_PROMPTS.map((prompt) => {
          const displayPrompt = prompt.replace(/^T4\b/, assistantName);
          return (
            <button
              key={prompt}
              type="button"
              disabled={busy}
              onClick={() => {
                const cmd = extractCommandAfterWake(displayPrompt, assistantName);
                void sendToT4(cmd && cmd !== '__APENAS_CHAMOU__' ? cmd : displayPrompt);
              }}
              className="text-xs text-slate-600 bg-slate-100 hover:bg-slate-200/70 hover:text-slate-900 px-3 py-1.5 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
            >
              {displayPrompt}
            </button>
          );
        })}
      </div>

      {attachment && (
        <div className="flex items-center justify-between gap-2 px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700">
          <span className="truncate">
            Arquivo anexado: <strong>{attachment.name}</strong>
          </span>
          <button
            type="button"
            onClick={() => setAttachment(null)}
            aria-label="Remover anexo"
            className="text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Entrada de texto e anexo */}
      <form onSubmit={handleSubmit} className="flex items-center gap-2 pt-1">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*,.txt,.md,.ts,.tsx,.js,.jsx,.py,.json,.sql,.css,.html,.csv,.log"
          onChange={handleSelectFile}
          className="hidden"
        />
        <button
          type="button"
          disabled={busy || runningDemo}
          onClick={() => fileInputRef.current?.click()}
          title="Anexar imagem ou arquivo de código para análise"
          aria-label="Anexar imagem ou arquivo de código"
          className="p-2.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50 transition-colors cursor-pointer shrink-0"
        >
          <Paperclip className="w-4 h-4" aria-hidden="true" />
        </button>

        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={`Digite um comando ou cole um link (ex: "${assistantName}, abra suas configurações")`}
          disabled={busy}
          className="flex-1 min-w-0 px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600"
        />
        <button
          type="submit"
          disabled={busy || (!input.trim() && !attachment)}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Send className="w-4 h-4" aria-hidden="true" />
          {busy ? 'Pensando...' : 'Enviar'}
        </button>
      </form>
    </section>
  );
}
