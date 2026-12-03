// ============================================================================
// Webs enviadas — cada web de muestra con sus visitas. El momento clave del
// producto: "Don Carlos vio tu web hace 10 min → escríbele ahora".
// Se refresca sola cada minuto mientras la pestaña está abierta.
// ============================================================================
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { formatDistanceToNow } from 'date-fns';
import { es } from 'date-fns/locale';
import { Copy, ExternalLink, Globe, Hand, Loader2, MessageCircle, Phone, Search, Send, Trash2 } from 'lucide-react';
import { AppLayout } from '../components/layout/AppLayout';
import { useAuth } from '../context/AuthContext';
import { cn } from '../lib/utils';
import { followUpMessage, whatsappLink } from '../lib/sitegen/outreach';
import {
  deletePreview, listPreviews, listRequests, markSent, previewUrl, setRequestStatus,
  type SitePreview, type SiteRequest,
} from '../services/sitePreviewsService';
import { OfferCard } from '../components/sites/OfferCard';
import { CycleFunnel, StageRail } from '../components/sites/Cycle';
import { cycleTotals, stageOf } from '../lib/cycle';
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

  const byPreview = useMemo(() => new Map((items ?? []).map((p) => [p.id, p])), [items]);
  const wonIds = useMemo(() => new Set(requests.filter((r) => r.status === 'won').map((r) => r.previewId)), [requests]);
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
    <AppLayout title="Webs enviadas" subtitle="Cada web de muestra y en qué paso va. Escríbele a quien la acaba de ver.">
      <div className="space-y-4">
        {openRequests.length > 0 && (
          <section className="overflow-hidden rounded-2xl border border-signal-300 bg-signal-50">
            <p className="flex items-center gap-2 border-b border-signal-200 px-4 py-3 font-semibold text-surface-900">
              <span className="grid h-7 w-7 place-items-center rounded-lg bg-signal-400"><Hand className="h-4 w-4" /></span>
              {openRequests.length === 1 ? 'Una persona quiere su web. Contáctala hoy.' : `${openRequests.length} personas quieren su web. Contáctalas hoy.`}
            </p>
            <ul className="divide-y divide-signal-200">
              {openRequests.map((r) => {
                const p = byPreview.get(r.previewId);
                return (
                  <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-surface-900">{r.name} quiere su web</p>
                      <p className="mt-0.5 text-sm text-surface-600">
                        {p?.businessName ?? 'Su negocio'}, {ago(r.createdAt)}. Tel. {r.phone}
                        {r.status === 'contacted' && <span className="ml-1.5 rounded-full bg-white px-2 py-0.5 text-xs font-medium text-surface-700">Ya lo contactaste</span>}
                      </p>
                      {r.message && <p className="mt-1.5 text-sm text-surface-800">“{r.message}”</p>}
                    </div>
                    <div className="flex w-full flex-wrap items-center gap-1.5 sm:w-auto sm:flex-none">
                      <a href={`tel:+${whatsappDigits(r.phone)}`} onClick={() => r.status === 'new' && void updateStatus(r, 'contacted')} className="btn-signal py-2">
                        <Phone className="h-4 w-4" /> Llamar
                      </a>
                      <button type="button" onClick={() => replyWhatsApp(r)} className="btn-secondary py-2">
                        <MessageCircle className="h-4 w-4" /> WhatsApp
                      </button>
                      <select
                        value={r.status}
                        onChange={(e) => void updateStatus(r, e.target.value as SiteRequest['status'])}
                        className="rounded-lg border-surface-200 bg-white py-2 pl-3 pr-8 text-sm text-surface-700"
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

        <CycleFunnel items={cycleTotals(items ?? [], requests)} />

        {user && <OfferCard userId={user.id} />}

        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

        {items === null ? (
          <div className="flex items-center gap-2 py-10 text-sm text-surface-500"><Loader2 className="h-4 w-4 animate-spin" /> Cargando…</div>
        ) : items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-surface-300 bg-white px-6 py-12 text-center">
            <Globe className="mx-auto h-8 w-8 text-surface-300" />
            <p className="mt-3 font-semibold text-surface-900">Todavía no creaste ninguna web</p>
            <p className="mt-1 text-sm text-surface-600">Busca negocios sin web y toca <span className="font-medium">Ver su web</span>: el link queda aquí para enviarlo.</p>
            <Link to="/monid" className="btn-primary mt-4 inline-flex"><Search className="h-4 w-4" /> Buscar negocios</Link>
          </div>
        ) : (
          <ul className="divide-y divide-surface-100 overflow-hidden rounded-2xl border border-surface-200 bg-white">
            {items.map((p) => {
              const hot = !!p.lastViewedAt && Date.now() - new Date(p.lastViewedAt).getTime() < HOT_MS;
              return (
                <li key={p.id} className="flex flex-wrap items-center gap-4 px-4 py-4 sm:px-5">
                  {p.data.image ? (
                    <img src={p.data.image} alt="" referrerPolicy="no-referrer" loading="lazy" className="h-14 w-14 flex-none rounded-xl object-cover" />
                  ) : (
                    <div className="grid h-14 w-14 flex-none place-items-center rounded-xl bg-surface-100 text-surface-400"><Globe className="h-5 w-5" /></div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-surface-900">{p.businessName}</p>
                    <div className="mt-1.5"><StageRail stage={stageOf(p, wonIds.has(p.id))} /></div>
                    <p className="mt-1.5 text-sm text-surface-500">
                      {hot ? (
                        <span className="font-semibold text-signal-700">La vio {ago(p.lastViewedAt!)}, {p.views} {p.views === 1 ? 'visita' : 'visitas'}</span>
                      ) : p.lastViewedAt ? (
                        <>Última visita {ago(p.lastViewedAt)}, {p.views} {p.views === 1 ? 'visita' : 'visitas'}</>
                      ) : p.sentAt ? (
                        <>Enviada {ago(p.sentAt)}. Aún no la abre.</>
                      ) : (
                        <>Creada {ago(p.createdAt)}. Falta enviarla.</>
                      )}
                    </p>
                  </div>
                  <div className="flex flex-none items-center gap-1">
                    {whatsappLink(p.phone, '.') && (
                      <button type="button" onClick={() => followUp(p)} className={cn(hot ? 'btn-primary' : 'btn-secondary', 'py-2')}>
                        {p.sentAt ? <MessageCircle className="h-4 w-4" /> : <Send className="h-4 w-4" />} {hot ? 'Escríbele ahora' : p.sentAt ? 'Seguimiento' : 'Enviar'}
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
