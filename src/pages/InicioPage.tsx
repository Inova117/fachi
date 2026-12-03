// ============================================================================
// Inicio — qué hacer AHORA y cómo va el ciclo (web → la vio → la pidió → ganada).
// Reemplaza al panel de métricas de outreach para el cliente; ese panel sigue
// en /crm para el equipo.
// ============================================================================
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { formatDistanceToNow } from 'date-fns';
import { es } from 'date-fns/locale';
import { ArrowRight, Eye, Hand, Loader2, MessageCircle, Phone, Search, Send } from 'lucide-react';
import { AppLayout } from '../components/layout/AppLayout';
import { CycleFunnel } from '../components/sites/Cycle';
import { cycleTotals } from '../lib/cycle';
import { useAuth } from '../context/AuthContext';
import { whatsappDigits } from '../lib/locale';
import { cn } from '../lib/utils';
import {
  getMyOffer, listPreviews, listRequests, type SellerOffer, type SitePreview, type SiteRequest,
} from '../services/sitePreviewsService';

const DAY = 24 * 60 * 60 * 1000;
const ago = (iso: string) => formatDistanceToNow(new Date(iso), { addSuffix: true, locale: es });

export function InicioPage() {
  const { user } = useAuth();
  const [previews, setPreviews] = useState<SitePreview[] | null>(null);
  const [requests, setRequests] = useState<SiteRequest[]>([]);
  const [offer, setOffer] = useState<SellerOffer | null | undefined>(undefined);

  useEffect(() => {
    let alive = true;
    const load = () => Promise.all([listPreviews(), listRequests()])
      .then(([p, r]) => { if (alive) { setPreviews(p); setRequests(r); } })
      .catch(() => { if (alive) setPreviews([]); });
    void load();
    if (user) getMyOffer(user.id).then((o) => alive && setOffer(o)).catch(() => alive && setOffer(null));
    const t = setInterval(() => document.visibilityState === 'visible' && void load(), 60_000);
    return () => { alive = false; clearInterval(t); };
  }, [user]);

  const byId = useMemo(() => new Map((previews ?? []).map((p) => [p.id, p])), [previews]);
  const now = Date.now();
  const newRequests = requests.filter((r) => r.status === 'new');
  const hotViews = (previews ?? []).filter((p) => p.lastViewedAt && now - new Date(p.lastViewedAt).getTime() < DAY && p.requests === 0);
  const unsent = (previews ?? []).filter((p) => !p.sentAt);

  const funnel = useMemo(() => cycleTotals(previews ?? [], requests), [previews, requests]);

  const firstName = user?.name?.split(/\s+/)[0] ?? '';

  return (
    <AppLayout title={firstName ? `Hola, ${firstName}` : 'Inicio'} subtitle="Esto es lo que toca hacer hoy para cerrar ventas.">
      {previews === null ? (
        <p className="flex items-center gap-2 py-10 text-sm text-surface-500"><Loader2 className="h-4 w-4 animate-spin" /> Cargando…</p>
      ) : (
        <div className="space-y-8">
          <section aria-labelledby="ahora">
            <h2 id="ahora" className="display text-xl">Ahora</h2>
            <div className="mt-3 space-y-2">
              {newRequests.map((r) => {
                const p = byId.get(r.previewId);
                return (
                  <ActionRow
                    key={r.id}
                    tone="signal"
                    icon={<Hand className="h-5 w-5" />}
                    title={`${r.name} quiere su web`}
                    detail={`${p?.businessName ?? 'Su negocio'}, ${ago(r.createdAt)}. Llámalo hoy: está esperando.`}
                    actions={(
                      <>
                        <a href={`tel:+${whatsappDigits(r.phone)}`} className="btn-signal py-2"><Phone className="h-4 w-4" /> Llamar</a>
                        <a href={`https://wa.me/${whatsappDigits(r.phone)}`} target="_blank" rel="noreferrer" className="btn-secondary py-2"><MessageCircle className="h-4 w-4" /> WhatsApp</a>
                      </>
                    )}
                  />
                );
              })}
              {hotViews.slice(0, 5).map((p) => (
                <ActionRow
                  key={p.id}
                  tone="brand"
                  icon={<Eye className="h-5 w-5" />}
                  title={`${p.businessName} vio su web`}
                  detail={`${ago(p.lastViewedAt!)}, ${p.views} ${p.views === 1 ? 'visita' : 'visitas'}. Es el mejor momento para escribirle.`}
                  actions={<Link to="/webs" className="btn-secondary py-2">Escribirle <ArrowRight className="h-4 w-4" /></Link>}
                />
              ))}
              {unsent.length > 0 && (
                <ActionRow
                  tone="neutral"
                  icon={<Send className="h-5 w-5" />}
                  title={`${unsent.length} ${unsent.length === 1 ? 'web lista' : 'webs listas'} sin enviar`}
                  detail="Ya están hechas. Mándale el link a cada negocio."
                  actions={<Link to="/webs" className="btn-secondary py-2">Ver webs</Link>}
                />
              )}
              {offer === null && (
                <ActionRow
                  tone="neutral"
                  icon={<Hand className="h-5 w-5" />}
                  title="Pon tu precio"
                  detail="Así cada web de muestra muestra cuánto cuesta y un botón para pagarte."
                  actions={<Link to="/webs" className="btn-secondary py-2">Configurar</Link>}
                />
              )}
              {newRequests.length === 0 && hotViews.length === 0 && unsent.length === 0 && (
                <div className="rounded-2xl border border-dashed border-surface-300 bg-white px-6 py-8">
                  <p className="font-semibold text-surface-900">Nada pendiente. Es buen momento para buscar negocios nuevos.</p>
                  <p className="mt-1 text-sm text-surface-600">Elige un rubro y una ciudad; en segundos tienes sus webs listas para enviar.</p>
                  <Link to="/monid" className="btn-primary mt-4"><Search className="h-4 w-4" /> Buscar negocios</Link>
                </div>
              )}
            </div>
          </section>

          <section aria-labelledby="ciclo">
            <h2 id="ciclo" className="display text-xl">Cómo va tu ciclo</h2>
            <p className="mt-0.5 text-sm text-surface-500">Cada web avanza de izquierda a derecha. Lo que se queda atrás es donde se pierden ventas.</p>
            <div className="mt-4"><CycleFunnel items={funnel} /></div>
          </section>
        </div>
      )}
    </AppLayout>
  );
}

function ActionRow({ tone, icon, title, detail, actions }: {
  tone: 'signal' | 'brand' | 'neutral';
  icon: React.ReactNode;
  title: string;
  detail: string;
  actions: React.ReactNode;
}) {
  return (
    <div className={cn(
      'flex flex-col gap-3 rounded-2xl border px-4 py-4 sm:flex-row sm:items-center',
      tone === 'signal' ? 'border-signal-300 bg-signal-50' : 'border-surface-200 bg-white',
    )}>
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <span className={cn(
          'grid h-10 w-10 flex-none place-items-center rounded-xl',
          tone === 'signal' ? 'bg-signal-400 text-surface-900' : tone === 'brand' ? 'bg-brand-50 text-brand-700' : 'bg-surface-100 text-surface-600',
        )}>{icon}</span>
        <div className="min-w-0">
          <p className="font-semibold text-surface-900">{title}</p>
          <p className="mt-0.5 text-sm text-surface-600">{detail}</p>
        </div>
      </div>
      <div className="flex flex-none flex-wrap gap-2">{actions}</div>
    </div>
  );
}
