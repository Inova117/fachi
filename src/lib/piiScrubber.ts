/**
 * Anonimización local. Se ejecuta en el navegador ANTES de cualquier llamada
 * al endpoint de IA: los nombres reales, teléfonos, correos, enlaces y números
 * largos nunca salen del dispositivo. Al volver la respuesta, los nombres se
 * restituyen solo en memoria del navegador.
 */

export const ALIAS_ME = "SUJETO_USUARIO";
export const ALIAS_THEM = "SUJETO_OBJETIVO";

const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const URL_RE =
  /\b(?:https?:\/\/|www\.)\S+|\b[\w-]+\.(?:com|net|org|io|app|me|ly|co|mx|ar|cl|pe|ec|es)\b(?:\/\S*)?/gi;
/** Tarjetas: 13 a 19 dígitos con espacios o guiones opcionales. */
const CARD = /\b\d(?:[ -]?\d){12,18}\b/g;
/** Teléfonos con prefijo internacional o agrupados, de 8 a 15 dígitos. */
const PHONE = /(?:\+|\b00)\d[\d\s().-]{7,18}\d|\(?\b\d{2,4}\)?[\s.-]\d{3,4}[\s.-]\d{3,4}\b/g;
/** Cédulas, DNI y cualquier otra tira larga de dígitos. */
const LONG_NUMBER = /\b\d{7,}\b/g;

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function nameVariants(name: string): string[] {
  const clean = name.replace(/[^\p{L}\p{N}\s'-]/gu, " ").trim();
  const parts = clean.split(/\s+/).filter((p) => p.length >= 3);
  return [...new Set([name.trim(), clean, ...parts])].filter((v) => v.length >= 3);
}

function nameRegex(name: string): RegExp | null {
  // El nombre completo primero para que no quede un apellido suelto.
  const variants = nameVariants(name)
    .sort((a, b) => b.length - a.length)
    .map(escapeRe);
  if (variants.length === 0) return null;
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${variants.join("|")})(?![\\p{L}\\p{N}])`, "giu");
}

export interface Scrubber {
  scrub: (text: string) => string;
  rehydrate: (text: string) => string;
  /** Aplica `scrub` a todas las cadenas de un objeto. */
  scrubDeep: <T>(value: T) => T;
  /** Aplica `rehydrate` a todas las cadenas de un objeto. */
  rehydrateDeep: <T>(value: T) => T;
}

function mapStrings<T>(value: T, fn: (s: string) => string): T {
  if (typeof value === "string") return fn(value) as T;
  if (Array.isArray(value)) return value.map((v) => mapStrings(v, fn)) as T;
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = mapStrings(v, fn);
    return out as T;
  }
  return value;
}

export function createScrubber(me: string, them: string, others: string[] = []): Scrubber {
  const meRe = nameRegex(me);
  const themRe = nameRegex(them);
  const otherRes = others.map((o, i) => ({ re: nameRegex(o), alias: `SUJETO_${i + 3}` }));

  const scrub = (text: string) => {
    let t = text.replace(EMAIL, "[EMAIL_OCULTO]").replace(URL_RE, "[URL_OCULTA]");
    t = t.replace(CARD, "[NUM_OCULTO]").replace(PHONE, "[TEL_OCULTO]").replace(LONG_NUMBER, "[NUM_OCULTO]");
    // La otra persona primero: si ambos comparten un nombre, gana el objetivo.
    if (themRe) t = t.replace(themRe, ALIAS_THEM);
    if (meRe) t = t.replace(meRe, ALIAS_ME);
    for (const o of otherRes) if (o.re) t = t.replace(o.re, o.alias);
    return t;
  };

  const meFirst = me.trim().split(/\s+/)[0] || me;
  const themFirst = them.trim().split(/\s+/)[0] || them;
  const rehydrate = (text: string) =>
    text
      .replace(/SUJETO[_ ]OBJETIVO/gi, themFirst)
      .replace(/SUJETO[_ ]USUARIO/gi, meFirst)
      .replace(/SUJETO_(\d+)/g, (_, n: string) => others[Number(n) - 3]?.split(/\s+/)[0] ?? "otra persona");

  return {
    scrub,
    rehydrate,
    scrubDeep: (v) => mapStrings(v, scrub),
    rehydrateDeep: (v) => mapStrings(v, rehydrate),
  };
}
