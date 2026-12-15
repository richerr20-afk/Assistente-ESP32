import { useState } from 'react';
import {
  Bluetooth,
  Brain,
  CheckCircle2,
  CheckSquare,
  Cpu,
  Square,
  Trash2,
  Wifi,
  X,
} from 'lucide-react';
import {
  T4_AVAILABLE_SKILLS,
  T4SettingsState,
  T4SkillId,
  T4UserProfile,
} from '../types/t4';

export type SettingsSection = 'geral' | 'wifi' | 'bluetooth' | 'gemini' | 'perfil';

interface SettingsModalProps {
  open: boolean;
  initialSection: SettingsSection;
  settings: T4SettingsState;
  userProfile: T4UserProfile;
  serialConnected: boolean;
  voiceGender: 'female' | 'male';
  onChangeVoiceGender: (v: 'female' | 'male') => void;
  onUpdateSettings: (patch: Partial<T4SettingsState>) => void;
  onUpdateUserProfile: (patch: Partial<T4UserProfile>) => void;
  onResetUserProfile: () => void;
  onSendSerialCommand: (cmd: string) => Promise<void>;
  onClose: () => void;
}

interface NavigatorWithBluetooth extends Navigator {
  bluetooth?: {
    requestDevice: (opts: { acceptAllDevices: boolean }) => Promise<{
      name?: string;
    }>;
  };
}

