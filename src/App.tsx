import { useCallback, useEffect, useRef, useState } from 'react';
import { Download, SlidersHorizontal } from 'lucide-react';
import Esp32HardwareSimulator from './components/Esp32HardwareSimulator';
import ProjectExplorer from './components/ProjectExplorer';
import SettingsModal, { SettingsSection } from './components/SettingsModal';
import SetupGuide from './components/SetupGuide';
import VoiceChatPanel from './components/VoiceChatPanel';
import { useWebSerial } from './hooks/useWebSerial';
import {
  EspEyeState,
  T4DisplayMode,
  T4ProfileUpdates,
  T4SettingsState,
  T4UserProfile,
} from './types/t4';
import { downloadTech4ProjectZip } from './utils/zipExport';

type ActiveView = 'studio' | 'files' | 'guide';

const INACTIVITY_TIMEOUT_SECONDS = 300; // 5 minutos
const SETTINGS_STORAGE_KEY = 'tech4_settings_v1';
const PROFILE_STORAGE_KEY = 'tech4_adaptive_profile_v1';

const DEFAULT_SETTINGS: T4SettingsState = {
  wifiEnabled: false,
  wifiSsid: '',
  wifiStatus: 'disconnected',
  bluetoothEnabled: false,
  bluetoothDeviceName: 'Tech4-T4-ESP32',
  bluetoothStatus: 'off',
  aiEngine: 'gemini',
};

const DEFAULT_USER_PROFILE: T4UserProfile = {
  assistantName: 'T4',
  userName: '',
  workplaceName: '',
  workplaceRole: '',
  preferredDepth: 'equilibrado',
  preferredTone: 'sutil, gentil, claro e natural',
  focusAreas: [],
  learnedNotes: [],
  enabledSkills: [
    'engenharia_software',
    'design_ui_ux',
    'url_context',
    'multimodal_arquivos',
    'hardware_automacao',
  ],
  interactionCount: 0,
};

