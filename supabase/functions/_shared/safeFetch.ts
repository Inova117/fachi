// ============================================================================
// safeFetch — fetch de webs de TERCEROS sin SSRF. Valida la URL (netguard),
// resuelve el DNS y rechaza hosts que apunten a IPs privadas, y sigue las
// redirecciones a mano re-validando cada salto.
// ============================================================================
import { assertPublicUrl, BlockedUrlError, isPublicIp } from './netguard.ts';

const MAX_REDIRECTS = 5;

async function assertResolvesPublic(url: URL): Promise<void> {
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (/^[\d.]+$/.test(host) || host.includes(':')) return; // IP literal: ya validada
  // deno-lint-ignore no-explicit-any -- resolveDns puede no existir en algunos runtimes
  const resolve = (Deno as any).resolveDns as ((h: string, t: 'A' | 'AAAA') => Promise<string[]>) | undefined;
  if (typeof resolve !== 'function') return;
  const results = await Promise.allSettled([resolve(host, 'A'), resolve(host, 'AAAA')]);
  const ips = results.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
  if (ips.some((ip) => !isPublicIp(ip))) throw new BlockedUrlError('el dominio apunta a una IP privada');
}

/** GET seguro con timeout. Lanza BlockedUrlError si la URL (o un redirect) no es pública. */
export async function safeFetch(rawUrl: string, timeoutMs: number, init: RequestInit = {}): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    let url = assertPublicUrl(rawUrl);
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      await assertResolvesPublic(url);
      const resp = await fetch(url, { ...init, redirect: 'manual', signal: ctrl.signal });
      const location = resp.headers.get('location');
      if (resp.status >= 300 && resp.status < 400 && location) {
        await resp.body?.cancel();
        url = assertPublicUrl(new URL(location, url).toString());
        continue;
      }
      return resp;
    }
    throw new BlockedUrlError('demasiadas redirecciones');
  } finally {
    clearTimeout(timer);
  }
}
