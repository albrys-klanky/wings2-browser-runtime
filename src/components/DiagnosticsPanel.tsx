import { useEffect } from 'react';
import { Activity, Cpu, RefreshCw, Terminal, X } from 'lucide-react';
import type {
  BrowserCapabilities,
  ResolvedRuntimeMode,
} from '../runtime/launchConfig';
import type { RuntimeTelemetry } from '../runtime/bridgeProtocol';
import type { PerfSummary } from '../runtime/perfMetrics';

interface DiagnosticsPanelProps {
  open: boolean;
  onClose: () => void;
  onRefresh: () => void;
  telemetry: RuntimeTelemetry | null;
  perfSummary: PerfSummary;
  capabilities: BrowserCapabilities;
  resolvedMode: ResolvedRuntimeMode;
  stdoutTail: string;
  emulatorLogTail: string;
}

const PHASE_LABELS: Record<string, string> = {
  downloading: 'Загрузка образов',
  booting: 'Запуск окружения',
  loading_assets: 'Загрузка ресурсов',
  ready_menu: 'Главное меню',
  loading_level: 'Загрузка уровня',
  in_game: 'Активный бой',
  error: 'Ошибка запуска',
};

export function DiagnosticsPanel({
  open,
  onClose,
  onRefresh,
  telemetry,
  perfSummary,
  capabilities,
  resolvedMode,
  stdoutTail,
  emulatorLogTail,
}: DiagnosticsPanelProps) {
  useEffect(() => {
    if (!open) return;
    onRefresh();
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose, onRefresh]);

  if (!open) return null;

  const latestStdout = stdoutTail
    .trim()
    .split('\n')
    .slice(-18)
    .join('\n');

  const latestEmuLog = emulatorLogTail
    .trim()
    .split('\n')
    .slice(-12)
    .join('\n');

  const currentMips = telemetry?.mips ?? 0;
  const peakMips = perfSummary.peakMips || telemetry?.peakMips || 0;

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-black/65"
      role="presentation"
      onClick={(ev) => {
        if (ev.target === ev.currentTarget) onClose();
      }}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Производительность и диагностика"
        className="flex h-full w-full max-w-lg flex-col border-l border-slate-700/70 bg-[#0b111d] text-slate-100 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <Activity className="h-4 w-4 text-sky-400" aria-hidden="true" />
            <h2 className="font-display text-base font-semibold tracking-wider uppercase text-slate-100">
              Метрики и диагностика
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onRefresh}
              aria-label="Обновить диагностику"
              className="flex h-8 items-center gap-1.5 rounded border border-slate-700/80 bg-slate-900 px-2.5 text-xs text-slate-200 transition-colors hover:border-slate-500 hover:text-white"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Обновить</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Закрыть панель метрик"
              className="flex h-8 w-8 items-center justify-center rounded border border-slate-700/80 bg-slate-900 text-slate-300 transition-colors hover:border-slate-500 hover:text-white"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 text-xs">
          {/* Core perf stats */}
          <section className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            <div className="rounded border border-slate-800 bg-[#070b13] p-3">
              <div className="text-[11px] text-slate-400">Производительность CPU</div>
              <div className="font-mono-num mt-1 text-lg font-semibold text-amber-400">
                {currentMips > 0 ? currentMips : 'JIT'}
                <span className="ml-1 text-xs font-normal text-slate-400">
                  {currentMips > 0 ? 'MIPS' : resolvedMode === 'mt-jit' ? 'Worker' : 'ST'}
                </span>
              </div>
              <div className="font-mono-num mt-0.5 text-[11px] text-slate-400">
                {peakMips > 0 ? `Пик: ${peakMips} MIPS` : 'Режим: активен'}
              </div>
            </div>

            <div className="rounded border border-slate-800 bg-[#070b13] p-3">
              <div className="text-[11px] text-slate-400">Кадры (WebGL2)</div>
              <div className="font-mono-num mt-1 text-lg font-semibold text-sky-400">
                {telemetry?.presentFps ?? 0} <span className="text-xs font-normal text-slate-400">FPS</span>
              </div>
              <div className="font-mono-num mt-0.5 text-[11px] text-slate-400">
                Игра: {perfSummary.latestGameFps ?? telemetry?.gameFps ?? '—'} FPS
              </div>
            </div>

            <div className="rounded border border-slate-800 bg-[#070b13] p-3">
              <div className="text-[11px] text-slate-400">Время кадра p50 / p95</div>
              <div className="font-mono-num mt-1 text-base font-semibold text-slate-100">
                {perfSummary.p50FrameTimeMs} / {perfSummary.p95FrameTimeMs}
                <span className="ml-1 text-[11px] font-normal text-slate-400">мс</span>
              </div>
              <div className="font-mono-num mt-0.5 text-[11px] text-slate-400">
                Джиттер: ±{perfSummary.jitterMs} мс
              </div>
            </div>

            <div className="rounded border border-slate-800 bg-[#070b13] p-3">
              <div className="text-[11px] text-slate-400">Память WASM</div>
              <div className="font-mono-num mt-1 text-base font-semibold text-slate-100">
                {telemetry?.memoryMb ?? 0} <span className="text-xs font-normal text-slate-400">МБ</span>
              </div>
            </div>

            <div className="rounded border border-slate-800 bg-[#070b13] p-3">
              <div className="text-[11px] text-slate-400">Запуск до меню</div>
              <div className="font-mono-num mt-1 text-base font-semibold text-slate-100">
                {telemetry?.bootMs != null ? `${(telemetry.bootMs / 1000).toFixed(2)} с` : '—'}
              </div>
            </div>

            <div className="rounded border border-slate-800 bg-[#070b13] p-3">
              <div className="text-[11px] text-slate-400">Буфер рендера</div>
              <div className="font-mono-num mt-1 text-base font-semibold text-slate-100">
                {telemetry ? `${telemetry.canvasWidth}×${telemetry.canvasHeight}` : '800×600'}
              </div>
            </div>
          </section>

          {/* Runtime Environment Details */}
          <section className="rounded border border-slate-800 bg-[#070b13] p-3.5">
            <div className="mb-2.5 flex items-center gap-2 font-medium text-slate-200">
              <Cpu className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
              <span>Окружение исполнения (100% клиент)</span>
            </div>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[11px]">
              <div className="flex justify-between gap-2">
                <dt className="text-slate-400">Движок x86:</dt>
                <dd className="font-mono-num text-slate-100">
                  {resolvedMode === 'mt-jit' ? 'Boxedwine MT-JIT' : 'Boxedwine ST-JIT'}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-400">Состояние:</dt>
                <dd className="text-slate-100">
                  {telemetry ? PHASE_LABELS[telemetry.phase] ?? telemetry.phase : 'Ожидание'}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-400">Графика:</dt>
                <dd className="font-mono-num text-slate-100">
                  {capabilities.webgl2 ? 'OpenGL 1.1 → WebGL2' : 'Недоступно'}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-400">Звук:</dt>
                <dd className="font-mono-num text-slate-100">
                  {telemetry?.audioReady ? 'AudioWorklet (активен)' : 'Инициализация'}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-400">COOP/COEP + SAB:</dt>
                <dd className="font-mono-num text-slate-100">
                  {capabilities.crossOriginIsolated && capabilities.sharedArrayBuffer
                    ? 'Доступен'
                    : 'Фолбэк ST-JIT'}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-400">Бинарник:</dt>
                <dd className="font-mono-num text-slate-100">
                  Wings v1.3.6 (x86)
                </dd>
              </div>
            </dl>
          </section>

          {/* Genuine native stdout.txt tail */}
          <section className="rounded border border-slate-800 bg-[#070b13] p-3.5">
            <div className="mb-2 flex items-center gap-2 font-medium text-slate-200">
              <Terminal className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
              <span>Вывод оригинального бинарника (stdout.txt)</span>
            </div>
            <pre className="font-mono-num max-h-48 overflow-auto rounded bg-[#04060b] p-2.5 text-[11px] leading-relaxed text-slate-300">
              {latestStdout || 'Журнал появится после инициализации процесса Wings...'}
            </pre>
          </section>

          {latestEmuLog && (
            <section className="rounded border border-slate-800 bg-[#070b13] p-3.5">
              <div className="mb-2 text-[11px] font-medium text-slate-300">
                Журнал среды исполнения
              </div>
              <pre className="font-mono-num max-h-36 overflow-auto rounded bg-[#04060b] p-2.5 text-[11px] leading-relaxed text-slate-400">
                {latestEmuLog}
              </pre>
            </section>
          )}
        </div>
      </aside>
    </div>
  );
}
