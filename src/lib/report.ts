/**
 * Contrato entre el navegador y `/api/forensic-report`. Todo lo que viaja en
 * `ReportRequest` ya pasó por el anonimizador local.
 */
import type { ForensicTelemetry } from "./forensicMetrics";
import { EPISODE_LABEL } from "./forensicMetrics";
import { isoLocal } from "./format";
import { ALIAS_ME, ALIAS_THEM, type Scrubber } from "./piiScrubber";
import type { PlanId } from "./pricing";

export interface Cita {
  fecha: string;
  cita: string;
  metrica: string;
}

export interface ForensicReport {
  veredictoEjecutivo: string;
  coqueteoYAtraccion: {
    nivel: number;
    etiqueta: string;
    analisis: string;
    tacticas: string[];
    comoLoSabemos: Cita[];
  };
  radarTercerosYAtencionDividida: {
    nivelAnomalia: "bajo" | "medio" | "alto";
    analisis: string;
    hipotesis: { nombre: string; probabilidad: number; razon: string }[];
    evidencias: { dato: string; interpretacion: string }[];
    advertencia: string;
  };
  mapaDeManipulacion: { fecha: string; cita: string; tactica: string; traduccion: string }[];
  pronostico30Dias: {
    ghosting: number;
    enfriamiento: number;
    reconciliacion: number;
    razonMatematica: string;
  };
  protocoloDePoder: {
    dignidadFria: { mensaje: string; cuando: string };
    espejoPsicologico: { mensaje: string; cuando: string };
    cierreLetal: { mensaje: string; cuando: string };
  };
}

/** Lo que el servidor devuelve según el plan: las secciones no compradas no viajan. */
export type DeliveredReport = Pick<ForensicReport, "veredictoEjecutivo" | "pronostico30Dias"> &
  Partial<ForensicReport>;

export interface PassSummary {
  code: string;
  plan: PlanId;
  creditsTotal: number;
  creditsRemaining: number;
}

export interface ReportResponse {
  mode: "ai" | "demo";
  /** Por qué se sirvió una demo, si aplica. */
  notice?: string;
  report: DeliveredReport;
  /** Pase Detective activo o recién emitido (cuando aplica). */
  pass?: PassSummary;
}

export interface ReportRequest {
  plan: PlanId;
  telemetria: Record<string, unknown>;
  episodios: { tipo: string; razon: string; mensajes: { t: string; a: string; m: string }[] }[];
  estiloObjetivo: string[];
  /** Huella sin PII del chat para consumo idempotente de pases FCH-XXXX. */
  chatFingerprint?: string;
}

const hours = (sec: number) => Math.round((sec / 3600) * 10) / 10;
const mins = (sec: number) => Math.round(sec / 60);
const cut = (s: string, n = 400) => (s.length > n ? s.slice(0, n) + "…" : s);

