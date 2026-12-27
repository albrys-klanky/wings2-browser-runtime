import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Check,
  Copy,
  ExternalLink,
  Gauge,
  Keyboard,
  Maximize2,
  Minimize2,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { ControlsSheet } from './components/ControlsSheet';
import { DiagnosticsPanel } from './components/DiagnosticsPanel';
import { LaunchScreen } from './components/LaunchScreen';
import {
  createRuntimeCommand,
  parseRuntimeMessage,
  type RuntimeCommandType,
  type RuntimeTelemetry,
} from './runtime/bridgeProtocol';
import {
  buildPlayerUrl,
  buildStandaloneUrl,
  DEFAULT_LAUNCH_OPTIONS,
  detectBrowserCapabilities,
  parseAppQueryParams,
  resolveRuntimeMode,
  type BrowserCapabilities,
  type LaunchOptions,
} from './runtime/launchConfig';
import { PerfRingBuffer, type PerfSummary } from './runtime/perfMetrics';

type AppState = 'title' | 'loading' | 'playing';

declare global {
  interface Window {
    __wings2App?: {
      getState: () => AppState;
      getTelemetry: () => RuntimeTelemetry | null;
      getPerfSummary: () => PerfSummary;
      getCapabilities: () => BrowserCapabilities;
    };
  }
}

const BOOT_PHASE_TEXT: Record<string, string> = {
  downloading: 'Загрузка образа Wings 2 и Linux-окружения…',
  booting: 'Запуск x86 WASM JIT и X11/WebGL2…',
  loading_assets: 'Инициализация оригинального бинарника Wings 2…',
};

