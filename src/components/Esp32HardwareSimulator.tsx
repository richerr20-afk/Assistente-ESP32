import { useEffect, useRef } from 'react';
import { BatteryCharging, Cpu, Monitor, Unplug, Usb } from 'lucide-react';
import { ESP_STATE_LABELS, EspEyeState, T4DisplayMode } from '../types/t4';

interface Esp32HardwareSimulatorProps {
  eyeState: EspEyeState;
  onSelectState: (state: EspEyeState) => void;
  audioLevel: number;
  idleSecondsRemaining: number;
  displayMode: T4DisplayMode;
  onChangeDisplayMode: (mode: T4DisplayMode) => void;
  batteryLevel: number;
  onChangeBatteryLevel: (level: number) => void;
  serialSupported: boolean;
  serialConnected: boolean;
  serialConnecting: boolean;
  serialError: string | null;
  serialLastLog: string | null;
  onConnectSerial: () => void;
  onDisconnectSerial: () => void;
}

const ORDERED_STATES: EspEyeState[] = [
  'IDLE',
  'LISTENING',
  'THINKING',
  'EXECUTING',
  'SPEAKING',
  'HAPPY',
  'ANGRY',
  'SLEEPING',
];

function formatCountdown(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.max(2, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawBatteryHud(
  ctx: CanvasRenderingContext2D,
  batteryLevel: number,
  now: number,
  reducedMotion: boolean
) {
  const pct = Math.max(0, Math.min(100, Math.round(batteryLevel)));
  const isCritical = pct <= 10;
  const blinkAlpha =
    isCritical && !reducedMotion
      ? 0.65 + 0.35 * ((Math.sin(now * 0.01) + 1) * 0.5)
      : 0.92;

  ctx.save();
  ctx.globalAlpha = blinkAlpha;

  // Texto discreto da porcentagem à esquerda do ícone
  ctx.font = '600 10px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = isCritical ? '#FCA5A5' : 'rgba(203, 213, 225, 0.78)';
  ctx.fillText(`${pct}%`, 284, 15);

  // Corpo discreto da bateria no canto superior direito
  const bx = 288;
  const by = 9;
  const bw = 22;
  const bh = 11;

  ctx.strokeStyle = isCritical ? '#EF4444' : 'rgba(148, 163, 184, 0.55)';
  ctx.lineWidth = 1.25;
  drawRoundedRect(ctx, bx, by, bw, bh, 2.5);
  ctx.stroke();

  // Polo positivo da bateria
  ctx.fillStyle = isCritical ? '#EF4444' : 'rgba(148, 163, 184, 0.55)';
  ctx.fillRect(bx + bw + 1, by + 3, 2, 5);

  // Preenchimento proporcional
  const innerMaxW = bw - 4;
  const fillW = Math.max(pct > 0 ? 2 : 0, Math.round((innerMaxW * pct) / 100));
  ctx.fillStyle = isCritical
    ? '#EF4444'
    : pct <= 25
    ? '#F59E0B'
    : '#34D399';
  if (fillW > 0) {
    ctx.fillRect(bx + 2, by + 2, fillW, bh - 4);
  }

  ctx.restore();
}

function drawThinkingBlueEyes(
  ctx: CanvasRenderingContext2D,
  now: number,
  reducedMotion: boolean
) {
  const glanceX = reducedMotion ? 8 : Math.sin(now * 0.0025) * 18;
  const glanceY = reducedMotion ? -8 : -8 + Math.cos(now * 0.004) * 3;
  const pulse = reducedMotion ? 0 : Math.sin(now * 0.006) * 2;

  const leftCx = 96 + glanceX;
  const rightCx = 224 + glanceX;
  const cy = 118 + glanceY;

  const eyes = [
    { cx: leftCx, w: 78, h: 48 + pulse, r: 16, browLift: -2 },
    { cx: rightCx, w: 78, h: 64 + pulse, r: 20, browLift: -10 },
  ];

  for (const eye of eyes) {
    const x = eye.cx - eye.w / 2;
    const y = cy - eye.h / 2;

    ctx.save();
    ctx.shadowColor = 'rgba(59, 130, 246, 0.48)';
    ctx.shadowBlur = 22;
    ctx.fillStyle = '#3B82F6';
    drawRoundedRect(ctx, x, y, eye.w, eye.h, eye.r);
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = 'rgba(191, 219, 254, 0.35)';
    drawRoundedRect(ctx, x + 10, y + 7, 20, 10, 5);
    ctx.fill();

    ctx.strokeStyle = '#60A5FA';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x + 6, y + eye.browLift);
    ctx.lineTo(x + eye.w - 6, y + eye.browLift + (eye.browLift === -2 ? 4 : -4));
    ctx.stroke();
  }
}

function drawWorriedLowBatteryFace(
  ctx: CanvasRenderingContext2D,
  batteryLevel: number,
  now: number,
  reducedMotion: boolean
) {
  const pct = Math.max(0, Math.min(10, Math.round(batteryLevel)));
  const trembleX = reducedMotion ? 0 : Math.sin(now * 0.045) * 1.6;
  const trembleY = reducedMotion ? 0 : Math.cos(now * 0.052) * 1.1;
  const pulse = reducedMotion ? 0 : Math.sin(now * 0.01) * 2;

  const leftCx = 96 + trembleX;
  const rightCx = 224 + trembleX;
  const cy = 116 + trembleY;

  for (const [idx, cx] of [leftCx, rightCx].entries()) {
    const isLeft = idx === 0;
    const w = 74;
    const h = 76 + pulse;
    const x = cx - w / 2;
    const y = cy - h / 2;

    // Olhos âmbar/coral aflitos
    ctx.save();
    ctx.shadowColor = 'rgba(245, 158, 11, 0.45)';
    ctx.shadowBlur = 20;
    ctx.fillStyle = '#F59E0B';
    drawRoundedRect(ctx, x, y, w, h, 24);
    ctx.fill();
    ctx.restore();

    // Recorte superior inclinado para cima no centro (expressão aflita / preocupada)
    ctx.fillStyle = '#050807';
    ctx.beginPath();
    if (isLeft) {
      ctx.moveTo(x - 6, y - 6);
      ctx.lineTo(x + w + 6, y - 6);
      ctx.lineTo(x + w + 6, y + 6);
      ctx.lineTo(x - 6, y + 26);
    } else {
      ctx.moveTo(x - 6, y - 6);
      ctx.lineTo(x + w + 6, y - 6);
      ctx.lineTo(x + w + 6, y + 26);
      ctx.lineTo(x - 6, y + 6);
    }
    ctx.closePath();
    ctx.fill();

    // Sobrancelha aflita arqueada para o centro (/ \)
    ctx.strokeStyle = '#FDE68A';
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (isLeft) {
      ctx.moveTo(x + 4, y + 24);
      ctx.lineTo(x + w - 4, y + 4);
    } else {
      ctx.moveTo(x + 4, y + 4);
      ctx.lineTo(x + w - 4, y + 24);
    }
    ctx.stroke();

    // Pupila tensa olhando para baixo
    ctx.fillStyle = '#050807';
    ctx.beginPath();
    ctx.arc(cx, cy + 12, 9, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath();
    ctx.arc(cx - 3, cy + 9, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Gota discreta de suor de aflição
  const dropCycle = reducedMotion ? 0.4 : (now * 0.0012) % 1;
  const dropY = 76 + dropCycle * 22;
  const dropAlpha = Math.sin(dropCycle * Math.PI);
  ctx.save();
  ctx.globalAlpha = Math.max(0.2, dropAlpha);
  ctx.fillStyle = '#60A5FA';
  ctx.beginPath();
  ctx.moveTo(274, dropY);
  ctx.quadraticCurveTo(281, dropY + 11, 274, dropY + 15);
  ctx.quadraticCurveTo(267, dropY + 11, 274, dropY);
  ctx.fill();
  ctx.restore();

  // Sinalização discreta de recarga no rodapé
  const alertPulse = reducedMotion
    ? 0.9
    : 0.55 + 0.45 * ((Math.sin(now * 0.012) + 1) * 0.5);
  ctx.save();
  ctx.globalAlpha = alertPulse;
  ctx.fillStyle = 'rgba(239, 68, 68, 0.16)';
  drawRoundedRect(ctx, 64, 198, 192, 24, 6);
  ctx.fill();
  ctx.strokeStyle = 'rgba(248, 113, 113, 0.65)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Raio simples de recarga
  ctx.fillStyle = '#FBBF24';
  ctx.beginPath();
  ctx.moveTo(82, 203);
  ctx.lineTo(75, 211);
  ctx.lineTo(80, 211);
  ctx.lineTo(77, 218);
  ctx.lineTo(86, 209);
  ctx.lineTo(81, 209);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#FECACA';
  ctx.font = '700 10px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`RECARREGAR BATERIA · ${pct}%`, 166, 210);
  ctx.restore();
}

export default function Esp32HardwareSimulator({
  eyeState,
  onSelectState,
  audioLevel,
  idleSecondsRemaining,
  displayMode,
  onChangeDisplayMode,
  batteryLevel,
  onChangeBatteryLevel,
  serialSupported,
  serialConnected,
  serialConnecting,
  serialError,
  serialLastLog,
  onConnectSerial,
  onDisconnectSerial,
}: Esp32HardwareSimulatorProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef<EspEyeState>(eyeState);
  const audioLevelRef = useRef<number>(audioLevel);
  const batteryRef = useRef<number>(batteryLevel);
  const manualBlinkRef = useRef<boolean>(false);

  useEffect(() => {
    stateRef.current = eyeState;
  }, [eyeState]);

  useEffect(() => {
    audioLevelRef.current = audioLevel;
  }, [audioLevel]);

  useEffect(() => {
    batteryRef.current = batteryLevel;
  }, [batteryLevel]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    ).matches;

    let animId = 0;
    let eyeOffsetX = 0;
    let eyeOffsetY = 0;
    let targetOffsetX = 0;
    let targetOffsetY = 0;
    let blinkFactor = 1;
    let isBlinking = false;
    let doubleBlinkPending = false;
    const BLINK_INTERVAL_MS = 8000;
    let lastBlinkTime = performance.now();
    let nextBlinkInterval = BLINK_INTERVAL_MS;
    let lastLookTime = performance.now();
    let nextLookInterval = 2000;

    const render = (now: number) => {
      const current = stateRef.current;
      const lvl = audioLevelRef.current;
      const bat = batteryRef.current;
      const isLowBattery = bat <= 10;

      // Fundo preto absoluto da tela 320x240
      ctx.fillStyle = '#050807';
      ctx.fillRect(0, 0, 320, 240);

      // Grade sutil estilo TFT
      ctx.fillStyle = 'rgba(255,255,255,0.015)';
      for (let y = 0; y < 240; y += 4) {
        ctx.fillRect(0, y, 320, 1);
      }

      // Somente quando a bateria atinge <= 10%, entra no estado aflito + recarga
      if (isLowBattery) {
        drawWorriedLowBatteryFace(ctx, bat, now, prefersReducedMotion);
        drawBatteryHud(ctx, bat, now, prefersReducedMotion);
        animId = requestAnimationFrame(render);
        return;
      }

      if (current === 'THINKING') {
        drawThinkingBlueEyes(ctx, now, prefersReducedMotion);
        drawBatteryHud(ctx, bat, now, prefersReducedMotion);
        animId = requestAnimationFrame(render);
        return;
      }

      if (current === 'SLEEPING') {
        const breath = prefersReducedMotion ? 0 : Math.sin(now * 0.0025) * 3;
        const leftCx = 98;
        const rightCx = 222;
        const cy = 132 + breath;

        ctx.save();
        ctx.strokeStyle = '#34D399';
        ctx.shadowColor = 'rgba(52, 211, 153, 0.35)';
        ctx.shadowBlur = 14;
        ctx.lineWidth = 9;
        ctx.lineCap = 'round';

        for (const cx of [leftCx, rightCx]) {
          ctx.beginPath();
          ctx.arc(cx, cy - 10, 32, 0.2 * Math.PI, 0.8 * Math.PI, false);
          ctx.stroke();
        }
        ctx.restore();

        const zItems = [
          { size: 16, phase: 0, dx: 245 },
          { size: 20, phase: 0.33, dx: 262 },
          { size: 25, phase: 0.66, dx: 278 },
        ];
        for (const z of zItems) {
          const p = prefersReducedMotion ? 0.3 : (now * 0.00045 + z.phase) % 1;
          const zy = 108 - p * 68;
          const zx = z.dx + Math.sin(p * Math.PI * 2) * 6;
          const alpha = Math.sin(p * Math.PI);
          ctx.fillStyle = `rgba(110, 231, 183, ${Math.max(0, alpha).toFixed(2)})`;
          ctx.font = `700 ${z.size}px monospace`;
          ctx.textAlign = 'center';
          ctx.fillText('Z', zx, zy);
        }

        drawBatteryHud(ctx, bat, now, prefersReducedMotion);
        animId = requestAnimationFrame(render);
        return;
      }

      if (current === 'HAPPY') {
        const bounce = prefersReducedMotion
          ? 0
          : Math.abs(Math.sin(now * 0.009)) * -9;
        const leftCx = 96;
        const rightCx = 224;
        const cy = 136 + bounce;

        ctx.fillStyle = 'rgba(16, 185, 129, 0.16)';
        ctx.beginPath();
        ctx.ellipse(64, cy + 20, 18, 9, 0, 0, Math.PI * 2);
        ctx.ellipse(256, cy + 20, 18, 9, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.save();
        ctx.strokeStyle = '#10FF70';
        ctx.shadowColor = 'rgba(16, 255, 112, 0.45)';
        ctx.shadowBlur = 18;
        ctx.lineWidth = 14;
        ctx.lineCap = 'round';

        for (const cx of [leftCx, rightCx]) {
          ctx.beginPath();
          ctx.arc(cx, cy, 34, 1.15 * Math.PI, 1.85 * Math.PI, false);
          ctx.stroke();
        }
        ctx.restore();

        if (!prefersReducedMotion) {
          const twinkle = (Math.sin(now * 0.01) + 1) * 0.5;
          ctx.fillStyle = `rgba(167, 243, 208, ${(0.3 + twinkle * 0.7).toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(46, 72 + bounce * 0.5, 3 + twinkle * 2, 0, Math.PI * 2);
          ctx.arc(274, 72 + bounce * 0.5, 3 + (1 - twinkle) * 2, 0, Math.PI * 2);
          ctx.fill();
        }

        drawBatteryHud(ctx, bat, now, prefersReducedMotion);
        animId = requestAnimationFrame(render);
        return;
      }

      if (current === 'ANGRY') {
        const shakeX = prefersReducedMotion ? 0 : Math.sin(now * 0.065) * 2.5;
        const shakeY = prefersReducedMotion ? 0 : Math.cos(now * 0.08) * 1.5;
        const pulseW = prefersReducedMotion ? 0 : Math.sin(now * 0.015) * 3;
        const leftCx = 96 + shakeX;
        const rightCx = 224 + shakeX;
        const cy = 128 + shakeY;

        for (const [idx, cx] of [leftCx, rightCx].entries()) {
          const isLeft = idx === 0;
          const w = 82 + pulseW;
          const h = 68;
          const x = cx - w / 2;
          const y = cy - h / 2;

          ctx.save();
          ctx.shadowColor = 'rgba(255, 59, 48, 0.55)';
          ctx.shadowBlur = 22;
          ctx.fillStyle = '#FF3B30';
          drawRoundedRect(ctx, x, y, w, h, 18);
          ctx.fill();
          ctx.restore();

          ctx.fillStyle = '#050807';
          ctx.beginPath();
          if (isLeft) {
            ctx.moveTo(x - 6, y - 6);
            ctx.lineTo(x + w + 6, y - 6);
            ctx.lineTo(x + w + 6, y + 32);
            ctx.lineTo(x - 6, y + 6);
          } else {
            ctx.moveTo(x - 6, y - 6);
            ctx.lineTo(x + w + 6, y - 6);
            ctx.lineTo(x + w + 6, y + 6);
            ctx.lineTo(x - 6, y + 32);
          }
          ctx.closePath();
          ctx.fill();

          ctx.fillStyle = 'rgba(255, 190, 170, 0.35)';
          drawRoundedRect(ctx, cx - 10, cy + 4, 20, 10, 5);
          ctx.fill();
        }

        drawBatteryHud(ctx, bat, now, prefersReducedMotion);
        animId = requestAnimationFrame(render);
        return;
      }

      // Piscada orgânica a cada 8s (IDLE e LISTENING)
      const allowsBlink = current === 'IDLE' || current === 'LISTENING';
      if (allowsBlink && !prefersReducedMotion) {
        if (manualBlinkRef.current) {
          manualBlinkRef.current = false;
          isBlinking = true;
          lastBlinkTime = now;
        } else if (!isBlinking && now - lastBlinkTime >= nextBlinkInterval) {
          isBlinking = true;
          doubleBlinkPending = Math.random() < 0.25;
          lastBlinkTime = now;
          nextBlinkInterval = BLINK_INTERVAL_MS;
        }

        if (isBlinking) {
          const elapsed = now - lastBlinkTime;
          if (elapsed < 85) {
            blinkFactor = 1 - (elapsed / 85) * 0.94;
          } else if (elapsed < 180) {
            blinkFactor = 0.06 + ((elapsed - 85) / 95) * 0.94;
          } else if (doubleBlinkPending) {
            doubleBlinkPending = false;
            lastBlinkTime = now;
          } else {
            blinkFactor = 1;
            isBlinking = false;
            lastBlinkTime = now;
          }
        } else {
          blinkFactor = 1;
        }
      } else {
        isBlinking = false;
        blinkFactor = 1;
      }

      if (current === 'IDLE' && !prefersReducedMotion) {
        if (now - lastLookTime > nextLookInterval) {
          const dir = Math.floor(Math.random() * 6);
          if (dir === 0) {
            targetOffsetX = -20;
            targetOffsetY = -4;
          } else if (dir === 1) {
            targetOffsetX = 20;
            targetOffsetY = -4;
          } else if (dir === 2) {
            targetOffsetX = 0;
            targetOffsetY = 7;
          } else if (dir === 3) {
            targetOffsetX = -12;
            targetOffsetY = 5;
          } else {
            targetOffsetX = 0;
            targetOffsetY = 0;
          }
          lastLookTime = now;
          nextLookInterval = 1400 + Math.random() * 1900;
        }
      } else {
        targetOffsetX = 0;
        targetOffsetY = 0;
      }

      eyeOffsetX += (targetOffsetX - eyeOffsetX) * 0.16;
      eyeOffsetY += (targetOffsetY - eyeOffsetY) * 0.16;

      let baseW = 74;
      let baseH = 96;
      let radius = 22;
      let mainColor = '#00FF66';
      let glowColor = 'rgba(0, 255, 102, 0.30)';

      if (current === 'LISTENING') {
        const breath = prefersReducedMotion ? 0 : Math.sin(now * 0.008) * 3;
        baseW = 86 + breath;
        baseH = 114 + breath;
        radius = 28;
        mainColor = '#14FF78';
        glowColor = 'rgba(20, 255, 120, 0.38)';
      } else if (current === 'EXECUTING') {
        const execPulse = prefersReducedMotion ? 0 : Math.sin(now * 0.015) * 8;
        baseW = 78;
        baseH = 54 + execPulse;
        radius = 16;
        mainColor = '#FFB020';
        glowColor = 'rgba(255, 176, 32, 0.32)';
      } else if (current === 'SPEAKING') {
        const wave = prefersReducedMotion
          ? 0.4
          : Math.max(lvl, (Math.sin(now * 0.018) + 1) * 0.45);
        baseW = 78 + wave * 12;
        baseH = 72 + wave * 36;
        radius = 24;
        mainColor = '#00FF66';
        glowColor = 'rgba(0, 255, 102, 0.42)';
      }

      const drawH = Math.max(5, baseH * blinkFactor);
      const leftCx = 96 + eyeOffsetX;
      const rightCx = 224 + eyeOffsetX;
      const cy = 120 + eyeOffsetY;

      const drawEye = (cx: number) => {
        const x = cx - baseW / 2;
        const y = cy - drawH / 2;
        ctx.save();
        ctx.shadowColor = glowColor;
        ctx.shadowBlur = 20;
        ctx.fillStyle = mainColor;
        drawRoundedRect(ctx, x, y, baseW, drawH, radius);
        ctx.fill();
        ctx.restore();

        if (drawH > 22) {
          ctx.fillStyle = 'rgba(255,255,255,0.20)';
          drawRoundedRect(
            ctx,
            x + 10,
            y + 8,
            Math.max(8, baseW * 0.24),
            Math.max(6, drawH * 0.16),
            6
          );
          ctx.fill();
        }
      };

      drawEye(leftCx);
      drawEye(rightCx);
      drawBatteryHud(ctx, bat, now, prefersReducedMotion);

      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(animId);
  }, []);

  const isLowBattery = batteryLevel <= 10;
  const stateMeta = ESP_STATE_LABELS[eyeState];

  const rearLedColor = isLowBattery
    ? 'bg-amber-500 animate-pulse shadow-[0_0_12px_rgba(245,158,11,0.95)]'
    : eyeState === 'IDLE' || eyeState === 'SLEEPING'
    ? 'bg-neutral-700'
    : eyeState === 'LISTENING' ||
      eyeState === 'SPEAKING' ||
      eyeState === 'HAPPY'
    ? 'bg-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.9)]'
    : eyeState === 'THINKING'
    ? 'bg-blue-500 shadow-[0_0_12px_rgba(59,130,246,0.9)]'
    : eyeState === 'ANGRY'
    ? 'bg-rose-500 shadow-[0_0_12px_rgba(244,63,94,0.9)]'
    : 'bg-amber-400 shadow-[0_0_12px_rgba(251,191,36,0.9)]';

  return (
    <section
      aria-label="Visor T4 — ESP32 e Aplicação no Computador"
      className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-4"
    >
      {/* Cabeçalho e escolha de execução: Placa ESP32 ou Computador */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            {displayMode === 'esp32'
              ? 'Visor ESP32-2432S028R'
              : 'Tela Desktop no PC (320×240)'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {displayMode === 'esp32'
              ? 'Placa 2.8" ILI9341 320×240 · Ociosidade em 5 min'
              : 'Janela real do computador no tamanho exato do display'}
          </p>
        </div>

        <div
          role="group"
          aria-label="Modo de exibição do sistema"
          className="flex items-center p-0.5 bg-slate-100 rounded-lg"
        >
          <button
            type="button"
            onClick={() => onChangeDisplayMode('esp32')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              displayMode === 'esp32'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Cpu className="w-3.5 h-3.5" aria-hidden="true" />
            Placa ESP32
          </button>
          <button
            type="button"
            onClick={() => onChangeDisplayMode('pc')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              displayMode === 'pc'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Monitor className="w-3.5 h-3.5" aria-hidden="true" />
            Tela no PC
          </button>
        </div>
      </div>

      {/* Conexão USB opcional no modo ESP32 */}
      {displayMode === 'esp32' && (
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="text-slate-500">
            {serialConnected
              ? 'Placa física conectada via USB'
              : 'Conecte sua placa física ou simule ao vivo'}
          </span>
          {serialConnected ? (
            <button
              type="button"
              onClick={onDisconnectSerial}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Unplug className="w-3.5 h-3.5" aria-hidden="true" />
              Desconectar USB
            </button>
          ) : (
            <button
              type="button"
              onClick={onConnectSerial}
              disabled={serialConnecting || !serialSupported}
              title={
                serialSupported
                  ? 'Conectar sua placa ESP32 real via porta USB'
                  : 'Use Chrome ou Edge em janela principal para WebSerial'
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Usb className="w-3.5 h-3.5" aria-hidden="true" />
              {serialConnecting ? 'Conectando...' : 'Conectar ESP32 (USB)'}
            </button>
          )}
        </div>
      )}

      {/* Moldura: Placa física ESP32 ou Janela Desktop 320×240 */}
      {displayMode === 'esp32' ? (
        <div className="bg-[#11161D] border border-slate-800 rounded-xl p-4 sm:p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
            <span>ESP32-2432S028R · HSPI</span>
            <div className="flex items-center gap-2">
              <span>
                {isLowBattery
                  ? 'LED âmbar piscando (Recarga)'
                  : stateMeta.ledLabel}
              </span>
              <span
                aria-hidden="true"
                className={`w-2.5 h-2.5 rounded-full transition-colors ${rearLedColor}`}
              />
            </div>
          </div>

          <div
            onClick={() => {
              if (!isLowBattery && eyeState === 'SLEEPING') {
                onSelectState('IDLE');
              } else {
                manualBlinkRef.current = true;
              }
            }}
            title="Clique no visor para piscar ou acordar a assistente"
            className="relative mx-auto w-full max-w-[440px] aspect-[4/3] rounded-lg overflow-hidden border border-slate-800 bg-[#050807] cursor-pointer"
          >
            <canvas
              ref={canvasRef}
              width={320}
              height={240}
              className="w-full h-full block"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300 pt-1">
            <span
              className={`font-medium ${
                isLowBattery ? 'text-amber-400' : 'text-emerald-400'
              }`}
            >
              {isLowBattery
                ? `Alerta: Bateria em ${batteryLevel}% (Recarga necessária)`
                : `Estado: ${stateMeta.label}`}
            </span>
            <span className="font-mono text-[11px] text-slate-400 tabular-nums">
              {isLowBattery
                ? `BAT:${batteryLevel}%`
                : eyeState === 'IDLE'
                ? `Dorme em ${formatCountdown(idleSecondsRemaining)}`
                : eyeState === 'SLEEPING'
                ? 'Modo ocioso ativo'
                : `STATE:${eyeState}`}
            </span>
          </div>
        </div>
      ) : (
        <div className="bg-slate-100 border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col items-center gap-3">
          {/* Janela simulada do aplicativo no computador no tamanho exato 320x240 */}
          <div className="rounded-lg overflow-hidden border border-slate-700 bg-[#11161D] shadow-md max-w-full">
            <div className="h-7 px-3 bg-[#1B222C] border-b border-slate-700 flex items-center justify-between gap-3">
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-rose-400/80" />
                <span className="w-2 h-2 rounded-full bg-amber-400/80" />
                <span className="w-2 h-2 rounded-full bg-emerald-400/80" />
              </div>
              <span className="text-[10px] font-mono text-slate-300 truncate">
                Tech 4.0 Desktop · 320×240
              </span>
              <span className="text-[10px] font-mono text-slate-400 tabular-nums">
                {batteryLevel}%
              </span>
            </div>
            <div
              onClick={() => {
                if (!isLowBattery && eyeState === 'SLEEPING') {
                  onSelectState('IDLE');
                } else {
                  manualBlinkRef.current = true;
                }
              }}
              title="Tela exata 320×240 da aplicação no computador"
              className="w-[320px] h-[240px] max-w-full bg-[#050807] cursor-pointer"
            >
              <canvas
                ref={canvasRef}
                width={320}
                height={240}
                className="w-full h-full block"
              />
            </div>
          </div>

          <div className="w-full flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <span className={isLowBattery ? 'text-amber-700 font-medium' : ''}>
              {isLowBattery
                ? `Bateria crítica (${batteryLevel}%): expressão aflita e aviso de recarga`
                : 'Execução local no PC (Python + Pygame 320×240) sem exigir placa'}
            </span>
            <span className="font-mono text-[11px] text-slate-500 tabular-nums">
              {serialConnected ? 'USB + PC ativos' : 'Somente PC'}
            </span>
          </div>
        </div>
      )}

      {/* Controle discreto da barra de bateria e teste do alerta de 10% */}
      <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/70 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
            <BatteryCharging
              className={`w-3.5 h-3.5 ${
                isLowBattery ? 'text-rose-600' : 'text-emerald-600'
              }`}
              aria-hidden="true"
            />
            <span>Nível de bateria no visor:</span>
            <span
              className={`font-mono tabular-nums font-semibold ${
                isLowBattery ? 'text-rose-600' : 'text-slate-900'
              }`}
            >
              {batteryLevel}%
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onChangeBatteryLevel(100)}
              className={`px-2 py-1 text-[11px] font-medium rounded border transition-colors cursor-pointer ${
                batteryLevel === 100
                  ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              100%
            </button>
            <button
              type="button"
              onClick={() => onChangeBatteryLevel(50)}
              className={`px-2 py-1 text-[11px] font-medium rounded border transition-colors cursor-pointer ${
                batteryLevel === 50
                  ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              50%
            </button>
            <button
              type="button"
              onClick={() => onChangeBatteryLevel(10)}
              className={`px-2 py-1 text-[11px] font-medium rounded border transition-colors cursor-pointer ${
                batteryLevel <= 10
                  ? 'border-rose-500 bg-rose-50 text-rose-700'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              10% (Recarga)
            </button>
          </div>
        </div>

        <input
          type="range"
          min={0}
          max={100}
          value={batteryLevel}
          aria-label="Simular nível de bateria em porcentagem"
          onChange={(e) => onChangeBatteryLevel(Number(e.target.value))}
          className="w-full accent-emerald-600 cursor-pointer"
        />
        <p className="text-[11px] text-slate-500">
          A barra aparece discretamente no canto superior direito. A expressão
          aflita com aviso de recarga só é exibida quando chega a 10% ou menos.
        </p>
      </div>

      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-slate-600 leading-relaxed">
          {isLowBattery
            ? 'Bateria em nível crítico (<= 10%): exibindo expressão aflita e alerta de recarga.'
            : `${stateMeta.description}.`}
        </p>
        <button
          type="button"
          onClick={() => {
            if (isLowBattery) {
              onChangeBatteryLevel(85);
              return;
            }
            if (eyeState !== 'IDLE' && eyeState !== 'LISTENING') {
              onSelectState('IDLE');
            }
            manualBlinkRef.current = true;
          }}
          className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {isLowBattery ? 'Simular recarga' : 'Piscar agora'}
        </button>
      </div>

      {/* Seletor manual de estados para testar todas as expressões */}
      <div className="flex flex-col gap-2">
        <span className="text-xs font-medium text-slate-700">
          Testar expressão e animações no visor
        </span>
        <div
          role="group"
          aria-label="Selecionar estado dos olhos"
          className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 bg-slate-100 rounded-lg"
        >
          {ORDERED_STATES.map((st) => {
            const active = !isLowBattery && eyeState === st;
            return (
              <button
                key={st}
                type="button"
                onClick={() => {
                  if (isLowBattery) {
                    onChangeBatteryLevel(85);
                  }
                  onSelectState(st);
                }}
                className={`px-2.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {ESP_STATE_LABELS[st].label}
              </button>
            );
          })}
        </div>
      </div>

      {(serialError || serialLastLog) && (
        <div className="text-xs font-mono px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-slate-700">
          {serialError ? `USB: ${serialError}` : `USB: ${serialLastLog}`}
        </div>
      )}
    </section>
  );
}
