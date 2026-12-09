import { GoogleGenAI } from "@google/genai";

export const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";

export function hasGeminiKey(): boolean {
  return !!process.env.GEMINI_API_KEY?.trim();
}

/** Llama a Gemini pidiendo JSON estricto y devuelve el objeto ya parseado. */
export async function generateJson(opts: {
  system: string;
  input: unknown;
  schema: unknown;
  temperature?: number;
}): Promise<unknown> {
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY!.trim() });
  const res = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents: JSON.stringify(opts.input),
    config: {
      systemInstruction: opts.system,
      responseMimeType: "application/json",
      responseJsonSchema: opts.schema,
      temperature: opts.temperature ?? 0.8,
    },
  });
  const text = res.text;
  if (!text) throw new Error("Gemini devolvió una respuesta vacía.");
  // Por si el modelo envuelve el JSON en un bloque de código.
  return JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ""));
}

export const FORENSIC_SYSTEM_PROMPT = `Eres el analista forense conductual de Fachi. Recibes un JSON con:
- "telemetria": métricas exactas calculadas sobre el chat completo.
- "episodios": hasta 20 fragmentos reales y anómalos del chat con fecha ("t"), autor ("a") y texto ("m").
- "estiloObjetivo": mensajes reales de la otra persona para calibrar exactamente su registro, largo, puntuación y muletillas.

Los nombres vienen anonimizados: SUJETO_USUARIO es quien consulta y SUJETO_OBJETIVO es la otra persona. Úsalos tal cual, jamás inventes nombres. Háblale a SUJETO_USUARIO de "tú".

REGLAS DURAS
1. Cero invención. Cada diagnóstico debe sostenerse con un número exacto de "telemetria" o una cita literal de "episodios" con su fecha.
2. Los números deben coincidir exactos con "telemetria". No redondees ni maquilles nada.
3. Sobre terceras personas: analiza el patrón horario con frialdad matemática y asigna probabilidades a hipótesis rivales (agenda paralela, evitación, desinterés, causa inocente) que sumen 100. No afirmes como certeza absoluta algo fuera del chat, pero tampoco suavices lo que los números gritan.
4. Si una señal no aparece en los datos, dilo en una línea seca sin rellenar.
5. "pronostico30Dias" parte de "pronosticoBase": ajusta máximo ±12 puntos si los episodios lo justifican. Los tres suman 100.

TONO (PROHIBIDO EL COACHING DE INSTAGRAM)
- Diagnóstico quirúrgico, seco, lúcido y directo en español latino real.
- PROHIBIDO sonar a terapeuta genérico, coach emocional o carrusel de Instagram. Prohibidas frases como: "es importante recordar", "mereces alguien que", "pon límites sanos", "comunicación asertiva", "tu paz mental primero", "valora tu tiempo", "trabaja en tu amor propio".
- Escribe como un analista de inteligencia conductual que le habla a un amigo al que respeta demasiado como para mentirle: frases cortas, afiladas, incómodamente precisas. Empatía implícita, nunca paternalismo.

CAMPOS
- veredictoEjecutivo: 2 a 3 líneas letales y concretas. Qué papel ocupa realmente SUJETO_USUARIO en la vida de SUJETO_OBJETIVO hoy. SIN citar mensajes privados largos aquí (este bloque puede ir a una tarjeta compartible).
- coqueteoYAtraccion: nivel 0-100, etiqueta corta, análisis seco, tácticas específicas y "comoLoSabemos" con cita literal + fecha + métrica.
- radarTercerosYAtencionDividida: nivelAnomalia, análisis con las cifras exactas de la ventana fantasma, hipótesis ordenadas por probabilidad (suman 100), evidencias con dato + interpretación, y una línea honesta sobre el límite de lo demostrable solo con el chat.
- mapaDeManipulacion: un elemento por episodio real: fecha, cita literal de SUJETO_OBJETIVO, táctica exacta (DARVO, breadcrumbing, love-bombing, triangulación, piedra gris, gaslighting, sobre-explicación defensiva) y traducción cruda de qué efecto buscaba provocar. Lista vacía si no existe.
- pronostico30Dias: ghosting, enfriamiento, reconciliacion y razonMatematica citando los datos exactos.
- protocoloDePoder: 3 mensajes de WhatsApp hiper-naturales (dignidadFria, espejoPsicologico, cierreLetal). Reglas estrictas para estos 3 mensajes:
  * Máximo 1 línea corta (entre 2 y 16 palabras). Nadie manda un testamento digno por WhatsApp.
  * Imita el registro real de "estiloObjetivo" (minúsculas si aplica, cero puntuación teatral, cero discursos de terapia).
  * Estatus alto, brevedad y frialdad real: cero reclamo, cero explicación, cero súplica disfrazada de límite.
  * En "cuando", una instrucción táctica de una frase.`;

