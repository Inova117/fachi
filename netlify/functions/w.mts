// ============================================================================
// /w/<slug> — web de vista previa que el vendedor le envía al negocio.
//
// Seguridad: la base guarda DATOS (site_previews.data), no HTML. La web se arma
// aquí con el render del producto (todo escapado) y se sirve con una CSP que no
// permite ningún script: nadie puede publicar HTML/JS propio en nuestro dominio.
//
// Visitas: cuenta solo personas. No cuentan los bots (incluida la tarjeta que
// arma WhatsApp al pegar el link) ni el vendedor (abre con ?p=1). El visitante
// se guarda como hash (sin IP) y se deduplica cada 30 min en la base.
//
// "Quiero esta web": el formulario (HTML puro) hace POST a la misma URL; se
// registra con site_preview_request (valida y frena spam en la base) y se
// redirige con 303 a ?pedido=ok|invalido|limite (recargar no reenvía).
//
// Env (Netlify): SUPABASE_URL y SUPABASE_ANON_KEY (o VITE_SUPABASE_*).
// ============================================================================
import { renderSite, type SiteData, type SiteOffer } from '../../src/lib/sitegen/render';

const STATES: Record<string, 'ok' | 'invalid' | 'limited'> = { ok: 'ok', invalido: 'invalid', limite: 'limited' };
const STATE_PARAM: Record<string, string> = { ok: 'ok', invalid: 'invalido', limited: 'limite', not_found: 'invalido' };

const BOT_UA = /bot|crawl|spider|slurp|preview|facebookexternalhit|facebot|whatsapp|telegram|slack|discord|skype|linkedin|pinterest|embedly|curl|wget|python|node-fetch|axios|go-http|java\/|headless|lighthouse|pagespeed/i;

const CSP = [
  "default-src 'none'",
  "img-src https: data:",
  "style-src 'unsafe-inline' https://fonts.googleapis.com",
  "font-src https://fonts.gstatic.com",
  "frame-src https://maps.google.com https://www.google.com",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join('; ');

function page(status: number, html: string): Response {
  return new Response(html, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': CSP,
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex, nofollow',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    },
  });
}

const notFound = () => page(404, `<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Página no encontrada</title><body style="font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:90vh;color:#334155;text-align:center"><div><h1 style="font-size:22px">Esta vista previa ya no está disponible</h1><p>Pídele a quien te la envió un link nuevo.</p></div></body></html>`);

async function visitorHash(ip: string, ua: string): Promise<string> {
  const salt = process.env.PREVIEW_SALT ?? 'zerion-preview';
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt}|${ip}|${ua}`));
  return [...new Uint8Array(buf)].slice(0, 16).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export default async (req: Request, context?: { ip?: string }): Promise<Response> => {
  const url = new URL(req.url);
  const slug = (url.searchParams.get('slug') ?? url.pathname.split('/').filter(Boolean).pop() ?? '').toLowerCase();
  if (!/^[a-z0-9-]{3,80}$/.test(slug)) return notFound();

  const SUPABASE_URL = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
  const ANON = process.env.SUPABASE_ANON_KEY ?? process.env.VITE_SUPABASE_ANON_KEY;
  if (!SUPABASE_URL || !ANON) {
    console.error('[w] faltan SUPABASE_URL / SUPABASE_ANON_KEY');
    return page(500, '<!doctype html><meta charset="utf-8"><p>Configuración incompleta.</p>');
  }

  const ua = req.headers.get('user-agent') ?? '';
  const ip = context?.ip ?? req.headers.get('x-nf-client-connection-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? '';
  const visitor = await visitorHash(ip, ua);
  const rpc = (fn: string, body: unknown) => fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: ANON, Authorization: `Bearer ${ANON}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  });

  // --- "Quiero esta web" (POST del formulario) ---------------------------------
  if (req.method === 'POST') {
    const back = (state: string) => new Response(null, {
      status: 303,
      headers: { Location: `/w/${slug}?pedido=${state}#quiero`, 'Cache-Control': 'no-store' },
    });
    const raw = (await req.text().catch(() => '')).slice(0, 4000);
    const form = new URLSearchParams(raw);
    // Honeypot: un humano no ve ese campo. Al bot se le responde "ok" sin guardar.
    if ((form.get('empresa') ?? '').trim()) return back('ok');
    try {
      const resp = await rpc('site_preview_request', {
        p_slug: slug,
        p_name: (form.get('nombre') ?? '').slice(0, 120),
        p_phone: (form.get('telefono') ?? '').slice(0, 40),
        p_message: (form.get('mensaje') ?? '').slice(0, 600),
        p_visitor: visitor,
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const code = String(await resp.json());
      return back(STATE_PARAM[code] ?? 'invalido');
    } catch (e) {
      console.error('[w] no se pudo registrar la solicitud', slug, String(e));
      return page(503, '<!doctype html><meta charset="utf-8"><p>No pudimos enviar tu solicitud. Intenta de nuevo en unos segundos.</p>');
    }
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') return page(405, '<!doctype html><meta charset="utf-8"><p>Método no permitido.</p>');

  const requestState = STATES[url.searchParams.get('pedido') ?? ''] ?? null;
  const count = !BOT_UA.test(ua) && ua.length > 0 && !url.searchParams.has('p') && !requestState && req.method === 'GET';

  let row: { data: SiteData; niche_key: string | null; business_name: string; offer: SiteOffer | null } | undefined;
  try {
    const resp = await rpc('site_preview_open', { p_slug: slug, p_visitor: visitor, p_count: count });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    row = ((await resp.json()) as typeof row[])[0];
  } catch (e) {
    console.error('[w] no se pudo leer la vista previa', slug, String(e));
    return page(503, '<!doctype html><meta charset="utf-8"><p>Intenta de nuevo en unos segundos.</p>');
  }
  if (!row) return notFound();

  const { html } = renderSite({ ...row.data, name: row.business_name }, {
    nicheKey: row.niche_key ?? undefined,
    preview: true,
    offer: row.offer,
    formAction: `/w/${slug}`,
    requestState,
  });
  return page(200, html);
};
