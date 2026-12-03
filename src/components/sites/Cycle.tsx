// El ciclo de cada web: Creada → Enviada → La vio → La pidió → Ganada.
// CycleFunnel = totales (Inicio, Webs enviadas). StageRail = una web.
import { cn } from '../../lib/utils';
import { STAGES } from '../../lib/cycle';

export function CycleFunnel({ items }: { items: Array<{ label: string; value: number }> }) {
  return (
    <ol className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-surface-200 bg-surface-200 sm:grid-cols-5">
      {items.map((f, i) => {
        const prev = i > 0 ? items[i - 1].value : null;
        const lit = i >= 3 && f.value > 0;
        return (
          <li key={f.label} className={cn('bg-white px-3 py-3 sm:px-4 sm:py-4', lit && 'bg-signal-50', i === items.length - 1 && items.length % 2 === 1 && 'col-span-2 sm:col-span-1')}>
            <div className="flex items-center gap-2">
              <span className={cn('h-2 w-2 rounded-full', f.value > 0 ? (lit ? 'bg-signal-400' : 'bg-brand-600') : 'bg-surface-300')} aria-hidden />
              <span className="text-sm text-surface-600">{f.label}</span>
            </div>
            <p className="mt-1 font-display text-3xl font-extrabold tabular-nums tracking-tight text-surface-900 sm:mt-2 sm:text-4xl">{f.value}</p>
            <p className="mt-1 hidden h-4 text-xs text-surface-500 sm:block">{prev ? `${Math.round((f.value / prev) * 100)}% del paso anterior` : ''}</p>
          </li>
        );
      })}
    </ol>
  );
}

/** Barra de avance de UNA web: los pasos alcanzados en verde, las señales en amarillo. */
export function StageRail({ stage }: { stage: number }) {
  return (
    <div className="flex items-center gap-2" aria-label={`Paso: ${STAGES[stage]}`}>
      <div className="flex gap-1" aria-hidden>
        {STAGES.map((s, i) => (
          <span
            key={s}
            className={cn(
              'h-1.5 w-6 rounded-full',
              i > stage ? 'bg-surface-200' : i >= 2 ? 'bg-signal-400' : 'bg-brand-600',
            )}
          />
        ))}
      </div>
      <span className={cn('text-xs font-semibold', stage >= 2 ? 'text-signal-700' : 'text-surface-600')}>{STAGES[stage]}</span>
    </div>
  );
}