export default function App() {
  const [activeView, setActiveView] = useState<ActiveView>('studio');
  const [eyeState, setEyeState] = useState<EspEyeState>('IDLE');
  const [displayMode, setDisplayMode] = useState<T4DisplayMode>('esp32');
  const [batteryLevel, setBatteryLevel] = useState<number>(85);
  const [audioLevel, setAudioLevel] = useState(0);
  const [downloadingZip, setDownloadingZip] = useState(false);
  const [downloadingRepoZip, setDownloadingRepoZip] = useState(false);
  const [idleSecondsRemaining, setIdleSecondsRemaining] = useState(
    INACTIVITY_TIMEOUT_SECONDS
  );
  const [voiceGender, setVoiceGender] = useState<'female' | 'male'>('female');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsSection, setSettingsSection] =
    useState<SettingsSection>('geral');
  const [settings, setSettings] = useState<T4SettingsState>(() => {
    try {
      const saved = localStorage.getItem(SETTINGS_STORAGE_KEY);
      return saved
        ? { ...DEFAULT_SETTINGS, ...(JSON.parse(saved) as Partial<T4SettingsState>) }
        : DEFAULT_SETTINGS;
    } catch {
      return DEFAULT_SETTINGS;
    }
  });
  const [userProfile, setUserProfile] = useState<T4UserProfile>(() => {
    try {
      const saved = localStorage.getItem(PROFILE_STORAGE_KEY);
      return saved
        ? { ...DEFAULT_USER_PROFILE, ...(JSON.parse(saved) as Partial<T4UserProfile>) }
        : DEFAULT_USER_PROFILE;
    } catch {
      return DEFAULT_USER_PROFILE;
    }
  });

  const lastActivityRef = useRef<number>(Date.now());
  const serial = useWebSerial();

  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Ignora erro de storage
    }
  }, [settings]);

  useEffect(() => {
    try {
      localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(userProfile));
    } catch {
      // Ignora erro de storage
    }
  }, [userProfile]);

  const handleUpdateSettings = useCallback(
    (patch: Partial<T4SettingsState>) => {
      setSettings((prev) => ({ ...prev, ...patch }));
    },
    []
  );

  const handleUpdateUserProfile = useCallback(
    (patch: Partial<T4UserProfile>) => {
      setUserProfile((prev) => ({ ...prev, ...patch }));
    },
    []
  );

  const handleResetUserProfile = useCallback(() => {
    setUserProfile(DEFAULT_USER_PROFILE);
  }, []);

  const handleMergeProfileUpdates = useCallback(
    (updates: T4ProfileUpdates): string[] => {
      const summary: string[] = [];
      if (updates.assistantName) summary.push(`Novo nome: ${updates.assistantName}`);
      if (updates.userName) summary.push(`Usuário: ${updates.userName}`);
      if (updates.workplaceName) summary.push(`Local: ${updates.workplaceName}`);
      if (updates.workplaceRole) summary.push(`Área: ${updates.workplaceRole}`);
      if (updates.preferredDepth) summary.push(`Estilo: ${updates.preferredDepth}`);
      if (updates.newFocusAreas && updates.newFocusAreas.length > 0) {
        summary.push(`Temas: ${updates.newFocusAreas.join(', ')}`);
      }
      if (updates.newNotes && updates.newNotes.length > 0) {
        summary.push(`${updates.newNotes.length} contexto(s) memorizado(s)`);
      }

      setUserProfile((prev) => ({
        ...prev,
        assistantName: updates.assistantName || prev.assistantName,
        userName: updates.userName || prev.userName,
        workplaceName: updates.workplaceName || prev.workplaceName,
        workplaceRole: updates.workplaceRole || prev.workplaceRole,
        preferredDepth: updates.preferredDepth || prev.preferredDepth,
        preferredTone: updates.preferredTone || prev.preferredTone,
        focusAreas: Array.from(
          new Set([...prev.focusAreas, ...(updates.newFocusAreas ?? [])])
        ),
        learnedNotes: Array.from(
          new Set([...prev.learnedNotes, ...(updates.newNotes ?? [])])
        ).slice(-20),
        interactionCount:
          prev.interactionCount + (updates.incrementInteraction ? 1 : 0),
        lastInteractionAt: new Date().toISOString(),
      }));

      return summary;
    },
    []
  );

  const handleOpenSettings = useCallback((section: SettingsSection = 'geral') => {
    setSettingsSection(section);
    setSettingsOpen(true);
  }, []);

  const handleEyeStateChange = useCallback(
    (nextState: EspEyeState) => {
      setEyeState(nextState);
      if (nextState !== 'SLEEPING') {
        lastActivityRef.current = Date.now();
        setIdleSecondsRemaining(INACTIVITY_TIMEOUT_SECONDS);
      }
      if (serial.connected) {
        void serial.sendState(nextState);
      }
    },
    [serial]
  );

  const handleBatteryLevelChange = useCallback(
    (nextLevel: number) => {
      const clamped = Math.max(0, Math.min(100, Math.round(nextLevel)));
      setBatteryLevel(clamped);
      if (serial.connected) {
        void serial.sendBattery(clamped);
      }
    },
    [serial]
  );

  useEffect(() => {
    if (serial.connected) {
      void serial.sendBattery(batteryLevel);
    }
  }, [serial.connected]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (eyeState === 'SLEEPING') {
        setIdleSecondsRemaining(0);
        return;
      }

      if (
        eyeState === 'LISTENING' ||
        eyeState === 'THINKING' ||
        eyeState === 'EXECUTING' ||
        eyeState === 'SPEAKING'
      ) {
        lastActivityRef.current = Date.now();
        setIdleSecondsRemaining(INACTIVITY_TIMEOUT_SECONDS);
        return;
      }

      const elapsedSec = Math.floor(
        (Date.now() - lastActivityRef.current) / 1000
      );
      const remaining = Math.max(0, INACTIVITY_TIMEOUT_SECONDS - elapsedSec);
      setIdleSecondsRemaining(remaining);

      if (remaining === 0) {
        setEyeState('SLEEPING');
        if (serial.connected) {
          void serial.sendState('SLEEPING');
        }
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, [eyeState, serial]);

  const handleDownloadZip = useCallback(async () => {
    setDownloadingZip(true);
    try {
      await downloadTech4ProjectZip();
    } finally {
      setDownloadingZip(false);
    }
  }, []);

  const handleDownloadRepoZip = useCallback(async () => {
    setDownloadingRepoZip(true);
    try {
      const res = await fetch('/api/t4/export-github-zip');
      if (!res.ok) {
        throw new Error('Falha ao gerar pacote completo.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'Tech4_T4_GitHub_Pronto.zip';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } finally {
      setDownloadingRepoZip(false);
    }
  }, []);

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F6F8] text-slate-900">
      {/* Top Bar Contract: 3 zonas separadas por gap-8 */}
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-[1320px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zona 1: Wordmark em uma linha, sem badges ou subtítulos */}
          <button
            type="button"
            onClick={() => setActiveView('studio')}
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Tech 4.0
          </button>

          {/* Zona 2: Links de navegação limpos */}
          <nav
            aria-label="Navegação principal"
            className="flex items-center gap-6 overflow-x-auto"
          >
            <button
              type="button"
              onClick={() => setActiveView('studio')}
              className={`py-5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeView === 'studio'
                  ? 'border-emerald-600 text-slate-900'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              Assistente T4
            </button>
            <button
              type="button"
              onClick={() => setActiveView('files')}
              className={`py-5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeView === 'files'
                  ? 'border-emerald-600 text-slate-900'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              Arquivos ESP32 + PC
            </button>
            <button
              type="button"
              onClick={() => setActiveView('guide')}
              className={`py-5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeView === 'guide'
                  ? 'border-emerald-600 text-slate-900'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              Guia e Pinagem
            </button>
          </nav>

          {/* Zona 3: Ação primária */}
          <div className="shrink-0 flex items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadRepoZip}
              disabled={downloadingRepoZip}
              title="Baixar repositório completo limpo (sem chaves ou contas) pronto para subir no GitHub"
              className="hidden md:inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              {downloadingRepoZip ? 'Gerando...' : 'ZIP GitHub Limpo'}
            </button>

            <button
              type="button"
              onClick={handleDownloadZip}
              disabled={downloadingZip}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">
                {downloadingZip ? 'Gerando ZIP...' : 'Baixar ESP32 + PC (.zip)'}
              </span>
              <span className="sm:hidden">Baixar .zip</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1320px] w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 text-balance">
              {activeView === 'studio' && 'Estúdio Interativo Tech 4.0 (T4)'}
              {activeView === 'files' && 'Projeto Completo ESP32 + Desktop PC'}
              {activeView === 'guide' && 'Guia de Instalação e Pinagem'}
            </h1>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-1">
              <span>
                {userProfile.workplaceName.trim() || 'Assistente Multiplataforma'}
              </span>
              <span aria-hidden="true">·</span>
              <span>ESP32-2432S028R + Desktop 320×240</span>
              <span aria-hidden="true">·</span>
              <span>Voz Neural pt-BR</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => handleOpenSettings('geral')}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-slate-600" aria-hidden="true" />
            Ajustes de {userProfile.assistantName.trim() || 'T4'}
          </button>
        </div>

        {activeView === 'studio' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            <div className="lg:col-span-5 flex flex-col">
              <Esp32HardwareSimulator
                eyeState={eyeState}
                onSelectState={handleEyeStateChange}
                audioLevel={audioLevel}
                idleSecondsRemaining={idleSecondsRemaining}
                displayMode={displayMode}
                onChangeDisplayMode={setDisplayMode}
                batteryLevel={batteryLevel}
                onChangeBatteryLevel={handleBatteryLevelChange}
                serialSupported={serial.supported}
                serialConnected={serial.connected}
                serialConnecting={serial.connecting}
                serialError={serial.error}
                serialLastLog={serial.lastLog}
                onConnectSerial={serial.connect}
                onDisconnectSerial={serial.disconnect}
              />
            </div>

            <div className="lg:col-span-7 flex flex-col">
              <VoiceChatPanel
                onStateChange={handleEyeStateChange}
                onAudioLevel={setAudioLevel}
                voiceGender={voiceGender}
                onChangeVoiceGender={setVoiceGender}
                onOpenSettings={handleOpenSettings}
                userProfile={userProfile}
                onMergeProfileUpdates={handleMergeProfileUpdates}
              />
            </div>
          </div>
        )}

        {activeView === 'files' && (
          <ProjectExplorer
            onDownloadZip={handleDownloadZip}
            onDownloadRepoZip={handleDownloadRepoZip}
            downloading={downloadingZip}
            downloadingRepo={downloadingRepoZip}
          />
        )}

        {activeView === 'guide' && <SetupGuide />}
      </main>

      <footer className="border-t border-slate-200 bg-white mt-auto">
        <div className="max-w-[1320px] mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
          <span>Tech 4.0 (T4) · Assistente Pessoal Adaptável</span>
          <span>Firmware ESP32 + Aplicação Desktop Python 320×240</span>
        </div>
      </footer>

      {settingsOpen && (
        <SettingsModal
          open={settingsOpen}
          initialSection={settingsSection}
          settings={settings}
          userProfile={userProfile}
          serialConnected={serial.connected}
          voiceGender={voiceGender}
          onChangeVoiceGender={setVoiceGender}
          onUpdateSettings={handleUpdateSettings}
          onUpdateUserProfile={handleUpdateUserProfile}
          onResetUserProfile={handleResetUserProfile}
          onSendSerialCommand={serial.sendCommand}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </div>
  );
}
