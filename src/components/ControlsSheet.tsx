import { useEffect } from 'react';
import { Keyboard, Mouse, X } from 'lucide-react';
import { NATIVE_PLAYER_CONTROLS } from '../runtime/wingsConfigXml';

interface ControlsSheetProps {
  open: boolean;
  onClose: () => void;
}

const ACTION_ROWS: ReadonlyArray<{
  label: string;
  field: keyof (typeof NATIVE_PLAYER_CONTROLS)[number];
}> = [
  { label: 'Тяга / Полёт', field: 'thrust' },
  { label: 'Поворот влево', field: 'left' },
  { label: 'Поворот вправо', field: 'right' },
  { label: 'Огонь', field: 'shoot' },
  { label: 'Следующее оружие', field: 'nextWeapon' },
  { label: 'Предыдущее оружие', field: 'prevWeapon' },
  { label: 'Катапульта / Прыжок', field: 'ejectOrJump' },
  { label: 'Трос пилота', field: 'rope' },
];

export function ControlsSheet({ open, onClose }: ControlsSheetProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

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
        aria-label="Управление Wings 2"
        className="flex h-full w-full max-w-md flex-col border-l border-slate-700/70 bg-[#0b111d] text-slate-100 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <Keyboard className="h-4 w-4 text-amber-400" aria-hidden="true" />
            <h2 className="font-display text-base font-semibold tracking-wider uppercase text-slate-100">
              Управление Wings 2
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть справку по управлению"
            className="flex h-8 w-8 items-center justify-center rounded border border-slate-700/80 bg-slate-900 text-slate-300 transition-colors hover:border-slate-500 hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          <div className="rounded border border-slate-800 bg-[#070b13] p-3.5 text-xs leading-relaxed text-slate-300">
            <div className="mb-2 flex items-center gap-2 font-medium text-slate-100">
              <Mouse className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
              <span>Навигация и глобальные клавиши</span>
            </div>
            <ul className="space-y-1.5 text-slate-300">
              <li className="flex items-center justify-between gap-2">
                <span>Навигация по меню игры</span>
                <kbd className="font-mono-num rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] text-slate-100">
                  Мышь / ЛКМ
                </kbd>
              </li>
              <li className="flex items-center justify-between gap-2">
                <span>Встроенный счётчик FPS</span>
                <kbd className="font-mono-num rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] text-amber-300">
                  F5
                </kbd>
              </li>
              <li className="flex items-center justify-between gap-2">
                <span>Пауза / Выход в меню</span>
                <kbd className="font-mono-num rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] text-slate-100">
                  Esc
                </kbd>
              </li>
            </ul>
          </div>

          <div className="space-y-4">
            {NATIVE_PLAYER_CONTROLS.map((binding, idx) => (
              <section
                key={binding.player}
                className="rounded border border-slate-800 bg-[#070b13] p-3.5"
              >
                <div className="mb-2.5 flex items-center justify-between border-b border-slate-800/90 pb-2">
                  <h3 className="font-display text-sm font-semibold tracking-wider uppercase text-amber-400">
                    Игрок {idx + 1}
                  </h3>
                  <span className="text-[11px] text-slate-400">
                    {idx === 0 ? 'Стрелки + Правый Shift' : 'WASD + Q'}
                  </span>
                </div>
                <dl className="space-y-1.5 text-xs">
                  {ACTION_ROWS.map((row) => (
                    <div key={row.field} className="flex items-center justify-between gap-2">
                      <dt className="text-slate-300">{row.label}</dt>
                      <dd>
                        <kbd className="font-mono-num inline-block min-w-[2.25rem] rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-center text-[11px] font-medium text-slate-100">
                          {binding[row.field]}
                        </kbd>
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))}
          </div>

          <p className="text-[11px] leading-relaxed text-slate-400">
            Клавиши и число игроков (от 1 до 4 на одном экране, а также боты и выбор уровня) настраиваются прямо внутри оригинального меню Wings 2 — разделы{' '}
            <span className="text-slate-200">Game</span> и{' '}
            <span className="text-slate-200">Options</span>.
          </p>
        </div>
      </aside>
    </div>
  );
}
