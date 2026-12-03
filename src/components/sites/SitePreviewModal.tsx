import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, Download, Link2, Loader2, MessageCircle, Monitor, Send, Smartphone, Sparkles, X } from 'lucide-react';
import { cn } from '../../lib/utils';
import { renderSite, type SiteData } from '../../lib/sitegen/render';
import { NICHES, GENERIC_NICHE } from '../../lib/sitegen/niches';
import { outreachMessage, whatsappLink } from '../../lib/sitegen/outreach';
import { markSent, previewUrl, savePreview, type SitePreview } from '../../services/sitePreviewsService';
import { useAuth } from '../../context/AuthContext';
import { monidSiteContent } from '../../v2/monid';
import { pickNiche } from '../../lib/sitegen/niches';

/**
 * Vista previa de la web generada para un negocio + envío al dueño.
 * La web se pinta en un iframe con sandbox SIN scripts (el HTML generado no
 * lleva JS): aunque un dato de Google trajera código, no se ejecuta.
 */
export function SitePreviewModal({ data: baseData, placeId = null, onClose }: {
  data: SiteData | null;
  placeId?: string | null;
  onClose: () => void;
}) {
  const { user } = useAuth();
  const [device, setDevice] = useState<'mobile' | 'desktop'>('mobile');
  const [nicheKey, setNicheKey] = useState<string | undefined>(undefined);
  const [saved, setSaved] = useState<SitePreview | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [copied, setCopied] = useState<'link' | 'msg' | null>(null);
  // Personalización (reseñas reales + textos IA): llega unos segundos después.
  const [enhanced, setEnhanced] = useState<SiteData | null>(null);
  const [aiState, setAiState] = useState<'idle' | 'loading' | 'done' | 'reviews' | 'failed'>('idle');
  const data = enhanced ?? baseData;

  // onClose suele llegar inline: se guarda en un ref para no re-suscribir en cada render.
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; });
  useEffect(() => {
    setNicheKey(undefined); setSaved(null); setError(null); setMessage(''); setCopied(null); setEnhanced(null);
    if (!baseData || !placeId) { setAiState('idle'); return; }
    let alive = true;
    setAiState('loading');
    monidSiteContent({
      placeId, name: baseData.name, category: baseData.category, city: baseData.city,
      nicheLabel: pickNiche([baseData.category, ...(baseData.categories ?? [])]).label,
      rating: baseData.rating, reviewCount: baseData.reviewCount,
    })
      .then((c) => {
        if (!alive) return;
        if (c.copy || c.reviews.length) setEnhanced({ ...baseData, copy: c.copy, reviews: c.reviews });
        setAiState(c.copy ? 'done' : c.reviews.length ? 'reviews' : 'failed');
      })
      .catch(() => { if (alive) setAiState('failed'); });
    return () => { alive = false; };
  }, [baseData, placeId]);
  useEffect(() => {
    if (!baseData) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onCloseRef.current(); };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [baseData]);

  const site = useMemo(() => (data ? renderSite(data, { nicheKey }) : null), [data, nicheKey]);
  if (!data || !site) return null;

  const link = saved ? previewUrl(saved.slug) : null;
  const wa = link ? whatsappLink(data.phone, message) : null;

  function download() {
    const blob = new Blob([site!.html], { type: 'text/html;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${data!.name.toLowerCase().normalize('NFD').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'web'}.html`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  async function createLink() {
    if (!user) return;
    setSaving(true); setError(null);
    try {
      const p = await savePreview({ placeId, data: data!, nicheKey: nicheKey ?? site!.niche.key, userId: user.id });
      setSaved(p);
      setMessage(outreachMessage({
        business: data!.name, city: data!.city, sellerName: user.name, link: previewUrl(p.slug), webStatus: data!.webStatus,
      }));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo crear el link.');
    } finally {
      setSaving(false);
    }
  }

  async function copy(what: 'link' | 'msg') {
    await navigator.clipboard.writeText(what === 'link' ? link! : message).catch(() => undefined);
    setCopied(what);
    setTimeout(() => setCopied(null), 1500);
    // Copiar = lo va a enviar por otro lado: cuenta como enviada.
    if (saved && !saved.sentAt) {
      markSent(saved.id).then(() => setSaved({ ...saved, sentAt: new Date().toISOString() })).catch(() => undefined);
    }
  }

  function sendWhatsApp() {
    if (!wa || !saved) return;
    window.open(wa, '_blank', 'noopener');
    markSent(saved.id).catch(() => undefined);
  }

  return createPortal(
    <div className="fixed inset-0 z-50 flex flex-col bg-surface-900/80 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label={`Web de ${data.name}`}>
      <div className="flex flex-wrap items-center gap-2 border-b border-white/10 bg-surface-900 px-4 py-3 text-white">
        <div className="mr-auto min-w-0">
          <p className="truncate text-sm font-semibold">Web para {data.name}</p>
          <p className="flex items-center gap-1.5 text-xs text-white/60">
            {aiState === 'loading' ? (
              <><Loader2 className="h-3 w-3 animate-spin" /> Personalizando con IA y sus reseñas reales…</>
            ) : aiState === 'done' ? (
              <><Sparkles className="h-3 w-3 text-amber-300" /> Textos a medida y reseñas reales de sus clientes.</>
            ) : aiState === 'reviews' ? (
              <><Sparkles className="h-3 w-3 text-amber-300" /> Con reseñas reales de sus clientes en Google.</>
            ) : (
              <>Hecha con sus datos reales de Google. Así la verá el dueño.</>
            )}
          </p>
        </div>
        <select
          value={nicheKey ?? site.niche.key}
          onChange={(e) => { setNicheKey(e.target.value); setSaved(null); }}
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
        <button type="button" onClick={download} className="flex items-center gap-1.5 rounded-lg border border-white/20 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/10">
          <Download className="h-3.5 w-3.5" /> Descargar
        </button>
        <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-white/70 hover:bg-white/10 hover:text-white" aria-label="Cerrar">
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden p-4 lg:flex-row">
        <div className="flex min-h-0 flex-1 justify-center">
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

        <aside className="w-full flex-none overflow-y-auto rounded-xl bg-white p-4 shadow-2xl lg:w-80">
          <p className="flex items-center gap-1.5 text-sm font-semibold text-surface-900"><Send className="h-4 w-4 text-brand-600" /> Enviar al negocio</p>
          {!saved ? (
            <>
              <p className="mt-1 text-xs text-surface-500">
                Crea un link con esta web. Cuando el dueño lo abra, te avisamos en <span className="font-medium">Webs enviadas</span>.
              </p>
              <button type="button" onClick={createLink} disabled={saving || aiState === 'loading'} className="btn-primary mt-3 w-full justify-center">
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />}
                Crear link para enviar
              </button>
              {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
            </>
          ) : (
            <div className="mt-3 space-y-3">
              <div className="flex items-center gap-2 rounded-lg border border-surface-200 bg-surface-50 px-2.5 py-2">
                <a href={previewUrl(saved.slug, true)} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate text-xs text-brand-700 hover:underline">{link}</a>
                <button type="button" onClick={() => copy('link')} className="flex-none text-surface-500 hover:text-surface-800" aria-label="Copiar link">
                  {copied === 'link' ? <Check className="h-4 w-4 text-green-600" /> : <Copy className="h-4 w-4" />}
                </button>
              </div>
              <label className="block">
                <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-surface-400">Mensaje</span>
                <textarea
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  rows={9}
                  className="w-full rounded-lg border border-surface-200 px-2.5 py-2 text-xs text-surface-800 outline-none focus:border-brand-400"
                />
              </label>
              {wa ? (
                <button type="button" onClick={sendWhatsApp} className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#25d366] px-3 py-2.5 text-sm font-semibold text-white hover:bg-[#1fb857]">
                  <MessageCircle className="h-4 w-4" /> Enviar por WhatsApp
                </button>
              ) : (
                <p className="text-xs text-amber-700">Este negocio no tiene un teléfono válido en Google. Copia el mensaje y envíalo por otro medio.</p>
              )}
              <button type="button" onClick={() => copy('msg')} className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-surface-200 px-3 py-2 text-xs font-medium text-surface-700 hover:bg-surface-50">
                {copied === 'msg' ? <Check className="h-3.5 w-3.5 text-green-600" /> : <Copy className="h-3.5 w-3.5" />} Copiar mensaje
              </button>
              <p className="text-[11px] leading-snug text-surface-400">
                Envíalo desde tu propio WhatsApp, uno por uno. Los envíos masivos hacen que bloqueen tu número.
              </p>
            </div>
          )}
        </aside>
      </div>
    </div>,
    document.body,
  );
}
