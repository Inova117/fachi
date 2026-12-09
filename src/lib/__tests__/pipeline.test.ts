import { describe, expect, it } from "vitest";
import { buildDemoReport } from "@/lib/demoReport";
import { computeTelemetry, sleepOverlap } from "@/lib/forensicMetrics";
import { ALIAS_ME, ALIAS_THEM, createScrubber } from "@/lib/piiScrubber";
import { buildReportRequest, coerceReport, deliverForPlan } from "@/lib/report";
import { getSampleChatText, SAMPLE_ME, SAMPLE_THEM } from "@/lib/sampleChat";
import { parseWhatsAppText } from "@/lib/whatsappParser";

const chat = parseWhatsAppText(getSampleChatText());
const t = computeTelemetry(chat, SAMPLE_ME);

describe("chat de ejemplo", () => {
  it("pasa por el parser real", () => {
    expect(chat.format).toBe("android");
    expect(chat.messages.length).toBeGreaterThan(380);
    expect(chat.participants.map((p) => p.name).sort()).toEqual([SAMPLE_THEM, SAMPLE_ME].sort());
  });

  it("detecta la ventana fantasma de fin de semana", () => {
    expect(t.fantasma.detected).toBe(true);
    expect(t.fantasma.slotLabel).toContain("viernes y sábados");
    expect(t.fantasma.multiplier).toBeGreaterThan(5);
    expect(t.fantasma.deletedByThem).toBeGreaterThan(0);
  });

  it("detecta el quiebre, las inversiones de culpa y el coqueteo", () => {
    expect(t.cambio.type).toBe("drop");
    expect(t.eventos.darvoCount).toBe(3);
    expect(t.coqueteo.mirrored).toContain("literal");
    expect(t.coqueteo.score).toBeGreaterThan(50);
    expect(t.dignidad.ratio).toBeGreaterThan(1);
  });

  it("extrae episodios de 8 a 12 mensajes, máximo 20", () => {
    expect(t.episodios.length).toBeGreaterThan(5);
    expect(t.episodios.length).toBeLessThanOrEqual(20);
    for (const e of t.episodios) {
      expect(e.messages.length).toBeGreaterThanOrEqual(8);
      expect(e.messages.length).toBeLessThanOrEqual(12);
    }
    expect(t.episodios.filter((e) => e.type === "darvo")).toHaveLength(3);
  });

  it("los porcentajes del pronóstico suman 100", () => {
    const p = t.pronostico;
    expect(p.ghosting + p.enfriamiento + p.reconciliacion).toBe(100);
  });
});

describe("ventana de sueño", () => {
  it("descuenta 01:30-07:00 de una espera nocturna", () => {
    const a = new Date(2026, 11, 9, 23, 0).getTime();
    const b = new Date(2026, 11, 10, 9, 0).getTime();
    expect(sleepOverlap(a, b)).toBe(5.5 * 3600_000);
    expect(sleepOverlap(new Date(2026, 11, 9, 10, 0).getTime(), new Date(2026, 11, 9, 12, 0).getTime())).toBe(0);
  });
});

describe("anonimización", () => {
  const s = createScrubber("Vale", "Diego Andrade", ["Fernanda"]);

  it("cambia nombres por alias y tapa datos de contacto", () => {
    const out = s.scrub(
      "Diego Andrade me dijo (soy Vale) que escriba al +593 99 123 4567 o a diego.a@mail.com, ver https://insta.com/diego y cédula 1712345678. Tarjeta 4111 1111 1111 1111. Fernanda sabe.",
    );
    expect(out).not.toMatch(/Diego|Andrade|Vale|Fernanda/);
    expect(out).not.toMatch(/\d{4,}/);
    expect(out).toContain(ALIAS_THEM);
    expect(out).toContain(ALIAS_ME);
    expect(out).toContain("[TEL_OCULTO]");
    expect(out).toContain("[EMAIL_OCULTO]");
    expect(out).toContain("[URL_OCULTA]");
    expect(out).toContain("SUJETO_3");
  });

  it("no toca palabras que solo contienen el nombre", () => {
    expect(s.scrub("no vale la pena, equivale a nada")).toBe(`no ${ALIAS_ME} la pena, equivale a nada`);
  });

  it("restituye los nombres al volver", () => {
    expect(s.rehydrateDeep({ a: [`${ALIAS_THEM} le escribe a ${ALIAS_ME}`] })).toEqual({ a: ["Diego le escribe a Vale"] });
  });

  it("la petición a la IA no contiene nombres reales", () => {
    const req = buildReportRequest(t, s, "completa");
    const json = JSON.stringify(req);
    expect(json).not.toMatch(/Diego|Andrade|Vale\b/);
    expect(req.episodios.length).toBe(t.episodios.length);
    expect(json.length).toBeLessThan(200_000);
  });
});

describe("expediente", () => {
  const s = createScrubber(SAMPLE_ME, SAMPLE_THEM);
  const req = buildReportRequest(t, s, "detective");
  const demo = buildDemoReport(req);

  it("la demo se arma con las métricas reales", () => {
    expect(demo.mapaDeManipulacion.length).toBeGreaterThan(2);
    expect(demo.radarTercerosYAtencionDividida.nivelAnomalia).not.toBe("bajo");
    expect(demo.radarTercerosYAtencionDividida.hipotesis.reduce((a, h) => a + h.probabilidad, 0)).toBeGreaterThan(97);
  });

  it("completa y normaliza una respuesta incompleta del modelo", () => {
    const r = coerceReport({ veredictoEjecutivo: "x", pronostico30Dias: { ghosting: 80, enfriamiento: 40, reconciliacion: 40 } }, demo);
    expect(r.veredictoEjecutivo).toBe("x");
    const p = r.pronostico30Dias;
    expect(p.ghosting + p.enfriamiento + p.reconciliacion).toBe(100);
    expect(p.ghosting).toBe(50);
    expect(r.protocoloDePoder.cierreLetal.mensaje).toBe(demo.protocoloDePoder.cierreLetal.mensaje);
  });

  it("entrega solo lo que incluye cada plan", () => {
    expect(Object.keys(deliverForPlan(demo, "simple")).sort()).toEqual(["pronostico30Dias", "veredictoEjecutivo"]);
    expect(deliverForPlan(demo, "completa").protocoloDePoder).toBeUndefined();
    expect(deliverForPlan(demo, "detective").protocoloDePoder).toBeDefined();
  });
});
