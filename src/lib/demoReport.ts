/**
 * Expediente de demostración. Se usa cuando no hay GEMINI_API_KEY o la llamada
 * falla: redacta con plantillas a partir de las mismas métricas y fragmentos
 * (ya anonimizados) que recibiría el modelo. No es IA y la UI lo dice.
 */
import type { ForensicReport, ReportRequest } from "./report";
import { ALIAS_ME, ALIAS_THEM } from "./piiScrubber";

type Dict = Record<string, unknown>;
const d = (v: unknown): Dict => (v && typeof v === "object" ? (v as Dict) : {});
const n = (v: unknown, fb = 0) => (typeof v === "number" && isFinite(v) ? v : fb);
const s = (v: unknown, fb = "") => (typeof v === "string" ? v : fb);
const a = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const short = (t: string, max = 140) => (t.length > max ? t.slice(0, max - 1) + "…" : t);

export function buildDemoReport(req: ReportRequest): ForensicReport {
  const t = d(req.telemetria);
  const mig = d(t.migajero);
  const lat = d(t.latencia);
  const coq = d(t.coqueteo);
  const fan = d(t.ventanaFantasma);
  const quiebre = d(t.puntoDeQuiebre);
  const pron = d(t.pronosticoBase);
  const inicios = d(mig.iniciosDeConversacion);
  const doble = d(mig.dobleTexto);

  const score = n(mig.score, 50);
  const ratio = n(lat.vecesMasLentoElObjetivo, 1);
  const fantasma = fan.detectada === true;
  const mult = n(fan.multiplicador, 1);
  const flirt = n(coq.score, 0);
  const darvo = n(t.inversionesDeCulpaDetectadas);

  const rol =
    score >= 68
      ? "la opción segura: quien siempre está, siempre contesta y nunca cuesta nada"
      : score >= 56
        ? "alguien que le gusta tener cerca, pero sin pagar el precio de cuidarte"
        : score >= 42
          ? "un vínculo parejo, con los dos poniendo de su parte"
          : "quien tiene el control del ritmo";
  const veredicto = [
    `Hoy eres ${rol}.`,
    `Tú abriste ${n(inicios.usuario)} conversaciones y ${ALIAS_THEM} ${n(inicios.objetivo)}; escribiste de nuevo sin respuesta ${n(doble.usuario)} veces.`,
    quiebre.tipo === "caida_sostenida"
      ? `El quiebre tiene fecha: ${s(quiebre.fecha)}. Desde ahí sus mensajes cayeron ${n(quiebre.porcentaje)}% y no se recuperaron.`
      : ratio >= 2
        ? `Tarda ${ratio} veces más que tú en responder. Esa diferencia es la historia completa.`
        : "No hay un quiebre claro: lo que ves es el ritmo real de esta relación.",
  ].join(" ");

  const evid = a(coq.evidencias).map(d);
  const copias = a(coq.palabrasQueLeCopioAlUsuario).filter((x): x is string => typeof x === "string");
  const tacticas: string[] = [];
  if (n(coq.inflacionDeRisaPct) >= 20 || n(coq.risasLargas) >= 5) tacticas.push("Risa inflada para validar lo que dices");
  if (copias.length) tacticas.push(`Mirroring: adoptó tu «${copias[0]}»`);
  if (n(coq.respuestasRelampagoNocturnas) >= 3) tacticas.push("Disponibilidad nocturna inmediata");
  if (n(coq.iniciosNocturnosDelObjetivo) >= 2) tacticas.push("Busca conversación a deshoras");
  if (!tacticas.length) tacticas.push("Cordialidad sin inversión emocional");

  const incidentes = a(fan.incidentes).map(d);
  const hipotesis = fantasma
    ? [
        {
          nombre: "Agenda paralela en esa franja",
          probabilidad: Math.min(70, Math.round(25 + mult * 1.2 + n(fan.mensajesEliminadosPorObjetivo) * 2)),
          razon: "El patrón es horario y se repite; las explicaciones llegan después y sin que las pidas.",
        },
        {
          nombre: "Evitación: no quiere dar cuentas",
          probabilidad: 25,
          razon: "Desaparece cuando contestar implicaría decir dónde está.",
        },
        {
          nombre: "Desinterés gradual",
          probabilidad: 15,
          razon: "La caída de volumen encaja, pero no explica por qué la franja es siempre la misma.",
        },
      ]
    : [
        { nombre: "Ritmo normal sin anomalías", probabilidad: 70, razon: "No hay una franja que se desvíe de su línea base." },
        { nombre: "Desinterés gradual", probabilidad: 30, razon: "Solo si el volumen sigue cayendo." },
      ];
  const sumH = hipotesis.reduce((x, h) => x + h.probabilidad, 0);
  hipotesis.forEach((h) => (h.probabilidad = Math.round((h.probabilidad / sumH) * 100)));

  const mapa: ForensicReport["mapaDeManipulacion"] = [];
  for (const ep of req.episodios) {
    const them = ep.mensajes.filter((m) => m.a === ALIAS_THEM && !m.m.startsWith("["));
    if (!them.length) continue;
    if (ep.tipo === "Inversión de culpa") {
      const cita = them.find((m) => /exager|siempre|otra vez|intens|ves cosas|empezar|culpa|sentir mal/i.test(m.m)) ?? them[0];
      mapa.push({
        fecha: cita.t,
        cita: short(cita.m),
        tactica: "DARVO (negar, atacar, invertir víctima y agresor)",
        traduccion: "Convirtió tu reclamo en tu defecto. El tema dejó de ser lo que hizo y pasó a ser cómo reaccionaste.",
      });
    } else if (ep.tipo === "Excusa no pedida") {
      const cita = [...them].sort((x, y) => y.m.length - x.m.length)[0];
      mapa.push({
        fecha: cita.t,
        cita: short(cita.m),
        tactica: "Sobre-explicación defensiva",
        traduccion: "Cuando alguien dice la verdad le sobra con una línea. Este nivel de detalle busca cerrar preguntas antes de que las hagas.",
      });
    } else if (ep.tipo === "Caída de tono") {
      mapa.push({
        fecha: them[them.length - 1].t,
        cita: short(them[them.length - 1].m),
        tactica: "Breadcrumbing (migajas de atención)",
        traduccion: "Lo justo para que no te vayas, nunca lo suficiente para que estés tranquila o tranquilo.",
      });
    } else if (ep.tipo === "Pico de tensión") {
      const cita = them.find((m) => /loc|celos|como quieras|drama/i.test(m.m)) ?? them[0];
      mapa.push({
        fecha: cita.t,
        cita: short(cita.m),
        tactica: "Descalificación / piedra gris",
        traduccion: "Etiquetarte corta la conversación sin responder la pregunta.",
      });
    }
    if (mapa.length >= 8) break;
  }

  const g = n(pron.ghosting, 40);
  const e = n(pron.enfriamiento, 35);
  const r = n(pron.reconciliacion, 25);
  const drivers = a(pron.drivers).filter((x): x is string => typeof x === "string");

  return {
    veredictoEjecutivo: veredicto,
    coqueteoYAtraccion: {
      nivel: flirt,
      etiqueta: flirt >= 70 ? "Atracción real y activa" : flirt >= 45 ? "Interés que no termina de comprometerse" : "Simpatía, no deseo",
      analisis:
        flirt >= 45
          ? `Hay atracción y se mide: sus risas pasaron de ${n(coq.longitudRisaPrimeraMitad)} a ${n(coq.longitudRisaSegundaMitad)} letras en promedio y usa ${n(coq.emojisAfectivosPor100Mensajes)} emojis afectivos por cada 100 mensajes. Que le gustes no está en duda; lo que está en duda es qué hace con eso.`
          : "No hay señales sostenidas de coqueteo. El tono es amable pero plano, sin escalada.",
      tacticas,
      comoLoSabemos: evid.slice(0, 4).map((x) => ({ fecha: s(x.fecha), cita: short(s(x.cita)), metrica: s(x.nota) })),
    },
    radarTercerosYAtencionDividida: {
      nivelAnomalia: fantasma ? (mult >= 8 ? "alto" : "medio") : "bajo",
      analisis: fantasma
        ? `Su demora normal es de ${n(fan.medianaNormalMin)} min. ${s(fan.franja)} sube a ${n(fan.medianaEnFranjaMin)} min: ${mult} veces más. Pasó ${n(fan.ocurrencias)} veces en ${n(fan.semanasObservadas)} semanas, borró ${n(fan.mensajesEliminadosPorObjetivo)} mensajes y en ${n(fan.explicacionesNoPedidas)} ocasiones volvió con una explicación que no pediste. Un descuido no tiene horario; esto sí.`
        : "No aparece ninguna franja horaria donde su respuesta se aparte de su ritmo habitual. Los datos no apuntan a atención dividida.",
      hipotesis,
      evidencias: incidentes.slice(0, 4).map((i) => ({
        dato: `${s(i.fecha)}: esperaste ${n(i.esperaHoras)} h tras «${short(s(i.mensajeUsuario), 60)}».`,
        interpretacion: `Volvió con: «${short(s(i.respuestaObjetivo), 110)}»`,
      })),
      advertencia:
        "Esto describe un patrón en los horarios del chat. No prueba qué hacía ni con quién: eso solo puede responderlo esa persona.",
    },
    mapaDeManipulacion: mapa,
    pronostico30Dias: {
      ghosting: g,
      enfriamiento: e,
      reconciliacion: r,
      razonMatematica: drivers.join(" ") || "Calculado con la tendencia de volumen y de tiempos de respuesta de las últimas seis semanas.",
    },
    protocoloDePoder: {
      dignidadFria: {
        mensaje: "tranqui, ya armé plan. luego hablamos",
        cuando: "Cuando reaparezca después de desaparecer horas. Sin reclamo y sin pregunta abierta.",
      },
      espejoPsicologico: {
        mensaje: "jaja ok",
        cuando: darvo > 0 ? "Cuando conteste seco o se ponga defensivo. Misma temperatura, cero combustible." : "Cuando tarde horas en responder: iguala exacto su largo y su ritmo.",
      },
      cierreLetal: {
        mensaje: `todo bien ${ALIAS_THEM}, pero este ritmo a mí no me sirve. cuídate`,
        cuando: `Solo si de verdad no vas a volver a escribir después, ${ALIAS_ME}. Si lo mandas y vuelves, pierdes toda fuerza.`,
      },
    },
  };
}

export function buildDemoReplies(lastMessage: string): { estilo: string; mensaje: string; porQue: string }[] {
  const q = /\?/.test(lastMessage);
  return [
    {
      estilo: "Dignidad fría",
      mensaje: q ? "hoy ya tengo plan, ahí vemos" : "tranqui, sin problema",
      porQue: "Le quitas la urgencia y confirmas que tu noche no depende de su mensaje.",
    },
    {
      estilo: "Espejo",
      mensaje: lastMessage.trim().split(/\s+/).length <= 4 ? "jaja va" : "todo bien por acá",
      porQue: "Igualas exacto su inversión: ni una palabra más de la que puso.",
    },
    {
      estilo: "Corte con estatus",
      mensaje: "cuando tengas tiempo real me avisas, cero drama",
      porQue: "Desactivas el juego de aparecer y desaparecer sin sonar herido ni dar discursos.",
    },
  ];
}
