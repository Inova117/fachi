"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { RotateCcw, Wrench } from "lucide-react";
import { computeTelemetry, type ForensicTelemetry } from "@/lib/forensicMetrics";
import { firstName, fmtDate } from "@/lib/format";
import { loadSavedPass, savePass, type SavedPass } from "@/lib/passStorage";
import { createScrubber, type Scrubber } from "@/lib/piiScrubber";
import type { PlanId } from "@/lib/pricing";
import { buildReportRequest, type ReportRequest, type ReportResponse } from "@/lib/report";
import { getSampleChatText, SAMPLE_ME } from "@/lib/sampleChat";
import {
  clearPendingCase,
  computeChatFingerprint,
  loadPendingCase,
  savePendingCase,
  type PersistedCase,
} from "@/lib/vaultStorage";
import { ChatParseError, parseWhatsAppFile, parseWhatsAppText, type ParsedChat } from "@/lib/whatsappParser";
import { ForensicConsole } from "./ForensicConsole";
import { ForensicReportView, type SimReply } from "./ForensicReportView";
import { IdentityModal } from "./IdentityModal";
import { Landing } from "./Landing";
import { LegalFooter } from "./LegalFooter";
import { PaywallSection } from "./PaywallSection";
import { ViralCards } from "./ViralCards";
import { Wordmark } from "./Wordmark";

type Stage = "landing" | "identity" | "console" | "results";

/** Modo Fundador: activo ÚNICAMENTE cuando `NEXT_PUBLIC_FOUNDER_MODE=true`. */
const FOUNDER_AVAILABLE = process.env.NEXT_PUBLIC_FOUNDER_MODE === "true";

const MIN_MESSAGES = 30;

