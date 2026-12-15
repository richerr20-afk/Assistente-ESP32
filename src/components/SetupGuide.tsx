import { useEffect, useState } from 'react';
import { CheckSquare, Square } from 'lucide-react';

interface PinRow {
  functionName: string;
  gpio: string;
  note: string;
}

const PINOUT_ROWS: PinRow[] = [
  { functionName: 'TFT MOSI (Dados SPI)', gpio: 'GPIO 13', note: 'Barramento HSPI' },
  { functionName: 'TFT MISO', gpio: 'GPIO 12', note: 'Barramento HSPI' },
  { functionName: 'TFT SCLK (Clock)', gpio: 'GPIO 14', note: '40 MHz SPI' },
  { functionName: 'TFT CS (Chip Select)', gpio: 'GPIO 15', note: 'Display ILI9341' },
  { functionName: 'TFT DC (Data/Command)', gpio: 'GPIO 2', note: 'Controle do display' },
  { functionName: 'TFT Backlight (Luz de fundo)', gpio: 'GPIO 21', note: 'Ativo em HIGH' },
  { functionName: 'LED Vermelho traseiro', gpio: 'GPIO 4', note: 'Anodo comum (LOW acende)' },
  { functionName: 'LED Verde traseiro', gpio: 'GPIO 16', note: 'Aceso ao ouvir (LOW)' },
  { functionName: 'LED Azul traseiro', gpio: 'GPIO 17', note: 'Aceso no estado pensando (azul)' },
];

const PROTOCOL_ROWS = [
  { cmd: 'STATE:IDLE', eyes: 'Verde piscando (dorme em 5 min)', led: 'Apagado' },
  { cmd: 'STATE:LISTENING', eyes: 'Verde bem aberto', led: 'Verde aceso' },
  { cmd: 'STATE:THINKING', eyes: 'Olhar azul focado pensando', led: 'Azul aceso' },
  { cmd: 'STATE:EXECUTING', eyes: 'Âmbar em execução', led: 'Âmbar aceso' },
  { cmd: 'STATE:SPEAKING', eyes: 'Verde pulsando com a fala', led: 'Verde pulsando' },
  { cmd: 'STATE:HAPPY', eyes: 'Arcos sorrindo (^ ^) saltando', led: 'Verde brilhante' },
  { cmd: 'STATE:ANGRY', eyes: 'Vermelho bravo vibrando', led: 'Vermelho aceso' },
  { cmd: 'STATE:SLEEPING', eyes: 'Olhos fechados + Zzz subindo', led: 'Apagado' },
  { cmd: 'BAT:<0-100>', eyes: 'Barra de bateria (<=10% fica aflito)', led: 'Âmbar se <=10%' },
  { cmd: 'WIFI:SSID=...;PASS=...', eyes: 'Conecta o ESP32 à rede Wi-Fi', led: 'Azul breve' },
  { cmd: 'BT:ON / BT:OFF', eyes: 'Ativa ou desativa modo Bluetooth', led: 'Azul breve' },
];

const SETUP_STEPS = [
  {
    id: 'step-1',
    title: '01. Baixar e abrir no VS Code',
    detail:
      'Baixe o pacote completo, descompacte em uma pasta local e abra no VS Code. Aceite a instalação das extensões PlatformIO IDE e Python.',
  },
  {
    id: 'step-2',
    title: '02. Gravar o firmware na ESP32-2432S028R (Opcional se rodar só no PC)',
    detail:
      'Conecte a placa ESP32 pelo cabo USB, abra o PlatformIO apontando para esp32_olhos_verdes e clique em Upload. Se quiser usar apenas no PC, pule para a Etapa 4.',
  },
  {
    id: 'step-3',
    title: '03. Anotar a porta COM no Windows',
    detail:
      'No Gerenciador de Dispositivos em "Portas (COM e LPT)", verifique a porta USB-SERIAL CH340 ou CP210x (exemplo: COM3).',
  },
  {
    id: 'step-4',
    title: '04. Configurar o agente Python com sua própria chave Gemini',
    detail:
      'Em agente_pc_python, crie o venv, rode "pip install -r requirements.txt", copie .env.example para .env e informe sua própria GEMINI_API_KEY e o modo DISPLAY_MODE (both, pc ou esp32).',
  },
  {
    id: 'step-5',
    title: '05. Iniciar e definir onde a T4 vai atuar',
    detail:
      'Execute "python tech4_agent.py" ou "iniciar_t4.bat". O aplicativo abre a tela 320×240 no PC (e envia ao ESP32 se conectado), aprendendo seu nome e seu ambiente de trabalho.',
  },
];