export default function SettingsModal({
  open,
  initialSection,
  settings,
  userProfile,
  serialConnected,
  voiceGender,
  onChangeVoiceGender,
  onUpdateSettings,
  onUpdateUserProfile,
  onResetUserProfile,
  onSendSerialCommand,
  onClose,
}: SettingsModalProps) {
  const [section, setSection] = useState<SettingsSection>(initialSection);
  const [wifiPassword, setWifiPassword] = useState('');
  const [btMessage, setBtMessage] = useState<string | null>(null);
  const [wifiMessage, setWifiMessage] = useState<string | null>(null);

  if (!open) return null;

  const activeTab =
    section === 'geral' && initialSection !== 'geral' ? initialSection : section;

  const handleConnectWifi = async (e: React.FormEvent) => {
    e.preventDefault();
    const ssid = settings.wifiSsid.trim();
    if (!ssid) {
      setWifiMessage('Informe o nome da rede Wi-Fi (SSID).');
      return;
    }

    onUpdateSettings({ wifiEnabled: true, wifiStatus: 'connecting' });
    if (serialConnected) {
      await onSendSerialCommand(`WIFI:SSID=${ssid};PASS=${wifiPassword}`);
      onUpdateSettings({ wifiStatus: 'connected' });
      setWifiMessage(`Credenciais enviadas ao ESP32 para a rede "${ssid}".`);
    } else {
      window.setTimeout(() => {
        onUpdateSettings({ wifiStatus: 'connected' });
        setWifiMessage(
          `Perfil Wi-Fi "${ssid}" salvo. Quando conectar o ESP32 via USB, os dados serão sincronizados.`
        );
      }, 450);
    }
  };

  const handleDisconnectWifi = async () => {
    if (serialConnected) {
      await onSendSerialCommand('WIFI:OFF');
    }
    onUpdateSettings({ wifiEnabled: false, wifiStatus: 'disconnected' });
    setWifiMessage('Wi-Fi desconectado.');
  };

  const handleToggleBluetooth = async () => {
    const nextEnabled = !settings.bluetoothEnabled;
    if (serialConnected) {
      await onSendSerialCommand(nextEnabled ? 'BT:ON' : 'BT:OFF');
    }
    onUpdateSettings({
      bluetoothEnabled: nextEnabled,
      bluetoothStatus: nextEnabled ? 'advertising' : 'off',
    });
    setBtMessage(
      nextEnabled
        ? `Bluetooth ativado como "${settings.bluetoothDeviceName}".`
        : 'Bluetooth desativado.'
    );
  };

  const handlePairWebBluetooth = async () => {
    const nav = navigator as NavigatorWithBluetooth;
    if (!nav.bluetooth) {
      setBtMessage(
        'Pareamento direto pelo navegador requer Chrome ou Edge em janela principal. Você também pode ativar o Bluetooth do ESP32 acima.'
      );
      return;
    }
    try {
      const device = await nav.bluetooth.requestDevice({
        acceptAllDevices: true,
      });
      onUpdateSettings({
        bluetoothEnabled: true,
        bluetoothStatus: 'paired',
        bluetoothDeviceName: device.name || settings.bluetoothDeviceName,
      });
      setBtMessage(
        `Dispositivo "${device.name || 'Bluetooth'}" pareado com sucesso.`
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Pareamento cancelado.';
      setBtMessage(msg);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Configurações do Tech 4.0"
      className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[2px] flex items-center justify-center p-4"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl overflow-hidden shadow-lg">
        {/* Cabeçalho */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Ajustes de {userProfile.assistantName.trim() || 'T4'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Wi-Fi, Bluetooth, Skills Gemini e perfil adaptativo
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar configurações"
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Navegação interna */}
        <div className="px-5 pt-3 border-b border-slate-200 flex items-center gap-4 overflow-x-auto bg-slate-50/60">
          <button
            type="button"
            onClick={() => setSection('wifi')}
            className={`inline-flex items-center gap-2 pb-3 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'wifi' || activeTab === 'geral'
                ? 'border-emerald-600 text-slate-900'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            <Wifi className="w-3.5 h-3.5" aria-hidden="true" />
            Conexão Wi-Fi
          </button>

          <button
            type="button"
            onClick={() => setSection('bluetooth')}
            className={`inline-flex items-center gap-2 pb-3 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'bluetooth'
                ? 'border-emerald-600 text-slate-900'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            <Bluetooth className="w-3.5 h-3.5" aria-hidden="true" />
            Conexão Bluetooth
          </button>

          <button
            type="button"
            onClick={() => setSection('gemini')}
            className={`inline-flex items-center gap-2 pb-3 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'gemini'
                ? 'border-emerald-600 text-slate-900'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            <Cpu className="w-3.5 h-3.5" aria-hidden="true" />
            Gemini e Skills
          </button>

          <button
            type="button"
            onClick={() => setSection('perfil')}
            className={`inline-flex items-center gap-2 pb-3 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'perfil'
                ? 'border-emerald-600 text-slate-900'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            <Brain className="w-3.5 h-3.5" aria-hidden="true" />
            Perfil e Aprendizado
          </button>
        </div>

        {/* Conteúdo da aba selecionada */}
        <div className="p-5 space-y-5 max-h-[70vh] overflow-y-auto">
          {(activeTab === 'wifi' || activeTab === 'geral') && (
            <form onSubmit={handleConnectWifi} className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Rede Wi-Fi do ESP32-2432S028R
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Estado:{' '}
                    {settings.wifiStatus === 'connected'
                      ? `Conectado a ${settings.wifiSsid}`
                      : settings.wifiStatus === 'connecting'
                      ? 'Conectando...'
                      : 'Desconectado'}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-slate-700">
                    Nome da rede (SSID)
                  </span>
                  <input
                    type="text"
                    value={settings.wifiSsid}
                    onChange={(e) =>
                      onUpdateSettings({ wifiSsid: e.target.value })
                    }
                    placeholder="Ex: MinhaCasa_2.4G"
                    className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600"
                  />
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-slate-700">
                    Senha do Wi-Fi
                  </span>
                  <input
                    type="password"
                    value={wifiPassword}
                    onChange={(e) => setWifiPassword(e.target.value)}
                    placeholder="Digite a senha"
                    className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 transition-colors cursor-pointer"
                >
                  Conectar Wi-Fi
                </button>
                {settings.wifiStatus === 'connected' && (
                  <button
                    type="button"
                    onClick={() => void handleDisconnectWifi()}
                    className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    Desconectar
                  </button>
                )}
              </div>

              {wifiMessage && (
                <p className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                  {wifiMessage}
                </p>
              )}
            </form>
          )}

          {activeTab === 'bluetooth' && (
            <div className="space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Bluetooth do T4 e ESP32
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Estado:{' '}
                  {settings.bluetoothStatus === 'paired'
                    ? `Pareado (${settings.bluetoothDeviceName})`
                    : settings.bluetoothStatus === 'advertising'
                    ? `Visível como ${settings.bluetoothDeviceName}`
                    : 'Desativado'}
                </p>
              </div>

              <label className="block space-y-1.5 max-w-sm">
                <span className="text-xs font-medium text-slate-700">
                  Nome do dispositivo Bluetooth
                </span>
                <input
                  type="text"
                  value={settings.bluetoothDeviceName}
                  onChange={(e) =>
                    onUpdateSettings({ bluetoothDeviceName: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600"
                />
              </label>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleToggleBluetooth()}
                  className={`px-4 py-2 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                    settings.bluetoothEnabled
                      ? 'bg-slate-900 text-white hover:bg-slate-800'
                      : 'bg-emerald-600 text-white hover:bg-emerald-700'
                  }`}
                >
                  {settings.bluetoothEnabled
                    ? 'Desativar Bluetooth'
                    : 'Ativar Bluetooth'}
                </button>

                <button
                  type="button"
                  onClick={() => void handlePairWebBluetooth()}
                  className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  Buscar dispositivo Bluetooth
                </button>
              </div>

              {btMessage && (
                <p className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                  {btMessage}
                </p>
              )}
            </div>
          )}

          {activeTab === 'gemini' && (
            <div className="space-y-4">
              <div className="flex items-start gap-3 p-3.5 rounded-lg border border-emerald-200 bg-emerald-50/70">
                <CheckCircle2
                  className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <div className="space-y-1">
                  <div className="text-xs font-semibold text-emerald-950">
                    Gemini conectado automaticamente a {userProfile.assistantName.trim() || 'T4'}
                  </div>
                  <p className="text-xs text-emerald-900/80 leading-relaxed">
                    Conexão nativa ativa com voz em velocidade natural e respostas
                    ágeis. Você não precisa configurar o Claude separadamente por
                    aqui.
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <span className="text-xs font-medium text-slate-700 block">
                  Perfil da voz (ritmo natural)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onChangeVoiceGender('female')}
                    className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                      voiceGender === 'female'
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-900'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    Voz Feminina (Natural)
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeVoiceGender('male')}
                    className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                      voiceGender === 'male'
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-900'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    Voz Masculina (Natural)
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-700">
                    Skills e habilidades Gemini ativadas ({userProfile.enabledSkills.length})
                  </span>
                </div>
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
                  {T4_AVAILABLE_SKILLS.map((skill) => {
                    const enabled = userProfile.enabledSkills.includes(skill.id);
                    const toggleSkill = (id: T4SkillId) => {
                      const next = enabled
                        ? userProfile.enabledSkills.filter((s) => s !== id)
                        : [...userProfile.enabledSkills, id];
                      onUpdateUserProfile({ enabledSkills: next });
                    };
                    return (
                      <button
                        key={skill.id}
                        type="button"
                        onClick={() => toggleSkill(skill.id)}
                        className="w-full px-3.5 py-2.5 flex items-start gap-3 text-left bg-white hover:bg-slate-50 transition-colors cursor-pointer"
                      >
                        {enabled ? (
                          <CheckSquare
                            className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5"
                            aria-hidden="true"
                          />
                        ) : (
                          <Square
                            className="w-4 h-4 text-slate-300 shrink-0 mt-0.5"
                            aria-hidden="true"
                          />
                        )}
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900">
                            {skill.name}
                          </div>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {skill.description}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'perfil' && (
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-3 p-3.5 rounded-lg border border-slate-200 bg-slate-50">
                <div>
                  <div className="text-xs font-semibold text-slate-900">
                    {userProfile.workplaceName.trim()
                      ? `${userProfile.workplaceName.trim()}${
                          userProfile.workplaceRole.trim()
                            ? ` · ${userProfile.workplaceRole.trim()}`
                            : ''
                        }`
                      : 'Ambiente de Trabalho (Definido pelo Usuário)'}
                  </div>
                  <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                    {userProfile.assistantName.trim() || 'T4'} se adapta ao seu
                    ambiente de trabalho e aprende suas preferências conforme você
                    conversa e define onde vai atuar.
                  </p>
                </div>
                <span className="text-xs font-mono text-slate-500 tabular-nums shrink-0">
                  {userProfile.interactionCount} interações
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-slate-700">
                    Nome da assistente
                  </span>
                  <input
                    type="text"
                    value={userProfile.assistantName}
                    onChange={(e) =>
                      onUpdateUserProfile({ assistantName: e.target.value })
                    }
                    placeholder="Ex: T4, Clara, Aria, Nexus..."
                    className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600"
                  />
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-slate-700">
                    Como ela deve chamar você
                  </span>
                  <input
                    type="text"
                    value={userProfile.userName}
                    onChange={(e) =>
                      onUpdateUserProfile({ userName: e.target.value })
                    }
                    placeholder="Aprendido na conversa ou digite aqui"
                    className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600"
                  />
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-slate-700">
                    Onde você trabalha (Empresa / Projeto)
                  </span>
                  <input
                    type="text"
                    value={userProfile.workplaceName}
                    onChange={(e) =>
                      onUpdateUserProfile({ workplaceName: e.target.value })
                    }
                    placeholder="Ex: Minha Empresa, Projeto Pessoal..."
                    className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600"
                  />
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-slate-700">
                    Área, equipe ou função
                  </span>
                  <input
                    type="text"
                    value={userProfile.workplaceRole}
                    onChange={(e) =>
                      onUpdateUserProfile({ workplaceRole: e.target.value })
                    }
                    placeholder="Ex: Time de Software, Automação, Estudos..."
                    className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600"
                  />
                </label>
              </div>

              <div className="space-y-1.5">
                <span className="text-xs font-medium text-slate-700 block">
                  Nível de detalhe das respostas
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'direto', label: 'Direto' },
                      { id: 'equilibrado', label: 'Equilibrado' },
                      { id: 'detalhado', label: 'Passo a passo' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        onUpdateUserProfile({ preferredDepth: opt.id })
                      }
                      className={`px-2 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                        userProfile.preferredDepth === opt.id
                          ? 'border-emerald-600 bg-emerald-50 text-emerald-900'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-medium text-slate-700">
                  Temas e tecnologias identificados ({userProfile.focusAreas.length})
                </div>
                {userProfile.focusAreas.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Nenhum tema registrado ainda. Mencione tecnologias ou áreas do
                    seu trabalho durante a conversa para a assistente se adaptar.
                  </p>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {userProfile.focusAreas.map((area) => (
                      <div
                        key={area}
                        className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-700"
                      >
                        <span className="truncate">{area}</span>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateUserProfile({
                              focusAreas: userProfile.focusAreas.filter(
                                (item) => item !== area
                              ),
                            })
                          }
                          aria-label={`Remover ${area}`}
                          className="text-slate-400 hover:text-slate-700 cursor-pointer"
                        >
                          <X className="w-3 h-3" aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-700">
                    Preferências e contextos aprendidos ({userProfile.learnedNotes.length})
                  </span>
                  {(userProfile.learnedNotes.length > 0 ||
                    userProfile.focusAreas.length > 0 ||
                    userProfile.userName ||
                    userProfile.workplaceName ||
                    userProfile.workplaceRole) && (
                    <button
                      type="button"
                      onClick={onResetUserProfile}
                      className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-rose-600 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" aria-hidden="true" />
                      Limpar memória
                    </button>
                  )}
                </div>
                {userProfile.learnedNotes.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Conforme você disser onde trabalha, como prefere trabalhar ou
                    quais sistemas está desenvolvendo, a assistente anotará aqui.
                  </p>
                ) : (
                  <ul className="space-y-1.5">
                    {userProfile.learnedNotes.map((note) => (
                      <li
                        key={note}
                        className="flex items-start justify-between gap-2 px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
                      >
                        <span>{note}</span>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateUserProfile({
                              learnedNotes: userProfile.learnedNotes.filter(
                                (item) => item !== note
                              ),
                            })
                          }
                          aria-label="Remover nota"
                          className="text-slate-400 hover:text-slate-700 shrink-0 mt-0.5 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Rodapé */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50/70 flex items-center justify-between gap-3">
          <span className="text-xs text-slate-500">
            Dica: diga "Tech 4.0, abra suas configurações" a qualquer momento.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium rounded-lg bg-slate-900 text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            Concluir
          </button>
        </div>
      </div>
    </div>
  );
}
