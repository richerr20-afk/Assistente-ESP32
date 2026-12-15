import { useCallback, useEffect, useRef, useState } from 'react';
import { EspEyeState } from '../types/t4';

interface SerialPortLike {
  open: (options: { baudRate: number }) => Promise<void>;
  close: () => Promise<void>;
  writable: WritableStream<Uint8Array> | null;
  readable: ReadableStream<Uint8Array> | null;
}

interface NavigatorWithSerial extends Navigator {
  serial?: {
    requestPort: () => Promise<SerialPortLike>;
  };
}

export function useWebSerial() {
  const [supported] = useState<boolean>(() => {
    if (typeof navigator === 'undefined') return false;
    return 'serial' in navigator;
  });
  const [connected, setConnected] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [lastLog, setLastLog] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const portRef = useRef<SerialPortLike | null>(null);
  const writerRef = useRef<WritableStreamDefaultWriter<Uint8Array> | null>(null);
  const readerRef = useRef<ReadableStreamDefaultReader<Uint8Array> | null>(null);

  const disconnect = useCallback(async () => {
    try {
      if (readerRef.current) {
        await readerRef.current.cancel().catch(() => {});
        readerRef.current.releaseLock();
        readerRef.current = null;
      }
      if (writerRef.current) {
        await writerRef.current.close().catch(() => {});
        writerRef.current.releaseLock();
        writerRef.current = null;
      }
      if (portRef.current) {
        await portRef.current.close().catch(() => {});
        portRef.current = null;
      }
    } finally {
      setConnected(false);
    }
  }, []);

  const connect = useCallback(async () => {
    const nav = navigator as NavigatorWithSerial;
    if (!nav.serial) {
      setError('WebSerial requer Chrome ou Edge em janela principal (HTTPS/localhost).');
      return;
    }

    setError(null);
    setConnecting(true);
    try {
      const port = await nav.serial.requestPort();
      await port.open({ baudRate: 115200 });
      portRef.current = port;

      if (port.writable) {
        writerRef.current = port.writable.getWriter();
      }
      setConnected(true);
      setLastLog('ESP32 conectado a 115200 baud');

      if (port.readable) {
        const reader = port.readable.getReader();
        readerRef.current = reader;
        const decoder = new TextDecoder();
        (async () => {
          try {
            while (true) {
              const { value, done } = await reader.read();
              if (done) break;
              if (value) {
                const text = decoder.decode(value).trim();
                if (text) setLastLog(text);
              }
            }
          } catch {
            // Porta desconectada
          } finally {
            setConnected(false);
          }
        })();
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Conexão cancelada.';
      if (!msg.toLowerCase().includes('no port selected')) {
        setError(msg);
      }
    } finally {
      setConnecting(false);
    }
  }, []);

  const sendCommand = useCallback(
    async (command: string) => {
      if (!writerRef.current) return;
      try {
        const encoder = new TextEncoder();
        await writerRef.current.write(encoder.encode(`${command.trim()}\n`));
      } catch {
        await disconnect();
      }
    },
    [disconnect]
  );

  const sendState = useCallback(
    async (state: EspEyeState) => {
      await sendCommand(`STATE:${state}`);
    },
    [sendCommand]
  );

  const sendBattery = useCallback(
    async (level: number) => {
      const clamped = Math.max(0, Math.min(100, Math.round(level)));
      await sendCommand(`BAT:${clamped}`);
    },
    [sendCommand]
  );

  useEffect(() => {
    return () => {
      void disconnect();
    };
  }, [disconnect]);

  return {
    supported,
    connected,
    connecting,
    lastLog,
    error,
    connect,
    disconnect,
    sendState,
    sendBattery,
    sendCommand,
  };
}
