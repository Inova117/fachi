// ============================================================================
// sitegen — genera la web de un negocio local a partir de sus datos de Google
// Maps. PURO (sin DOM ni APIs): el front lo usa para la vista previa y el
// servidor lo podrá usar para publicar. Sin JavaScript en la web generada.
// Todo dato externo pasa por esc()/safeUrl(): vienen de Google y no se confía.
// ============================================================================
import { GENERIC_NICHE, NICHES, pickNiche, type Niche } from './niches';

export interface SiteHours { open: string; close: string }

export interface SiteData {
  name: string;
  category?: string | null;
  categories?: string[];
  city?: string | null;
  address?: string | null;
  phone?: string | null;
  rating?: number | null;
  reviewCount?: number | null;
  image?: string | null;
  lat?: number | null;
  lng?: number | null;
  /** Lunes=0 … domingo=6; null = cerrado; [] = sin datos. */
  hours?: Array<SiteHours[] | null> | null;
  mapsUrl?: string | null;
  profileUrl?: string | null;
  /** Presencia web actual (no se pinta; elige el mensaje de WhatsApp). */
  webStatus?: 'own' | 'profile' | 'none' | null;
  /** Textos escritos por la IA para ESTE negocio; si faltan, se usa la plantilla del nicho. */
  copy?: SiteCopy | null;
  /** Reseñas reales de Google (4-5★) para la sección de testimonios. */
  reviews?: SiteReview[] | null;
}

export interface SiteReview { author: string; rating: number; text: string; date?: string | null }
export interface SiteCopy {
  heroTitle?: string; heroText?: string; highlights?: string[];
  services?: Array<{ title: string; text: string }>;
  aboutTitle?: string; aboutText?: string; finalTitle?: string;
}

export interface RenderOptions {
  /** Fuerza un nicho (por key); si no, se deduce de la categoría. */
  nicheKey?: string;
  /** Página de vista previa (link enviado al dueño): franja superior + noindex. */
  preview?: boolean;
  /** Oferta del vendedor (solo en vista previa): precio, hosting anual y su link de cobro. */
  offer?: SiteOffer | null;
  /** URL a la que el formulario "Quiero esta web" hace POST (solo en vista previa). */
  formAction?: string | null;
  /** Resultado del último envío del formulario (PRG: ?pedido=ok|invalido|limite). */
  requestState?: 'ok' | 'invalid' | 'limited' | null;
}

export interface SiteOffer {
  priceOnce?: number | null;
  hostingYearly?: number | null;
  currency?: string | null;
  paymentUrl?: string | null;
  paymentNote?: string | null;
  sellerName?: string | null;
}

/** "USD 250" con el formato del país; null si no hay monto. */
export function formatMoney(amount: number | null | undefined, currency: string | null | undefined): string | null {
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) return null;
  const cur = /^[A-Z]{3}$/.test(String(currency ?? '')) ? String(currency) : 'USD';
  try {
    return new Intl.NumberFormat('es-419', { style: 'currency', currency: cur, maximumFractionDigits: 0 }).format(amount);
  } catch {
    return `${cur} ${Math.round(amount)}`;
  }
}

/** Link de pago: solo https (MercadoPago, PayPal, banco…); nada de javascript: ni http. */
export function safePaymentUrl(v: unknown): string | null {
  const u = safeUrl(v);
  return u && u.startsWith('https://') ? u : null;
}

