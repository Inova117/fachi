// Tu oferta: lo que ve el dueño del negocio en la web de muestra (precio único,
// hosting ANUAL y tu propio link de cobro). Nosotros no procesamos ese dinero.
import { useEffect, useState } from 'react';
import { BadgeDollarSign, Check, ChevronDown, Loader2 } from 'lucide-react';
import { cn } from '../../lib/utils';
import { COUNTRIES, getActiveCountry, getActiveCurrency } from '../../lib/locale';
import { formatMoney, safePaymentUrl } from '../../lib/sitegen/render';
import { getMyOffer, saveMyOffer, type SellerOffer } from '../../services/sitePreviewsService';

const inputCls = 'w-full rounded-lg border border-surface-200 bg-white px-3 py-2 text-sm text-surface-800 outline-none focus:border-brand-400 focus:ring-2 focus:ring-brand-100';

export function OfferCard({ userId }: { userId: string }) {
  const suggested = COUNTRIES[getActiveCountry()].suggestedPrice;
  const currency = getActiveCurrency();
  const [offer, setOffer] = useState<SellerOffer | null | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ once: '', yearly: '', url: '', note: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    getMyOffer(userId)
      .then((o) => {
        setOffer(o);
        setForm({
          once: String(o?.priceOnce ?? suggested.once),
          yearly: String(o?.hostingYearly ?? suggested.hostingYearly),
          url: o?.paymentUrl ?? '',
          note: o?.paymentNote ?? '',
        });
        if (!o) setOpen(true);
      })
      .catch(() => setOffer(null));
  }, [userId, suggested.once, suggested.hostingYearly]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const once = Number(form.once);
    const yearly = form.yearly.trim() ? Number(form.yearly) : null;
    if (!Number.isFinite(once) || once <= 0) return setError('Pon un precio mayor a 0.');
    if (yearly !== null && (!Number.isFinite(yearly) || yearly < 0)) return setError('El hosting anual debe ser un número.');
    if (form.url.trim() && !safePaymentUrl(form.url.trim())) return setError('El link de pago debe empezar con https://');
    setSaving(true);
    try {
      const next: SellerOffer = { priceOnce: once, hostingYearly: yearly, currency, paymentUrl: form.url.trim() || null, paymentNote: form.note.trim() || null };
      await saveMyOffer(userId, next);
      setOffer(next);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
      setOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar.');
    } finally {
      setSaving(false);
    }
  }

  if (offer === undefined) return null;
  const summary = offer?.priceOnce
    ? `${formatMoney(offer.priceOnce, offer.currency)}${offer.hostingYearly ? ` + ${formatMoney(offer.hostingYearly, offer.currency)}/año` : ''}${offer.paymentUrl ? ' · con botón de pago' : ' · sin link de pago'}`
    : 'Sin configurar: tus webs de muestra no muestran precio';

  return (
    <div className={cn('rounded-xl border bg-white', offer ? 'border-surface-100' : 'border-amber-200')}>
      <button type="button" onClick={() => setOpen((v) => !v)} className="flex w-full items-center gap-3 px-4 py-3 text-left">
        <BadgeDollarSign className={cn('h-5 w-5 flex-none', offer ? 'text-brand-600' : 'text-amber-600')} />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-surface-900">Tu oferta en la web de muestra</p>
          <p className="truncate text-xs text-surface-500">{summary}</p>
        </div>
        {saved && <span className="flex items-center gap-1 text-xs font-medium text-green-600"><Check className="h-3.5 w-3.5" /> Guardado</span>}
        <ChevronDown className={cn('h-4 w-4 text-surface-400 transition', open && 'rotate-180')} />
      </button>
      {open && (
        <form onSubmit={save} className="grid gap-3 border-t border-surface-100 px-4 py-4 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-surface-600">Precio de la web (pago único, {currency})</span>
            <input className={inputCls} inputMode="decimal" value={form.once} onChange={(e) => setForm({ ...form, once: e.target.value })} />
            <span className="mt-1 block text-[11px] text-surface-400">Sugerido en {getActiveCountry()}: {formatMoney(suggested.once, currency)}</span>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-surface-600">Hosting, dominio y mantenimiento (al año)</span>
            <input className={inputCls} inputMode="decimal" value={form.yearly} onChange={(e) => setForm({ ...form, yearly: e.target.value })} />
            <span className="mt-1 block text-[11px] text-surface-400">Sugerido: {formatMoney(suggested.hostingYearly, currency)} al año. Es tu ingreso recurrente.</span>
          </label>
          <label className="block sm:col-span-2">
            <span className="mb-1 block text-xs font-medium text-surface-600">Tu link de pago (opcional)</span>
            <input className={inputCls} placeholder="https://mpago.la/… · https://paypal.me/…" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} />
            <span className="mt-1 block text-[11px] text-surface-400">MercadoPago, PayPal, Payphone, link de tu banco… El dinero va directo a ti; la app no lo toca.</span>
          </label>
          <label className="block sm:col-span-2">
            <span className="mb-1 block text-xs font-medium text-surface-600">Nota bajo el botón de pago (opcional)</span>
            <input className={inputCls} maxLength={200} placeholder="Ej.: también aceptamos transferencia" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
          </label>
          {error && <p className="text-xs text-red-600 sm:col-span-2">{error}</p>}
          <div className="sm:col-span-2">
            <button type="submit" disabled={saving} className="btn-primary">{saving && <Loader2 className="h-4 w-4 animate-spin" />} Guardar oferta</button>
          </div>
        </form>
      )}
    </div>
  );
}