export default function App() {
  const initialQuery = useMemo(
    () =>
      parseAppQueryParams(typeof window !== 'undefined' ? window.location.search : ''),
    [],
  );

  const capabilities = useMemo(() => detectBrowserCapabilities(), []);

  const [options, setOptions] = useState<LaunchOptions>(() => ({
    ...DEFAULT_LAUNCH_OPTIONS,
    mode: initialQuery.modeOverride ?? DEFAULT_LAUNCH_OPTIONS.mode,
    storageMode: initialQuery.storageOverride ?? DEFAULT_LAUNCH_OPTIONS.storageMode,
    sessionNonce: 1,
  }));

  const [started, setStarted] = useState<boolean>(initialQuery.autostart);
  const [telemetry, setTelemetry] = useState<RuntimeTelemetry | null>(null);
  const [runtimeError, setRuntimeError] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [controlsOpen, setControlsOpen] = useState(false);
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [stdoutTail, setStdoutTail] = useState('');
  const [emulatorLogTail, setEmulatorLogTail] = useState('');
  const [bootElapsedSec, setBootElapsedSec] = useState(0);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const perfBufferRef = useRef<PerfRingBuffer>(new PerfRingBuffer(180));
  const [perfSummary, setPerfSummary] = useState<PerfSummary>(() =>
    perfBufferRef.current.summarize(),
  );

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);

  const resolvedMode = useMemo(
    () => resolveRuntimeMode(options.mode, capabilities),
    [options.mode, capabilities],
  );

  const playerLaunch = useMemo(
    () => buildPlayerUrl(options, capabilities),
    [options, capabilities],
  );

  const standaloneLaunchUrl = useMemo(
    () =>
      buildStandaloneUrl(
        typeof window !== 'undefined' ? window.location.href : 'http://localhost:3000/',
        options,
        false,
      ),
    [options],
  );

  const standaloneAutostartUrl = useMemo(
    () =>
      buildStandaloneUrl(
        typeof window !== 'undefined' ? window.location.href : 'http://localhost:3000/',
        options,
        true,
      ),
    [options],
  );

  const isGameReady =
    telemetry !== null &&
    (telemetry.phase === 'ready_menu' ||
      telemetry.phase === 'loading_level' ||
      telemetry.phase === 'in_game');

  const appState: AppState = !started ? 'title' : isGameReady ? 'playing' : 'loading';

  // Keep body data-state synchronized for automated tests and CSS hooks
  useEffect(() => {
    document.body.dataset.state = appState;
  }, [appState]);

  // Expose read-only state & perf handle for automated verification scripts
  useEffect(() => {
    window.__wings2App = {
      getState: () => appState,
      getTelemetry: () => telemetry,
      getPerfSummary: () => perfBufferRef.current.summarize(),
      getCapabilities: () => capabilities,
    };
  }, [appState, telemetry, capabilities]);

  const sendCommand = useCallback((type: RuntimeCommandType) => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage(createRuntimeCommand(type), '*');
  }, []);

  // Listen to typed telemetry and diagnostics messages from player.html
  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      const msg = parseRuntimeMessage(ev.data);
      if (!msg) return;

      if (msg.type === 'telemetry') {
        setTelemetry(msg.telemetry);
        if (
          msg.telemetry.phase === 'ready_menu' ||
          msg.telemetry.phase === 'loading_level' ||
          msg.telemetry.phase === 'in_game'
        ) {
          perfBufferRef.current.push({
            timestampMs: Date.now(),
            mips: msg.telemetry.mips,
            presentFps: msg.telemetry.presentFps,
            frameTimeMs: msg.telemetry.frameTimeMs,
            gameFps: msg.telemetry.gameFps,
            memoryMb: msg.telemetry.memoryMb,
          });
          setPerfSummary(perfBufferRef.current.summarize());
        }
      } else if (msg.type === 'diagnostics') {
        setTelemetry(msg.telemetry);
        setStdoutTail(msg.stdoutTail);
        setEmulatorLogTail(msg.emulatorLogTail);
      } else if (msg.type === 'error') {
        setRuntimeError(msg.message);
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  // Track Fullscreen API state
  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  // Auto-focus game canvas when transitioning to menu/playing or closing drawers
  useEffect(() => {
    if (started && isGameReady && !controlsOpen && !diagnosticsOpen) {
      iframeRef.current?.focus();
      sendCommand('focus');
    }
  }, [started, isGameReady, controlsOpen, diagnosticsOpen, sendCommand]);

  // Track elapsed boot seconds while loading so user sees live progress
  useEffect(() => {
    if (!started || isGameReady || runtimeError) return;
    setBootElapsedSec(0);
    const id = window.setInterval(() => {
      setBootElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [started, isGameReady, runtimeError, playerLaunch.url]);

  const handleStart = useCallback(() => {
    perfBufferRef.current.clear();
    setPerfSummary(perfBufferRef.current.summarize());
    setTelemetry(null);
    setRuntimeError(null);
    setMuted(false);
    setStarted(true);
  }, []);

  const handleRestart = useCallback(() => {
    perfBufferRef.current.clear();
    setPerfSummary(perfBufferRef.current.summarize());
    setTelemetry(null);
    setRuntimeError(null);
    setStdoutTail('');
    setEmulatorLogTail('');
    setOptions((prev) => ({
      ...prev,
      sessionNonce: (prev.sessionNonce ?? 1) + 1,
    }));
  }, []);

  const handleSwitchToStJit = useCallback(() => {
    perfBufferRef.current.clear();
    setPerfSummary(perfBufferRef.current.summarize());
    setTelemetry(null);
    setRuntimeError(null);
    setStdoutTail('');
    setEmulatorLogTail('');
    setOptions((prev) => ({
      ...prev,
      mode: 'st-jit',
      storageMode: 'memory',
      sessionNonce: (prev.sessionNonce ?? 1) + 1,
    }));
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      sendCommand(next ? 'mute' : 'unmute');
      return next;
    });
  }, [sendCommand]);

  const handleToggleFps = useCallback(() => {
    iframeRef.current?.focus();
    sendCommand('focus');
    sendCommand('toggleFps');
  }, [sendCommand]);

  const handleToggleFullscreen = useCallback(() => {
    const target = stageRef.current;
    if (!target) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else if (target.requestFullscreen) {
      target.requestFullscreen().catch(() => {});
    }
  }, []);

  const handleRefreshDiagnostics = useCallback(() => {
    sendCommand('snapshotDiagnostics');
  }, [sendCommand]);

  const handleCopyStandaloneUrl = useCallback(() => {
    const targetUrl = started ? standaloneAutostartUrl : standaloneLaunchUrl;
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard
        .writeText(targetUrl)
        .then(() => {
          setCopiedUrl(true);
          window.setTimeout(() => setCopiedUrl(false), 2000);
        })
        .catch(() => {});
    }
  }, [started, standaloneAutostartUrl, standaloneLaunchUrl]);

  if (!started) {
    return (
      <>
        <LaunchScreen
          options={options}
          capabilities={capabilities}
          resolvedMode={resolvedMode}
          onChangeOptions={setOptions}
          onStart={handleStart}
          onOpenControls={() => setControlsOpen(true)}
          standaloneUrl={standaloneLaunchUrl}
        />
        <ControlsSheet open={controlsOpen} onClose={() => setControlsOpen(false)} />
      </>
    );
  }

  const phaseBadgeText =
    telemetry?.phase === 'in_game'
      ? 'В игре'
      : telemetry?.phase === 'loading_level'
        ? 'Загрузка уровня'
        : telemetry?.phase === 'ready_menu'
          ? 'Меню'
          : 'Загрузка';

  const displayFps = telemetry?.gameFps ?? telemetry?.presentFps ?? 0;

  return (
    <div className="flex h-dvh w-screen flex-col overflow-hidden bg-[#06090f] text-slate-100">
      {/* Compact single-row solid control header (no blur over live canvas) */}
      <header className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-slate-800/90 bg-[#090e18] px-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="font-display text-sm font-bold tracking-[0.12em] uppercase text-white">
            WINGS <span className="text-amber-400">2</span>
          </span>
          <span className="hidden h-3.5 w-px bg-slate-700 sm:inline-block" aria-hidden="true" />
          <span
            data-testid="runtime-status"
            className="font-mono-num truncate text-[11px] text-slate-300"
          >
            {`v1.3.6 · ${phaseBadgeText}`}
            {isGameReady && displayFps > 0 ? ` · ${displayFps} FPS` : ''}
          </span>
        </div>

        <nav aria-label="Управление игрой" className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleToggleMute}
            aria-label={muted ? 'Включить звук' : 'Выключить звук'}
            aria-pressed={muted}
            className="flex h-7 items-center gap-1.5 rounded border border-slate-700/80 bg-[#0f1726] px-2.5 text-xs text-slate-200 transition-colors hover:border-slate-500 hover:text-white"
          >
            {muted ? (
              <VolumeX className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
            ) : (
              <Volume2 className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
            )}
            <span className="hidden md:inline">{muted ? 'Без звука' : 'Звук'}</span>
          </button>

          <button
            type="button"
            onClick={handleToggleFps}
            disabled={!isGameReady}
            aria-label="Переключить счётчик FPS в игре (F5)"
            className="flex h-7 items-center gap-1.5 rounded border border-slate-700/80 bg-[#0f1726] px-2.5 text-xs text-slate-200 transition-colors hover:border-slate-500 hover:text-white disabled:opacity-40"
          >
            <Gauge className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
            <span className="font-mono-num hidden sm:inline">F5 FPS</span>
          </button>

          <button
            type="button"
            onClick={() => setControlsOpen(true)}
            aria-label="Управление и горячие клавиши"
            className="flex h-7 items-center gap-1.5 rounded border border-slate-700/80 bg-[#0f1726] px-2.5 text-xs text-slate-200 transition-colors hover:border-slate-500 hover:text-white"
          >
            <Keyboard className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
            <span className="hidden sm:inline">Управление</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setDiagnosticsOpen(true);
              sendCommand('snapshotDiagnostics');
            }}
            aria-label="Производительность и диагностика"
            className="flex h-7 items-center gap-1.5 rounded border border-slate-700/80 bg-[#0f1726] px-2.5 text-xs text-slate-200 transition-colors hover:border-slate-500 hover:text-white"
          >
            <Activity className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
            <span className="hidden sm:inline">Метрики</span>
          </button>

          <button
            type="button"
            onClick={handleRestart}
            aria-label="Перезапустить Wings 2"
            className="flex h-7 items-center gap-1.5 rounded border border-slate-700/80 bg-[#0f1726] px-2.5 text-xs text-slate-200 transition-colors hover:border-slate-500 hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5 text-slate-300" aria-hidden="true" />
            <span className="hidden lg:inline">Перезапуск</span>
          </button>

          <a
            href={standaloneAutostartUrl}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="open-new-tab-header"
            aria-label="Открыть в новой вкладке"
            className="flex h-7 items-center gap-1.5 rounded border border-slate-700/80 bg-[#0f1726] px-2.5 text-xs text-slate-200 transition-colors hover:border-amber-400/60 hover:text-white"
          >
            <ExternalLink className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
            <span className="hidden xl:inline">Новая вкладка</span>
          </a>

          <button
            type="button"
            onClick={handleToggleFullscreen}
            aria-label={isFullscreen ? 'Выйти из полноэкранного режима' : 'Полный экран'}
            className="flex h-7 items-center gap-1.5 rounded border border-slate-700/80 bg-[#0f1726] px-2.5 text-xs text-slate-200 transition-colors hover:border-slate-500 hover:text-white"
          >
            {isFullscreen ? (
              <Minimize2 className="h-3.5 w-3.5 text-slate-200" aria-hidden="true" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5 text-slate-200" aria-hidden="true" />
            )}
            <span className="hidden lg:inline">
              {isFullscreen ? 'Окно' : 'Полный экран'}
            </span>
          </button>
        </nav>
      </header>

      {/* Main full-height native game stage */}
      <div
        ref={stageRef}
        className="relative flex-1 min-h-0 w-full overflow-hidden bg-[#06090f]"
      >
        <iframe
          key={playerLaunch.url}
          ref={iframeRef}
          data-testid="wings2-runtime-frame"
          title="Wings 2 Native Runtime"
          src={playerLaunch.url}
          allow="autoplay; fullscreen"
          className="block h-full w-full border-0 bg-[#06090f]"
        />

        {/* Non-blocking boot overlay — disappears the instant Wings 2 renders its main menu */}
        {!isGameReady && !runtimeError && (
          <div
            role="status"
            aria-live="polite"
            className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#06090f]/94 px-6 text-center"
          >
            <div className="h-10 w-10 animate-spin rounded-full border-2 border-slate-700 border-t-amber-400" />
            <div className="font-display mt-4 text-lg font-semibold tracking-wider uppercase text-white">
              Запуск Wings 2 v1.3.6
            </div>
            <p className="mt-1.5 max-w-md text-xs text-slate-200">
              {telemetry?.statusText ||
                BOOT_PHASE_TEXT[telemetry?.phase ?? 'downloading'] ||
                'Подготовка среды исполнения…'}
            </p>
            <div className="mt-3.5 h-1.5 w-72 overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full bg-amber-400 transition-all duration-300"
                style={{ width: `${Math.max(4, telemetry?.progressPct ?? 4)}%` }}
              />
            </div>
            <div className="font-mono-num mt-2.5 text-[11px] text-slate-400">
              {playerLaunch.resolvedMode === 'mt-jit' ? 'MT-JIT Worker' : 'ST-JIT'} · OpenGL 1.1 → WebGL2
              {bootElapsedSec > 0 ? ` · ${bootElapsedSec} с` : ''}
            </div>
            {telemetry && telemetry.recentLogs.length > 0 && (
              <div className="font-mono-num mt-4 w-full max-w-lg rounded border border-slate-800/90 bg-[#080d16] px-3 py-2 text-left text-[10px] leading-relaxed text-slate-300">
                {telemetry.recentLogs.slice(-6).map((line, i) => (
                  <div key={i} className="truncate">
                    {line}
                  </div>
                ))}
              </div>
            )}
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <a
                href={standaloneAutostartUrl}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="open-new-tab-loading"
                className="inline-flex items-center gap-1.5 rounded border border-amber-400/60 bg-amber-500 px-3.5 py-1.5 text-[11px] font-semibold text-slate-950 transition-colors hover:bg-amber-400"
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Открыть в новой вкладке</span>
              </a>
              {playerLaunch.resolvedMode === 'mt-jit' && bootElapsedSec >= 8 && (
                <button
                  type="button"
                  data-testid="switch-st-jit-loading"
                  onClick={handleSwitchToStJit}
                  className="rounded border border-sky-500/50 bg-[#0c1829] px-3 py-1.5 text-[11px] text-sky-200 transition-colors hover:border-sky-400 hover:text-white"
                >
                  Режим ST-JIT
                </button>
              )}
              <button
                type="button"
                onClick={handleCopyStandaloneUrl}
                className="inline-flex items-center gap-1.5 rounded border border-slate-700/80 bg-[#0c1320] px-3 py-1.5 text-[11px] text-slate-300 transition-colors hover:border-slate-500 hover:text-white"
              >
                {copiedUrl ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                ) : (
                  <Copy className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                )}
                <span>{copiedUrl ? 'Ссылка скопирована' : 'Копировать ссылку'}</span>
              </button>
              {bootElapsedSec >= 8 && (
                <button
                  type="button"
                  onClick={() => {
                    setDiagnosticsOpen(true);
                    sendCommand('snapshotDiagnostics');
                  }}
                  className="rounded border border-slate-700/80 bg-[#0c1320] px-3 py-1.5 text-[11px] text-slate-300 transition-colors hover:border-slate-500 hover:text-white"
                >
                  Показать журнал загрузки
                </button>
              )}
            </div>
          </div>
        )}

        {/* Runtime error recovery banner */}
        {runtimeError && (
          <div
            role="alert"
            className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-[#06090f]/95 px-6 text-center"
          >
            <div className="max-w-lg rounded border border-rose-500/40 bg-[#120b12] p-5">
              <div className="font-display text-base font-semibold uppercase tracking-wider text-rose-300">
                Сбой запуска среды исполнения
              </div>
              <p className="font-mono-num mt-2 max-h-36 overflow-auto break-words rounded border border-slate-800 bg-[#080b12] p-2 text-left text-[11px] leading-relaxed text-slate-200">
                {runtimeError}
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                <a
                  href={standaloneAutostartUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="open-new-tab-error"
                  className="inline-flex items-center gap-2 rounded border border-amber-400/60 bg-amber-500 px-4 py-2 text-xs font-semibold uppercase tracking-wider text-slate-950 hover:bg-amber-400"
                >
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Открыть в новой вкладке</span>
                </a>
                {playerLaunch.resolvedMode === 'mt-jit' && (
                  <button
                    type="button"
                    data-testid="switch-st-jit-error"
                    onClick={handleSwitchToStJit}
                    className="inline-flex items-center gap-2 rounded border border-sky-500/50 bg-[#0c1829] px-4 py-2 text-xs font-semibold uppercase tracking-wider text-sky-200 hover:border-sky-400"
                  >
                    <span>Режим ST-JIT</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleRestart}
                  className="inline-flex items-center gap-2 rounded border border-slate-700/80 bg-[#0f1726] px-4 py-2 text-xs font-semibold uppercase tracking-wider text-slate-100 hover:border-slate-500"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Повторить запуск</span>
                </button>
              </div>
              <button
                type="button"
                onClick={handleCopyStandaloneUrl}
                className="mt-3 inline-flex items-center gap-1.5 text-[11px] text-slate-400 transition-colors hover:text-slate-200"
              >
                {copiedUrl ? (
                  <Check className="h-3 w-3 text-emerald-400" aria-hidden="true" />
                ) : (
                  <Copy className="h-3 w-3" aria-hidden="true" />
                )}
                <span>{copiedUrl ? 'Ссылка скопирована' : 'Копировать ссылку для новой вкладки'}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      <ControlsSheet open={controlsOpen} onClose={() => setControlsOpen(false)} />

      <DiagnosticsPanel
        open={diagnosticsOpen}
        onClose={() => setDiagnosticsOpen(false)}
        onRefresh={handleRefreshDiagnostics}
        telemetry={telemetry}
        perfSummary={perfSummary}
        capabilities={capabilities}
        resolvedMode={playerLaunch.resolvedMode}
        stdoutTail={stdoutTail}
        emulatorLogTail={emulatorLogTail}
      />
    </div>
  );
}
