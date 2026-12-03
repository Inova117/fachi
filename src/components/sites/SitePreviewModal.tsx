import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, Monitor, Smartphone, X } from 'lucide-react';
import { cn } from '../../lib/utils';
import { renderSite, type SiteData } from '../../lib/sitegen/render';
import { NICHES, GENERIC_NICHE } from '../../lib/sitegen/niches';

/**
 * Vista previa de la web generada para un negocio. La web se pinta en un
 * iframe con sandbox SIN scripts (el HTML generado no lleva JS): aunque un dato
 * de Google trajera código, no se ejecuta.
 */
export function SitePreviewModal({ data, onClose }: { data: SiteData | null; onClose: () => void }) {
  const [device, setDevice] = useState<'mobile' | 'desktop'>('mobile');
  const [nicheKey, setNicheKey] = useState<string | undefined>(undefined);

  // onClose suele llegar inline: se guarda en un ref para no re-suscribir en cada render.
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; });
  useEffect(() => { setNicheKey(undefined); }, [data]);
  useEffect(() => {
    if (!data) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onCloseRef.current(); };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [data]);

  const site = useMemo(() => (data ? renderSite(data, { nicheKey }) : null), [data, nicheKey]);
  if (!data || !site) return null;

  function download() {
    const blob = new Blob([site!.html], { type: 'text/html;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${data!.name.toLowerCase().normalize('NFD').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'web'}.html`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  return createPortal(
    <div className="fixed inset-0 z-50 flex flex-col bg-surface-900/80 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label={`Web de ${data.name}`}>
      <div className="flex flex-wrap items-center gap-2 border-b border-white/10 bg-surface-900 px-4 py-3 text-white">
        <div className="mr-auto min-w-0">
          <p className="truncate text-sm font-semibold">Web para {data.name}</p>
          <p className="text-xs text-white/60">Hecha con sus datos reales de Google. Así la verá el dueño.</p>
        </div>
        <select
          value={nicheKey ?? site.niche.key}
          onChange={(e) => setNicheKey(e.target.value)}
          className="rounded-lg border border-white/20 bg-surface-800 px-2 py-1.5 text-xs text-white outline-none"
          aria-label="Estilo de la web"
        >
          {[...NICHES, GENERIC_NICHE].map((n) => <option key={n.key} value={n.key}>{n.label}</option>)}
        </select>
        <div className="flex rounded-lg border border-white/20 p-0.5">
          {([['mobile', Smartphone, 'Celular'], ['desktop', Monitor, 'Escritorio']] as const).map(([k, Icon, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setDevice(k)}
              className={cn('flex items-center gap-1 rounded-md px-2.5 py-1 text-xs', device === k ? 'bg-white text-surface-900' : 'text-white/70 hover:text-white')}
            >
              <Icon className="h-3.5 w-3.5" /> {label}
            </button>
          ))}
        </div>
        <button type="button" onClick={download} className="flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-surface-900 hover:bg-white/90">
          <Download className="h-3.5 w-3.5" /> Descargar
        </button>
        <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-white/70 hover:bg-white/10 hover:text-white" aria-label="Cerrar">
          <X className="h-5 w-5" />
        </button>
      </div>
      <div className="flex flex-1 justify-center overflow-hidden p-4">
        <iframe
          title={`Web de ${data.name}`}
          srcDoc={site.html}
          sandbox="allow-popups allow-popups-to-escape-sandbox"
          className={cn(
            'h-full rounded-xl bg-white shadow-2xl transition-all',
            device === 'mobile' ? 'w-[390px] max-w-full' : 'w-full max-w-6xl',
          )}
        />
      </div>
    </div>,
    document.body,
  );
}
