/**
 * Bóveda local en IndexedDB para blindar el flujo pre-pago.
 *
 * Antes de redirigir a cualquier pasarela de pago (Stripe, MercadoPago, dLocal),
 * guardamos `ForensicTelemetry` y la petición ya anonimizada (`ReportRequest`)
 * en IndexedDB del navegador. Si el móvil recarga la pestaña o la pasarela
 * redirige de vuelta con `?pago=ok`, el usuario recupera su chat exacto sin
 * volver a subir el .zip.
 */
import type { ForensicTelemetry } from "./forensicMetrics";
import type { PlanId } from "./pricing";
import type { ReportRequest } from "./report";

const DB_NAME = "fachi_vault_v1";
const DB_VERSION = 1;
const STORE = "cases";
const KEY = "current";
/** Caducidad de seguridad: 24 horas en el dispositivo del usuario. */
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

export interface PersistedCase {
  savedAt: number;
  telemetry: ForensicTelemetry;
  /** Participantes extra (si fue grupo) para reconstruir el scrubber al volver. */
  otherParticipants: string[];
  /** Petición ya anonimizada lista para POST /api/forensic-report. */
  scrubbedRequest: ReportRequest;
  /** Plan elegido justo antes de salir al checkout. */
  pendingPlan: PlanId;
  /** Huella sin PII del chat para evitar doble descuento de créditos. */
  chatFingerprint: string;
}

/** Huella determinista del chat sin ningún dato personal identificable. */
export function computeChatFingerprint(t: ForensicTelemetry): string {
  const raw = [
    t.meta.firstTs,
    t.meta.lastTs,
    t.meta.totalMessages,
    t.meta.myMessages,
    t.meta.theirMessages,
    t.meta.myWords,
    t.meta.theirWords,
    t.migajero.score,
  ].join("|");
  // FNV-1a 32-bit doble en hex (corto, sin dependencias, sin PII).
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < raw.length; i++) {
    const c = raw.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, "0")}${(h2 >>> 0).toString(16).padStart(8, "0")}`;
}

function openVault(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || !("indexedDB" in window)) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) {
          db.createObjectStore(STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function savePendingCase(data: PersistedCase): Promise<boolean> {
  const db = await openVault();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(data, KEY);
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
      tx.onabort = () => {
        db.close();
        resolve(false);
      };
    } catch {
      db.close();
      resolve(false);
    }
  });
}

export async function loadPendingCase(): Promise<PersistedCase | null> {
  const db = await openVault();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, "readonly");
      const req = tx.objectStore(STORE).get(KEY);
      req.onsuccess = () => {
        const val = req.result as PersistedCase | undefined;
        db.close();
        if (!val || typeof val.savedAt !== "number" || Date.now() - val.savedAt > MAX_AGE_MS) {
          if (val) void clearPendingCase();
          resolve(null);
          return;
        }
        if (!val.telemetry || !val.scrubbedRequest) {
          resolve(null);
          return;
        }
        resolve(val);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export async function clearPendingCase(): Promise<void> {
  const db = await openVault();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).delete(KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}
