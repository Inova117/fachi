/**
 * Motor matemático forense. Todo se calcula en el navegador a partir de las
 * marcas de tiempo y el texto: cero llamadas a servidor. La IA solo redacta
 * encima de estos números, nunca los inventa.
 */
import type { ChatMessage, ParsedChat } from "./whatsappParser";
import { dayName, fmtDuration, fmtMult } from "./format";

export type Who = "me" | "them";

export interface Msg extends ChatMessage {
  who: Who;
}

export interface Split {
  me: number;
  them: number;
  /** Parte del usuario sobre el total, 0-1. */
  share: number;
}

export interface EvidenceQuote {
  ts: number;
  who: Who;
  text: string;
  note: string;
}

export type EpisodeType = "darvo" | "caida_tono" | "coqueteo" | "tension" | "excusa";

export interface Episode {
  type: EpisodeType;
  score: number;
  reason: string;
  /** Mensaje ancla: el que mejor resume por qué se eligió la ventana. */
  anchorTs: number;
  anchorText: string;
  anchorWho: Who;
  messages: { ts: number; who: Who; text: string }[];
}

export interface ForensicTelemetry {
  meta: {
    me: string;
    them: string;
    totalMessages: number;
    myMessages: number;
    theirMessages: number;
    myWords: number;
    theirWords: number;
    firstTs: number;
    lastTs: number;
    days: number;
    otherParticipants: number;
  };
  migajero: {
    score: number;
    label: string;
    roast: string;
    doubleText: Split;
    words: Split;
    initiations: Split;
    length: Split;
  };
  dignidad: {
    myMedianSec: number;
    theirMedianSec: number;
    /** Cuántas veces más tarda la otra persona que el usuario. */
    ratio: number;
    verdict: string;
    mySamples: number;
    theirSamples: number;
    longestWait: { waiter: Who; seconds: number; ts: number; text: string } | null;
  };
  cambio: {
    type: "drop" | "peak" | "none";
    ts: number;
    pct: number;
    beforePerDay: number;
    afterPerDay: number;
    headline: string;
    weekly: { ts: number; me: number; them: number }[];
  };
  coqueteo: {
    score: number;
    label: string;
    laughEarlyLen: number;
    laughLateLen: number;
    laughInflationPct: number;
    longLaughs: number;
    emojisPer100: number;
    lightningNight: number;
    nightInitiations: number;
    mirrored: string[];
    evidence: EvidenceQuote[];
  };
  fantasma: {
    detected: boolean;
    slotLabel: string;
    multiplier: number;
    slotMedianSec: number;
    baselineMedianSec: number;
    occurrences: number;
    weeksObserved: number;
    drynessSlotPct: number;
    drynessBasePct: number;
    deletedByThem: number;
    deletedByMe: number;
    overExplanations: number;
    incidents: { ts: number; waitSec: number; myText: string; theirReply: string }[];
    /** 7 días x 4 franjas: multiplicador contra la línea base (0 = sin datos). */
    heat: number[][];
  };
  pronostico: {
    ghosting: number;
    enfriamiento: number;
    reconciliacion: number;
    drivers: string[];
  };
  eventos: {
    media: number;
    audio: number;
    sticker: number;
    deleted: number;
    darvoCount: number;
  };
  episodios: Episode[];
}

const MIN = 60_000;
const HOUR = 3_600_000;
const DAY = 86_400_000;

const clamp = (x: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
const round1 = (x: number) => Math.round(x * 10) / 10;

export function median(xs: number[]): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

function split(me: number, them: number): Split {
  const total = me + them;
  return { me, them, share: total > 0 ? me / total : 0.5 };
}

/** Milisegundos del intervalo [a, b] que caen en la ventana de sueño 01:30-07:00. */
export function sleepOverlap(a: number, b: number): number {
  if (b <= a) return 0;
  const start = new Date(a);
  start.setHours(0, 0, 0, 0);
  let total = 0;
  for (let day = start.getTime(), i = 0; day <= b && i < 90; i++) {
    const d = new Date(day);
    const s = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 1, 30).getTime();
    const e = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 7, 0).getTime();
    total += Math.max(0, Math.min(b, e) - Math.max(a, s));
    // Avanzar por fecha y no sumando 24 h, para no descuadrar con cambios de horario.
    day = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
  }
  return total;
}

