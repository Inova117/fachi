// ============================================================================
// Webs enviadas — cada web de muestra con sus visitas. El momento clave del
// producto: "Don Carlos vio tu web hace 10 min → escríbele ahora".
// Se refresca sola cada minuto mientras la pestaña está abierta.
// ============================================================================
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { formatDistanceToNow } from 'date-fns';
import { es } from 'date-fns/locale';
import { Copy, Eye, ExternalLink, Flame, Globe, Hand, Loader2, MessageCircle, Phone, Send, Trash2, Zap } from 'lucide-react';
import { AppLayout } from '../components/layout/AppLayout';
import { useAuth } from '../context/AuthContext';
import { cn } from '../lib/utils';
import { followUpMessage, whatsappLink } from '../lib/sitegen/outreach';
import {
  deletePreview, listPreviews, listRequests, markSent, previewUrl, setRequestStatus,
  type SitePreview, type SiteRequest,
} from '../services/sitePreviewsService';
import { OfferCard } from '../components/sites/OfferCard';
import { whatsappDigits } from '../lib/locale';

const HOT_MS = 24 * 60 * 60 * 1000;
const ago = (iso: string) => formatDistanceToNow(new Date(iso), { addSuffix: true, locale: es });

export function WebsPage() {
  const { user } = useAuth();
  const [items, setItems] = useState<SitePreview[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [requests, setRequests] = useState<SiteRequest[]>([]);

  const load = useCallback(async () => {
    try {
      const [previews, reqs] = await Promise.all([listPreviews(), listRequests()]);
      setItems(previews);
      setRequests(reqs);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudieron cargar las webs.');
    }
  }, []);

  useEffect(() => {
    void load();
    const t = setInterval(() => { if (document.visibilityState === 'visible') void load(); }, 60_000);
    return () => clearInterval(t);
  }, [load]);

  const stats = useMemo(() => {
    const list = items ?? [];
    const now = Date.now();
    return {
      total: list.length,
      sent: list.filter((p) => p.sentAt).length,
      opened: list.filter((p) => p.views > 0).length,
      hot: list.filter((p) => p.lastViewedAt && now - new Date(p.lastViewedAt).getTime() < HOT_MS).length,
      wanted: list.filter((p) => p.requests > 0).length,
    };
  }, [items]);
  const byPreview = useMemo(() => new Map((items ?? []).map((p) => [p.id, p])), [items]);
  const openRequests = requests.filter((r) => r.status === 'new' || r.status === 'contacted');

  async function updateStatus(r: SiteRequest, status: SiteRequest['status']) {
    setRequests((list) => list.map((x) => (x.id === r.id ? { ...x, status } : x)));
    await setRequestStatus(r.id, status).catch((e) => setError(e instanceof Error ? e.message : 'No se pudo actualizar.'));
  }

  function replyWhatsApp(r: SiteRequest) {
    const p = byPreview.get(r.previewId);
    const first = r.name.split(/\s+/)[0];
    const me = user?.name?.split(/\s+/)[0];
    const text = `Hola ${first} 👋${me ? ` Soy ${me}.` : ''} Vi que te gustó la página web${p ? ` de ${p.businessName}` : ''}. ¿Te cuento cómo la dejamos funcionando esta semana?`;
    window.open(`https://wa.me/${whatsappDigits(r.phone)}?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
    if (r.status === 'new') void updateStatus(r, 'contacted');
  }

  async function copyLink(p: SitePreview) {
    await navigator.clipboard.writeText(previewUrl(p.slug)).catch(() => undefined);
    setCopied(p.id);
    setTimeout(() => setCopied(null), 1500);
    if (!p.sentAt) markSent(p.id).then(load).catch(() => undefined);
  }

  function followUp(p: SitePreview) {
    const wa = whatsappLink(p.phone, followUpMessage({ business: p.businessName, city: p.data.city, sellerName: user?.name, link: previewUrl(p.slug) }));
    if (!wa) return;
    window.open(wa, '_blank', 'noopener');
    if (!p.sentAt) markSent(p.id).then(load).catch(() => undefined);
  }

  async function remove(p: SitePreview) {
    if (!window.confirm(`¿Borrar la web de ${p.businessName}? El link dejará de funcionar.`)) return;
    await deletePreview(p.id).catch((e) => setError(e instanceof Error ? e.message : 'No se pudo borrar.'));
    void load();
  }

  return (
    <AppLayout title="Webs enviadas" subtitle="Las webs de muestra que preparaste y quién las abrió. Escríbele a quien la acaba de ver.">
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label="Webs creadas" value={stats.total} />
          <Stat label="Enviadas" value={stats.sent} />
          <Stat label="Las abrieron" value={stats.opened} sub={stats.sent ? `${Math.round((stats.opened / stats.sent) * 100)}% de las enviadas` : stats.hot ? `${stats.hot} en las últimas 24 h` : undefined} />
          <Stat label="Pidieron su web" value={stats.wanted} hot={stats.wanted > 0} />
        </div>

        {user && <OfferCard userId={user.id} />}

        {openRequests.length > 0 && (
          <section className="overflow-hidden rounded-xl border border-green-200 bg-green-50/60">
            <p className="flex items-center gap-2 border-b border-green-200 px-4 py-2.5 text-sm font-semibold text-green-900">
              <Hand className="h-4 w-4" /> Quieren su web — contáctalos hoy
            </p>
            <ul className="divide-y divide-green-100">
              {openRequests.map((r) => {
                const p = byPreview.get(r.previewId);
                return (
                  <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-surface-900">
                        {r.name} quiere su web{p ? <span className="font-normal text-surface-600"> · {p.businessName}</span> : null}
                      </p>
                      <p className="mt-0.5 text-xs text-surface-600">
                        {r.phone} · {ago(r.createdAt)}{r.status === 'contacted' && <span className="ml-1 font-medium text-green-700">· contactado</span>}
                      </p>
                      {r.message && <p className="mt-1 text-xs italic text-surface-700">“{r.message}”</p>}
                    </div>
                    <div className="flex flex-none flex-wrap items-center gap-1.5">
                      <a href={`tel:+${whatsappDigits(r.phone)}`} onClick={() => r.status === 'new' && void updateStatus(r, 'contacted')} className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-brand-700">
                        <Phone className="h-3.5 w-3.5" /> Llamar
                      </a>
                      <button type="button" onClick={() => replyWhatsApp(r)} className="inline-flex items-center gap-1.5 rounded-lg bg-[#25d366] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1fb857]">
                        <MessageCircle className="h-3.5 w-3.5" /> WhatsApp
                      </button>
                      <select
                        value={r.status}
                        onChange={(e) => void updateStatus(r, e.target.value as SiteRequest['status'])}
                        className="rounded-lg border border-surface-200 bg-white px-2 py-1.5 text-xs text-surface-700"
                        aria-label="Estado"
                      >
                        <option value="new">Nuevo</option>
                        <option value="contacted">Contactado</option>
                        <option value="won">Ganado 🎉</option>
                        <option value="lost">No le interesó</option>
                      </select>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

        {items === null ? (
          <div className="flex items-center gap-2 py-10 text-sm text-surface-500"><Loader2 className="h-4 w-4 animate-spin" /> Cargando…</div>
        ) : items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-surface-200 bg-white px-6 py-12 text-center">
            <Globe className="mx-auto h-8 w-8 text-surface-300" />
            <p className="mt-3 text-sm font-semibold text-surface-800">Todavía no enviaste ninguna web</p>
            <p className="mt-1 text-sm text-surface-500">Busca negocios sin web, toca <span className="font-medium">Ver su web</span> y envíasela por WhatsApp.</p>
            <Link to="/monid" className="btn-primary mt-4 inline-flex"><Zap className="h-4 w-4" /> Buscar clientes</Link>
          </div>
        ) : (
          <ul className="divide-y divide-surface-100 overflow-hidden rounded-xl border border-surface-100 bg-white">
            {items.map((p) => {
              const hot = !!p.lastViewedAt && Date.now() - new Date(p.lastViewedAt).getTime() < HOT_MS;
              return (
                <li key={p.id} className={cn('flex flex-wrap items-center gap-3 px-4 py-3', hot && 'bg-amber-50/60')}>
                  {p.data.image ? (
                    <img src={p.data.image} alt="" referrerPolicy="no-referrer" loading="lazy" className="h-12 w-12 flex-none rounded-md object-cover" />
                  ) : (
                    <div className="grid h-12 w-12 flex-none place-items-center rounded-md bg-surface-100 text-surface-400"><Globe className="h-5 w-5" /></div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-surface-900">{p.businessName}</p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-surface-500">
                      {hot ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                          <Flame className="h-3.5 w-3.5" /> La vio {ago(p.lastViewedAt!)}
                        </span>
                      ) : p.lastViewedAt ? (
                        <span>Última visita {ago(p.lastViewedAt)}</span>
                      ) : p.sentAt ? (
                        <span>Enviada {ago(p.sentAt)} · aún sin abrir</span>
                      ) : (
                        <span className="text-surface-400">Sin enviar · creada {ago(p.createdAt)}</span>
                      )}
                      <span className="inline-flex items-center gap-1"><Eye className="h-3.5 w-3.5" /> {p.views} {p.views === 1 ? 'visita' : 'visitas'}</span>
                      {p.requests > 0 && <span className="inline-flex items-center gap-1 font-semibold text-green-700"><Hand className="h-3.5 w-3.5" /> La pidió</span>}
                    </p>
                  </div>
                  <div className="flex flex-none items-center gap-1">
                    {whatsappLink(p.phone, '.') && (
                      <button type="button" onClick={() => followUp(p)} className={cn('inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold', hot ? 'bg-[#25d366] text-white hover:bg-[#1fb857]' : 'border border-surface-200 text-surface-700 hover:bg-surface-50')}>
                        {p.sentAt ? <MessageCircle className="h-3.5 w-3.5" /> : <Send className="h-3.5 w-3.5" />} {hot ? 'Escríbele ahora' : p.sentAt ? 'Seguimiento' : 'Enviar'}
                      </button>
                    )}
                    <button type="button" onClick={() => copyLink(p)} className="rounded-lg p-2 text-surface-500 hover:bg-surface-100" aria-label="Copiar link" title="Copiar link">
                      {copied === p.id ? <span className="text-xs font-medium text-green-600">Copiado</span> : <Copy className="h-4 w-4" />}
                    </button>
                    <a href={previewUrl(p.slug, true)} target="_blank" rel="noreferrer" className="rounded-lg p-2 text-surface-500 hover:bg-surface-100" aria-label="Abrir web" title="Abrir (no cuenta como visita)">
                      <ExternalLink className="h-4 w-4" />
                    </a>
                    <button type="button" onClick={() => remove(p)} className="rounded-lg p-2 text-surface-400 hover:bg-red-50 hover:text-red-600" aria-label="Borrar" title="Borrar">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </AppLayout>
  );
}

function Stat({ label, value, sub, hot }: { label: string; value: number; sub?: string; hot?: boolean }) {
  return (
    <div className={cn('rounded-xl border bg-white px-4 py-3', hot ? 'border-amber-200 bg-amber-50' : 'border-surface-100')}>
      <p className="text-xs text-surface-500">{label}</p>
      <p className={cn('mt-0.5 text-2xl font-bold tabular-nums', hot ? 'text-amber-700' : 'text-surface-900')}>{value}</p>
      {sub && <p className="text-[11px] text-surface-400">{sub}</p>}
    </div>
  );
}
