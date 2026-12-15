export interface ProjectFile {
  path: string;
  folder: 'raiz' | 'vscode' | 'esp32' | 'python';
  language: 'cpp' | 'ini' | 'python' | 'json' | 'bat' | 'txt' | 'env';
  description: string;
  content: string;
}

export const PROJECT_FILES: ProjectFile[] = [
  {
    path: 'esp32_olhos_verdes/platformio.ini',
    folder: 'esp32',
    language: 'ini',
    description: 'Configuração completa do PlatformIO com os pinos exatos da placa ESP32-2432S028R (CYD 2.8" ILI9341).',
    content: `; PlatformIO Project Configuration File
; Placa: ESP32-2432S028R (Cheap Yellow Display - 2.8" ILI9341)
; Projeto: Tech 4.0 (T4) - Olhos Verdes

[env:esp32dev]
platform = espressif32
board = esp32dev
framework = arduino
monitor_speed = 115200
upload_speed = 921600

lib_deps =
  bodmer/TFT_eSPI@^2.5.43

build_flags =
  -DUSER_SETUP_LOADED=1
  -DILI9341_2_DRIVER=1
  -DTFT_WIDTH=240
  -DTFT_HEIGHT=320
  -DTFT_BL=21
  -DTFT_BACKLIGHT_ON=HIGH
  -DTFT_MOSI=13
  -DTFT_MISO=12
  -DTFT_SCLK=14
  -DTFT_CS=15
  -DTFT_DC=2
  -DTFT_RST=-1
  -DUSE_HSPI_PORT=1
  -DSPI_FREQUENCY=40000000
  -DSPI_READ_FREQUENCY=20000000
  -DLOAD_GLCD=1
  -DLOAD_FONT2=1
  -DLOAD_FONT4=1
  -DSMOOTH_FONT=1
`,
  },
  {
    path: 'esp32_olhos_verdes/src/main.cpp',
    folder: 'esp32',
    language: 'cpp',
    description: 'Firmware dinâmico com piscadas a cada 8s, barra discreta de bateria, expressão aflita exclusiva em <= 10%, e ociosidade de 5 min.',
    content: `#include <Arduino.h>
#include <math.h>
#include <WiFi.h>
#include <TFT_eSPI.h>

// Pinos do LED RGB traseiro da placa ESP32-2432S028R (Ativo em LOW)
#define LED_R 4
#define LED_G 16
#define LED_B 17
#define TFT_BL_PIN 21

// Opcional: descomente se ligar um divisor resistivo de bateria LiPo no pino 34
// #define BATTERY_ADC_PIN 34

TFT_eSPI tft = TFT_eSPI();
TFT_eSprite frame = TFT_eSprite(&tft);

enum EyeState {
  STATE_IDLE,
  STATE_LISTENING,
  STATE_THINKING,
  STATE_EXECUTING,
  STATE_SPEAKING,
  STATE_HAPPY,
  STATE_ANGRY,
  STATE_SLEEPING
};

EyeState currentState = STATE_IDLE;
String serialBuffer = "";
bool bluetoothEnabled = false;
int batteryPercent = 100;

// Tempo de ociosidade: 5 minutos (300.000 ms) para entrar no modo dormindo
const unsigned long INACTIVITY_SLEEP_MS = 300000UL;
unsigned long lastActivityTime = 0;

// Parâmetros de animação dos olhos (tela 320x240)
float eyeOffsetX = 0.0f;
float eyeOffsetY = 0.0f;
float targetOffsetX = 0.0f;
float targetOffsetY = 0.0f;
float blinkFactor = 1.0f;
bool isBlinking = false;
bool doubleBlinkPending = false;
const unsigned long BLINK_INTERVAL_MS = 8000UL;
unsigned long lastBlinkTime = 0;
unsigned long nextBlinkInterval = BLINK_INTERVAL_MS;
unsigned long lastLookTime = 0;
unsigned long nextLookInterval = 2000;

// Cores no formato RGB565
const uint16_t COLOR_BG         = 0x0000; // Preto absoluto
const uint16_t COLOR_GREEN      = 0x07EC; // Verde Tech 4.0 (#00FF66)
const uint16_t COLOR_GREEN_DIM  = 0x03E6; // Borda suave verde
const uint16_t COLOR_BLUE       = 0x3C1F; // Azul normal pensando (#3B82F6)
const uint16_t COLOR_BLUE_DIM   = 0x19F3; // Borda suave azul
const uint16_t COLOR_BLUE_LIGHT = 0x655F; // Brilho azul claro (#60A5FA)
const uint16_t COLOR_SLEEP      = 0x36B3; // Verde suave dormindo
const uint16_t COLOR_AMBER      = 0xFD20; // Âmbar (Executando / Aflito)
const uint16_t COLOR_AMBER_DIM  = 0x7A00; // Brilho âmbar
const uint16_t COLOR_RED        = 0xF9C6; // Vermelho bravo / Crítico
const uint16_t COLOR_RED_DIM    = 0x7800; // Brilho vermelho
const uint16_t COLOR_HUD_MUTED  = 0x94B2; // Cinza discreto HUD

void setRgbLed(bool r, bool g, bool b) {
  digitalWrite(LED_R, r ? LOW : HIGH);
  digitalWrite(LED_G, g ? LOW : HIGH);
  digitalWrite(LED_B, b ? LOW : HIGH);
}

void applyLedForState(EyeState st, unsigned long now) {
  if (batteryPercent <= 10) {
    bool pulse = ((now / 260) % 2) == 0;
    setRgbLed(pulse, pulse, false);
    return;
  }

  switch (st) {
    case STATE_IDLE:
    case STATE_SLEEPING:
      setRgbLed(false, false, false);
      break;
    case STATE_LISTENING:
    case STATE_HAPPY:
      setRgbLed(false, true, false);
      break;
    case STATE_THINKING:
      setRgbLed(false, false, true);
      break;
    case STATE_EXECUTING:
      setRgbLed(true, true, false);
      break;
    case STATE_ANGRY:
      setRgbLed(true, false, false);
      break;
    case STATE_SPEAKING: {
      bool pulse = ((now / 180) % 2) == 0;
      setRgbLed(false, pulse, false);
      break;
    }
  }
}

void handleSerialCommand(String rawCmd) {
  rawCmd.trim();
  String upperCmd = rawCmd;
  upperCmd.toUpperCase();

  if (upperCmd == "PING") {
    Serial.println("PONG:TECH4_ESP32");
    return;
  }

  lastActivityTime = millis();

  if (upperCmd.startsWith("BAT:")) {
    int val = upperCmd.substring(4).toInt();
    batteryPercent = constrain(val, 0, 100);
    Serial.println("BAT_ACK:" + String(batteryPercent));
    return;
  }

  if (upperCmd.startsWith("WIFI:SSID=")) {
    int passIdx = rawCmd.indexOf(";PASS=");
    if (passIdx > 10) {
      String ssid = rawCmd.substring(10, passIdx);
      String pass = rawCmd.substring(passIdx + 6);
      WiFi.mode(WIFI_STA);
      WiFi.begin(ssid.c_str(), pass.c_str());
      Serial.println("WIFI:CONNECTING:" + ssid);
    }
    return;
  }
  if (upperCmd == "WIFI:OFF") {
    WiFi.disconnect(true);
    WiFi.mode(WIFI_OFF);
    Serial.println("WIFI:DISCONNECTED");
    return;
  }
  if (upperCmd == "BT:ON") {
    bluetoothEnabled = true;
    Serial.println("BT:ADVERTISING");
    return;
  }
  if (upperCmd == "BT:OFF") {
    bluetoothEnabled = false;
    Serial.println("BT:OFF");
    return;
  }

  if (upperCmd == "STATE:IDLE") currentState = STATE_IDLE;
  else if (upperCmd == "STATE:LISTENING") currentState = STATE_LISTENING;
  else if (upperCmd == "STATE:THINKING") currentState = STATE_THINKING;
  else if (upperCmd == "STATE:EXECUTING") currentState = STATE_EXECUTING;
  else if (upperCmd == "STATE:SPEAKING") currentState = STATE_SPEAKING;
  else if (upperCmd == "STATE:HAPPY") currentState = STATE_HAPPY;
  else if (upperCmd == "STATE:ANGRY") currentState = STATE_ANGRY;
  else if (upperCmd == "STATE:SLEEPING") currentState = STATE_SLEEPING;
}

void setup() {
  Serial.begin(115200);

  pinMode(LED_R, OUTPUT);
  pinMode(LED_G, OUTPUT);
  pinMode(LED_B, OUTPUT);
  setRgbLed(false, false, false);

  pinMode(TFT_BL_PIN, OUTPUT);
  digitalWrite(TFT_BL_PIN, HIGH);

  tft.init();
  tft.setRotation(1); // Paisagem 320x240
  tft.fillScreen(COLOR_BG);

  frame.setColorDepth(16);
  frame.createSprite(320, 240);
  frame.fillSprite(COLOR_BG);
  frame.pushSprite(0, 0);

  randomSeed(analogRead(0));
  unsigned long now = millis();
  lastBlinkTime = now;
  lastLookTime = now;
  lastActivityTime = now;
  Serial.println("TECH4_ESP32_READY");
}

void drawBatteryHud(int pct, unsigned long now) {
  bool critical = (pct <= 10);
  if (critical && ((now / 450) % 2 == 1)) {
    // Pisca suavemente a barra em nível crítico
  }

  uint16_t borderCol = critical ? COLOR_RED : COLOR_HUD_MUTED;
  uint16_t fillCol = critical ? COLOR_RED : (pct <= 25 ? COLOR_AMBER : COLOR_GREEN);

  String pctText = String(pct) + "%";
  frame.setTextDatum(MR_DATUM);
  frame.setTextColor(critical ? COLOR_RED : COLOR_HUD_MUTED, COLOR_BG);
  frame.drawString(pctText, 283, 14, 1);
  frame.setTextDatum(TL_DATUM);

  int bx = 287;
  int by = 9;
  int bw = 22;
  int bh = 11;

  frame.drawRoundRect(bx, by, bw, bh, 2, borderCol);
  frame.fillRect(bx + bw, by + 3, 2, 5, borderCol);

  int fillW = (pct > 0) ? max(2, ((bw - 4) * pct) / 100) : 0;
  if (fillW > 0) {
    frame.fillRect(bx + 2, by + 2, fillW, bh - 4, fillCol);
  }
}

void drawRoundedEye(int cx, int cy, int w, int h, int radius, uint16_t color, uint16_t glow) {
  if (h < 4) h = 4;
  int x = cx - w / 2;
  int y = cy - h / 2;
  int r = min(radius, min(w / 2, h / 2));

  frame.fillRoundRect(x - 2, y - 2, w + 4, h + 4, r + 2, glow);
  frame.fillRoundRect(x, y, w, h, r, color);
}

void drawWorriedLowBatteryFace(unsigned long now) {
  int tx = (int)(sin(now * 0.045f) * 1.6f);
  int ty = (int)(cos(now * 0.052f) * 1.1f);
  int leftCx = 96 + tx;
  int rightCx = 224 + tx;
  int cy = 114 + ty;

  drawRoundedEye(leftCx, cy, 74, 76, 22, COLOR_AMBER, COLOR_AMBER_DIM);
  drawRoundedEye(rightCx, cy, 74, 76, 22, COLOR_AMBER, COLOR_AMBER_DIM);

  // Recorte superior inclinado para expressar aflição (/ \\)
  frame.fillTriangle(leftCx - 42, cy - 44, leftCx + 42, cy - 44, leftCx - 42, cy - 12, COLOR_BG);
  frame.fillTriangle(rightCx - 42, cy - 44, rightCx + 42, cy - 44, rightCx + 42, cy - 12, COLOR_BG);

  // Pupilas tensas olhando para baixo
  frame.fillCircle(leftCx, cy + 12, 9, COLOR_BG);
  frame.fillCircle(rightCx, cy + 12, 9, COLOR_BG);

  // Gota discreta de aflição
  int dropY = 74 + ((now / 35) % 20);
  frame.fillCircle(274, dropY, 4, COLOR_BLUE_LIGHT);

  // Sinalização discreta de recarga no rodapé
  frame.drawRoundRect(58, 198, 204, 24, 6, COLOR_RED);
  frame.setTextDatum(MC_DATUM);
  frame.setTextColor(COLOR_RED, COLOR_BG);
  frame.drawString("RECARREGAR BATERIA (" + String(batteryPercent) + "%)", 160, 210, 2);
  frame.setTextDatum(TL_DATUM);
}

void drawThinkingBlueEyes(unsigned long now) {
  int driftX = (int)(sin(now * 0.0022f) * 8.0f + 7.0f);
  int driftY = (int)(cos(now * 0.0018f) * 3.0f - 7.0f);

  int leftCx = 96 + driftX;
  int rightCx = 224 + driftX;
  int leftCy = 114 + driftY;
  int rightCy = 110 + driftY;

  drawRoundedEye(leftCx, leftCy, 76, 62, 20, COLOR_BLUE, COLOR_BLUE_DIM);
  drawRoundedEye(rightCx, rightCy, 76, 82, 22, COLOR_BLUE, COLOR_BLUE_DIM);

  frame.fillCircle(leftCx - 16, leftCy - 12, 5, COLOR_BLUE_LIGHT);
  frame.fillCircle(rightCx - 16, rightCy - 18, 5, COLOR_BLUE_LIGHT);

  int activeDot = (now / 420) % 3;
  for (int i = 0; i < 3; i++) {
    int dx = 144 + i * 16;
    uint16_t dotColor = (i == activeDot) ? COLOR_BLUE_LIGHT : COLOR_BLUE_DIM;
    frame.fillCircle(dx, 208, (i == activeDot) ? 4 : 3, dotColor);
  }
}

void drawHappyEyes(unsigned long now) {
  int bounce = (int)(fabs(sin(now * 0.009f)) * -9.0f);
  int cy = 136 + bounce;
  for (int side = 0; side < 2; side++) {
    int cx = (side == 0) ? 96 : 224;
    for (int t = -5; t <= 5; t++) {
      frame.drawArc(cx, cy, 34 + t, 28 + t, 125, 235, COLOR_GREEN, COLOR_BG, true);
    }
  }
}

void drawAngryEyes(unsigned long now) {
  int sx = (int)(sin(now * 0.065f) * 2.5f);
  int sy = (int)(cos(now * 0.08f) * 1.5f);
  int leftCx = 96 + sx;
  int rightCx = 224 + sx;
  int cy = 128 + sy;

  drawRoundedEye(leftCx, cy, 82, 68, 18, COLOR_RED, COLOR_RED_DIM);
  drawRoundedEye(rightCx, cy, 82, 68, 18, COLOR_RED, COLOR_RED_DIM);

  frame.fillTriangle(leftCx - 46, cy - 40, leftCx + 46, cy - 40, leftCx + 46, cy - 4, COLOR_BG);
  frame.fillTriangle(rightCx - 46, cy - 40, rightCx + 46, cy - 40, rightCx - 46, cy - 4, COLOR_BG);
}

void drawSleepingEyes(unsigned long now) {
  int breath = (int)(sin(now * 0.0025f) * 3.0f);
  int cy = 124 + breath;
  for (int side = 0; side < 2; side++) {
    int cx = (side == 0) ? 98 : 222;
    for (int t = -3; t <= 3; t++) {
      frame.drawArc(cx, cy, 32 + t, 28 + t, 300, 60, COLOR_SLEEP, COLOR_BG, true);
    }
  }
  int zStep = (now / 450) % 3;
  frame.setTextColor(COLOR_SLEEP, COLOR_BG);
  frame.drawString("z", 244, 102 - zStep * 12, 2);
  frame.drawString("Z", 264, 82 - zStep * 14, 4);
}

void loop() {
  unsigned long now = millis();

  while (Serial.available() > 0) {
    char c = (char)Serial.read();
    if (c == '\\n') {
      handleSerialCommand(serialBuffer);
      serialBuffer = "";
    } else if (c != '\\r') {
      serialBuffer += c;
    }
  }

#ifdef BATTERY_ADC_PIN
  static unsigned long lastAdcRead = 0;
  if (now - lastAdcRead > 3000) {
    lastAdcRead = now;
    int raw = analogRead(BATTERY_ADC_PIN);
    // Calibre os limites conforme seu divisor resistivo (ex: 3.3V..4.2V)
    batteryPercent = constrain(map(raw, 1850, 2450, 0, 100), 0, 100);
  }
#endif

  // Modo de ociosidade: após 5 minutos em espera, entra em modo dormindo
  if ((currentState == STATE_IDLE || currentState == STATE_HAPPY || currentState == STATE_ANGRY) &&
      (now - lastActivityTime >= INACTIVITY_SLEEP_MS)) {
    currentState = STATE_SLEEPING;
  }

  frame.fillSprite(COLOR_BG);

  // Somente quando a bateria chegar a <= 10%, sinaliza recarga e fica aflito
  if (batteryPercent <= 10) {
    drawWorriedLowBatteryFace(now);
    drawBatteryHud(batteryPercent, now);
    frame.pushSprite(0, 0);
    applyLedForState(currentState, now);
    delay(20);
    return;
  }

  if (currentState == STATE_THINKING) {
    drawThinkingBlueEyes(now);
    drawBatteryHud(batteryPercent, now);
    frame.pushSprite(0, 0);
    applyLedForState(currentState, now);
    delay(20);
    return;
  }

  if (currentState == STATE_HAPPY) {
    drawHappyEyes(now);
    drawBatteryHud(batteryPercent, now);
    frame.pushSprite(0, 0);
    applyLedForState(currentState, now);
    delay(20);
    return;
  }

  if (currentState == STATE_ANGRY) {
    drawAngryEyes(now);
    drawBatteryHud(batteryPercent, now);
    frame.pushSprite(0, 0);
    applyLedForState(currentState, now);
    delay(20);
    return;
  }

  if (currentState == STATE_SLEEPING) {
    drawSleepingEyes(now);
    drawBatteryHud(batteryPercent, now);
    frame.pushSprite(0, 0);
    applyLedForState(currentState, now);
    delay(20);
    return;
  }

  // Piscada a cada 8 segundos
  if (currentState == STATE_IDLE || currentState == STATE_LISTENING) {
    if (!isBlinking && (now - lastBlinkTime >= nextBlinkInterval)) {
      isBlinking = true;
      doubleBlinkPending = (random(0, 10) < 3);
      lastBlinkTime = now;
      nextBlinkInterval = BLINK_INTERVAL_MS;
    }
    if (isBlinking) {
      unsigned long elapsed = now - lastBlinkTime;
      if (elapsed < 85) {
        blinkFactor = 1.0f - (elapsed / 85.0f) * 0.94f;
      } else if (elapsed < 180) {
        blinkFactor = 0.06f + ((elapsed - 85) / 95.0f) * 0.94f;
      } else if (doubleBlinkPending) {
        doubleBlinkPending = false;
        lastBlinkTime = now;
      } else {
        blinkFactor = 1.0f;
        isBlinking = false;
        lastBlinkTime = now;
      }
    } else {
      blinkFactor = 1.0f;
    }

    if (currentState == STATE_IDLE && (now - lastLookTime > nextLookInterval)) {
      int dir = random(0, 6);
      if (dir == 0) { targetOffsetX = -20.0f; targetOffsetY = -4.0f; }
      else if (dir == 1) { targetOffsetX = 20.0f; targetOffsetY = -4.0f; }
      else if (dir == 2) { targetOffsetX = 0.0f; targetOffsetY = 7.0f; }
      else if (dir == 3) { targetOffsetX = -12.0f; targetOffsetY = 5.0f; }
      else { targetOffsetX = 0.0f; targetOffsetY = 0.0f; }
      lastLookTime = now;
      nextLookInterval = random(1400, 3200);
    } else if (currentState == STATE_LISTENING) {
      targetOffsetX = 0.0f;
      targetOffsetY = 0.0f;
    }
  } else {
    isBlinking = false;
    blinkFactor = 1.0f;
    targetOffsetX = 0.0f;
    targetOffsetY = 0.0f;
  }

  eyeOffsetX += (targetOffsetX - eyeOffsetX) * 0.16f;
  eyeOffsetY += (targetOffsetY - eyeOffsetY) * 0.16f;

  int baseW = 74;
  int baseH = 96;
  int radius = 22;
  uint16_t eyeColor = COLOR_GREEN;
  uint16_t glowColor = COLOR_GREEN_DIM;

  if (currentState == STATE_LISTENING) {
    baseW = 86;
    baseH = 114;
    radius = 28;
  } else if (currentState == STATE_EXECUTING) {
    baseW = 78;
    baseH = 54 + (int)(sin(now * 0.015f) * 8.0f);
    radius = 16;
    eyeColor = COLOR_AMBER;
    glowColor = COLOR_AMBER_DIM;
  } else if (currentState == STATE_SPEAKING) {
    float pulse = (sin(now * 0.018f) + 1.0f) * 0.5f;
    baseW = 80 + (int)(pulse * 10.0f);
    baseH = 74 + (int)(pulse * 32.0f);
    radius = 24;
  }

  int drawH = (int)(baseH * blinkFactor);
  int leftCx  = 96 + (int)eyeOffsetX;
  int rightCx = 224 + (int)eyeOffsetX;
  int cy      = 120 + (int)eyeOffsetY;

  drawRoundedEye(leftCx, cy, baseW, drawH, radius, eyeColor, glowColor);
  drawRoundedEye(rightCx, cy, baseW, drawH, radius, eyeColor, glowColor);
  drawBatteryHud(batteryPercent, now);
  frame.pushSprite(0, 0);

  applyLedForState(currentState, now);
  delay(20);
}
`,
  },
  {
    path: 'agente_pc_python/tech4_agent.py',
    folder: 'python',
    language: 'python',
    description: 'Aplicação desktop Python com janela em tempo real 320×240 (igual ao ESP32), barra de bateria, Gemini próprio do usuário e voz neural.',
    content: `import os
import re
import json
import math
import time
import random
import asyncio
import threading
import subprocess
import tempfile
import serial
import pyautogui
import pygame
import edge_tts
import speech_recognition as sr
from dotenv import load_dotenv
from google import genai
from google.genai import types

try:
    import psutil
except ImportError:
    psutil = None

# Carrega configurações locais do usuário (.env)
load_dotenv()

SERIAL_PORT = os.getenv("SERIAL_PORT", "COM3")
BAUD_RATE = 115200
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")
VOICE_NAME = os.getenv("VOICE_NAME", "pt-BR-ThalitaMultilingualNeural")
VOICE_RATE = os.getenv("VOICE_RATE", "+0%")
# Modos: "both" (PC 320x240 + ESP32), "pc" (somente janela 320x240) ou "esp32"
DISPLAY_MODE = os.getenv("DISPLAY_MODE", "both").lower()

PROFILE_FILE = os.path.join(os.path.dirname(__file__), "t4_user_profile.json")
WAKE_VARIATIONS = [
    "tech 4.0", "tech quatro ponto zero", "tec 4.0",
    "t4", "t 4", "tê quatro", "te quatro"
]


def carregar_perfil() -> dict:
    padrao = {
        "assistant_name": "T4",
        "user_name": "",
        "workplace_name": "",
        "workplace_role": "",
        "notes": [],
    }
    if os.path.exists(PROFILE_FILE):
        try:
            with open(PROFILE_FILE, "r", encoding="utf-8") as f:
                data = json.load(f)
                padrao.update(data)
        except Exception:
            pass
    return padrao


def salvar_perfil(perfil: dict):
    try:
        with open(PROFILE_FILE, "w", encoding="utf-8") as f:
            json.dump(perfil, f, ensure_ascii=False, indent=2)
    except Exception:
        pass


def atualizar_aprendizado(perfil: dict, texto: str):
    mudou = False
    m_user = re.search(
        r"(?:meu nome é|meu nome e|pode me chamar de|me chamo)\\s+([A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-záéíóúâêôãõç]+)",
        texto,
        re.IGNORECASE,
    )
    if m_user:
        perfil["user_name"] = m_user.group(1).strip()
        mudou = True

    m_work = re.search(
        r"(?:trabalho na|trabalho no|minha empresa é|minha empresa e|atuo na)\\s+([^.,!?\\n]{2,50})",
        texto,
        re.IGNORECASE,
    )
    if m_work:
        perfil["workplace_name"] = m_work.group(1).strip()
        mudou = True

    m_role = re.search(
        r"(?:minha área é|minha area e|atuo com|desenvolvo|trabalho com)\\s+([^.,!?\\n]{3,60})",
        texto,
        re.IGNORECASE,
    )
    if m_role:
        perfil["workplace_role"] = m_role.group(1).strip()
        mudou = True

    if mudou:
        salvar_perfil(perfil)


def montar_system_prompt(perfil: dict) -> str:
    nome = perfil.get("assistant_name") or "T4"
    usuario = perfil.get("user_name") or ""
    local = perfil.get("workplace_name") or ""
    area = perfil.get("workplace_role") or ""

    contexto_usuario = []
    if usuario:
        contexto_usuario.append(f"- Usuário: {usuario}.")
    if local:
        contexto_usuario.append(f"- Onde trabalha / atua: {local}.")
    else:
        contexto_usuario.append(
            "- O usuário ainda não informou onde trabalha: se fizer sentido na conversa, pergunte de forma sutil para personalizar seu apoio."
        )
    if area:
        contexto_usuario.append(f"- Área / função: {area}.")

    bloco_perfil = "\\n".join(contexto_usuario)
    return f"""Você é {nome} (Tech 4.0), assistente inteligente pessoal do usuário, rodando tanto no computador quanto no visor 320x240 (ESP32 ou janela PC).
Regras:
- Fale em português do Brasil com linguagem sutil, clara, educada e ritmo natural.
- Adapte suas explicações ao trabalho e estilo definidos pelo próprio usuário.
- Quando explicar conceitos técnicos, detalhe passo a passo de forma fácil de compreender.
- Não use markdown pesado, asteriscos ou emojis em respostas curtas para voz.
Perfil atual:
{bloco_perfil}
"""


api_key = os.getenv("GEMINI_API_KEY")
if not api_key or "sua-chave" in api_key:
    print("[ERRO] Configure sua própria GEMINI_API_KEY no arquivo .env antes de iniciar!")
    input("Pressione Enter para sair...")
    raise SystemExit(1)

client = genai.Client(api_key=api_key)
pygame.mixer.init()
user_profile = carregar_perfil()

esp = None
if DISPLAY_MODE in ("both", "esp32"):
    try:
        esp = serial.Serial(SERIAL_PORT, BAUD_RATE, timeout=1)
        time.sleep(2)
        print(f"[OK] ESP32 conectado na porta {SERIAL_PORT}")
    except Exception as e:
        print(f"[Aviso] ESP32 não encontrado em {SERIAL_PORT} ({e}). Continuando no PC.")
        esp = None


class T4DisplayState:
    def __init__(self):
        self.eye_state = "IDLE"
        self.battery = 100
        self.last_activity = time.monotonic()
        self.running = True
        self.lock = threading.Lock()

    def set_state(self, state: str):
        with self.lock:
            self.eye_state = state
            if state != "SLEEPING":
                self.last_activity = time.monotonic()
        if esp and esp.is_open:
            try:
                esp.write(f"STATE:{state}\\n".encode())
            except Exception:
                pass

    def set_battery(self, pct: int):
        clamped = max(0, min(100, int(pct)))
        with self.lock:
            self.battery = clamped
        if esp and esp.is_open:
            try:
                esp.write(f"BAT:{clamped}\\n".encode())
            except Exception:
                pass


display_state = T4DisplayState()


def ler_bateria_pc() -> int:
    if psutil and hasattr(psutil, "sensors_battery"):
        try:
            bat = psutil.sensors_battery()
            if bat is not None:
                return int(round(bat.percent))
        except Exception:
            pass
    return int(os.getenv("SIMULATED_BATTERY", "85"))


def render_pc_window_loop():
    """Janela desktop em tempo real exatamente no tamanho 320x240 do visor."""
    pygame.init()
    screen = pygame.display.set_mode((320, 240))
    pygame.display.set_caption("Tech 4.0 (T4) - Display 320x240")
    clock = pygame.time.Clock()
    font_small = pygame.font.SysFont("consolas", 11, bold=True)

    eye_ox, eye_oy = 0.0, 0.0
    target_ox, target_oy = 0.0, 0.0
    last_look = time.monotonic()
    last_blink = time.monotonic()
    is_blinking = False
    last_bat_check = 0.0

    while display_state.running:
        for event in pygame.event.get():
            if event.type == pygame.QUIT:
                display_state.running = False
            elif event.type == pygame.KEYDOWN and event.key == pygame.K_b:
                # Tecla B alterna teste de bateria 10% (aflito) / normal
                display_state.set_battery(10 if display_state.battery > 10 else 85)

        now = time.monotonic()
        if now - last_bat_check > 3.0:
            last_bat_check = now
            if os.getenv("SIMULATED_BATTERY") is None and psutil:
                display_state.set_battery(ler_bateria_pc())

        with display_state.lock:
            state = display_state.eye_state
            bat = display_state.battery
            if state in ("IDLE", "HAPPY", "ANGRY") and (now - display_state.last_activity >= 300.0):
                state = "SLEEPING"
                display_state.eye_state = "SLEEPING"

        screen.fill((5, 8, 7))

        if bat <= 10:
            # Expressão aflita + aviso de recarga somente quando bateria <= 10%
            tx = int(math.sin(now * 28.0) * 1.6)
            ty = int(math.cos(now * 32.0) * 1.1)
            for cx, is_left in ((96 + tx, True), (224 + tx, False)):
                rect = pygame.Rect(cx - 37, 114 + ty - 38, 74, 76)
                pygame.draw.rect(screen, (245, 158, 11), rect, border_radius=22)
                if is_left:
                    pygame.draw.polygon(screen, (5, 8, 7), [(rect.x - 4, rect.y - 4), (rect.right + 4, rect.y - 4), (rect.x - 4, rect.y + 24)])
                else:
                    pygame.draw.polygon(screen, (5, 8, 7), [(rect.x - 4, rect.y - 4), (rect.right + 4, rect.y - 4), (rect.right + 4, rect.y + 24)])
                pygame.draw.circle(screen, (5, 8, 7), (cx, 126 + ty), 9)
            pygame.draw.rect(screen, (239, 68, 68), (58, 198, 204, 24), width=1, border_radius=6)
            lbl = font_small.render(f"RECARREGAR BATERIA ({bat}%)", True, (254, 202, 202))
            screen.blit(lbl, (160 - lbl.get_width() // 2, 204))
        elif state == "THINKING":
            gx = math.sin(now * 2.5) * 14.0
            gy = -6.0 + math.cos(now * 4.0) * 3.0
            pygame.draw.rect(screen, (59, 130, 246), pygame.Rect(int(96 + gx - 38), int(116 + gy - 24), 76, 48), border_radius=16)
            pygame.draw.rect(screen, (59, 130, 246), pygame.Rect(int(224 + gx - 38), int(116 + gy - 32), 76, 64), border_radius=20)
        elif state == "SLEEPING":
            breath = int(math.sin(now * 2.5) * 3)
            for cx in (98, 222):
                pygame.draw.arc(screen, (52, 211, 153), (cx - 32, 102 + breath, 64, 54), math.pi, 2 * math.pi, 6)
            z_lbl = font_small.render("Zzz", True, (110, 231, 183))
            screen.blit(z_lbl, (248, 86))
        elif state == "HAPPY":
            bounce = int(abs(math.sin(now * 9.0)) * -8)
            for cx in (96, 224):
                pygame.draw.arc(screen, (16, 255, 112), (cx - 34, 106 + bounce, 68, 58), 0.1 * math.pi, 0.9 * math.pi, 10)
        elif state == "ANGRY":
            sx = int(math.sin(now * 60.0) * 2.5)
            for cx, is_left in ((96 + sx, True), (224 + sx, False)):
                rect = pygame.Rect(cx - 41, 94, 82, 68)
                pygame.draw.rect(screen, (255, 59, 48), rect, border_radius=18)
                if is_left:
                    pygame.draw.polygon(screen, (5, 8, 7), [(rect.x - 4, rect.y - 4), (rect.right + 4, rect.y - 4), (rect.right + 4, rect.y + 30)])
                else:
                    pygame.draw.polygon(screen, (5, 8, 7), [(rect.x - 4, rect.y - 4), (rect.right + 4, rect.y - 4), (rect.x - 4, rect.y + 30)])
        else:
            blink_factor = 1.0
            if state in ("IDLE", "LISTENING"):
                if not is_blinking and (now - last_blink >= 8.0):
                    is_blinking = True
                    last_blink = now
                if is_blinking:
                    elapsed = now - last_blink
                    if elapsed < 0.085:
                        blink_factor = 1.0 - (elapsed / 0.085) * 0.94
                    elif elapsed < 0.18:
                        blink_factor = 0.06 + ((elapsed - 0.085) / 0.095) * 0.94
                    else:
                        is_blinking = False
                        last_blink = now

            if state == "IDLE" and now - last_look > 2.2:
                target_ox, target_oy = random.choice([(-18, -4), (18, -4), (0, 6), (0, 0), (0, 0)])
                last_look = now
            elif state != "IDLE":
                target_ox, target_oy = 0.0, 0.0

            eye_ox += (target_ox - eye_ox) * 0.16
            eye_oy += (target_oy - eye_oy) * 0.16

            w, h, col = 74, 96, (0, 255, 102)
            if state == "LISTENING":
                w, h, col = 86, 114, (20, 255, 120)
            elif state == "EXECUTING":
                w, h, col = 78, int(54 + math.sin(now * 14) * 8), (255, 176, 32)
            elif state == "SPEAKING":
                p = (math.sin(now * 18) + 1.0) * 0.5
                w, h, col = int(78 + p * 12), int(72 + p * 34), (0, 255, 102)

            draw_h = max(5, int(h * blink_factor))
            for cx in (int(96 + eye_ox), int(224 + eye_ox)):
                cy = int(120 + eye_oy)
                pygame.draw.rect(screen, col, pygame.Rect(cx - w // 2, cy - draw_h // 2, w, draw_h), border_radius=20)

        # Barra discreta de bateria no canto superior direito
        pct_surf = font_small.render(f"{bat}%", True, (252, 165, 165) if bat <= 10 else (180, 195, 210))
        screen.blit(pct_surf, (283 - pct_surf.get_width(), 9))
        bat_border = (239, 68, 68) if bat <= 10 else (148, 163, 184)
        bat_fill = (239, 68, 68) if bat <= 10 else ((245, 158, 11) if bat <= 25 else (52, 211, 153))
        pygame.draw.rect(screen, bat_border, (287, 9, 22, 11), width=1, border_radius=2)
        pygame.draw.rect(screen, bat_border, (309, 12, 2, 5))
        fill_w = max(2, int(18 * bat / 100)) if bat > 0 else 0
        if fill_w > 0:
            pygame.draw.rect(screen, bat_fill, (289, 11, fill_w, 7))

        pygame.display.flip()
        clock.tick(30)

    pygame.quit()


async def _gerar_audio(texto: str, caminho: str):
    communicate = edge_tts.Communicate(texto, VOICE_NAME, rate=VOICE_RATE)
    await communicate.save(caminho)


def falar(texto: str):
    if not texto.strip():
        return
    nome = user_profile.get("assistant_name") or "T4"
    print(f"{nome}: {texto}")
    display_state.set_state("SPEAKING")

    with tempfile.NamedTemporaryFile(delete=False, suffix=".mp3") as fp:
        temp_path = fp.name

    asyncio.run(_gerar_audio(texto, temp_path))
    pygame.mixer.music.load(temp_path)
    pygame.mixer.music.play()
    while pygame.mixer.music.get_busy():
        time.sleep(0.05)
    pygame.mixer.music.unload()
    os.remove(temp_path)
    display_state.set_state("IDLE")


def executar_powershell(comando: str) -> str:
    """Executa um comando PowerShell no Windows para abrir programas ou consultar o sistema."""
    display_state.set_state("EXECUTING")
    res = subprocess.run(
        ["powershell", "-NoProfile", "-Command", comando],
        capture_output=True, text=True, timeout=15
    )
    return res.stdout.strip() or res.stderr.strip() or "Comando executado com sucesso."


def atalho_teclado(teclas: list[str] | None = None, texto: str | None = None) -> str:
    """Pressiona atalhos ou digita texto usando PyAutoGUI."""
    display_state.set_state("EXECUTING")
    if teclas:
        pyautogui.hotkey(*teclas)
    if texto:
        pyautogui.write(texto, interval=0.02)
    return "Ação de teclado concluída."


def definir_expressao(expressao: str) -> str:
    """Altera a expressão dos olhos (HAPPY, ANGRY, SLEEPING, IDLE)."""
    if expressao in ("HAPPY", "ANGRY", "SLEEPING", "IDLE"):
        display_state.set_state(expressao)
        return f"Expressão alterada para {expressao}."
    return "Expressão inválida."


def consultar_gemini(chat_session, comando_usuario: str) -> str:
    display_state.set_state("THINKING")
    atualizar_aprendizado(user_profile, comando_usuario)
    resp = chat_session.send_message(comando_usuario)
    return (resp.text or "").strip() or "Tudo certo, já cuidei disso para você."


def extrair_comando(texto: str) -> str | None:
    t = texto.lower().strip()
    custom = (user_profile.get("assistant_name") or "T4").lower().strip()
    candidatos = [custom] + [w for w in WAKE_VARIATIONS if w != custom]
    for wake in candidatos:
        if wake in t:
            padrao = re.compile(rf".*?\\b{re.escape(wake)}\\b[,:\\s]*", re.IGNORECASE)
            comando = padrao.sub("", texto, count=1).strip()
            return comando if comando else "__APENAS_CHAMOU__"
    return None


def main():
    if DISPLAY_MODE in ("both", "pc"):
        t = threading.Thread(target=render_pc_window_loop, daemon=True)
        t.start()

    chat_session = client.chats.create(
        model=GEMINI_MODEL,
        config=types.GenerateContentConfig(
            system_instruction=montar_system_prompt(user_profile),
            tools=[executar_powershell, atalho_teclado, definir_expressao],
        ),
    )

    recognizer = sr.Recognizer()
    mic = sr.Microphone()

    with mic as source:
        print("Calibrando microfone...")
        recognizer.adjust_for_ambient_noise(source, duration=1)

    falar("Olá. Tech quatro ponto zero ativa. Pode dizer onde você trabalha e o que precisa para eu me adaptar ao seu dia a dia.")

    while display_state.running:
        try:
            with mic as source:
                print("Aguardando 'Tech 4.0' ou 'T4'...")
                audio = recognizer.listen(source, phrase_time_limit=8)

            texto = recognizer.recognize_google(audio, language="pt-BR")
            print(f"Você disse: {texto}")

            comando = extrair_comando(texto)
            if not comando:
                continue

            if comando == "__APENAS_CHAMOU__":
                display_state.set_state("LISTENING")
                falar("Estou ouvindo. Pode falar.")
                with mic as source:
                    audio_cmd = recognizer.listen(source, timeout=6, phrase_time_limit=10)
                comando = recognizer.recognize_google(audio_cmd, language="pt-BR")

            display_state.set_state("LISTENING")
            resposta = consultar_gemini(chat_session, comando)
            falar(resposta)

        except sr.UnknownValueError:
            pass
        except sr.WaitTimeoutError:
            display_state.set_state("IDLE")
        except KeyboardInterrupt:
            display_state.running = False
            break
        except Exception as e:
            print(f"Erro: {e}")
            display_state.set_state("IDLE")


if __name__ == "__main__":
    main()
`,
  },
  {
    path: 'agente_pc_python/requirements.txt',
    folder: 'python',
    language: 'txt',
    description: 'Dependências Python para janela desktop 320×240 (Pygame), Gemini, voz neural, leitura de bateria e serial.',
    content: `google-genai>=1.0.0
edge-tts>=6.1.12
pygame>=2.6.0
psutil>=5.9.0
SpeechRecognition>=3.10.4
pyaudio>=0.2.14
pyserial>=3.5
pyautogui>=0.9.54
python-dotenv>=1.0.1
`,
  },
  {
    path: 'agente_pc_python/.env.example',
    folder: 'python',
    language: 'env',
    description: 'Modelo limpo de variáveis de ambiente: cada usuário preenche sua própria chave Gemini, porta e modo de exibição.',
    content: `# Renomeie este arquivo para .env e informe suas próprias credenciais:

# Sua chave pessoal da API Gemini (https://aistudio.google.com/apikey)
GEMINI_API_KEY=sua-chave-gemini-aqui

# Modo de exibição:
# both  = roda na janela 320x240 do computador E na placa ESP32 (se conectada)
# pc    = roda somente na janela 320x240 do computador (sem exigir ESP32)
# esp32 = envia apenas para a placa ESP32 via USB
DISPLAY_MODE=both

# Porta USB do ESP32 (veja no Gerenciador de Dispositivos do Windows, ex: COM3)
SERIAL_PORT=COM3

# Voz neural em português:
# Feminina: pt-BR-ThalitaMultilingualNeural
# Masculina: pt-BR-AntonioNeural
VOICE_NAME=pt-BR-ThalitaMultilingualNeural
VOICE_RATE=+0%
`,
  },
  {
    path: 'agente_pc_python/iniciar_t4.bat',
    folder: 'python',
    language: 'bat',
    description: 'Atalho de inicialização rápida para Windows que ativa o venv e executa o T4.',
    content: `@echo off
title Tech 4.0 (T4) - Assistente ESP32 + Desktop 320x240
cd /d "%~dp0"
if exist venv\\Scripts\\activate.bat (
    call venv\\Scripts\\activate.bat
)
python tech4_agent.py
pause
`,
  },
  {
    path: '.vscode/extensions.json',
    folder: 'vscode',
    language: 'json',
    description: 'Extensões recomendadas automaticamente ao abrir a pasta no VS Code.',
    content: `{
  "recommendations": [
    "platformio.platformio-ide",
    "ms-python.python"
  ]
}
`,
  },
  {
    path: '.vscode/settings.json',
    folder: 'vscode',
    language: 'json',
    description: 'Configuração para ativação automática do ambiente virtual Python no terminal do VS Code.',
    content: `{
  "python.terminal.activateEnvironment": true
}
`,
  },
  {
    path: 'README_T4.txt',
    folder: 'raiz',
    language: 'txt',
    description: 'Guia passo a passo para executar tanto na placa ESP32 quanto na janela 320×240 do computador.',
    content: `========================================================================
  PROJETO TECH 4.0 (T4) - ESP32 + APLICAÇÃO DESKTOP 320x240 NO PC
  Nenhuma conta ou chave pré-configurada: cada usuário conecta a sua!
========================================================================

MODOS DE USO:
1. NA PLACA ESP32-2432S028R: exibe os olhos e a barra de bateria na tela 2.8".
2. NO COMPUTADOR (PC): abre uma janela em tempo real exatamente no tamanho
   320x240 simulando o visor e reagindo à voz, sem exigir a placa física.
3. NOS DOIS AO MESMO TEMPO (DISPLAY_MODE=both).

BARRA DE BATERIA E ALERTA DE 10%:
- Uma barra discreta com % aparece no canto superior direito da tela.
- Somente quando a bateria atinge 10% ou menos, a assistente exibe a
  expressão aflita e sinaliza a necessidade de recarga.

------------------------------------------------------------------------
ETAPA 1: GRAVAR NA ESP32-2432S028R (OPCIONAL SE FOR USAR SÓ NO PC)
------------------------------------------------------------------------
1. Abra a pasta no VS Code e instale a extensão "PlatformIO IDE".
2. Conecte a ESP32 no USB, aponte o PlatformIO para "esp32_olhos_verdes"
   e clique em Upload.

------------------------------------------------------------------------
ETAPA 2: CONFIGURAR E RODAR NO COMPUTADOR (PYTHON)
------------------------------------------------------------------------
1. No terminal, entre na pasta:
   cd agente_pc_python
2. Crie o ambiente virtual e instale as dependências:
   python -m venv venv
   venv\\Scripts\\activate
   pip install -r requirements.txt
3. Copie ".env.example" para ".env" e coloque SUA chave do Gemini em:
   GEMINI_API_KEY=...
4. Execute:
   python tech4_agent.py
   (ou clique duas vezes em iniciar_t4.bat)

5. Na primeira conversa, diga seu nome, onde trabalha e o que precisa
   para que a assistente salve localmente o seu perfil em t4_user_profile.json.
========================================================================
`,
  },
];