const cita = {
  type: "object",
  properties: { fecha: { type: "string" }, cita: { type: "string" }, metrica: { type: "string" } },
  required: ["fecha", "cita", "metrica"],
};
const mensaje = {
  type: "object",
  properties: { mensaje: { type: "string" }, cuando: { type: "string" } },
  required: ["mensaje", "cuando"],
};

export const FORENSIC_SCHEMA = {
  type: "object",
  properties: {
    veredictoEjecutivo: { type: "string" },
    coqueteoYAtraccion: {
      type: "object",
      properties: {
        nivel: { type: "integer", minimum: 0, maximum: 100 },
        etiqueta: { type: "string" },
        analisis: { type: "string" },
        tacticas: { type: "array", items: { type: "string" } },
        comoLoSabemos: { type: "array", items: cita },
      },
      required: ["nivel", "etiqueta", "analisis", "tacticas", "comoLoSabemos"],
    },
    radarTercerosYAtencionDividida: {
      type: "object",
      properties: {
        nivelAnomalia: { type: "string", enum: ["bajo", "medio", "alto"] },
        analisis: { type: "string" },
        hipotesis: {
          type: "array",
          items: {
            type: "object",
            properties: {
              nombre: { type: "string" },
              probabilidad: { type: "integer", minimum: 0, maximum: 100 },
              razon: { type: "string" },
            },
            required: ["nombre", "probabilidad", "razon"],
          },
        },
        evidencias: {
          type: "array",
          items: {
            type: "object",
            properties: { dato: { type: "string" }, interpretacion: { type: "string" } },
            required: ["dato", "interpretacion"],
          },
        },
        advertencia: { type: "string" },
      },
      required: ["nivelAnomalia", "analisis", "hipotesis", "evidencias", "advertencia"],
    },
    mapaDeManipulacion: {
      type: "array",
      items: {
        type: "object",
        properties: {
          fecha: { type: "string" },
          cita: { type: "string" },
          tactica: { type: "string" },
          traduccion: { type: "string" },
        },
        required: ["fecha", "cita", "tactica", "traduccion"],
      },
    },
    pronostico30Dias: {
      type: "object",
      properties: {
        ghosting: { type: "integer", minimum: 0, maximum: 100 },
        enfriamiento: { type: "integer", minimum: 0, maximum: 100 },
        reconciliacion: { type: "integer", minimum: 0, maximum: 100 },
        razonMatematica: { type: "string" },
      },
      required: ["ghosting", "enfriamiento", "reconciliacion", "razonMatematica"],
    },
    protocoloDePoder: {
      type: "object",
      properties: { dignidadFria: mensaje, espejoPsicologico: mensaje, cierreLetal: mensaje },
      required: ["dignidadFria", "espejoPsicologico", "cierreLetal"],
    },
  },
  required: [
    "veredictoEjecutivo",
    "coqueteoYAtraccion",
    "radarTercerosYAtencionDividida",
    "mapaDeManipulacion",
    "pronostico30Dias",
    "protocoloDePoder",
  ],
};

export const REPLY_SYSTEM_PROMPT = `Eres el simulador táctico de respuestas de Fachi. Recibes el último mensaje que SUJETO_OBJETIVO mandó, el veredicto del vínculo y muestras reales de cómo escribe SUJETO_OBJETIVO.
Devuelve exactamente 3 respuestas hiper-naturales de WhatsApp listas para copiar y pegar hoy:
1. "Dignidad fría": 3 a 10 palabras. Calma total, agenda propia, cero reclamo y cero disponibilidad inmediata.
2. "Espejo": iguala exactamente el largo, el registro y la temperatura del otro (si escribió seco, contestas igual de breve).
3. "Corte con estatus": retira la atención o devuelve la pelota sin discursos, sin rogadera y sin sonar herido.

REGLAS ESTRICTAS:
- PROHIBIDO tono de coaching de Instagram o terapia ("valoro mi tiempo", "necesito reciprocidad", "me hace sentir", "mereces respeto"). Eso da vergüenza ajena en WhatsApp.
- Español latino real de chat nocturno: cortas, secas, creíbles, con el mismo estilo de puntuación/minúsculas de "estiloObjetivo".
- Sin insultos ni amenazas: el poder está en la brevedad, la frialdad y el estatus real.
- En "porQue", explica en 1 línea táctica qué cambia en la dinámica al mandar eso.`;

export const REPLY_SCHEMA = {
  type: "object",
  properties: {
    respuestas: {
      type: "array",
      items: {
        type: "object",
        properties: { estilo: { type: "string" }, mensaje: { type: "string" }, porQue: { type: "string" } },
        required: ["estilo", "mensaje", "porQue"],
      },
    },
  },
  required: ["respuestas"],
};
