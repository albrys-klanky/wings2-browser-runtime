import type { ResolvedRuntimeMode } from './launchConfig';

export type RuntimePhase =
  | 'downloading'
  | 'booting'
  | 'loading_assets'
  | 'ready_menu'
  | 'loading_level'
  | 'in_game'
  | 'error';

export interface RuntimeTelemetry {
  phase: RuntimePhase;
  runtimeMode: ResolvedRuntimeMode;
  mips: number;
  peakMips: number;
  memoryMb: number;
  presentFps: number;
  frameTimeMs: number;
  gameFps: number | null;
  audioReady: boolean;
  bootMs: number | null;
  canvasWidth: number;
  canvasHeight: number;
  progressPct: number;
  statusText: string;
  recentLogs: string[];
}

export type RuntimeInboundMessage =
  | { source: 'wings2-runtime'; type: 'telemetry'; telemetry: RuntimeTelemetry }
  | {
      source: 'wings2-runtime';
      type: 'diagnostics';
      telemetry: RuntimeTelemetry;
      stdoutTail: string;
      emulatorLogTail: string;
    }
  | { source: 'wings2-runtime'; type: 'error'; message: string };

export type RuntimeCommandType =
  | 'focus'
  | 'mute'
  | 'unmute'
  | 'toggleFps'
  | 'snapshotDiagnostics';

export interface RuntimeOutboundCommand {
  target: 'wings2-runtime';
  type: RuntimeCommandType;
}

const VALID_PHASES = new Set<RuntimePhase>([
  'downloading',
  'booting',
  'loading_assets',
  'ready_menu',
  'loading_level',
  'in_game',
  'error',
]);

function isRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null;
}

function parseTelemetry(raw: unknown): RuntimeTelemetry | null {
  if (!isRecord(raw)) return null;
  const phase = raw.phase;
  const runtimeMode = raw.runtimeMode;
  if (typeof phase !== 'string' || !VALID_PHASES.has(phase as RuntimePhase)) return null;
  if (runtimeMode !== 'mt-jit' && runtimeMode !== 'st-jit') return null;

  return {
    phase: phase as RuntimePhase,
    runtimeMode,
    mips: typeof raw.mips === 'number' && Number.isFinite(raw.mips) ? raw.mips : 0,
    peakMips: typeof raw.peakMips === 'number' && Number.isFinite(raw.peakMips) ? raw.peakMips : 0,
    memoryMb: typeof raw.memoryMb === 'number' && Number.isFinite(raw.memoryMb) ? raw.memoryMb : 0,
    presentFps: typeof raw.presentFps === 'number' && Number.isFinite(raw.presentFps) ? raw.presentFps : 0,
    frameTimeMs: typeof raw.frameTimeMs === 'number' && Number.isFinite(raw.frameTimeMs) ? raw.frameTimeMs : 0,
    gameFps: typeof raw.gameFps === 'number' && Number.isFinite(raw.gameFps) ? raw.gameFps : null,
    audioReady: Boolean(raw.audioReady),
    bootMs: typeof raw.bootMs === 'number' && Number.isFinite(raw.bootMs) ? raw.bootMs : null,
    canvasWidth: typeof raw.canvasWidth === 'number' && raw.canvasWidth > 0 ? raw.canvasWidth : 800,
    canvasHeight: typeof raw.canvasHeight === 'number' && raw.canvasHeight > 0 ? raw.canvasHeight : 600,
    progressPct:
      typeof raw.progressPct === 'number' && Number.isFinite(raw.progressPct)
        ? Math.max(0, Math.min(100, Math.round(raw.progressPct)))
        : 0,
    statusText: typeof raw.statusText === 'string' ? raw.statusText : '',
    recentLogs: Array.isArray(raw.recentLogs)
      ? raw.recentLogs.filter((x): x is string => typeof x === 'string').slice(-8)
      : [],
  };
}

export function parseRuntimeMessage(data: unknown): RuntimeInboundMessage | null {
  if (!isRecord(data) || data.source !== 'wings2-runtime') return null;

  if (data.type === 'telemetry') {
    const telemetry = parseTelemetry(data.telemetry);
    if (!telemetry) return null;
    return { source: 'wings2-runtime', type: 'telemetry', telemetry };
  }

  if (data.type === 'diagnostics') {
    const telemetry = parseTelemetry(data.telemetry);
    if (!telemetry) return null;
    return {
      source: 'wings2-runtime',
      type: 'diagnostics',
      telemetry,
      stdoutTail: typeof data.stdoutTail === 'string' ? data.stdoutTail : '',
      emulatorLogTail: typeof data.emulatorLogTail === 'string' ? data.emulatorLogTail : '',
    };
  }

  if (data.type === 'error' && typeof data.message === 'string') {
    return { source: 'wings2-runtime', type: 'error', message: data.message };
  }

  return null;
}

export function createRuntimeCommand(type: RuntimeCommandType): RuntimeOutboundCommand {
  return { target: 'wings2-runtime', type };
}
