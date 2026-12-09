/**
 * Chat de ejemplo embebido. Se genera como texto en formato real de Android
 * en español (con los espacios invisibles de WhatsApp incluidos) para que el
 * botón de demo recorra exactamente el mismo parser que un archivo real.
 *
 * Guion: 11 semanas entre Vale (usuaria) y Diego. Coqueteo intenso al inicio,
 * ventanas fantasma los viernes y sábados por la noche, un quiebre en la
 * semana 7 y tres episodios de inversión de culpa.
 */

export const SAMPLE_ME = "Vale";
export const SAMPLE_THEM = "Diego Andrade";

type W = "V" | "D";
/** [quién, texto, segundos desde el mensaje anterior] */
type Line = [W, string, number];

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FLIRT_EARLY: Line[][] = [
  [
    ["D", "qué haces despierta", 0],
    ["V", "pensando en la inmortalidad del cangrejo, literal 🫠", 25],
    ["D", "{L} qué profunda", 20],
    ["V", "obvio microbio", 14],
    ["D", "oye y cuándo me vas a aceptar ese café", 30],
    ["V", "cuando dejes de cancelar jaja", 22],
    ["D", "{L} me la merezco", 18],
  ],
  [
    ["V", "vi un perro igualito a ti", 0],
    ["D", "{L} guapo entonces", 35],
    ["V", "despeinado y con cara de sueño, literal", 20],
    ["D", "o sea guapo 😏", 16],
    ["V", "obvio microbio 🫠", 30],
    ["D", "me caes bien, sabías?", 24],
  ],
  [
    ["D", "ya llegaste a tu casa?", 0],
    ["V", "sii, recién. gracias por preguntar", 40],
    ["D", "es que me quedé pensando en lo que dijiste", 28],
    ["V", "qué cosa?", 12],
    ["D", "lo de que te gusta la gente que sí aparece 🔥", 33],
    ["V", "literal es lo mínimo jaja", 26],
    ["D", "{L} anotado", 15],
  ],
  [
    ["D", "buenos días bonita", 0],
    ["V", "buenos días ☀️ cómo amaneciste", 120],
    ["D", "con sueño pero bien, soñé contigo", 60],
    ["V", "ay no, qué hice ahora", 30],
    ["D", "{L} nada malo 😏", 25],
    ["V", "obvio microbio, yo soy un ángel 🫠", 40],
  ],
  [
    ["V", "te mando la canción que te dije", 0],
    ["V", "<Multimedia omitido>", 15],
    ["D", "{L} está buenísima", 180],
    ["D", "ya la puse en repetición", 12],
    ["V", "literal es mi canción del mes", 35],
    ["D", "ahora es nuestra 🔥", 22],
  ],
  [
    ["D", "sigues despierta?", 0],
    ["V", "sí, no puedo dormir", 18],
    ["D", "yo tampoco", 14],
    ["D", "me encanta hablar contigo a esta hora", 20],
    ["V", "a mí también, la neta", 25],
    ["D", "😍", 10],
    ["V", "ya duérmete jaja", 30],
    ["D", "{L} mandona", 16],
  ],
];

/** Desde la semana 3 Diego ya copia las muletillas de Vale. */
const FLIRT_MIRROR: Line[][] = [
  [
    ["D", "hoy pensé en ti, literal todo el día", 0],
    ["V", "ah sí? y eso", 30],
    ["D", "vi unos tacos y dije: a Vale le encantarían", 26],
    ["V", "jajaja me conoces", 15],
    ["D", "obvio microbio 🫠", 20],
    ["V", "OYE esa frase es mía", 12],
    ["D", "{L} ya es de los dos", 18],
  ],
  [
    ["V", "cómo te fue en la junta", 0],
    ["D", "literal sobreviví 🫠", 200],
    ["V", "jaja ese es mi emoji", 25],
    ["D", "{L} se me pegó", 15],
    ["D", "te extraño, cuándo te veo", 40],
    ["V", "el jueves?", 20],
    ["D", "obvio microbio", 14],
  ],
  [
    ["D", "ya casi es jueves 🔥", 0],
    ["V", "ansioso", 35],
    ["D", "{L} literal contando las horas", 22],
    ["V", "🫠🫠", 15],
    ["D", "🫠 me encantas", 20],
    ["V", "ya basta que me sonrojo", 28],
  ],
  [
    ["D", "despierta?", 0],
    ["V", "sip", 20],
    ["D", "cuéntame algo", 18],
    ["V", "hoy casi me caigo en la calle, literal frente a todos", 40],
    ["D", "{L} no puede ser", 12],
    ["D", "hubiera pagado por verlo 😍", 16],
    ["V", "qué malo", 22],
    ["D", "obvio microbio, pero te quiero igual", 30],
  ],
];

