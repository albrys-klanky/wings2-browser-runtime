export type RuntimeModePreference = 'auto' | 'mt-jit' | 'st-jit';
export type ResolvedRuntimeMode = 'mt-jit' | 'st-jit';
export type AudioSampleRate = 22050 | 11025;
export type StorageMode = 'indexeddb' | 'memory';

export interface LaunchOptions {
  mode: RuntimeModePreference;
  audioFreq: AudioSampleRate;
  soundEnabled: boolean;
  storageMode: StorageMode;
  sessionNonce?: number;
}

export interface BrowserCapabilities {
  crossOriginIsolated: boolean;
  sharedArrayBuffer: boolean;
  webgl2: boolean;
  webAssembly: boolean;
}

export interface ParsedAppQuery {
  autostart: boolean;
  modeOverride: RuntimeModePreference | null;
  storageOverride: StorageMode | null;
}

export const DEFAULT_LAUNCH_OPTIONS: LaunchOptions = {
  mode: 'auto',
  audioFreq: 22050,
  soundEnabled: true,
  storageMode: 'memory',
};

export function detectBrowserCapabilities(): BrowserCapabilities {
  const hasWindow = typeof window !== 'undefined';
  const crossOriginIsolated = hasWindow && Boolean(window.crossOriginIsolated);
  const sharedArrayBuffer = typeof SharedArrayBuffer === 'function';
  const webAssembly = typeof WebAssembly === 'object' && typeof WebAssembly.instantiate === 'function';
  let webgl2 = false;
  if (typeof document !== 'undefined') {
    try {
      const canvas = document.createElement('canvas');
      webgl2 = Boolean(canvas.getContext('webgl2'));
    } catch {
      webgl2 = false;
    }
  }
  return { crossOriginIsolated, sharedArrayBuffer, webgl2, webAssembly };
}

export function resolveRuntimeMode(
  preference: RuntimeModePreference,
  capabilities: Pick<BrowserCapabilities, 'crossOriginIsolated' | 'sharedArrayBuffer'>,
): ResolvedRuntimeMode {
  const canUseMt = capabilities.crossOriginIsolated && capabilities.sharedArrayBuffer;
  if (preference === 'st-jit') return 'st-jit';
  if (preference === 'mt-jit') return canUseMt ? 'mt-jit' : 'st-jit';
  return canUseMt ? 'mt-jit' : 'st-jit';
}

export function buildPlayerUrl(
  options: LaunchOptions,
  capabilities: Pick<BrowserCapabilities, 'crossOriginIsolated' | 'sharedArrayBuffer'>,
  baseUrl?: string,
): { url: string; resolvedMode: ResolvedRuntimeMode } {
  const resolvedMode = resolveRuntimeMode(options.mode, capabilities);
  const params = new URLSearchParams();
  params.set('auto', 'true');
  params.set('linux', 'true');
  params.set('root', 'wings2-linux-root.zip');
  params.set('app', 'wings2-linux.zip');
  params.set('rootBase', '../data/');
  params.set('appBase', '../data/');
  params.set('w', 'c:/files/bin');
  params.set('p', './Wings');
  params.set('sound', options.soundEnabled ? 'true' : 'false');
  params.set('audioFreq', String(options.audioFreq));
  params.set('rootfs', options.storageMode);
  params.set('storage', options.storageMode);
  if (typeof options.sessionNonce === 'number' && Number.isFinite(options.sessionNonce)) {
    params.set('v', String(options.sessionNonce));
  }
  const rawBase =
    baseUrl ??
    ((typeof import.meta !== 'undefined' &&
      (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL) ||
      '/');
  const normalizedBase = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
  // Boxedwine's getEnvProp() parses raw %22KEY:VALUE%22 and splits on a literal colon.
  const query = `${params.toString()}&env=%22SDL_AUDIODRIVER:dsp%22`;
  return {
    url: `${normalizedBase}runtime/${resolvedMode}/player.html?${query}`,
    resolvedMode,
  };
}

export function parseAppQueryParams(search: string): ParsedAppQuery {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const autostartRaw = (params.get('autostart') || '').toLowerCase();
  const autostart = autostartRaw === '1' || autostartRaw === 'true';

  const modeRaw = (params.get('mode') || '').toLowerCase();
  let modeOverride: RuntimeModePreference | null = null;
  if (modeRaw === 'auto' || modeRaw === 'mt-jit' || modeRaw === 'st-jit') {
    modeOverride = modeRaw;
  }

  const storageRaw = (params.get('storage') || '').toLowerCase();
  let storageOverride: StorageMode | null = null;
  if (storageRaw === 'memory' || storageRaw === 'indexeddb') {
    storageOverride = storageRaw;
  }

  return { autostart, modeOverride, storageOverride };
}

export function buildStandaloneUrl(
  currentHref: string,
  options: Pick<LaunchOptions, 'mode' | 'storageMode'>,
  autostart: boolean,
): string {
  try {
    const url = new URL(currentHref);
    url.searchParams.delete('version');
    if (autostart) {
      url.searchParams.set('autostart', '1');
    } else {
      url.searchParams.delete('autostart');
    }
    if (options.mode !== 'auto') {
      url.searchParams.set('mode', options.mode);
    } else {
      url.searchParams.delete('mode');
    }
    if (options.storageMode !== DEFAULT_LAUNCH_OPTIONS.storageMode) {
      url.searchParams.set('storage', options.storageMode);
    } else {
      url.searchParams.delete('storage');
    }
    return url.toString();
  } catch {
    return autostart ? '/?autostart=1' : '/';
  }
}