const STORAGE_KEY = 'tech4_setup_checklist_v1';

export default function SetupGuide() {
  const [checked, setChecked] = useState<Record<string, boolean>>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      return saved ? (JSON.parse(saved) as Record<string, boolean>) : {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(checked));
    } catch {
      // Ignora erro de storage
    }
  }, [checked]);

  const toggle = (id: string) => {
    setChecked((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const completedCount = SETUP_STEPS.filter((s) => checked[s.id]).length;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Checklist passo a passo */}
      <section
        aria-label="Guia de instalação passo a passo"
        className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5"
      >
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Guia de Montagem Passo a Passo
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              ESP32-2432S028R na mesa + microfone e voz neural no Windows
            </p>
          </div>
          <span className="text-xs font-mono text-slate-600 tabular-nums shrink-0">
            {completedCount}/{SETUP_STEPS.length} concluídas
          </span>
        </div>

        <div className="divide-y divide-slate-100">
          {SETUP_STEPS.map((step) => {
            const done = Boolean(checked[step.id]);
            return (
              <button
                key={step.id}
                type="button"
                onClick={() => toggle(step.id)}
                className="w-full py-4 first:pt-1 last:pb-1 flex items-start gap-3 text-left group cursor-pointer"
              >
                {done ? (
                  <CheckSquare
                    className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0"
                    aria-hidden="true"
                  />
                ) : (
                  <Square
                    className="w-4 h-4 text-slate-300 group-hover:text-slate-500 mt-0.5 shrink-0"
                    aria-hidden="true"
                  />
                )}
                <div>
                  <div
                    className={`text-sm font-semibold transition-colors ${
                      done ? 'text-slate-400 line-through' : 'text-slate-900'
                    }`}
                  >
                    {step.title}
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed mt-1">
                    {step.detail}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Tabelas técnicas de hardware e protocolo */}
      <div className="lg:col-span-5 space-y-6">
        <section
          aria-label="Pinagem da placa ESP32-2432S028R"
          className="bg-white border border-slate-200 rounded-xl overflow-hidden"
        >
          <div className="px-5 py-4 border-b border-slate-200">
            <h3 className="text-base font-semibold text-slate-900">
              Pinagem ESP32-2432S028R (CYD)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Já configurada no arquivo platformio.ini
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Função</th>
                  <th className="py-2.5 px-4 font-medium">Pino</th>
                  <th className="py-2.5 px-4 font-medium">Observação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {PINOUT_ROWS.map((row) => (
                  <tr key={row.functionName} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 text-slate-800 font-medium">
                      {row.functionName}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-emerald-700 whitespace-nowrap tabular-nums">
                      {row.gpio}
                    </td>
                    <td className="py-2.5 px-4 text-slate-500">{row.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section
          aria-label="Protocolo Serial"
          className="bg-white border border-slate-200 rounded-xl overflow-hidden"
        >
          <div className="px-5 py-4 border-b border-slate-200">
            <h3 className="text-base font-semibold text-slate-900">
              Protocolo Serial (115200 baud)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Comandos enviados pelo PC ou pelo navegador via USB
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Comando</th>
                  <th className="py-2.5 px-4 font-medium">Olhos</th>
                  <th className="py-2.5 px-4 font-medium">LED</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {PROTOCOL_ROWS.map((row) => (
                  <tr key={row.cmd} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 font-mono text-slate-900 whitespace-nowrap">
                      {row.cmd}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600">{row.eyes}</td>
                    <td className="py-2.5 px-4 text-slate-500 whitespace-nowrap">
                      {row.led}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