function offerSection(name: string, offer: SiteOffer | null | undefined, formAction: string | null | undefined, state: RenderOptions['requestState']): string {
  if (!formAction) return '';
  const once = formatMoney(offer?.priceOnce, offer?.currency);
  const yearly = formatMoney(offer?.hostingYearly, offer?.currency);
  const pay = safePaymentUrl(offer?.paymentUrl);
  const seller = (offer?.sellerName ?? '').trim();
  const priceBlock = once
    ? `<div class="price"><div class="price-main">${esc(once)}</div><p>pago único por tu página web${yearly ? `<br>+ ${esc(yearly)} al año de hosting, dominio y mantenimiento` : ''}</p>${
        pay ? `<a class="btn btn-primary" href="${esc(pay)}" target="_blank" rel="noopener nofollow">Pagar y activar mi web</a>${offer?.paymentNote ? `<p class="small">${esc(offer.paymentNote)}</p>` : ''}` : ''
      }</div>`
    : '';
  const body = state === 'ok'
    ? `<div class="req-ok"><h3>¡Listo! Recibimos tu solicitud</h3><p>${seller ? esc(seller) : 'Quien preparó esta web'} te va a contactar muy pronto para dejarla funcionando.</p></div>`
    : state === 'limited'
      ? `<div class="req-ok"><h3>Ya tenemos tu solicitud</h3><p>Te contactaremos pronto. No hace falta enviarla otra vez.</p></div>`
      : `<form class="req" method="post" action="${esc(formAction)}">
      ${state === 'invalid' ? '<p class="req-err">Revisa tu nombre y tu teléfono, por favor.</p>' : ''}
      <label>Tu nombre<input name="nombre" required minlength="2" maxlength="80" autocomplete="name"></label>
      <label>Tu teléfono o WhatsApp<input name="telefono" required inputmode="tel" pattern="[+0-9 ()-]{7,24}" maxlength="24" autocomplete="tel"></label>
      <label>¿Algo que quieras cambiar? <span>(opcional)</span><textarea name="mensaje" maxlength="500" rows="3"></textarea></label>
      <div class="hp" aria-hidden="true"><label>Empresa<input name="empresa" tabindex="-1" autocomplete="off"></label></div>
      <button class="btn btn-primary" type="submit">Quiero esta web</button>
      <p class="small">${seller ? `${esc(seller)} te contactará` : 'Te contactaremos'} para dejarla lista. Sin compromiso.</p>
    </form>`;
  return `<section id="quiero" class="offer"><div class="wrap offer-grid">
  <div><p class="kicker">Tu nueva web</p><h2>¿Te gusta? Puede ser la web de ${esc(name)} esta misma semana</h2>${priceBlock}</div>
  ${body}
</div></section>`;
}

const DAY_NAMES = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

export function esc(v: unknown): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** Solo URLs http(s); cualquier otra cosa (javascript:, data:) se descarta. */
export function safeUrl(v: unknown): string | null {
  try {
    const u = new URL(String(v ?? ''));
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null;
  } catch {
    return null;
  }
}

/** Teléfono → solo dígitos para wa.me / tel:. Sin código de país no se adivina. */
export function phoneDigits(phone: string | null | undefined): string | null {
  const d = String(phone ?? '').replace(/[^\d]/g, '');
  return d.length >= 8 ? d : null;
}

function fill(tpl: string, d: { name: string; city: string; category: string }): string {
  return tpl.replace(/\{name\}/g, d.name).replace(/\{city\}/g, d.city).replace(/\{category\}/g, d.category);
}

