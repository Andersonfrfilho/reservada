// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { redact } from './redact';

const LOG_LEVEL = { DEBUG: 'debug', INFO: 'info', WARN: 'warn', ERROR: 'error' } as const;
type LogLevel = (typeof LOG_LEVEL)[keyof typeof LOG_LEVEL];
const LEVEL_WEIGHT: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 };
const APP_NAME = 'reservada-api';

type LogSink = (line: string) => void;

const defaultSink: LogSink = (line) => process.stdout.write(`${line}\n`);
const defaultLevel: LogLevel = process.env.NODE_ENV === 'test' ? LOG_LEVEL.ERROR : LOG_LEVEL.INFO;
let sink: LogSink = defaultSink;
let minimumLevel: LogLevel = defaultLevel;

export function setLogSink(nextSink: LogSink | undefined): void {
  sink = nextSink ?? defaultSink;
  minimumLevel = nextSink ? LOG_LEVEL.DEBUG : defaultLevel;
}

type LogEntry = {
  readonly level: LogLevel;
  readonly source: string;
  readonly message: string;
  readonly meta?: Record<string, unknown> | undefined;
};

function write({ level, source, message, meta }: LogEntry): void {
  if (LEVEL_WEIGHT[level] < LEVEL_WEIGHT[minimumLevel]) return;
  const line = {
    timestamp: new Date().toISOString(),
    appName: APP_NAME,
    level: level.toUpperCase(),
    source,
    message,
    meta: meta ? redact(meta) : undefined,
  };
  sink(JSON.stringify(line));
}

export type Logger = {
  readonly debug: (message: string, meta?: Record<string, unknown>) => void;
  readonly info: (message: string, meta?: Record<string, unknown>) => void;
  readonly warn: (message: string, meta?: Record<string, unknown>) => void;
  readonly error: (message: string, meta?: Record<string, unknown>) => void;
};

export function createLogger(source: string): Logger {
  return {
    debug: (message, meta) => write({ level: LOG_LEVEL.DEBUG, source, message, meta }),
    info: (message, meta) => write({ level: LOG_LEVEL.INFO, source, message, meta }),
    warn: (message, meta) => write({ level: LOG_LEVEL.WARN, source, message, meta }),
    error: (message, meta) => write({ level: LOG_LEVEL.ERROR, source, message, meta }),
  };
}