/** Arma el cuerpo de la petición: métricas + fragmentos, todo anonimizado. */
export function buildReportRequest(t: ForensicTelemetry, scrubber: Scrubber, plan: PlanId): ReportRequest {
  const alias = (w: "me" | "them") => (w === "me" ? ALIAS_ME : ALIAS_THEM);
  const raw: ReportRequest = {
    plan,
    telemetria: {
      periodo: { desde: isoLocal(t.meta.firstTs), hasta: isoLocal(t.meta.lastTs), dias: t.meta.days },
      mensajes: { usuario: t.meta.myMessages, objetivo: t.meta.theirMessages },
      palabras: { usuario: t.meta.myWords, objetivo: t.meta.theirWords },
      migajero: {
        score: t.migajero.score,
        etiqueta: t.migajero.label,
        dobleTexto: { usuario: t.migajero.doubleText.me, objetivo: t.migajero.doubleText.them },
        iniciosDeConversacion: { usuario: t.migajero.initiations.me, objetivo: t.migajero.initiations.them },
        palabrasPorMensaje: { usuario: t.migajero.length.me, objetivo: t.migajero.length.them },
      },
      latencia: {
        medianaUsuarioMin: mins(t.dignidad.myMedianSec),
        medianaObjetivoMin: mins(t.dignidad.theirMedianSec),
        vecesMasLentoElObjetivo: t.dignidad.ratio,
        esperaMasLarga: t.dignidad.longestWait && {
          quienEspero: alias(t.dignidad.longestWait.waiter),
          horas: hours(t.dignidad.longestWait.seconds),
          fecha: isoLocal(t.dignidad.longestWait.ts),
          mensajeSinResponder: cut(t.dignidad.longestWait.text, 200),
        },
      },
      puntoDeQuiebre: {
        tipo: t.cambio.type === "drop" ? "caida_sostenida" : t.cambio.type === "peak" ? "pico_maximo" : "sin_datos",
        fecha: isoLocal(t.cambio.ts).slice(0, 10),
        porcentaje: t.cambio.pct,
        mensajesDiariosAntes: t.cambio.beforePerDay,
        mensajesDiariosDespues: t.cambio.afterPerDay,
      },
      coqueteo: {
        score: t.coqueteo.score,
        longitudRisaPrimeraMitad: t.coqueteo.laughEarlyLen,
        longitudRisaSegundaMitad: t.coqueteo.laughLateLen,
        inflacionDeRisaPct: t.coqueteo.laughInflationPct,
        risasLargas: t.coqueteo.longLaughs,
        emojisAfectivosPor100Mensajes: t.coqueteo.emojisPer100,
        respuestasRelampagoNocturnas: t.coqueteo.lightningNight,
        iniciosNocturnosDelObjetivo: t.coqueteo.nightInitiations,
        palabrasQueLeCopioAlUsuario: t.coqueteo.mirrored,
        evidencias: t.coqueteo.evidence.map((e) => ({ fecha: isoLocal(e.ts), cita: cut(e.text, 200), nota: e.note })),
      },
      ventanaFantasma: {
        detectada: t.fantasma.detected,
        franja: t.fantasma.slotLabel,
        multiplicador: t.fantasma.multiplier,
        medianaEnFranjaMin: mins(t.fantasma.slotMedianSec),
        medianaNormalMin: mins(t.fantasma.baselineMedianSec),
        ocurrencias: t.fantasma.occurrences,
        semanasObservadas: t.fantasma.weeksObserved,
        respuestasSecasEnFranjaPct: t.fantasma.drynessSlotPct,
        respuestasSecasNormalPct: t.fantasma.drynessBasePct,
        mensajesEliminadosPorObjetivo: t.fantasma.deletedByThem,
        mensajesEliminadosPorUsuario: t.fantasma.deletedByMe,
        explicacionesNoPedidas: t.fantasma.overExplanations,
        incidentes: t.fantasma.incidents.map((i) => ({
          fecha: isoLocal(i.ts),
          esperaHoras: hours(i.waitSec),
          mensajeUsuario: cut(i.myText, 160),
          respuestaObjetivo: cut(i.theirReply, 260),
        })),
      },
      inversionesDeCulpaDetectadas: t.eventos.darvoCount,
      pronosticoBase: t.pronostico,
    },
    episodios: t.episodios.map((e) => ({
      tipo: EPISODE_LABEL[e.type],
      razon: e.reason,
      mensajes: e.messages.map((m) => ({ t: isoLocal(m.ts), a: alias(m.who), m: cut(m.text) })),
    })),
    estiloObjetivo: t.episodios
      .flatMap((e) => e.messages)
      .filter((m) => m.who === "them" && m.text.length >= 12 && !m.text.startsWith("["))
      .slice(-14)
      .map((m) => cut(m.text, 180)),
  };
  // El alias se asigna arriba; aquí se limpia el texto libre (citas, etiquetas con nombres).
  return scrubber.scrubDeep(raw);
}

const num = (v: unknown, fallback: number) =>
  typeof v === "number" && isFinite(v) ? v : typeof v === "string" && isFinite(+v) ? +v : fallback;
const str = (v: unknown, fallback = "") => (typeof v === "string" ? v : fallback);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

