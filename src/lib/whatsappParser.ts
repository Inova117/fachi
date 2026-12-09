/**
 * Parser universal de exportaciones de WhatsApp. Corre 100% en el navegador:
 * el archivo nunca sale del dispositivo.
 *
 * Soporta iOS (`[9/12/26, 10:45:12 p. m.] Nombre: msg`) y Android
 * (`9/12/2026, 10:45 p. m. - Nombre: msg`), 12h y 24h, español e inglés,
 * años de 2 y 4 dígitos y separadores `/`, `-` o `.`.
 */
// Import estático a propósito: con un import diferido, abrir un .zip en modo
// avión fallaría al no poder descargar el trozo de código.
import JSZip from "jszip";

export type MessageKind = "text" | "media" | "audio" | "sticker" | "deleted" | "call";

export interface ChatMessage {
  id: number;
  /** Milisegundos epoch en la zona horaria local del dispositivo. */
  ts: number;
  author: string;
  text: string;
  kind: MessageKind;
  words: number;
  edited: boolean;
}

export interface Participant {
  name: string;
  count: number;
}

export type DateOrder = "DMY" | "MDY" | "YMD";

export interface ParsedChat {
  messages: ChatMessage[];
  /** Ordenados de más a menos mensajes. */
  participants: Participant[];
  systemMessages: number;
  format: "ios" | "android" | "mixed" | "unknown";
  dateOrder: DateOrder;
  totalLines: number;
  sourceName?: string;
}

export class ChatParseError extends Error {
  constructor(
    message: string,
    public code: "EMPTY" | "NO_TXT_IN_ZIP" | "NOT_WHATSAPP" | "BAD_ZIP",
  ) {
    super(message);
    this.name = "ChatParseError";
  }
}

/** Espacios invisibles que WhatsApp mete alrededor de la hora y los adjuntos. */
const INVISIBLE_SPACES = /[     　]/g;
/** Marcas de dirección y de ancho cero: no aportan texto, solo rompen regex. */
const ZERO_WIDTH = /[‎‏​‌‪-‮⁦-⁩﻿]/g;

export function normalizeWhatsAppText(raw: string): string {
  return raw
    .replace(/\r\n?/g, "\n")
    .replace(ZERO_WIDTH, "")
    .replace(INVISIBLE_SPACES, " ");
}

/**
 * Cabecera de mensaje. Grupos: 1-3 fecha, 4 hora, 5 min, 6 seg, 7 a/p, 8 resto.
 * El cierre `]` (iOS) o ` - ` (Android) es obligatorio para no confundir una
 * línea de texto que empiece con una fecha.
 */