const NORMAL: Line[][] = [
  [
    ["V", "cómo va tu día?", 0],
    ["D", "pesado, mucho trabajo. el tuyo?", 380],
    ["V", "igual, pero ya casi salgo", 90],
    ["D", "aguanta 💪", 60],
  ],
  [
    ["D", "ya comiste?", 0],
    ["V", "apenas voy, se me fue la mañana", 300],
    ["D", "come bien eh", 45],
    ["V", "sí papá jaja", 30],
    ["D", "{L}", 20],
  ],
  [
    ["V", "mira lo que encontré", 0],
    ["V", "<Multimedia omitido>", 10],
    ["D", "{L} de dónde sacas esas cosas", 420],
    ["V", "tengo mis fuentes", 60],
  ],
  [
    ["V", "adivina quién se quedó sin café en la oficina", 0],
    ["D", "{L} tragedia nacional", 240],
    ["V", "literal no funciono", 40],
    ["D", "te llevo uno mañana", 55],
  ],
  [
    ["V", "ya es viernes en mi corazón", 0],
    ["D", "{L} es martes", 150],
    ["V", "déjame soñar", 35],
  ],
  [
    ["V", "saliste bien del dentista?", 0],
    ["D", "sí, sobreviví. gracias por acordarte 😘", 320],
    ["V", "obvio microbio", 50],
  ],
];

const COLD: Line[][] = [
  [
    ["V", "buenos días ☀️ cómo dormiste", 0],
    ["D", "bien", 3900],
    ["V", "qué bueno! yo soñé rarísimo, que estábamos en la playa y no encontraba mis zapatos y tú solo te reías", 80],
    ["D", "jaja", 2700],
  ],
  [
    ["V", "oye, vi que estrenaron la peli que querías ver", 0],
    ["D", "ah sí", 4800],
    ["V", "vamos el fin?", 45],
    ["D", "te aviso", 4100],
  ],
  [
    ["V", "cómo va todo? hace rato no me cuentas nada", 0],
    ["D", "todo bien", 5400],
    ["D", "ocupado", 30],
    ["V", "ok, ánimo con todo 🫠", 120],
  ],
  [
    ["V", "te acuerdas cuando nos quedábamos hablando hasta las 3?", 0],
    ["D", "sí jaja", 4300],
    ["V", "literal extraño eso", 50],
    ["D", "👍", 8000],
  ],
];

const GHOST_OPENERS = [
  "qué plan hoy?",
  "ya saliste del trabajo?",
  "oye, vemos la peli hoy o qué",
  "sigues vivo? 🫠",
  "cómo va tu noche",
  "te marco al rato?",
];

const GHOST_DRY = ["me dormí", "perdón, me quedé dormido", "ya llegué", "no vi el cel"];

const GHOST_EXCUSES = [
  "perdón, es que salí con los del trabajo y se me murió el cel, luego llegué directo a dormir y ni vi nada, además hoy tenía que madrugar por lo de mi mamá, no pienses cosas raras",
  "uy apenas vi tu mensaje, anoche estaba con mis primos en casa de mi tía y no había señal en todo el lugar, te lo juro, después se me pasó contestarte porque llegué muerto",
  "es que tuve mucho trabajo hasta tarde y luego me quedé dormido con la tele prendida, ni cuenta me di de la hora, de verdad no fue por nada malo ni estaba con nadie",
  "no hagas drama, estaba sin batería y mi cargador se quedó en la oficina, me fui con unos amigos un rato y ya, llegué tardísimo y no quise despertarte con mensajes",
];

const DARVO: Line[][] = [
  [
    ["V", "oye, te puedo decir algo? me dolió que ayer desaparecieras toda la noche sin avisar", 0],
    ["D", "otra vez con eso?", 1500],
    ["D", "siempre es lo mismo contigo, no puedo ni salir un rato", 40],
    ["D", "estás exagerando, la neta", 25],
    ["V", "no es eso, solo quería que me avisaras", 90],
    ["D", "me haces sentir mal por tener vida", 60],
    ["V", "perdón, tienes razón, exageré", 200],
    ["D", "ya, no pasa nada", 900],
  ],
  [
    ["V", "siento que ya no me hablas como antes, por qué no me cuentas qué pasa", 0],
    ["D", "ves cosas donde no hay", 2400],
    ["D", "eres muy intensa a veces", 35],
    ["V", "puede ser, pero antes me escribías tú", 120],
    ["D", "yo sigo igual, tú eres la que cambió", 80],
    ["D", "Este mensaje fue eliminado", 20],
    ["V", "lo siento, soy muy intensa, olvídalo", 300],
    ["D", "ok", 1800],
  ],
  [
    ["V", "quedamos en vernos el sábado y nunca me confirmaste, no es justo", 0],
    ["D", "ya vas a empezar", 3100],
    ["D", "tenía mucho trabajo, no todo gira alrededor tuyo", 45],
    ["D", "no se te puede decir nada", 30],
    ["V", "no quería pelear", 150],
    ["V", "disculpa, fue mi culpa por no preguntar antes", 70],
    ["D", "👍", 2600],
  ],
];