/** Valida y completa lo que devuelve el modelo para que la UI nunca reciba huecos. */
export function coerceReport(input: unknown, base: ForensicReport): ForensicReport {
  const r = obj(input);
  const c = obj(r.coqueteoYAtraccion);
  const rt = obj(r.radarTercerosYAtencionDividida);
  const p = obj(r.pronostico30Dias);
  const pp = obj(r.protocoloDePoder);
  const msg = (v: unknown, fb: { mensaje: string; cuando: string }) => {
    const o = obj(v);
    return { mensaje: str(o.mensaje, fb.mensaje), cuando: str(o.cuando, fb.cuando) };
  };

  // Los tres porcentajes deben sumar 100 aunque el modelo se descuadre.
  let g = Math.max(0, num(p.ghosting, base.pronostico30Dias.ghosting));
  let e = Math.max(0, num(p.enfriamiento, base.pronostico30Dias.enfriamiento));
  let rc = Math.max(0, num(p.reconciliacion, base.pronostico30Dias.reconciliacion));
  const total = g + e + rc || 1;
  g = Math.round((g / total) * 100);
  e = Math.round((e / total) * 100);
  rc = 100 - g - e;

  const nivel = str(rt.nivelAnomalia);
  const mapa = arr(r.mapaDeManipulacion)
    .map(obj)
    .map((m) => ({
      fecha: str(m.fecha),
      cita: str(m.cita),
      tactica: str(m.tactica),
      traduccion: str(m.traduccion),
    }))
    .filter((m) => m.cita && m.tactica);

  return {
    veredictoEjecutivo: str(r.veredictoEjecutivo, base.veredictoEjecutivo),
    coqueteoYAtraccion: {
      nivel: Math.min(100, Math.max(0, Math.round(num(c.nivel, base.coqueteoYAtraccion.nivel)))),
      etiqueta: str(c.etiqueta, base.coqueteoYAtraccion.etiqueta),
      analisis: str(c.analisis, base.coqueteoYAtraccion.analisis),
      tacticas: arr(c.tacticas).filter((x): x is string => typeof x === "string"),
      comoLoSabemos: arr(c.comoLoSabemos)
        .map(obj)
        .map((x) => ({ fecha: str(x.fecha), cita: str(x.cita), metrica: str(x.metrica) }))
        .filter((x) => x.cita || x.metrica),
    },
    radarTercerosYAtencionDividida: {
      nivelAnomalia: nivel === "bajo" || nivel === "medio" || nivel === "alto" ? nivel : base.radarTercerosYAtencionDividida.nivelAnomalia,
      analisis: str(rt.analisis, base.radarTercerosYAtencionDividida.analisis),
      hipotesis: arr(rt.hipotesis)
        .map(obj)
        .map((h) => ({ nombre: str(h.nombre), probabilidad: Math.round(num(h.probabilidad, 0)), razon: str(h.razon) }))
        .filter((h) => h.nombre),
      evidencias: arr(rt.evidencias)
        .map(obj)
        .map((x) => ({ dato: str(x.dato), interpretacion: str(x.interpretacion) }))
        .filter((x) => x.dato),
      advertencia: str(rt.advertencia, base.radarTercerosYAtencionDividida.advertencia),
    },
    mapaDeManipulacion: mapa,
    pronostico30Dias: {
      ghosting: g,
      enfriamiento: e,
      reconciliacion: rc,
      razonMatematica: str(p.razonMatematica, base.pronostico30Dias.razonMatematica),
    },
    protocoloDePoder: {
      dignidadFria: msg(pp.dignidadFria, base.protocoloDePoder.dignidadFria),
      espejoPsicologico: msg(pp.espejoPsicologico, base.protocoloDePoder.espejoPsicologico),
      cierreLetal: msg(pp.cierreLetal, base.protocoloDePoder.cierreLetal),
    },
  };
}

/** Recorta el expediente a lo que incluye el plan pagado. */
export function deliverForPlan(report: ForensicReport, plan: PlanId): DeliveredReport {
  if (plan === "simple") {
    return { veredictoEjecutivo: report.veredictoEjecutivo, pronostico30Dias: report.pronostico30Dias };
  }
  if (plan === "completa") {
    const { protocoloDePoder: _omit, ...rest } = report;
    void _omit;
    return rest;
  }
  return report;
}
