import { useEffect } from 'react';
import { ExternalLink, Keyboard, Play } from 'lucide-react';
import type {
  AudioSampleRate,
  BrowserCapabilities,
  LaunchOptions,
  ResolvedRuntimeMode,
  RuntimeModePreference,
  StorageMode,
} from '../runtime/launchConfig';

interface LaunchScreenProps {
  options: LaunchOptions;
  capabilities: BrowserCapabilities;
  resolvedMode: ResolvedRuntimeMode;
  onChangeOptions: (next: LaunchOptions) => void;
  onStart: () => void;
  onOpenControls: () => void;
  standaloneUrl: string;
}

export function LaunchScreen({
  options,
  capabilities,
  resolvedMode,
  onChangeOptions,
  onStart,
  onOpenControls,
  standaloneUrl,
}: LaunchScreenProps) {
  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.target instanceof HTMLSelectElement || ev.target instanceof HTMLInputElement) return;
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        onStart();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onStart]);

  const canUseMt = capabilities.crossOriginIsolated && capabilities.sharedArrayBuffer;

  return (
    <main className="hangar-grid relative flex h-dvh w-screen flex-col items-center justify-between overflow-hidden bg-[#06090f] px-6 py-6 text-slate-100">
      {/* Subtle cave-flyer technical blueprint backdrop */}
      <svg
        aria-hidden="true"
        viewBox="0 0 1200 720"
        preserveAspectRatio="xMidYMid slice"
        className="pointer-events-none absolute inset-0 h-full w-full opacity-35"
      >
        <defs>
          <radialGradient id="hangarGlow" cx="50%" cy="42%" r="55%">
            <stop offset="0%" stopColor="#1e3a5f" stopOpacity="0.45" />
            <stop offset="65%" stopColor="#0a1220" stopOpacity="0.15" />
            <stop offset="100%" stopColor="#06090f" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="1200" height="720" fill="url(#hangarGlow)" />
        {/* Subterranean cavern contour lines */}
        <path
          d="M0,120 L140,95 L280,145 L420,88 L590,112 L780,75 L960,130 L1200,90 L1200,0 L0,0 Z"
          fill="#090f1a"
          stroke="rgba(56, 189, 248, 0.14)"
          strokeWidth="1.5"
        />
        <path
          d="M0,615 L175,575 L340,635 L520,585 L710,645 L895,570 L1060,625 L1200,590 L1200,720 L0,720 Z"
          fill="#090f1a"
          stroke="rgba(245, 158, 11, 0.16)"
          strokeWidth="1.5"
        />
        {/* Clean geometric V-wing cave flyer vector silhouettes */}
        <g transform="translate(185, 315) rotate(-18)" opacity="0.55">
          <polygon
            points="0,-24 20,20 0,10 -20,20"
            fill="none"
            stroke="#f59e0b"
            strokeWidth="1.75"
          />
          <line x1="0" y1="-24" x2="0" y2="10" stroke="#f59e0b" strokeWidth="1" opacity="0.6" />
          <line x1="-8" y1="22" x2="-12" y2="44" stroke="#f59e0b" strokeWidth="1" strokeDasharray="3 4" />
          <line x1="8" y1="22" x2="12" y2="44" stroke="#f59e0b" strokeWidth="1" strokeDasharray="3 4" />
        </g>
        <g transform="translate(1015, 365) rotate(148)" opacity="0.5">
          <polygon
            points="0,-24 20,20 0,10 -20,20"
            fill="none"
            stroke="#38bdf8"
            strokeWidth="1.75"
          />
          <line x1="0" y1="-24" x2="0" y2="10" stroke="#38bdf8" strokeWidth="1" opacity="0.6" />
        </g>
        {/* Subtle crosshair ticks */}
        <circle cx="600" cy="340" r="245" fill="none" stroke="rgba(148, 163, 184, 0.08)" strokeDasharray="4 8" />
      </svg>

      {/* Top minimal attribution bar */}
      <header className="relative z-10 flex w-full max-w-4xl items-center justify-between text-xs text-slate-400">
        <div className="font-mono-num tracking-wider uppercase text-slate-400">
          Miika Virpioja · v1.3.6 Native ELF
        </div>
        <div className="flex items-center gap-2">
          <a
            href={standaloneUrl}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="open-new-tab-launch"
            className="flex items-center gap-1.5 rounded border border-slate-700/80 bg-[#0c1320] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-amber-400/60 hover:text-white"
          >
            <ExternalLink className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
            <span className="hidden sm:inline">В новой вкладке</span>
          </a>
          <button
            type="button"
            onClick={onOpenControls}
            className="flex items-center gap-1.5 rounded border border-slate-700/80 bg-[#0c1320] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-slate-500 hover:text-white"
          >
            <Keyboard className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
            <span>Управление</span>
          </button>
        </div>
      </header>

      {/* Center focal launch column */}
      <section className="relative z-10 flex w-full max-w-2xl flex-col items-center text-center">
        <div className="font-mono-num mb-3 text-xs tracking-[0.22em] uppercase text-amber-400/90">
          Оригинальная игра · 100% в браузере
        </div>

        <h1 className="font-display text-6xl font-bold tracking-[0.08em] uppercase text-white sm:text-7xl">
          WINGS <span className="text-amber-400">2</span>
        </h1>

        <p className="mt-4 max-w-xl text-sm leading-relaxed text-slate-300 sm:text-base">
          Немодифицированный нативный бинарник v1.3.6 запускается локально в клиентской среде x86 WASM JIT с рендерингом OpenGL → WebGL2 и звуком AudioWorklet.
        </p>

        {/* Primary CTA */}
        <div className="mt-8 flex flex-col items-center gap-3">
          <button
            type="button"
            data-start="true"
            onClick={onStart}
            disabled={!capabilities.webAssembly || !capabilities.webgl2}
            className="font-display group flex items-center gap-3 rounded border border-amber-300/60 bg-amber-500 px-9 py-3.5 text-lg font-bold tracking-wider uppercase text-slate-950 shadow-[0_0_28px_rgba(245,158,11,0.28)] transition-all hover:bg-amber-400 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Play className="h-5 w-5 fill-slate-950" aria-hidden="true" />
            <span>Запустить Wings 2</span>
          </button>
          <span className="text-xs text-slate-400">
            Нажмите кнопку или клавишу <kbd className="font-mono-num rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[11px] text-slate-200">Enter</kbd>
          </span>
        </div>

        {(!capabilities.webAssembly || !capabilities.webgl2) && (
          <div
            role="alert"
            className="mt-5 rounded border border-rose-500/40 bg-rose-950/50 px-4 py-2.5 text-xs text-rose-200"
          >
            Для запуска оригинального бинарника требуются WebAssembly и WebGL2.
          </div>
        )}

        {/* Compact runtime options strip */}
        <div className="mt-8 grid w-full max-w-2xl grid-cols-1 gap-3 rounded border border-slate-800/90 bg-[#0a101b]/95 p-4 text-left sm:grid-cols-3">

          <label className="flex flex-col gap-1.5">
            <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
              Режим JIT
            </span>
            <select
              aria-label="Режим JIT"
              value={options.mode}
              onChange={(ev) =>
                onChangeOptions({
                  ...options,
                  mode: ev.target.value as RuntimeModePreference,
                })
              }
              className="rounded border border-slate-700 bg-[#060a12] px-2.5 py-1.5 text-xs text-slate-100"
            >
              <option value="auto">
                Авто ({resolvedMode === 'mt-jit' ? 'MT-JIT' : 'ST-JIT'})
              </option>
              <option value="mt-jit" disabled={!canUseMt}>
                MT-JIT (Worker){!canUseMt ? ' — недоступен' : ''}
              </option>
              <option value="st-jit">ST-JIT (совместимый)</option>
            </select>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
              Частота звука
            </span>
            <select
              aria-label="Частота звука"
              value={options.audioFreq}
              onChange={(ev) =>
                onChangeOptions({
                  ...options,
                  audioFreq: Number(ev.target.value) as AudioSampleRate,
                })
              }
              className="rounded border border-slate-700 bg-[#060a12] px-2.5 py-1.5 text-xs text-slate-100"
            >
              <option value={22050}>22.05 кГц (выс.)</option>
              <option value={11025}>11.025 кГц (баз.)</option>
            </select>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
              Файловая система
            </span>
            <select
              aria-label="Файловая система"
              value={options.storageMode}
              onChange={(ev) =>
                onChangeOptions({
                  ...options,
                  storageMode: ev.target.value as StorageMode,
                })
              }
              className="rounded border border-slate-700 bg-[#060a12] px-2.5 py-1.5 text-xs text-slate-100"
            >
              <option value="indexeddb">Кэш IndexedDB</option>
              <option value="memory">Только в памяти</option>
            </select>
          </label>
        </div>
      </section>

      {/* Bottom compact hardware-readiness footer */}
      <footer className="relative z-10 flex w-full max-w-4xl flex-wrap items-center justify-between gap-2 border-t border-slate-800/70 pt-3 text-[11px] text-slate-400">
        <span>Без сервера · Все образы загружаются статически</span>
        <span className="font-mono-num text-slate-400">
          {resolvedMode === 'mt-jit'
            ? 'WebGL2 + SharedArrayBuffer (MT-JIT)'
            : 'WebGL2 + Single-Thread JIT'}
        </span>
      </footer>
    </main>
  );
}