const TENSION: Line[] = [
  ["V", "dónde estabas ayer?? te escribí tres veces", 0],
  ["D", "Este mensaje fue eliminado", 1900],
  ["D", "con unos amigos", 25],
  ["V", "quién es Fer? vi que te comentó la foto", 60],
  ["D", "una amiga del trabajo, no empieces con celos", 400],
  ["V", "NO SON CELOS, es que nunca me cuentas nada!!", 45],
  ["D", "estás loca", 30],
  ["D", "Este mensaje fue eliminado", 15],
  ["V", "ya basta, no me hables así", 80],
  ["D", "como quieras", 1200],
];

function build(): string {
  const r = mulberry32(20261209);
  const pick = <T,>(arr: T[]): T => arr[Math.floor(r() * arr.length)];
  const between = (a: number, b: number) => a + Math.floor(r() * (b - a + 1));
  const out: string[] = [];

  const emit = (ts: number, who: W, text: string) => {
    const d = new Date(ts);
    let h = d.getHours();
    const ap = h >= 12 ? "p. m." : "a. m.";
    h = h % 12 || 12;
    const mm = String(d.getMinutes()).padStart(2, "0");
    out.push(
      `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}, ${h}:${mm} ${ap} - ${who === "V" ? SAMPLE_ME : SAMPLE_THEM}: ${text}`,
    );
  };

  const laugh = (week: number) =>
    week < 2 ? "jaja" : week < 3 ? "jajajaja" : week < 7 ? "jajajajajajaja" : "jaja";

  /** Emite un guion empezando a `start`; devuelve el instante del último mensaje. */
  const play = (start: number, lines: Line[], week: number, jitter = true): number => {
    let t = start;
    for (const [who, text, gap] of lines) {
      t += gap * 1000 * (jitter && gap > 0 ? 0.8 + r() * 0.4 : 1);
      emit(t, who, text.replace("{L}", laugh(week)));
    }
    return t;
  };

  // Lunes 7 de septiembre de 2026.
  const day0 = new Date(2026, 8, 7).getTime();
  const at = (day: number, h: number, m: number) => {
    const d = new Date(day0);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + day, h, m).getTime();
  };

  out.push(
    "7/9/2026, 8:02 p. m. - Los mensajes y las llamadas están cifrados de extremo a extremo. Nadie fuera de este chat, ni siquiera WhatsApp, puede leerlos ni escucharlos.",
  );

  const DARVO_DAYS: Record<number, number> = { 55: 0, 62: 1, 69: 2 };
  const TENSION_DAY = 72;

  for (let day = 0; day < 77; day++) {
    const week = Math.floor(day / 7);
    const dow = (day + 1) % 7; // día 0 = lunes
    const weekendNight = dow === 5 || dow === 6;
    const cold = week >= 7;

    if (day in DARVO_DAYS) {
      play(at(day, 12, between(5, 50)), DARVO[DARVO_DAYS[day]], week, false);
      continue;
    }
    if (day === TENSION_DAY) {
      play(at(day, 13, 20), TENSION, week, false);
      continue;
    }

    // Conversación de día.
    if (!cold) {
      if (r() < 0.8) play(at(day, between(10, 15), between(0, 59)), pick(NORMAL), week);
    } else if (r() < 0.45) {
      play(at(day, between(8, 10), between(0, 59)), pick(COLD), week);
    }

    if (weekendNight && week >= 1) {
      // Ventana fantasma: Vale escribe de noche y Diego reaparece de madrugada o al día siguiente.
      const start = at(day, 20, between(30, 59));
      emit(start, "V", pick(GHOST_OPENERS));
      if (week >= 5) emit(at(day, 23, between(40, 59)), "V", pick(["?", "bueno, buenas noches", "ok, ya entendí"]));
      const late = r() < 0.45;
      const back = late ? at(day + 1, 1, between(40, 59)) : at(day + 1, between(10, 12), between(0, 59));
      if (dow === 6 && week >= 4 && r() < 0.7) emit(back - 4 * 60_000, "D", "Este mensaje fue eliminado");
      emit(back, "D", pick(GHOST_DRY));
      if (r() < 0.75) emit(back + between(40, 160) * 1000, "D", pick(GHOST_EXCUSES));
      if (!late) emit(back + between(60, 300) * 1000, "V", pick(["ok", "tranqui", "ya, no pasa nada", "bueno"]));
      continue;
    }

    // Conversación de noche.
    if (!cold) {
      const pool = week >= 3 ? [...FLIRT_MIRROR, ...FLIRT_EARLY.slice(0, 3)] : FLIRT_EARLY;
      if (r() < 0.8) play(at(day, between(21, 23), between(0, 50)), pick(pool), week);
    } else if (r() < 0.25) {
      emit(at(day, 22, between(0, 50)), "V", pick(["buenas noches 🫠", "descansa", "que duermas bien"]));
    }
  }

  return out.join("\n") + "\n";
}

let cached: string | null = null;

export function getSampleChatText(): string {
  if (cached === null) cached = build();
  return cached;
}