const icon = {
  check: '<path d="M20 6 9 17l-5-5"/>',
  star: '<path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/>',
  phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/>',
  pin: '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  chat: '<path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/>',
};
const svg = (k: keyof typeof icon, size = 20, extra = '') =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${extra}>${icon[k]}</svg>`;

function hoursRows(hours: SiteData['hours']): string | null {
  if (!hours || hours.length !== 7) return null;
  if (hours.every((d) => d !== null && d.length === 0)) return null;
  return hours
    .map((slots, i) => {
      const val = slots === null
        ? '<span class="closed">Cerrado</span>'
        : slots.length
          ? esc(slots.map((s) => `${s.open} – ${s.close}`).join(' · '))
          : '<span class="muted">Consultar</span>';
      return `<li><span>${DAY_NAMES[i]}</span><span>${val}</span></li>`;
    })
    .join('');
}

function initials(name: string): string {
  const words = name.replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter((w) => w.length > 2 || /^\p{Lu}/u.test(w));
  return (words.slice(0, 2).map((w) => w[0]).join('') || name.slice(0, 1)).toUpperCase();
}

const FILLER = /^(de|del|la|el|los|las|en|y|e|a|zona|norte|sur|centro|oriente|occidente|sector|consultorio|cl[ií]nica|centro|servicio|servicios|especialista|profesional|mejor|24|horas|las 24|\d+)$/i;

/** ¿El tramo es solo categoría + ciudad ("Dentista Guadalajara")? */
function isGeneric(segment: string, city: string): boolean {
  const cityWords = new Set(city.toLowerCase().split(/\s+/));
  const words = segment.split(/\s+/).map((w) => w.replace(/[^\p{L}\p{N}&]/gu, '')).filter(Boolean);
  const rest = words.filter((w) =>
    !FILLER.test(w) && !cityWords.has(w.toLowerCase()) && !NICHES.some((n) => n.match.test(w)));
  return rest.length === 0;
}

/**
 * Nombre "de vitrina". Google suele traer relleno SEO: "Dental X Dentista en
 * Guadalajara zona…" o "Dentista Guadalajara - Dr. Víctor Martínez". Se parte
 * por separadores y se elige el primer tramo que no sea solo categoría + ciudad.
 */
export function displayName(raw: string, city = ''): string {
  const segments = raw
    .split(/\s[|–—·-]\s|\s(?:en|in)\s(?=\p{Lu})/u)
    .map((x) => x.trim())
    .filter((x) => x.length >= 3);
  if (!segments.length) return raw.trim();
  return segments.find((x) => !isGeneric(x, city)) ?? segments[0];
}

export function renderSite(data: SiteData, opts: RenderOptions = {}): { html: string; niche: Niche } {
  const niche: Niche = opts.nicheKey
    ? (pickNicheByKey(opts.nicheKey) ?? pickNiche([data.category, ...(data.categories ?? [])]))
    : pickNiche([data.category, ...(data.categories ?? [])]);
  const name = displayName(data.name, data.city ?? '');
  const city = (data.city ?? '').trim() || 'tu ciudad';
  const category = (data.category ?? niche.label).trim();
  const vars = { name: esc(name), city: esc(city), category: esc(category) };
  const t = (s: string) => fill(esc(s), vars);
  // Textos: los de la IA (escapados, nunca como plantilla) o los del nicho.
  const c = data.copy ?? null;
  const pick = (ai: string | undefined, tpl: string) => (ai && ai.trim() ? esc(ai.trim()) : t(tpl));
  const txt = {
    heroTitle: pick(c?.heroTitle, niche.heroTitle),
    heroText: pick(c?.heroText, niche.heroText),
    aboutTitle: pick(c?.aboutTitle, niche.aboutTitle),
    aboutText: pick(c?.aboutText, niche.aboutText),
    finalTitle: pick(c?.finalTitle, niche.finalTitle),
    highlights: c?.highlights && c.highlights.filter(Boolean).length >= 3
      ? c.highlights.slice(0, 3).map((h) => esc(h))
      : niche.highlights.map((h) => t(h)),
    services: c?.services && c.services.length >= 3
      ? c.services.slice(0, 6).map((x) => ({ title: esc(x.title), text: esc(x.text) }))
      : niche.services.map((x) => ({ title: t(x.title), text: t(x.text) })),
  };
  const reviewsList = (data.reviews ?? [])
    .filter((r) => r && typeof r.text === 'string' && r.text.trim() && r.rating >= 4)
    .slice(0, 3);

  const digits = phoneDigits(data.phone);
  const wa = digits ? `https://wa.me/${digits}?text=${encodeURIComponent(niche.waMessage)}` : null;
  const tel = digits ? `tel:+${digits}` : null;
  const image = safeUrl(data.image);
  const mapsUrl = safeUrl(data.mapsUrl)
    ?? (data.lat != null && data.lng != null ? `https://www.google.com/maps/search/?api=1&query=${data.lat},${data.lng}` : null);
  const mapEmbed = data.lat != null && data.lng != null
    ? `https://maps.google.com/maps?q=${Number(data.lat)},${Number(data.lng)}&z=16&output=embed`
    : data.address ? `https://maps.google.com/maps?q=${encodeURIComponent(`${name}, ${data.address}`)}&z=16&output=embed` : null;
  const rating = typeof data.rating === 'number' && data.rating > 0 ? data.rating : null;
  const reviews = typeof data.reviewCount === 'number' && data.reviewCount > 0 ? data.reviewCount : null;
  const hours = hoursRows(data.hours);
  const p = niche.palette;

  const ctaPrimary = wa
    ? `<a class="btn btn-primary" href="${esc(wa)}" target="_blank" rel="noopener">${svg('chat', 18)} ${esc(niche.ctaLabel)}</a>`
    : mapsUrl ? `<a class="btn btn-primary" href="${esc(mapsUrl)}" target="_blank" rel="noopener">${svg('pin', 18)} Visítanos</a>` : '';
  const ctaCall = tel ? `<a class="btn btn-ghost" href="${esc(tel)}">${svg('phone', 18)} Llamar</a>` : '';
  const ratingBadge = rating
    ? `<div class="rating">${svg('star', 16, ' class="star"')} <strong>${rating.toFixed(1)}</strong>${reviews ? ` <span>· ${reviews.toLocaleString('es')} reseñas en Google</span>` : ' <span>en Google</span>'}</div>`
    : '';

  const heroVisual = image
    ? `<div class="hero-img"><img src="${esc(image)}" alt="${esc(name)}" referrerpolicy="no-referrer" loading="eager"></div>`
    : `<div class="hero-img hero-mono"><span>${esc(initials(name))}</span></div>`;

  const services = txt.services
    .map((x) => `<article class="card"><div class="card-ico">${svg('check', 18)}</div><h3>${x.title}</h3><p>${x.text}</p></article>`)
    .join('');
  const testimonials = reviewsList.length
    ? `<section id="opiniones" class="reviews"><div class="wrap">
  <div class="sec-head"><p class="kicker">Opiniones</p><h2>Lo que dicen nuestros clientes</h2></div>
  <div class="rv-grid">${reviewsList.map((r) => `<figure class="rv"><div class="rv-stars">${svg('star', 16, ' class="star"').repeat(Math.max(1, Math.min(5, Math.round(r.rating))))}</div><blockquote>“${esc(r.text)}”</blockquote><figcaption>${esc(r.author)} · Google</figcaption></figure>`).join('')}</div>
</div></section>`
    : '';

  const proof = rating && reviews && rating >= 4 && reviews >= 10
    ? `<div class="proof"><div class="proof-num">${rating.toFixed(1)}</div><div class="proof-stars">${svg('star', 18, ' class="star"').repeat(5)}</div><p>${reviews.toLocaleString('es')} personas nos calificaron en Google</p></div>`
    : `<div class="proof"><div class="proof-num">${esc(initials(name))}</div><p>${txt.highlights[0]}</p></div>`;

  const contactBlock = `
    <div class="visit">
      ${hours ? `<div class="box"><h3>${svg('clock', 18)} Horario</h3><ul class="hours">${hours}</ul></div>` : ''}
      <div class="box">
        <h3>${svg('pin', 18)} Ubicación</h3>
        ${data.address ? `<p class="addr">${esc(data.address)}</p>` : ''}
        ${mapEmbed ? `<div class="map"><iframe title="Mapa" src="${esc(mapEmbed)}" loading="lazy" referrerpolicy="no-referrer-when-downgrade"></iframe></div>` : ''}
        ${mapsUrl ? `<a class="link" href="${esc(mapsUrl)}" target="_blank" rel="noopener">Cómo llegar →</a>` : ''}
        ${digits ? `<p class="addr" style="margin-top:12px">${svg('phone', 16)} +${esc(digits)}</p>` : ''}
      </div>
    </div>`;

  const html = `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(name)} · ${esc(category)} en ${esc(city)}</title>
<meta name="description" content="${txt.heroText}">
${opts.preview ? '<meta name="robots" content="noindex, nofollow">' : ''}
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(name)} · ${esc(category)} en ${esc(city)}">
<meta property="og:description" content="${txt.heroTitle}. ${txt.heroText}">
${image ? `<meta property="og:image" content="${esc(image)}">` : ''}
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet">
<style>
:root{--p:${p.primary};--pd:${p.primaryDark};--soft:${p.soft};--acc:${p.accent};--ink:#0f172a;--mut:#475569;--line:#e2e8f0}
*{box-sizing:border-box;margin:0;padding:0}
html{scroll-behavior:smooth}
body{font-family:'Plus Jakarta Sans',system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:var(--ink);background:#fff;line-height:1.6;-webkit-font-smoothing:antialiased}
a{color:inherit;text-decoration:none}
.wrap{max-width:1120px;margin:0 auto;padding:0 20px}
header{position:sticky;top:0;z-index:20;background:rgba(255,255,255,.92);backdrop-filter:blur(10px);border-bottom:1px solid var(--line)}
.nav{display:flex;align-items:center;justify-content:space-between;height:68px;gap:16px}
.brand{display:flex;align-items:center;gap:10px;font-weight:800;font-size:17px;letter-spacing:-.01em;min-width:0}
.brand-mark{flex:none;width:36px;height:36px;border-radius:10px;background:var(--p);color:#fff;display:grid;place-items:center;font-size:14px}
.brand span:last-child{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.nav-links{display:flex;gap:28px;font-size:15px;font-weight:500;color:var(--mut)}
.nav-links a:hover{color:var(--p)}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:14px 22px;border-radius:12px;font-weight:700;font-size:15px;transition:transform .15s,background .15s,box-shadow .15s;white-space:nowrap}
.btn:hover{transform:translateY(-1px)}
.btn-primary{background:var(--p);color:#fff;box-shadow:0 8px 24px -8px var(--p)}
.btn-primary:hover{background:var(--pd)}
.btn-ghost{background:#fff;color:var(--ink);border:1.5px solid var(--line)}
.btn-sm{padding:10px 16px;font-size:14px}
.hero{background:linear-gradient(180deg,var(--soft),#fff);padding:72px 0 80px}
.hero-grid{display:grid;grid-template-columns:1.1fr .9fr;gap:56px;align-items:center}
.eyebrow{display:inline-block;font-size:13px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--p);background:#fff;border:1px solid var(--line);padding:6px 12px;border-radius:999px;margin-bottom:20px}
h1{font-size:clamp(34px,5vw,56px);line-height:1.08;letter-spacing:-.03em;font-weight:800;margin-bottom:20px}
.lead{font-size:18px;color:var(--mut);max-width:540px;margin-bottom:32px}
.ctas{display:flex;flex-wrap:wrap;gap:12px;margin-bottom:28px}
.rating{display:inline-flex;align-items:center;gap:6px;font-size:15px}
.rating span{color:var(--mut)}
.star{color:#f59e0b;fill:#f59e0b}
.hero-img{aspect-ratio:4/3.4;border-radius:28px;overflow:hidden;box-shadow:0 30px 60px -20px rgba(15,23,42,.35);background:var(--p)}
.hero-img img{width:100%;height:100%;object-fit:cover;display:block}
.hero-mono{display:grid;place-items:center;background:linear-gradient(135deg,var(--p),var(--pd))}
.hero-mono span{font-size:120px;font-weight:800;color:rgba(255,255,255,.9);letter-spacing:-.04em}
.strip{border-bottom:1px solid var(--line)}
.strip ul{list-style:none;display:grid;grid-template-columns:repeat(3,1fr);gap:16px;padding:28px 0}
.strip li{display:flex;align-items:center;gap:12px;font-weight:600}
.strip li i{flex:none;width:36px;height:36px;border-radius:50%;background:var(--soft);color:var(--p);display:grid;place-items:center}
section{padding:88px 0}
.sec-head{max-width:640px;margin-bottom:48px}
.kicker{color:var(--p);font-weight:700;font-size:14px;letter-spacing:.06em;text-transform:uppercase;margin-bottom:10px}
h2{font-size:clamp(28px,3.6vw,40px);line-height:1.15;letter-spacing:-.02em;font-weight:800}
.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:20px}
.card{border:1px solid var(--line);border-radius:20px;padding:28px;background:#fff;transition:box-shadow .2s,transform .2s}
.card:hover{box-shadow:0 20px 40px -24px rgba(15,23,42,.3);transform:translateY(-2px)}
.card-ico{width:40px;height:40px;border-radius:12px;background:var(--soft);color:var(--p);display:grid;place-items:center;margin-bottom:18px}
.card h3{font-size:18px;margin-bottom:8px;letter-spacing:-.01em}
.card p{color:var(--mut);font-size:15px}
.about{background:var(--soft)}
.about-grid{display:grid;grid-template-columns:1.2fr .8fr;gap:56px;align-items:center}
.about p.txt{font-size:18px;color:var(--mut);margin-top:18px}
.proof{background:#fff;border-radius:24px;padding:40px;text-align:center;box-shadow:0 20px 50px -30px rgba(15,23,42,.35)}
.proof-num{font-size:64px;font-weight:800;color:var(--p);line-height:1;letter-spacing:-.03em}
.proof-stars{display:flex;justify-content:center;gap:2px;margin:12px 0}
.proof p{color:var(--mut)}
.reviews{padding-top:0}
.rv-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:20px}
.rv{border:1px solid var(--line);border-radius:20px;padding:24px;background:#fff;display:flex;flex-direction:column;gap:12px}
.rv-stars{display:flex;gap:2px}
.rv blockquote{font-size:16px;color:var(--ink);line-height:1.55;flex:1}
.rv figcaption{font-size:14px;color:var(--mut);font-weight:600}
.visit{display:grid;grid-template-columns:1fr 1.3fr;gap:24px}
.visit .box:only-child{grid-column:1/-1}
.box{border:1px solid var(--line);border-radius:20px;padding:28px}
.box h3{display:flex;align-items:center;gap:8px;font-size:18px;margin-bottom:16px;color:var(--ink)}
.box h3 svg{color:var(--p)}
.hours{list-style:none}
.hours li{display:flex;justify-content:space-between;gap:12px;padding:10px 0;border-bottom:1px dashed var(--line);font-size:15px}
.hours li:last-child{border-bottom:0}
.closed{color:#b91c1c;font-weight:600}.muted{color:var(--mut)}
.addr{color:var(--mut);display:flex;align-items:center;gap:8px}
.map{margin:16px 0;border-radius:14px;overflow:hidden;aspect-ratio:16/9;background:var(--soft)}
.map iframe{width:100%;height:100%;border:0}
.link{color:var(--p);font-weight:700}
.final{background:linear-gradient(135deg,var(--p),var(--pd));color:#fff;text-align:center;border-radius:28px;padding:64px 24px;margin:0 20px}
.final h2{color:#fff;margin-bottom:12px}
.final p{opacity:.9;margin-bottom:28px;font-size:18px}
.final .btn-primary{background:#fff;color:var(--pd);box-shadow:none}
.final .btn-ghost{background:transparent;color:#fff;border-color:rgba(255,255,255,.5)}
.final .ctas{justify-content:center;margin:0}
footer{padding:48px 0;color:var(--mut);font-size:14px}
.foot{display:flex;flex-wrap:wrap;justify-content:space-between;gap:16px}
.pv-bar{background:var(--ink);color:#fff;text-align:center;font-size:13px;padding:8px 16px}
.pv-bar a{color:#fff;font-weight:700;text-decoration:underline;margin-left:8px;white-space:nowrap}
.offer{background:var(--soft)}
.offer-grid{display:grid;grid-template-columns:1fr 1fr;gap:48px;align-items:start}
.price{margin-top:24px;background:#fff;border-radius:20px;padding:28px;box-shadow:0 20px 50px -30px rgba(15,23,42,.35)}
.price-main{font-size:44px;font-weight:800;color:var(--p);letter-spacing:-.02em;line-height:1}
.price p{color:var(--mut);margin:10px 0 18px}
.small{font-size:13px;color:var(--mut);margin-top:10px}
.req{background:#fff;border-radius:20px;padding:28px;display:grid;gap:14px;box-shadow:0 20px 50px -30px rgba(15,23,42,.35)}
.req label{display:grid;gap:6px;font-size:14px;font-weight:600}
.req label span{font-weight:400;color:var(--mut)}
.req input,.req textarea{font:inherit;font-weight:400;border:1.5px solid var(--line);border-radius:12px;padding:12px 14px;width:100%}
.req input:focus,.req textarea:focus{outline:none;border-color:var(--p)}
.req .btn{width:100%;border:0;cursor:pointer}
.req-err{color:#b91c1c;font-weight:600;font-size:14px}
.req-ok{background:#fff;border-radius:20px;padding:32px;text-align:center}
.req-ok h3{font-size:22px;margin-bottom:8px;color:var(--p)}
.hp{position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden}
.wa-float{position:fixed;right:20px;bottom:20px;z-index:30;width:58px;height:58px;border-radius:50%;background:#25d366;color:#fff;display:grid;place-items:center;box-shadow:0 12px 30px -8px rgba(37,211,102,.7)}
@media (max-width:900px){
  .hero{padding:40px 0 56px}.hero-grid,.about-grid,.visit{grid-template-columns:1fr;gap:32px}
  .hero-img{order:-1;aspect-ratio:16/10;border-radius:20px}.grid{grid-template-columns:1fr 1fr}
  .nav-links{display:none}.rv-grid{grid-template-columns:1fr}.offer-grid{grid-template-columns:1fr;gap:24px}.strip ul{grid-template-columns:1fr}section{padding:64px 0}
}
@media (max-width:560px){.grid{grid-template-columns:1fr;gap:12px}.card{display:grid;grid-template-columns:40px 1fr;column-gap:14px;padding:18px}.card-ico{grid-row:span 2;margin:0}.card h3{font-size:16px;margin:0 0 2px}.card p{font-size:14px}.lead{font-size:16px}.ctas .btn{flex:1}.nav .btn-sm{display:none}.final{margin:0 12px;padding:48px 20px}}
</style>
</head>
<body>
${opts.preview ? `<div class="pv-bar">Vista previa de la nueva página web de <strong>${esc(name)}</strong>${opts.formAction ? '<a href="#quiero">Quiero esta web →</a>' : ''}</div>` : ''}
<header><div class="wrap nav">
  <a class="brand" href="#inicio"><span class="brand-mark">${esc(initials(name))}</span><span>${esc(name)}</span></a>
  <nav class="nav-links"><a href="#servicios">Servicios</a><a href="#nosotros">Nosotros</a><a href="#visitanos">Visítanos</a></nav>
  ${wa ? `<a class="btn btn-primary btn-sm" href="${esc(wa)}" target="_blank" rel="noopener">${esc(niche.ctaLabel)}</a>` : ''}
</div></header>

<main id="inicio">
<div class="hero"><div class="wrap hero-grid">
  <div>
    <span class="eyebrow">${t(niche.eyebrow)}</span>
    <h1>${txt.heroTitle}</h1>
    <p class="lead">${txt.heroText}</p>
    <div class="ctas">${ctaPrimary}${ctaCall}</div>
    ${ratingBadge}
  </div>
  ${heroVisual}
</div></div>

<div class="strip"><div class="wrap"><ul>
  ${txt.highlights.map((h) => `<li><i>${svg('check', 18)}</i>${h}</li>`).join('')}
</ul></div></div>

<section id="servicios"><div class="wrap">
  <div class="sec-head"><p class="kicker">Servicios</p><h2>Todo lo que necesitas, en un solo lugar</h2></div>
  <div class="grid">${services}</div>
</div></section>

<section id="nosotros" class="about"><div class="wrap about-grid">
  <div><p class="kicker">Nosotros</p><h2>${txt.aboutTitle}</h2><p class="txt">${txt.aboutText}</p></div>
  ${proof}
</div></section>

${testimonials}

<section id="visitanos"><div class="wrap">
  <div class="sec-head"><p class="kicker">Visítanos</p><h2>Te esperamos en ${esc(city)}</h2></div>
  ${contactBlock}
</div></section>

<div class="final">
  <h2>${txt.finalTitle}</h2>
  <p>${wa ? 'Escríbenos por WhatsApp y te respondemos en minutos.' : 'Visítanos o llámanos, será un gusto atenderte.'}</p>
  <div class="ctas">${ctaPrimary}${ctaCall}</div>
</div>
</main>

${opts.preview ? offerSection(name, opts.offer, opts.formAction, opts.requestState) : ''}

<footer><div class="wrap foot">
  <span><strong>${esc(name)}</strong>${data.address ? ` · ${esc(data.address)}` : ''}</span>
  <span>© ${new Date().getFullYear()} ${esc(name)}</span>
</div></footer>
${wa ? `<a class="wa-float" href="${esc(wa)}" target="_blank" rel="noopener" aria-label="WhatsApp">${svg('chat', 28)}</a>` : ''}
</body>
</html>`;
  return { html, niche };
}

function pickNicheByKey(key: string): Niche | null {
  return NICHES.find((n) => n.key === key) ?? (key === GENERIC_NICHE.key ? GENERIC_NICHE : null);
}