function dayStart(ts: number): number {
  const d = new Date(ts);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

function dayIndex(ts: number, origin: number): number {
  return Math.round((dayStart(ts) - origin) / DAY);
}

// ---------- Léxico ----------

const LAUGH = /\b(?:(?:j+[aeiou]+){2,}j*|(?:h+[aeiou]+){2,}h*|(?:k+[aeiou]*){3,}|x+d+|lo+l+)\b/giu;
const AFFECT_EMOJI = /😍|🥰|😘|❤️|❤|🔥|😏|😉|💕|💖|🥵|😈|💋|🫶|♥️|😻|💘|💞|🤤|🫦|😚|💗|🥺/gu;
const EMOJI = /\p{Extended_Pictographic}/gu;

const COMPLAINT =
  /me doli[oó]|me duele|me lastim|siento que|sent[ií] que|por ?qu[eé] no|me molest|no me gust[oó]|me hiciste sentir|me hizo sentir|nunca me|ya no me|me ignor|me dejaste|me prometiste|no es justo|me incomod|me parece feo|me da tristeza|no me contest|quedamos en|you never|it hurt|i feel like|why didn'?t you|you ignored/i;
const APOLOGY =
  /perd[oó]n|disc[uú]lp|lo siento|tienes raz[oó]n|ten[ií]as raz[oó]n|exager[eé]|fue mi culpa|es mi culpa|mi error|no quise molestar|olv[ií]dalo|olvida lo que dije|no deb[ií]|soy muy intens|estoy siendo intens|\bsorry\b|my bad|my fault|you'?re right|i overreacted/i;
const BLAME_SHIFT =
  /exager|dram[aá]tic|loc[oa]\b|siempre haces|siempre es lo mismo|otra vez con|t[uú] eres (la|el) que|es tu culpa|por tu culpa|muy sensible|t[oó]xic|me est[aá]s atacando|ya vas a empezar|no se te puede decir|me haces sentir mal|intens[oa]|paranoi|insegur|ves cosas|te inventas|yo nunca dije|eso no pas[oó]|overreact|you always|crazy/i;
const TENSION =
  /\?\?|!!|\b[A-ZÁÉÍÓÚÑ]{5,}\b|ya basta|d[eé]jame|no me hables|qu[eé] te pasa|est[aá]s loc|mentir|mentira|celos|con qui[eé]n|qui[eé]n es|d[oó]nde estabas|bloque|me cans[eé]|hasta aqu[ií]|no quiero saber|vete|c[oó]mo quieras|haz lo que quieras/;
const EXCUSE =
  /me dorm[ií]|me qued[eé] dormid|sin bater[ií]a|sin pila|sin se[ñn]al|no vi (el|tu)|no hab[ií]a visto|estaba (ocupad|con|en)|se me (fue|pas[oó]|olvid)|mucho trabajo|mucha chamba|mi (mam[aá]|pap[aá]|jefe)|no ten[ií]a (datos|internet)|apenas vi|reci[eé]n veo|fell asleep|phone died|was busy/i;

const STOPWORDS = new Set(
  (
    "para pero como esta este esto estas estos esos esas esa ese eso porque cuando donde quien cual " +
    "tengo tiene tienes tenia tener vamos voy vas van estoy estas esta estan estaba estaban estuve " +
    "bien bueno buena buenas buenos hola nada todo toda todos todas algo alguien mucho mucha muchos " +
    "muchas poco poca ahora luego despues antes hoy ayer manana tarde noche dias dia vez veces " +
    "tambien tampoco solo sola entonces aunque sobre entre hasta desde hacia contra sino pues " +
    "gracias favor claro creo quiero quieres quiere puedo puedes puede sabes saber decir dije dijo " +
    "dices digo haces hacer hago hizo hice haber habia tuyo tuya mio mia ellos ellas nosotros " +
    "usted ustedes aqui alla ahi cosa cosas casa trabajo tiempo verdad mejor igual mismo misma " +
    "jaja jajaja jeje that this with have what your just like about they them were been from " +
    "would there their will when which know want going really yeah okay haha omitido multimedia"
  ).split(" "),
);

const deaccent = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "");

function tokens(text: string): string[] {
  const out: string[] = [];
  for (const w of text.toLowerCase().match(/\p{L}+/gu) ?? []) {
    if (w.length < 4) continue;
    const base = deaccent(w);
    if (STOPWORDS.has(base) || /^(?:j+[aeiou]+)+j*$/.test(base)) continue;
    out.push(w);
  }
  for (const e of text.match(EMOJI) ?? []) out.push(e);
  return out;
}

function laughLengths(text: string): number[] {
  return (text.match(LAUGH) ?? []).map((l) => l.length);
}

// ---------- Franjas horarias ----------

const BANDS = [
  { label: "por la mañana (07:00-12:00)", short: "mañana" },
  { label: "por la tarde (12:00-17:00)", short: "tarde" },
  { label: "al atardecer (17:00-20:00)", short: "17-20h" },
  { label: "entre 20:00 y 02:00", short: "noche" },
];

/** Día y franja de un mensaje. La madrugada hasta las 02:00 cuenta como la noche anterior. */
function slotOf(ts: number): { dow: number; band: number } | null {
  const d = new Date(ts);
  const h = d.getHours() + d.getMinutes() / 60;
  if (h < 2) return { dow: (d.getDay() + 6) % 7, band: 3 };
  if (h < 7) return null;
  if (h < 12) return { dow: d.getDay(), band: 0 };
  if (h < 17) return { dow: d.getDay(), band: 1 };
  if (h < 20) return { dow: d.getDay(), band: 2 };
  return { dow: d.getDay(), band: 3 };
}

interface Latency {
  responder: Who;
  /** Segundos efectivos, sin contar la ventana de sueño. */
  sec: number;
  trigger: Msg;
  reply: Msg;
  triggerIdx: number;
  /**
   * Primer mensaje del turno al que se responde, si ese turno abrió tras 2 h
   * de silencio. Mide cuánto tarda en aparecer cuando le escriben "en frío".
   */
  coldStart: Msg | null;
  coldSec: number;
}

