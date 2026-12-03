// ============================================================================
// netguard — lógica PURA anti-SSRF para las edge functions que descargan webs
// de terceros (analyze-site, run-campaign y, a futuro, el generador de webs).
// Sin APIs de Deno: la testea Vitest (netguard.test.ts). El fetch con DNS y
// redirecciones re-validadas vive en safeFetch.ts.
// ============================================================================

export class BlockedUrlError extends Error {
  constructor(reason: string) {
    super(`URL bloqueada: ${reason}`);
    this.name = 'BlockedUrlError';
  }
}

const BLOCKED_HOST_SUFFIXES = ['.localhost', '.local', '.internal', '.intranet', '.lan', '.home', '.corp', '.supabase.internal'];
const BLOCKED_HOSTS = new Set(['localhost', 'metadata', 'metadata.google.internal', 'kubernetes.default']);

/** Parsea y valida una URL pública http(s). Lanza BlockedUrlError si no lo es. */
export function assertPublicUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    throw new BlockedUrlError('URL inválida');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new BlockedUrlError('protocolo no permitido');
  if (url.username || url.password) throw new BlockedUrlError('credenciales en la URL');
  if (url.port && url.port !== '80' && url.port !== '443') throw new BlockedUrlError('puerto no permitido');

  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  if (!host) throw new BlockedUrlError('sin host');
  if (BLOCKED_HOSTS.has(host) || BLOCKED_HOST_SUFFIXES.some((s) => host.endsWith(s))) {
    throw new BlockedUrlError('host interno');
  }
  const bare = host.startsWith('[') ? host.slice(1, -1) : host;
  if (isIpLiteral(bare)) {
    if (!isPublicIp(bare)) throw new BlockedUrlError('IP privada o reservada');
  } else if (!host.includes('.')) {
    throw new BlockedUrlError('host sin dominio');
  }
  return url;
}

export function isIpLiteral(host: string): boolean {
  return parseIpv4(host) !== null || host.includes(':');
}

/** true solo para IPs enrutables en Internet (no privadas, loopback, link-local, etc.). */
export function isPublicIp(ip: string): boolean {
  const v4 = parseIpv4(ip);
  if (v4) return isPublicIpv4(v4);
  if (ip.includes(':')) return isPublicIpv6(ip);
  return false;
}

/** Acepta solo la forma canónica a.b.c.d (los navegadores/URL ya normalizan
 *  formas raras como 0x7f.1 o 2130706433 a esta forma). */
function parseIpv4(s: string): number[] | null {
  const m = s.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return null;
  const parts = m.slice(1).map(Number);
  return parts.every((n) => n >= 0 && n <= 255) ? parts : null;
}

function isPublicIpv4([a, b, c]: number[]): boolean {
  if (a === 0 || a === 10 || a === 127) return false; // "this", privada, loopback
  if (a === 100 && b >= 64 && b <= 127) return false; // CGNAT
  if (a === 169 && b === 254) return false; // link-local / metadata cloud
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 192 && b === 168) return false;
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return false; // IETF / TEST-NET-1
  if (a === 198 && (b === 18 || b === 19)) return false; // benchmarking
  if (a === 198 && b === 51 && c === 100) return false; // TEST-NET-2
  if (a === 203 && b === 0 && c === 113) return false; // TEST-NET-3
  if (a >= 224) return false; // multicast + reservado + broadcast
  return true;
}

function isPublicIpv6(raw: string): boolean {
  const ip = raw.toLowerCase().split('%')[0];
  if (ip === '::' || ip === '::1') return false;
  // IPv4 mapeada/compatible (::ffff:10.0.0.1, ::ffff:a00:1) → validar la v4.
  const mapped = ip.match(/^::(?:ffff:)?(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (mapped) return isPublicIp(mapped[1]);
  const hexMapped = ip.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (hexMapped) {
    const hi = parseInt(hexMapped[1], 16);
    const lo = parseInt(hexMapped[2], 16);
    return isPublicIpv4([hi >> 8, hi & 255, lo >> 8, lo & 255]);
  }
  const first = parseInt(ip.split(':')[0] || '0', 16);
  if ((first & 0xfe00) === 0xfc00) return false; // fc00::/7 ULA
  if ((first & 0xffc0) === 0xfe80) return false; // fe80::/10 link-local
  if ((first & 0xff00) === 0xff00) return false; // multicast
  if (ip.startsWith('64:ff9b:') || ip.startsWith('2001:db8:') || ip.startsWith('100::')) return false;
  return true;
}