const HEADER =
  /^(\[)?(\d{1,4})[/\-.](\d{1,2})[/\-.](\d{1,4}),?\s+(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?(?:\s*([ap])\.?\s?m\.?)?\s*(?:\]\s*|\s[-–—]\s+)([\s\S]*)$/i;

const AUTHOR = /^([^:\n]{1,80}?):(?:\s([\s\S]*))?$/;

/** Avisos del sistema que WhatsApp atribuye a un autor (sobre todo en iOS). */
const SYSTEM_STRICT =
  /cifrados de extremo a extremo|end-to-end encrypted|c[oó]digo de seguridad|security code|mensajes temporales|disappearing messages|temporizador de mensajes|message timer|es un contacto\.?$|is a contact\.?$|cuenta de empresa|business account/i;

/** Avisos sin autor (creación de grupo, altas, bajas, bloqueos…). */
const SYSTEM_LOOSE =
  /creó el grupo|created (this )?group|añadió a|te añadió|agregó a|added |sali[oó] del grupo|\bleft$|cambi[oó] (el asunto|el [ií]cono|la descripci[oó]n|su n[uú]mero|la foto)|changed (the subject|this group|the group|their phone|to \+)|bloqueaste a este contacto|you blocked this contact|desbloqueaste|you unblocked|se uni[oó] usando|joined using|eliminó a|removed /i;

const DELETED =
  /^(eliminaste este mensaje\.?|este mensaje fue eliminado\.?|se elimin[oó] este mensaje\.?|you deleted this message\.?|this message was deleted\.?)$/i;
const AUDIO = /^<?(audio omitido|audio omitted|nota de voz omitida|voice message omitted|ptt-.*\.opus.*)>?$/i;
const STICKER = /^<?(sticker omitido|sticker omitted|.*\.webp \((archivo adjunto|file attached)\))>?$/i;
const MEDIA =
  /^(<(multimedia omitido|media omitted|archivo omitido|adjunto: [^>]+|attached: [^>]+)>|(imagen|foto|video|v[ií]deo|gif|documento|contacto|tarjeta de contacto|ubicaci[oó]n) omitid[oa]|(image|photo|video|gif|document|contact card|location) omitted|.+\.(jpg|jpeg|png|mp4|pdf|opus|vcf|gif) \((archivo adjunto|file attached)\))/i;
const CALL =
  /^(llamada (de voz |de video )?perdida|videollamada perdida|missed (voice|video) call|llamada de voz|videollamada)\b/i;
const EDITED = /\s*<(se edit[oó] este mensaje|this message was edited)>\s*$/i;

function classify(text: string): MessageKind {
  const t = text.trim();
  if (DELETED.test(t)) return "deleted";
  if (AUDIO.test(t)) return "audio";
  if (STICKER.test(t)) return "sticker";
  if (MEDIA.test(t)) return "media";
  if (CALL.test(t)) return "call";
  return "text";
}

export function countWords(text: string): number {
  const m = text.match(/[\p{L}\p{N}]+/gu);
  return m ? m.length : 0;
}

interface RawEntry {
  a: number;
  b: number;
  c: number;
  h: number;
  min: number;
  s: number;
  author: string;
  text: string;
}

function toTs(e: RawEntry, order: DateOrder): number {
  let y: number, mo: number, d: number;
  if (order === "YMD") [y, mo, d] = [e.a, e.b, e.c];
  else if (order === "MDY") [mo, d, y] = [e.a, e.b, e.c];
  else [d, mo, y] = [e.a, e.b, e.c];
  if (y < 100) y += 2000;
  return new Date(y, mo - 1, d, e.h, e.min, e.s).getTime();
}

/**
 * Decide día/mes. Si algún primer número pasa de 12 es DMY; si lo hace el
 * segundo, MDY. Si es ambiguo gana el orden con menos saltos hacia atrás,
 * porque un chat exportado siempre viene en orden cronológico.
 */
function detectDateOrder(entries: RawEntry[]): DateOrder {
  if (entries.some((e) => e.a > 31)) return "YMD";
  if (entries.some((e) => e.a > 12)) return "DMY";
  if (entries.some((e) => e.b > 12)) return "MDY";
  const backwards = (order: DateOrder) => {
    let n = 0;
    let prev = -Infinity;
    for (const e of entries) {
      const t = toTs(e, order);
      if (t < prev) n++;
      prev = t;
    }
    return n;
  };
  return backwards("MDY") < backwards("DMY") ? "MDY" : "DMY";
}

export function parseWhatsAppText(raw: string, sourceName?: string): ParsedChat {
  const text = normalizeWhatsAppText(raw);
  const lines = text.split("\n");
  const entries: RawEntry[] = [];
  let systemMessages = 0;
  let ios = 0;
  let android = 0;
  let current: RawEntry | null = null;

  for (const rawLine of lines) {
    const line = rawLine.trimStart();
    const m = HEADER.exec(line);
    if (!m) {
      // Línea de continuación de un mensaje multilínea.
      if (current) current.text += "\n" + rawLine;
      continue;
    }
    current = null;
    const rest = m[9] ?? "";
    const am = AUTHOR.exec(rest);
    if (!am || SYSTEM_STRICT.test(rest) || (!am && SYSTEM_LOOSE.test(rest))) {
      systemMessages++;
      continue;
    }
    const author = am[1].trim();
    // "Ana cambió el asunto a: X" parece autor + mensaje pero es un aviso.
    if (SYSTEM_LOOSE.test(author)) {
      systemMessages++;
      continue;
    }
    if (m[1]) ios++;
    else android++;

    let h = parseInt(m[5], 10);
    const ap = m[8]?.toLowerCase();
    if (ap === "p" && h < 12) h += 12;
    if (ap === "a" && h === 12) h = 0;

    current = {
      a: parseInt(m[2], 10),
      b: parseInt(m[3], 10),
      c: parseInt(m[4], 10),
      h,
      min: parseInt(m[6], 10),
      s: m[7] ? parseInt(m[7], 10) : 0,
      author,
      text: am[2] ?? "",
    };
    entries.push(current);
  }

  if (entries.length === 0) {
    if (text.trim().length === 0) {
      throw new ChatParseError("El archivo está vacío.", "EMPTY");
    }
    throw new ChatParseError(
      "No reconocimos este archivo como un chat exportado de WhatsApp.",
      "NOT_WHATSAPP",
    );
  }

  const dateOrder = detectDateOrder(entries);
  const counts = new Map<string, number>();
  const messages: ChatMessage[] = entries.map((e, id) => {
    let body = e.text.trim();
    const edited = EDITED.test(body);
    if (edited) body = body.replace(EDITED, "").trim();
    const kind = classify(body);
    counts.set(e.author, (counts.get(e.author) ?? 0) + 1);
    return {
      id,
      ts: toTs(e, dateOrder),
      author: e.author,
      text: body,
      kind,
      words: kind === "text" ? countWords(body) : 0,
      edited,
    };
  });

  const participants = [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((x, y) => y.count - x.count);

  return {
    messages,
    participants,
    systemMessages,
    format: ios && android ? "mixed" : ios ? "ios" : android ? "android" : "unknown",
    dateOrder,
    totalLines: lines.length,
    sourceName,
  };
}

function isZip(bytes: Uint8Array, name: string): boolean {
  return (bytes[0] === 0x50 && bytes[1] === 0x4b) || /\.zip$/i.test(name);
}

/** Saca el texto del chat de un `.txt` o del primer `.txt` dentro de un `.zip`. */
export async function extractChatText(data: ArrayBuffer | Uint8Array, name: string): Promise<string> {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  if (!isZip(bytes, name)) {
    return new TextDecoder("utf-8").decode(bytes);
  }
  let zip;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch {
    throw new ChatParseError("No pudimos abrir el .zip. Vuelve a exportar el chat.", "BAD_ZIP");
  }
  const txts = Object.values(zip.files).filter(
    (f) => !f.dir && /\.txt$/i.test(f.name) && !f.name.startsWith("__MACOSX"),
  );
  if (txts.length === 0) {
    throw new ChatParseError("El .zip no trae ningún archivo .txt de chat.", "NO_TXT_IN_ZIP");
  }
  // iOS lo llama `_chat.txt`; si hay varios, ese tiene prioridad.
  const pick = txts.find((f) => /(^|\/)_chat\.txt$/i.test(f.name)) ?? txts[0];
  return pick.async("string");
}

export async function parseWhatsAppFile(file: File): Promise<ParsedChat> {
  const buf = await file.arrayBuffer();
  const text = await extractChatText(buf, file.name);
  return parseWhatsAppText(text, file.name);
}