// ---------- Cálculo principal ----------

export function computeTelemetry(chat: ParsedChat, meName: string): ForensicTelemetry {
  const themName =
    chat.participants.find((p) => p.name !== meName)?.name ?? "La otra persona";
  const msgs: Msg[] = chat.messages
    .filter((m) => m.author === meName || m.author === themName)
    .map((m) => ({ ...m, who: m.author === meName ? ("me" as const) : ("them" as const) }))
    .sort((a, b) => a.ts - b.ts);

  const mine = msgs.filter((m) => m.who === "me");
  const theirs = msgs.filter((m) => m.who === "them");
  const firstTs = msgs[0]?.ts ?? 0;
  const lastTs = msgs[msgs.length - 1]?.ts ?? 0;
  const origin = dayStart(firstTs);
  const nDays = Math.max(1, dayIndex(lastTs, origin) + 1);

  // --- Latencias, inicios de conversación y doble texto ---
  const lat: Latency[] = [];
  const initiations = { me: 0, them: 0 };
  const nightInitiations = { me: 0, them: 0 };
  const doubleText = { me: 0, them: 0 };
  if (msgs.length) initiations[msgs[0].who]++;

  for (let i = 1; i < msgs.length; i++) {
    const prev = msgs[i - 1];
    const cur = msgs[i];
    const gap = cur.ts - prev.ts;
    if (gap >= 12 * HOUR) {
      initiations[cur.who]++;
      const h = new Date(cur.ts).getHours();
      if (h >= 22 || h < 3) nightInitiations[cur.who]++;
    }
    if (cur.who === prev.who) {
      if (gap >= 3 * HOUR) doubleText[cur.who]++;
    } else {
      const eff = Math.max(0, gap - sleepOverlap(prev.ts, cur.ts));
      let k = i - 1;
      while (k > 0 && msgs[k - 1].who === prev.who) k--;
      const isCold = k === 0 || msgs[k].ts - msgs[k - 1].ts >= 2 * HOUR;
      const first = msgs[k];
      lat.push({
        responder: cur.who,
        sec: eff / 1000,
        trigger: prev,
        reply: cur,
        triggerIdx: i - 1,
        coldStart: isCold ? first : null,
        coldSec: Math.max(0, cur.ts - first.ts - sleepOverlap(first.ts, cur.ts)) / 1000,
      });
    }
  }

  const myLat = lat.filter((l) => l.responder === "me");
  const theirLat = lat.filter((l) => l.responder === "them");
  // Dentro de una charla activa ambos contestan en segundos; lo que distingue
  // a las personas es cuánto tardan en aparecer cuando el otro abre en frío.
  const myCold = myLat.filter((l) => l.coldStart);
  const theirCold = theirLat.filter((l) => l.coldStart);
  const coldEnough = myCold.length >= 8 && theirCold.length >= 8;
  const myMedian = coldEnough ? median(myCold.map((l) => l.coldSec)) : median(myLat.map((l) => l.sec));
  const theirMedian = coldEnough
    ? median(theirCold.map((l) => l.coldSec))
    : median(theirLat.map((l) => l.sec));

  // --- 1. Índice de Migajero ---
  const myWords = mine.reduce((a, m) => a + m.words, 0);
  const theirWords = theirs.reduce((a, m) => a + m.words, 0);
  const myText = mine.filter((m) => m.kind === "text");
  const theirText = theirs.filter((m) => m.kind === "text");
  const dt = split(doubleText.me, doubleText.them);
  const wd = split(myWords, theirWords);
  const ini = split(initiations.me, initiations.them);
  const len = split(
    round1(myText.length ? myWords / myText.length : 0),
    round1(theirText.length ? theirWords / theirText.length : 0),
  );
  const migScore = Math.round(
    100 * (0.35 * dt.share + 0.25 * wd.share + 0.25 * ini.share + 0.15 * len.share),
  );
  const [migLabel, migRoast] =
    migScore >= 82
      ? ["Migajero nivel leyenda", "Te dan una migaja y tú ya estás buscando salón para la boda."]
      : migScore >= 68
        ? ["Migajero certificado", "Tú pones el chat, la conversación y la dignidad. La otra parte pone el visto."]
        : migScore >= 56
          ? ["Migajero en formación", "Todavía no es grave, pero ya estás escribiendo el doble y recibiendo la mitad."]
          : migScore >= 42
            ? ["Equilibrio sospechosamente sano", "Aquí los dos reman parejo. Raro, pero pasa."]
            : ["Aquí la migaja la repartes tú", "Tú eres quien deja en visto. Alguien al otro lado está pagando terapia."];

  // --- 2. Brecha de Dignidad ---
  const ratio = myMedian > 0 ? theirMedian / Math.max(myMedian, 5) : theirMedian > 0 ? theirMedian / 5 : 1;
  let longestWait: ForensicTelemetry["dignidad"]["longestWait"] = null;
  // Solo cuentan esperas tras abrir conversación: el silencio después de un
  // "buenas noches" no es dejar a nadie en visto.
  const waits = lat.some((l) => l.coldStart) ? lat.filter((l) => l.coldStart) : lat;
  for (const l of waits) {
    const seconds = l.coldStart ? l.coldSec : l.sec;
    if (!longestWait || seconds > longestWait.seconds) {
      const first = l.coldStart ?? l.trigger;
      longestWait = {
        waiter: l.responder === "me" ? "them" : "me",
        seconds,
        ts: first.ts,
        text: first.kind === "text" ? first.text : "[archivo]",
      };
    }
  }
  const dignidadVerdict =
    ratio >= 6
      ? `Tú contestas en ${fmtDuration(myMedian)}. A ti te contestan cuando se acuerdan.`
      : ratio >= 2.5
        ? `Respondes ${fmtMult(ratio)} más rápido. Esa prisa no es mutua.`
        : ratio >= 1.3
          ? "Le ganas por poco. Se nota quién tiene más ganas."
          : ratio >= 0.75
            ? "Van al mismo ritmo. Nadie está persiguiendo a nadie."
            : "Aquí quien hace esperar eres tú.";

  // --- 3. El día en que todo cambió ---
  const daily = new Array<number>(nDays).fill(0);
  const dailyMe = new Array<number>(nDays).fill(0);
  for (const m of msgs) {
    const di = dayIndex(m.ts, origin);
    if (di < 0 || di >= nDays) continue;
    if (m.who === "them") daily[di]++;
    else dailyMe[di]++;
  }
  const win = (arr: number[], from: number, to: number) =>
    mean(arr.slice(Math.max(0, from), Math.min(arr.length, to)));

  let cambio: ForensicTelemetry["cambio"] = {
    type: "none",
    ts: firstTs,
    pct: 0,
    beforePerDay: 0,
    afterPerDay: 0,
    headline: "No hay suficientes días para ubicar un punto de quiebre.",
    weekly: [],
  };
  if (nDays >= 21) {
    let best = { d: -1, drop: 0, before: 0, after: 0 };
    for (let d = 10; d <= nDays - 7; d++) {
      const before = win(daily, d - 14, d);
      if (before < 1.5) continue;
      const after = win(daily, d, d + 7);
      const sustained = win(daily, d, d + 14);
      const drop = (before - after) / before;
      // Sostenida: las dos semanas siguientes no recuperan el nivel anterior.
      if (sustained > before * (1 - 0.6 * drop)) continue;
      if (drop > best.drop) best = { d, drop, before, after };
    }
    if (best.d >= 0 && best.drop >= 0.35) {
      cambio = {
        ...cambio,
        type: "drop",
        ts: origin + best.d * DAY + 12 * HOUR,
        pct: Math.round(best.drop * 100),
        beforePerDay: round1(best.before),
        afterPerDay: round1(best.after),
        headline: `Ese día ${themName.split(" ")[0]} pasó de ${round1(best.before)} a ${round1(best.after)} mensajes diarios. Y no volvió a subir.`,
      };
    } else {
      let peak = { d: 0, v: -1 };
      for (let d = 0; d <= nDays - 7; d++) {
        const v = win(daily, d, d + 7) + win(dailyMe, d, d + 7);
        if (v > peak.v) peak = { d, v };
      }
      const overall = mean(daily) + mean(dailyMe);
      cambio = {
        ...cambio,
        type: "peak",
        ts: origin + peak.d * DAY + 12 * HOUR,
        pct: overall > 0 ? Math.round((peak.v / overall - 1) * 100) : 0,
        beforePerDay: round1(overall),
        afterPerDay: round1(peak.v),
        headline: `Esa semana fue el pico: ${round1(peak.v)} mensajes diarios contra ${round1(overall)} de promedio.`,
      };
    }
  }
  const nWeeks = Math.ceil(nDays / 7);
  cambio.weekly = Array.from({ length: nWeeks }, (_, w) => ({
    ts: origin + w * 7 * DAY,
    me: dailyMe.slice(w * 7, w * 7 + 7).reduce((a, b) => a + b, 0),
    them: daily.slice(w * 7, w * 7 + 7).reduce((a, b) => a + b, 0),
  }));

  // --- 4. Radar de coqueteo encubierto (sobre la otra persona) ---
  const half = Math.floor(theirText.length / 2);
  const earlyLaughs: number[] = [];
  const lateLaughs: number[] = [];
  let longLaughs = 0;
  let longLaughExample = null as Msg | null;
  let affect = 0;
  let affectExample = null as Msg | null;
  theirText.forEach((m, i) => {
    const ls = laughLengths(m.text);
    (i < half ? earlyLaughs : lateLaughs).push(...ls);
    const maxL = Math.max(0, ...ls);
    if (maxL >= 8) {
      longLaughs++;
      if (!longLaughExample || maxL > Math.max(0, ...laughLengths(longLaughExample.text))) {
        longLaughExample = m;
      }
    }
    const a = (m.text.match(AFFECT_EMOJI) ?? []).length;
    affect += a;
    if (a > 0 && (!affectExample || a > (affectExample.text.match(AFFECT_EMOJI) ?? []).length)) {
      affectExample = m;
    }
  });
  const laughEarly = mean(earlyLaughs);
  const laughLate = mean(lateLaughs);
  const laughInflation =
    laughEarly > 0 && lateLaughs.length ? Math.round((laughLate / laughEarly - 1) * 100) : 0;
  const emojisPer100 = theirText.length ? round1((affect / theirText.length) * 100) : 0;

  const isNight = (ts: number) => {
    const h = new Date(ts).getHours();
    return h >= 21 || h < 3;
  };
  const theirNightReplies = theirLat.filter((l) => isNight(l.reply.ts));
  const lightning = theirNightReplies.filter((l) => l.sec < 45);
  const lightningShare = theirNightReplies.length ? lightning.length / theirNightReplies.length : 0;

  // Mirroring léxico: palabras o emojis que el usuario usó al menos 3 veces
  // antes de que la otra persona los usara por primera vez.
  const myUses = new Map<string, number[]>();
  const theirUses = new Map<string, number[]>();
  for (const m of msgs) {
    if (m.kind !== "text") continue;
    const target = m.who === "me" ? myUses : theirUses;
    for (const t of new Set(tokens(m.text))) {
      const arr = target.get(t);
      if (arr) arr.push(m.ts);
      else target.set(t, [m.ts]);
    }
  }
  const mirrored: { token: string; n: number }[] = [];
  for (const [t, theirTs] of theirUses) {
    const mineTs = myUses.get(t);
    if (!mineTs || theirTs.length < 2) continue;
    const before = mineTs.filter((x) => x < theirTs[0]).length;
    if (before >= 3) mirrored.push({ token: t, n: theirTs.length });
  }
  mirrored.sort((a, b) => b.n - a.n);
  const mirroredTop = mirrored.slice(0, 4).map((m) => m.token);

  const theirInits = Math.max(1, initiations.them);
  const flirtScore = Math.round(
    100 *
      (0.25 * clamp(Math.max(laughInflation, 0) / 60 + longLaughs / 25) +
        0.2 * clamp(emojisPer100 / 12) +
        0.2 * clamp(lightningShare / 0.35) +
        0.2 * clamp(mirroredTop.length / 4) +
        0.15 * clamp(nightInitiations.them / theirInits / 0.4)),
  );
  const flirtLabel =
    flirtScore >= 70
      ? "Coqueteo activo. Esto no es amistad."
      : flirtScore >= 45
        ? "Hay interés y lo disimula mal"
        : flirtScore >= 25
          ? "Señales tibias: cordial, no encendido"
          : "Radar apagado. Te habla como a su contador.";

  const flirtEvidence: EvidenceQuote[] = [];
  if (longLaughExample) {
    const m = longLaughExample;
    flirtEvidence.push({ ts: m.ts, who: "them", text: m.text, note: "Risa inflada" });
  }
  if (lightning.length) {
    const l = lightning[lightning.length - 1];
    flirtEvidence.push({
      ts: l.reply.ts,
      who: "them",
      text: l.reply.text,
      // Android exporta sin segundos: ahí "relámpago" es contestar en el mismo minuto.
      note: l.sec < 1 ? "Respondió en el mismo minuto, de noche" : `Respondió en ${Math.round(l.sec)} seg, de noche`,
    });
  }
  if (affectExample) {
    const m = affectExample;
    flirtEvidence.push({ ts: m.ts, who: "them", text: m.text, note: "Emoji afectivo" });
  }
  if (mirroredTop.length) {
    const tok = mirroredTop[0];
    const ex = theirText.find((m) => tokens(m.text).includes(tok));
    if (ex) flirtEvidence.push({ ts: ex.ts, who: "them", text: ex.text, note: `Copió tu «${tok}»` });
  }

  // --- 5. Atención dividida / Ventanas Fantasma ---
  // Se compara solo cómo responde a mensajes "en frío": dentro de una charla
  // activa todos contestan en segundos y eso inflaría cualquier multiplicador.
  const coldAll = theirLat.filter((l) => l.coldStart);
  const useCold = coldAll.length >= 8;
  const pool = useCold ? coldAll : theirLat;
  const waitOf = (l: Latency) => (useCold ? l.coldSec : l.sec);
  const startOf = (l: Latency) => (useCold && l.coldStart ? l.coldStart : l.trigger);
  const baseline = Math.max(60, median(pool.map(waitOf)));
  const slotSamples = new Map<string, Latency[]>();
  const push = (key: string, l: Latency) => {
    const arr = slotSamples.get(key);
    if (arr) arr.push(l);
    else slotSamples.set(key, [l]);
  };
  for (const l of pool) {
    const s = slotOf(startOf(l).ts);
    if (!s) continue;
    push(`${s.dow}-${s.band}`, l);
    if (s.band === 3 && (s.dow === 5 || s.dow === 6)) push("finde-noche", l);
    if (s.band === 3 && s.dow >= 1 && s.dow <= 4) push("semana-noche", l);
  }
  const heat = Array.from({ length: 7 }, (_, dow) =>
    BANDS.map((_, band) => {
      const s = slotSamples.get(`${dow}-${band}`);
      return s && s.length >= 3 ? round1(median(s.map(waitOf)) / baseline) : 0;
    }),
  );
  const slotName = (key: string) => {
    if (key === "finde-noche") return "viernes y sábados entre 20:00 y 02:00";
    if (key === "semana-noche") return "entre semana de 20:00 a 02:00";
    const [dow, band] = key.split("-").map(Number);
    return `los ${dayName(dow)}${dow === 0 || dow === 6 ? "s" : ""} ${BANDS[band].label}`;
  };
  let ghost: { key: string; mult: number; med: number; samples: Latency[] } | null = null;
  for (const [key, samples] of slotSamples) {
    if (samples.length < 3) continue;
    const med = median(samples.map(waitOf));
    const mult = med / baseline;
    // Exigir además una demora que se note en la vida real, no solo en la proporción.
    if (mult < 2.5 || med < 20 * 60) continue;
    // A igual multiplicador gana la franja combinada, que tiene más muestras.
    if (!ghost || mult * Math.log2(1 + samples.length) > ghost.mult * Math.log2(1 + ghost.samples.length)) {
      ghost = { key, mult, med, samples };
    }
  }
  // Si viernes y sábado califican por separado, el patrón es el fin de semana.
  const qualifies = (key: string) => {
    const sm = slotSamples.get(key);
    return !!sm && sm.length >= 3 && median(sm.map(waitOf)) / baseline >= 2.5;
  };
  if (qualifies("5-3") && qualifies("6-3")) {
    const samples = slotSamples.get("finde-noche")!;
    const med = median(samples.map(waitOf));
    ghost = { key: "finde-noche", mult: med / baseline, med, samples };
  }
  const dry = (list: Msg[]) => {
    const t = list.filter((m) => m.kind === "text");
    return t.length ? Math.round((t.filter((m) => m.words <= 2).length / t.length) * 100) : 0;
  };
  const deletedByThem = theirs.filter((m) => m.kind === "deleted").length;
  const deletedByMe = mine.filter((m) => m.kind === "deleted").length;
  const ghostHits = ghost ? ghost.samples.filter((l) => waitOf(l) >= 3 * baseline) : [];
  const overExplain = ghostHits.filter((l) => l.reply.words >= 22 || EXCUSE.test(l.reply.text));
  const weekKey = (ts: number) => Math.floor(dayIndex(ts, origin) / 7);
  const fantasma: ForensicTelemetry["fantasma"] = {
    detected: !!ghost,
    slotLabel: ghost ? slotName(ghost.key) : "",
    multiplier: ghost ? round1(ghost.mult) : 1,
    slotMedianSec: ghost ? ghost.med : 0,
    baselineMedianSec: baseline,
    occurrences: ghostHits.length,
    weeksObserved: ghost ? new Set(ghost.samples.map((l) => weekKey(startOf(l).ts))).size : 0,
    drynessSlotPct: ghost ? dry(ghost.samples.map((l) => l.reply)) : 0,
    drynessBasePct: dry(theirs),
    deletedByThem,
    deletedByMe,
    overExplanations: overExplain.length,
    incidents: [...ghostHits]
      .sort((a, b) => waitOf(b) - waitOf(a))
      .slice(0, 6)
      .sort((a, b) => startOf(a).ts - startOf(b).ts)
      .map((l) => ({
        ts: startOf(l).ts,
        waitSec: waitOf(l),
        myText: startOf(l).text,
        theirReply: l.reply.text,
      })),
    heat,
  };

  // --- 6. Extractor de episodios críticos ---
  interface Cand {
    type: EpisodeType;
    from: number;
    to: number;
    anchor: number;
    score: number;
    reason: string;
  }
  const cands: Cand[] = [];

  // (a) DARVO: el usuario reclama y termina pidiendo perdón.
  let darvoCount = 0;
  for (let i = 0; i < msgs.length; i++) {
    const m = msgs[i];
    if (m.who !== "me" || m.kind !== "text" || !COMPLAINT.test(m.text) || APOLOGY.test(m.text)) continue;
    let sawThem = false;
    let blame = 0;
    for (let j = i + 1; j <= Math.min(msgs.length - 1, i + 10); j++) {
      const n = msgs[j];
      if (n.ts - m.ts > 18 * HOUR) break;
      if (n.who === "them") {
        sawThem = true;
        if (BLAME_SHIFT.test(n.text)) blame++;
      } else if (sawThem && APOLOGY.test(n.text)) {
        darvoCount++;
        cands.push({
          type: "darvo",
          from: i,
          to: j,
          anchor: j,
          score: 60 + blame * 15 + Math.min(20, m.words),
          reason:
            "Reclamaste algo y, pocos mensajes después, quien terminó pidiendo perdón fuiste tú" +
            (blame ? ` (hubo ${blame} mensaje${blame > 1 ? "s" : ""} devolviéndote la culpa).` : "."),
        });
        i = j;
        break;
      }
    }
  }

  // (b) Caída de tono tras un silencio largo.
  for (const l of theirLat) {
    if (l.sec < 6 * 3600) continue;
    const i = l.triggerIdx + 1;
    const after = msgs.slice(i, i + 6).filter((m) => m.who === "them" && m.kind === "text").slice(0, 3);
    const prior = msgs
      .slice(Math.max(0, l.triggerIdx - 14), l.triggerIdx)
      .filter((m) => m.who === "them" && m.kind === "text");
    if (after.length < 1 || prior.length < 3) continue;
    const a = mean(after.map((m) => m.words));
    const p = mean(prior.map((m) => m.words));
    if (p >= 4 && a <= p * 0.45) {
      cands.push({
        type: "caida_tono",
        from: Math.max(0, l.triggerIdx - 4),
        to: i + 4,
        anchor: i,
        score: 35 + Math.min(40, (l.sec / 3600) * 2) + (p - a) * 2,
        reason: `Tras ${fmtDuration(l.sec)} de silencio volvió con mensajes de ${round1(a)} palabras; antes escribía ${round1(p)}.`,
      });
    }
  }

  // (c) Picos de coqueteo y de tensión: ventanas de 10 mensajes con mayor densidad.
  const flirtPts = msgs.map((m) =>
    m.kind !== "text"
      ? 0
      : (m.text.match(AFFECT_EMOJI) ?? []).length * 2 +
        laughLengths(m.text).filter((n) => n >= 8).length * 2 +
        (/\b(guap|lind|hermos|precios|bonit|me encant|te extra[ñn]|extra[ñn]o|sue[ñn]o contigo|beso|abrazo|cute|miss you|handsome|pretty)/i.test(m.text) ? 3 : 0),
  );
  const tensionPts = msgs.map((m) =>
    m.kind !== "text" ? (m.kind === "deleted" ? 2 : 0) : (TENSION.test(m.text) ? 3 : 0) + (BLAME_SHIFT.test(m.text) ? 2 : 0),
  );
  const densest = (pts: number[], type: EpisodeType, reason: (s: number) => string, minScore: number) => {
    const W = 10;
    const found: Cand[] = [];
    let sum = pts.slice(0, W).reduce((a, b) => a + b, 0);
    for (let i = 0; i + W <= pts.length; i++) {
      if (i > 0) sum += pts[i + W - 1] - pts[i - 1];
      if (sum >= minScore) {
        let anchor = i;
        for (let k = i; k < i + W; k++) if (pts[k] > pts[anchor]) anchor = k;
        found.push({ type, from: i, to: i + W - 1, anchor, score: 20 + sum * 4, reason: reason(sum) });
      }
    }
    return found;
  };
  cands.push(
    ...densest(flirtPts, "coqueteo", () => "Pico de coqueteo: risas largas, emojis afectivos y halagos concentrados.", 8),
    ...densest(tensionPts, "tension", () => "Pico de tensión: reclamos, mayúsculas o mensajes eliminados seguidos.", 7),
  );

  // (d) Excusas largas no pedidas tras una demora anómala.
  for (const l of theirLat) {
    if (l.sec < Math.max(3 * 3600, 5 * baseline)) continue;
    const i = l.triggerIdx + 1;
    const replies = msgs.slice(i, i + 4).filter((m) => m.who === "them" && m.kind === "text");
    const long = replies.find((m) => m.words >= 22 || EXCUSE.test(m.text));
    if (!long) continue;
    cands.push({
      type: "excusa",
      from: Math.max(0, l.triggerIdx - 3),
      to: i + 5,
      anchor: msgs.indexOf(long),
      score: 40 + Math.min(30, l.sec / 3600) + Math.min(25, long.words / 2),
      reason: `Tardó ${fmtDuration(l.sec)} (${fmtMult(l.sec / baseline)} su ritmo normal) y regresó con una explicación que nadie le pidió.`,
    });
  }

  // Normalizar a ventanas de 8-12 mensajes, quitar solapes y repartir por tipo.
  const sized = cands.map((c) => {
    let from = c.from;
    let to = Math.min(msgs.length - 1, c.to);
    while (to - from + 1 < 8 && (from > 0 || to < msgs.length - 1)) {
      if (from > 0) from--;
      if (to - from + 1 < 8 && to < msgs.length - 1) to++;
    }
    if (to - from + 1 > 12) {
      // Recortar manteniendo el ancla dentro de la ventana.
      from = Math.max(from, Math.min(c.anchor - 8, to - 11));
      to = from + 11;
    }
    return { ...c, from, to };
  });
  sized.sort((a, b) => b.score - a.score);
  const kept: typeof sized = [];
  const byType = new Map<EpisodeType, number>();
  const overlaps = (a: Cand, b: Cand) =>
    Math.min(a.to, b.to) - Math.max(a.from, b.from) + 1 > 0.4 * Math.min(a.to - a.from + 1, b.to - b.from + 1);
  const QUOTA: Record<EpisodeType, number> = { darvo: 7, excusa: 5, coqueteo: 4, tension: 4, caida_tono: 4 };
  for (const c of sized) {
    if (kept.length >= 20) break;
    if ((byType.get(c.type) ?? 0) >= QUOTA[c.type]) continue;
    if (kept.some((k) => overlaps(k, c))) continue;
    kept.push(c);
    byType.set(c.type, (byType.get(c.type) ?? 0) + 1);
  }
  const describe = (m: Msg) =>
    m.kind === "text"
      ? m.text
      : m.kind === "deleted"
        ? "[mensaje eliminado]"
        : m.kind === "audio"
          ? "[audio]"
          : m.kind === "sticker"
            ? "[sticker]"
            : m.kind === "call"
              ? "[llamada]"
              : "[foto o video]";
  const episodios: Episode[] = kept
    .sort((a, b) => a.from - b.from)
    .map((c) => ({
      type: c.type,
      score: Math.round(c.score),
      reason: c.reason,
      anchorTs: msgs[c.anchor].ts,
      anchorText: describe(msgs[c.anchor]),
      anchorWho: msgs[c.anchor].who,
      messages: msgs.slice(c.from, c.to + 1).map((m) => ({ ts: m.ts, who: m.who, text: describe(m) })),
    }));

  // --- Pronóstico base a 30 días (la IA lo afina, no lo inventa) ---
  const recentFrom = lastTs - 21 * DAY;
  const prevFrom = lastTs - 42 * DAY;
  const cnt = (from: number, to: number) => theirs.filter((m) => m.ts > from && m.ts <= to).length;
  const recentVol = cnt(recentFrom, lastTs);
  const prevVol = cnt(prevFrom, recentFrom);
  const volRatio = prevVol > 0 ? recentVol / prevVol : 1;
  const latRecent = median(theirLat.filter((l) => l.reply.ts > recentFrom).map((l) => l.sec));
  const latPrev = median(
    theirLat.filter((l) => l.reply.ts > prevFrom && l.reply.ts <= recentFrom).map((l) => l.sec),
  );
  const latRatio = latPrev > 0 && latRecent > 0 ? latRecent / latPrev : 1;
  const ghosting = Math.round(
    clamp(
      22 +
        45 * clamp(1 - volRatio, -0.5, 1) +
        12 * clamp(Math.log2(latRatio), -1, 2) +
        (fantasma.detected ? 9 : 0) +
        (migScore - 50) * 0.35,
      4,
      93,
    ),
  );
  const rest = 100 - ghosting;
  const reconciliacion = Math.round(rest * (volRatio > 1.1 ? 0.6 : volRatio > 0.8 ? 0.4 : 0.25));
  const drivers: string[] = [];
  if (prevVol > 0)
    drivers.push(
      `Sus mensajes en las últimas 3 semanas: ${recentVol} contra ${prevVol} en las 3 anteriores (${volRatio >= 1 ? "+" : ""}${Math.round((volRatio - 1) * 100)}%).`,
    );
  if (latPrev > 0 && latRecent > 0)
    drivers.push(`Su tiempo de respuesta pasó de ${fmtDuration(latPrev)} a ${fmtDuration(latRecent)}.`);
  if (fantasma.detected)
    drivers.push(`Ventana fantasma activa ${fantasma.slotLabel} (${fmtMult(fantasma.multiplier)} su demora normal).`);
  drivers.push(`Índice de migajero: ${migScore}/100.`);

  return {
    meta: {
      me: meName,
      them: themName,
      totalMessages: msgs.length,
      myMessages: mine.length,
      theirMessages: theirs.length,
      myWords,
      theirWords,
      firstTs,
      lastTs,
      days: nDays,
      otherParticipants: Math.max(0, chat.participants.length - 2),
    },
    migajero: { score: migScore, label: migLabel, roast: migRoast, doubleText: dt, words: wd, initiations: ini, length: len },
    dignidad: {
      myMedianSec: myMedian,
      theirMedianSec: theirMedian,
      ratio: round1(ratio),
      verdict: dignidadVerdict,
      mySamples: myLat.length,
      theirSamples: theirLat.length,
      longestWait,
    },
    cambio,
    coqueteo: {
      score: flirtScore,
      label: flirtLabel,
      laughEarlyLen: round1(laughEarly),
      laughLateLen: round1(laughLate),
      laughInflationPct: laughInflation,
      longLaughs,
      emojisPer100,
      lightningNight: lightning.length,
      nightInitiations: nightInitiations.them,
      mirrored: mirroredTop,
      evidence: flirtEvidence,
    },
    fantasma,
    pronostico: { ghosting, enfriamiento: rest - reconciliacion, reconciliacion, drivers },
    eventos: {
      media: msgs.filter((m) => m.kind === "media").length,
      audio: msgs.filter((m) => m.kind === "audio").length,
      sticker: msgs.filter((m) => m.kind === "sticker").length,
      deleted: deletedByMe + deletedByThem,
      darvoCount,
    },
    episodios,
  };
}

export const EPISODE_LABEL: Record<EpisodeType, string> = {
  darvo: "Inversión de culpa",
  caida_tono: "Caída de tono",
  coqueteo: "Pico de coqueteo",
  tension: "Pico de tensión",
  excusa: "Excusa no pedida",
};

export { MIN, HOUR, DAY };