function isValidPlanParam(v: string | null): v is PlanId {
  return v === "simple" || v === "completa" || v === "detective";
}

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export function FachiApp() {
  const [stage, setStage] = useState<Stage>("landing");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [chat, setChat] = useState<ParsedChat | null>(null);
  const [telemetry, setTelemetry] = useState<ForensicTelemetry | null>(null);
  const [otherParticipants, setOtherParticipants] = useState<string[]>([]);
  const [founder, setFounder] = useState(false);
  const [loadingPlan, setLoadingPlan] = useState<PlanId | null>(null);
  const [loadingPass, setLoadingPass] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);
  const [unlocked, setUnlocked] = useState<{ plan: PlanId; response: ReportResponse } | null>(null);
  const [savedPass, setSavedPass] = useState<SavedPass | null>(null);
  const [resumableCase, setResumableCase] = useState<PersistedCase | null>(null);
  const session = useRef<{ scrubber: Scrubber; request: ReportRequest; passCode?: string; sessionId?: string } | null>(
    null,
  );
  const reportRef = useRef<HTMLDivElement>(null);

  const buildCasePayload = useCallback(
    (t: ForensicTelemetry, others: string[], plan: PlanId): { scrubber: Scrubber; persisted: PersistedCase } => {
      const scrubber = createScrubber(t.meta.me, t.meta.them, others);
      const chatFingerprint = computeChatFingerprint(t);
      const request: ReportRequest = {
        ...buildReportRequest(t, scrubber, plan),
        chatFingerprint,
      };
      return {
        scrubber,
        persisted: {
          savedAt: Date.now(),
          telemetry: t,
          otherParticipants: others,
          scrubbedRequest: request,
          pendingPlan: plan,
          chatFingerprint,
        },
      };
    },
    [],
  );

  const executeReportUnlock = useCallback(
    async (opts: {
      t: ForensicTelemetry;
      others: string[];
      plan: PlanId;
      prebuiltRequest?: ReportRequest;
      passCode?: string;
      sessionId?: string;
      useFounder?: boolean;
      retryOn402?: boolean;
    }) => {
      const { t, others, plan, passCode, sessionId, useFounder, retryOn402 } = opts;
      const scrubber = createScrubber(t.meta.me, t.meta.them, others);
      const chatFingerprint = opts.prebuiltRequest?.chatFingerprint ?? computeChatFingerprint(t);
      const request: ReportRequest = opts.prebuiltRequest
        ? { ...opts.prebuiltRequest, plan, chatFingerprint }
        : { ...buildReportRequest(t, scrubber, plan), chatFingerprint };

      const reqHeaders: Record<string, string> = { "Content-Type": "application/json" };
      if (passCode) reqHeaders["x-fachi-pass"] = passCode;
      else if (sessionId) reqHeaders["x-fachi-session"] = sessionId;
      else if (useFounder) reqHeaders["x-fachi-founder"] = "1";

      // Si acabamos de recibir `success` del Polar Embedded Checkout, reintentamos brevemente
      // por si el estado del checkout o webhook tarda unos instantes en propagarse.
      const maxAttempts = retryOn402 ? 4 : 1;
      let res: Response | null = null;
      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        res = await fetch("/api/forensic-report", {
          method: "POST",
          headers: reqHeaders,
          body: JSON.stringify(request),
        });
        if (res.ok || res.status !== 402 || attempt === maxAttempts) break;
        await waitMs(1200);
      }

      if (!res || !res.ok) {
        const body = (await res?.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error ?? `Error ${res?.status ?? 500}`);
      }
      // Los nombres reales vuelven a aparecer solo aquí, en memoria del navegador.
      const response = scrubber.rehydrateDeep((await res.json()) as ReportResponse);
      if (response.pass) {
        setSavedPass(savePass(response.pass));
      }
      session.current = {
        scrubber,
        request,
        passCode: response.pass?.code ?? passCode,
        sessionId,
      };
      setUnlocked({ plan, response });
      requestAnimationFrame(() => reportRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
    },
    [],
  );

  // Al iniciar: carga el pase guardado en localStorage (y sincroniza créditos reales)
  // y recupera el chat de IndexedDB si el usuario vuelve de una pasarela o recargó en móvil.
  useEffect(() => {
    let active = true;

    const localPass = loadSavedPass();
    const syncPass = async () => {
      if (!localPass) return;
      if (active) setSavedPass(localPass);
      if (!navigator.onLine) return;
      try {
        const res = await fetch(`/api/pass?code=${encodeURIComponent(localPass.code)}`);
        if (!active) return;
        if (res.ok) {
          const fresh = (await res.json()) as Omit<SavedPass, "updatedAt">;
          setSavedPass(savePass(fresh));
        }
      } catch {
        // Sin conexión: mantenemos la caché local del pase.
      }
    };

    const hydrateVault = async () => {
      const params = new URLSearchParams(window.location.search);
      const pago = params.get("pago");
      const sessionId =
        params.get("session") || params.get("checkout_id") || params.get("session_id") || undefined;
      const planParam = params.get("plan");
      const persisted = await loadPendingCase();
      if (!active) return;

      if (pago && persisted) {
        window.history.replaceState({}, "", window.location.pathname);
        setTelemetry(persisted.telemetry);
        setOtherParticipants(persisted.otherParticipants);
        setStage("results");

        if (pago === "cancelado") {
          setPayError("Pago cancelado. Tu chat sigue guardado aquí, no hace falta volver a subirlo.");
          return;
        }

        if (pago === "ok") {
          const targetPlan: PlanId = isValidPlanParam(planParam) ? planParam : persisted.pendingPlan;
          setLoadingPlan(targetPlan);
          setPayError(null);
          try {
            await executeReportUnlock({
              t: persisted.telemetry,
              others: persisted.otherParticipants,
              plan: targetPlan,
              prebuiltRequest: persisted.scrubbedRequest,
              sessionId,
              retryOn402: true,
            });
          } catch (e) {
            setPayError(
              `Tu chat se recuperó correctamente, pero no pudimos confirmar el pago aún: ${
                e instanceof Error ? e.message : "intenta de nuevo"
              }`,
            );
          } finally {
            if (active) setLoadingPlan(null);
          }
          return;
        }
      }

      if (persisted) {
        setResumableCase(persisted);
      }
    };

    void syncPass();
    void hydrateVault();

    return () => {
      active = false;
    };
  }, [executeReportUnlock]);

  const reset = () => {
    setStage("landing");
    setChat(null);
    setTelemetry(null);
    setOtherParticipants([]);
    setUnlocked(null);
    setPayError(null);
    setError(null);
    setResumableCase(null);
    session.current = null;
    void clearPendingCase();
  };

  const analyze = (parsed: ParsedChat, me: string) => {
    const t = computeTelemetry(parsed, me);
    const others = parsed.participants.map((p) => p.name).filter((n) => n !== t.meta.me && n !== t.meta.them);
    setTelemetry(t);
    setOtherParticipants(others);
    setUnlocked(null);
    setPayError(null);
    setResumableCase(null);
    setStage("console");
    // Blindaje inmediato en IndexedDB: si el navegador recarga en móvil, el chat no se pierde.
    const { persisted } = buildCasePayload(t, others, "completa");
    void savePendingCase(persisted);
  };

  const accept = (parsed: ParsedChat, me?: string) => {
    if (parsed.participants.length < 2) {
      setError("En este chat solo escribe una persona. Necesitamos una conversación de dos.");
      return;
    }
    if (parsed.messages.length < MIN_MESSAGES) {
      setError(
        `Este chat tiene ${parsed.messages.length} mensajes. Con menos de ${MIN_MESSAGES} no hay patrones que medir.`,
      );
      return;
    }
    setChat(parsed);
    if (me) analyze(parsed, me);
    else setStage("identity");
  };

  const onFile = async (file: File) => {
    setBusy(true);
    setError(null);
    try {
      accept(await parseWhatsAppFile(file));
    } catch (e) {
      setError(
        e instanceof ChatParseError
          ? e.message
          : "No pudimos leer el archivo. Asegúrate de subir el .zip o .txt que exporta WhatsApp.",
      );
    } finally {
      setBusy(false);
    }
  };

  const onSample = () => {
    setError(null);
    accept(parseWhatsAppText(getSampleChatText(), "chat-de-ejemplo.txt"), SAMPLE_ME);
  };

  const onResumeCase = () => {
    if (!resumableCase) return;
    setTelemetry(resumableCase.telemetry);
    setOtherParticipants(resumableCase.otherParticipants);
    setUnlocked(null);
    setPayError(null);
    setResumableCase(null);
    setStage("results");
  };

  const onDiscardCase = () => {
    setResumableCase(null);
    void clearPendingCase();
  };

  const onConsoleDone = useCallback(() => setStage("results"), []);

  const unlock = async (plan: PlanId) => {
    if (!telemetry) return;
    setPayError(null);
    setLoadingPlan(plan);
    let keepLoading = false;
    try {
      // Guardar estado exacto (telemetría + episodios anonimizados + plan) en IndexedDB ANTES de pagar.
      const { persisted } = buildCasePayload(telemetry, otherParticipants, plan);
      await savePendingCase(persisted);

      if (!founder) {
        const res = await fetch("/api/checkout", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            plan,
            chatFingerprint: persisted.chatFingerprint,
            embedOrigin: window.location.origin,
          }),
        });
        if (!res.ok) {
          const errBody = (await res.json().catch(() => null)) as { message?: string; error?: string } | null;
          setPayError(
            res.status === 501
              ? (errBody?.message ?? "Los pagos todavía no están conectados.") +
                  (FOUNDER_AVAILABLE ? " Activa el Modo Fundador (arriba) para probar el expediente." : "")
              : errBody?.message ?? "No pudimos iniciar el pago. Intenta de nuevo.",
          );
          return;
        }

        const { url, sessionId } = (await res.json()) as {
          url: string;
          sessionId: string;
          embed?: boolean;
        };

        // Abrir Polar Embedded Checkout Overlay encima de la página.
        // Si el navegador bloquea el overlay, cae automáticamente a redirect con respaldo IndexedDB.
        try {
          const { PolarEmbedCheckout } = await import("@polar-sh/checkout/embed");
          const embed = await PolarEmbedCheckout.create(url, { theme: "dark" });
          keepLoading = true;
          let handledSuccess = false;

          embed.addEventListener("success", (event) => {
            event.preventDefault();
            if (handledSuccess) return;
            handledSuccess = true;
            embed.close();
            void (async () => {
              try {
                await executeReportUnlock({
                  t: telemetry,
                  others: otherParticipants,
                  plan,
                  prebuiltRequest: persisted.scrubbedRequest,
                  sessionId,
                  retryOn402: true,
                });
              } catch (e) {
                setPayError(
                  `Pago recibido, pero no pudimos desbloquear aún: ${
                    e instanceof Error ? e.message : "intenta recargar la página"
                  }`,
                );
              } finally {
                setLoadingPlan(null);
              }
            })();
          });

          embed.addEventListener("close", () => {
            if (!handledSuccess) {
              setLoadingPlan(null);
            }
          });
          return;
        } catch {
          window.location.assign(url);
          return;
        }
      }

      await executeReportUnlock({
        t: telemetry,
        others: otherParticipants,
        plan,
        prebuiltRequest: persisted.scrubbedRequest,
        useFounder: true,
      });
    } catch (e) {
      setPayError(
        navigator.onLine
          ? `No pudimos generar el expediente: ${e instanceof Error ? e.message : "error desconocido"}`
          : "Estás sin conexión. Las tarjetas funcionan sin internet; el expediente con IA necesita red.",
      );
    } finally {
      if (!keepLoading) setLoadingPlan(null);
    }
  };

  const unlockWithPass = async (code: string) => {
    if (!telemetry) return;
    setPayError(null);
    setLoadingPass(true);
    try {
      const check = await fetch(`/api/pass?code=${encodeURIComponent(code)}`);
      if (!check.ok) {
        const body = (await check.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error ?? "Código de pase no válido.");
      }
      const passInfo = (await check.json()) as Omit<SavedPass, "updatedAt">;
      setSavedPass(savePass(passInfo));

      const { persisted } = buildCasePayload(telemetry, otherParticipants, passInfo.plan);
      await savePendingCase(persisted);

      await executeReportUnlock({
        t: telemetry,
        others: otherParticipants,
        plan: passInfo.plan,
        prebuiltRequest: persisted.scrubbedRequest,
        passCode: passInfo.code,
      });
    } catch (e) {
      setPayError(
        navigator.onLine
          ? e instanceof Error
            ? e.message
            : "No pudimos validar tu pase."
          : "Necesitas conexión para validar tu código FCH-XXXX.",
      );
    } finally {
      setLoadingPass(false);
    }
  };

  const simulate = async (lastMessage: string): Promise<SimReply[]> => {
    const s = session.current;
    if (!s || !unlocked) throw new Error("Primero desbloquea el expediente.");
    const reqHeaders: Record<string, string> = { "Content-Type": "application/json" };
    if (s.passCode) reqHeaders["x-fachi-pass"] = s.passCode;
    else if (s.sessionId) reqHeaders["x-fachi-session"] = s.sessionId;
    else if (founder) reqHeaders["x-fachi-founder"] = "1";

    const res = await fetch("/api/reply-simulator", {
      method: "POST",
      headers: reqHeaders,
      body: JSON.stringify({
        ultimoMensaje: s.scrubber.scrub(lastMessage),
        diagnostico: s.scrubber.scrub(unlocked.response.report.veredictoEjecutivo),
        estiloObjetivo: s.request.estiloObjetivo,
      }),
    });
    if (!res.ok) throw new Error("No se pudo simular la respuesta. Intenta de nuevo.");
    const { respuestas } = (await res.json()) as { respuestas: SimReply[] };
    return s.scrubber.rehydrateDeep(respuestas);
  };

  return (
    <>
      {FOUNDER_AVAILABLE && (
        <div className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-line bg-ink/95 px-4 py-1.5 text-xs">
          <span className="flex items-center gap-1.5 text-ash">
            <Wrench className="size-3.5" aria-hidden />
            Modo Fundador
            <span className="hidden sm:inline">· simula el pago y llama a la IA de verdad</span>
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={founder}
            aria-label="Modo Fundador"
            onClick={() => setFounder((v) => !v)}
            className={`relative h-5 w-9 rounded-full transition-colors ${founder ? "bg-neon" : "bg-line"}`}
          >
            <span
              className={`absolute top-0.5 size-4 rounded-full bg-ink transition-[left] ${founder ? "left-[1.125rem]" : "left-0.5"}`}
            />
          </button>
        </div>
      )}

      <AnimatePresence mode="wait">
        {(stage === "landing" || stage === "identity") && (
          <motion.div key="landing" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <Landing
              onFile={onFile}
              onSample={onSample}
              busy={busy}
              error={error}
              savedPass={savedPass}
              resumableCase={resumableCase}
              onResumeCase={onResumeCase}
              onDiscardCase={onDiscardCase}
            />
            {stage === "identity" && chat && (
              <IdentityModal
                participants={chat.participants}
                totalMessages={chat.messages.length}
                onPick={(name) => analyze(chat, name)}
                onCancel={reset}
              />
            )}
          </motion.div>
        )}

        {stage === "console" && telemetry && chat && (
          <motion.div key="console" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <ForensicConsole telemetry={telemetry} systemMessages={chat.systemMessages} onDone={onConsoleDone} />
          </motion.div>
        )}

        {stage === "results" && telemetry && (
          <motion.main
            key="results"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="forensic-grid mx-auto w-full max-w-md pb-16 pt-6"
          >
            <header className="flex items-center justify-between px-5">
              <Wordmark />
              <button type="button" onClick={reset} className="flex items-center gap-1.5 text-sm text-ash hover:text-bone">
                <RotateCcw className="size-4" aria-hidden />
                Otro chat
              </button>
            </header>
            <div className="mt-6 px-5">
              <p className="label text-ash">
                {fmtDate(telemetry.meta.firstTs)} — {fmtDate(telemetry.meta.lastTs)}
              </p>
              <h1 className="mt-1 font-display text-[2rem] font-extrabold leading-none text-bone">
                Tú y {firstName(telemetry.meta.them)}
              </h1>
              <p className="mt-2 text-ash">
                {telemetry.meta.totalMessages.toLocaleString("es")} mensajes en {telemetry.meta.days} días.
                {telemetry.meta.otherParticipants > 0 && " Es un grupo: solo medimos a ustedes dos."}
              </p>
            </div>

            <div className="mt-8">
              <ViralCards t={telemetry} />
            </div>

            <div ref={reportRef} className="mt-12 scroll-mt-12">
              {unlocked ? (
                <ForensicReportView
                  telemetry={telemetry}
                  response={unlocked.response}
                  plan={unlocked.plan}
                  savedPass={savedPass}
                  onSimulate={simulate}
                />
              ) : (
                <PaywallSection
                  t={telemetry}
                  founder={founder}
                  loadingPlan={loadingPlan}
                  loadingPass={loadingPass}
                  error={payError}
                  savedPass={savedPass}
                  onUnlock={unlock}
                  onUnlockWithPass={unlockWithPass}
                />
              )}
            </div>

            <LegalFooter compact />
          </motion.main>
        )}
      </AnimatePresence>
    </>
  );
}
