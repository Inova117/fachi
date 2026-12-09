/**
 * Almacén de códigos "Pase Detective" (`FCH-XXXX`, 3 chats) y sesiones pagadas.
 *
 * Persistencia en producción (Vercel): Upstash Redis (`@upstash/redis`) usando
 * `UPSTASH_REDIS_REST_URL` y `UPSTASH_REDIS_REST_TOKEN`.
 *
 * Fallback automático a memoria ÚNICAMENTE cuando `NODE_ENV !== "production"`
 * y faltan las variables de Upstash (desarrollo local y tests). En producción
 * sin Upstash falla de forma explícita para no perder pases pagados en cold starts.
 */
import crypto from "node:crypto";
import { Redis } from "@upstash/redis";
import type { PlanId } from "../pricing";
import { normalizePassCode, PASS_CODE_RE } from "../passStorage";

export interface PassRecord {
  code: string;
  plan: PlanId;
  creditsTotal: number;
  creditsRemaining: number;
  /** Huellas de chats ya desbloqueados con este pase (evita descontar doble en recargas). */
  unlockedFingerprints: string[];
  createdAt: string;
  updatedAt: string;
  sessionId?: string;
  orderId?: string;
}

export interface PaidSessionRecord {
  sessionId: string;
  orderId?: string;
  plan: PlanId;
  chatFingerprint?: string;
  passCode?: string;
  paidAt: string;
}

export interface PublicPassInfo {
  code: string;
  plan: PlanId;
  creditsTotal: number;
  creditsRemaining: number;
}

export type ConsumePassResult =
  | { ok: true; pass: PublicPassInfo; consumed: boolean }
  | { ok: false; reason: "not_found" | "exhausted" };

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const PASS_TTL_SEC = 60 * 60 * 24 * 365; // 1 año
const SESSION_TTL_SEC = 60 * 60 * 24 * 90; // 90 días

const passKey = (code: string) => `fachi:pass:${code}`;
const sessionPassKey = (id: string) => `fachi:session-pass:${id}`;
const paidSessionKey = (id: string) => `fachi:paid-session:${id}`;

interface KVBackend {
  get<T>(key: string): Promise<T | null>;
  set<T>(key: string, value: T, exSec: number): Promise<void>;
}

const memoryStore = new Map<string, string>();

const memoryBackend: KVBackend = {
  async get<T>(key: string): Promise<T | null> {
    const raw = memoryStore.get(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  },
  async set<T>(key: string, value: T): Promise<void> {
    memoryStore.set(key, JSON.stringify(value));
  },
};

let cachedRedisKey = "";
let cachedRedisClient: Redis | null = null;

function getRedisClient(): Redis | null {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) return null;
  const key = `${url}|${token}`;
  if (cachedRedisClient && cachedRedisKey === key) return cachedRedisClient;
  cachedRedisClient = new Redis({ url, token });
  cachedRedisKey = key;
  return cachedRedisClient;
}

function getBackend(): KVBackend {
  const redis = getRedisClient();
  if (redis) {
    return {
      async get<T>(key: string): Promise<T | null> {
        const val = await redis.get<T>(key);
        return val ?? null;
      },
      async set<T>(key: string, value: T, exSec: number): Promise<void> {
        await redis.set(key, value, { ex: exSec });
      },
    };
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "Upstash Redis no está configurado en producción. Define UPSTASH_REDIS_REST_URL y UPSTASH_REDIS_REST_TOKEN.",
    );
  }
  return memoryBackend;
}

/** Cola por código/proceso para evitar carreras locales en modo memoria. */
let localMutex: Promise<void> = Promise.resolve();
function withLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = localMutex.then(fn, fn);
  localMutex = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

/** Solo para tests: limpia el fallback en memoria. */
export function resetMemoryPassStore(): void {
  memoryStore.clear();
}

export function isUpstashConfigured(): boolean {
  return Boolean(process.env.UPSTASH_REDIS_REST_URL?.trim() && process.env.UPSTASH_REDIS_REST_TOKEN?.trim());
}

export function generatePassCode(): string {
  const bytes = crypto.randomBytes(4);
  let suffix = "";
  for (let i = 0; i < 4; i++) {
    suffix += ALPHABET[bytes[i] % ALPHABET.length];
  }
  return `FCH-${suffix}`;
}

export function toPublicPass(record: PassRecord): PublicPassInfo {
  return {
    code: record.code,
    plan: record.plan,
    creditsTotal: record.creditsTotal,
    creditsRemaining: record.creditsRemaining,
  };
}

/**
 * Crea un nuevo Pase Detective (`FCH-XXXX`) con 3 créditos por defecto.
 * Idempotente por `sessionId` y `orderId`: múltiples llamadas (webhook + retorno
 * de checkout) siempre devuelven el mismo pase sin duplicar créditos.
 */
export async function createPass(opts?: {
  plan?: PlanId;
  credits?: number;
  sessionId?: string;
  orderId?: string;
}): Promise<PassRecord> {
  return withLock(async () => {
    const kv = getBackend();
    const lookupIds = [opts?.sessionId, opts?.orderId].filter((x): x is string => Boolean(x?.trim()));

    for (const id of lookupIds) {
      const existingCode = await kv.get<string>(sessionPassKey(id));
      if (existingCode) {
        const existing = await kv.get<PassRecord>(passKey(existingCode));
        if (existing) {
          // Vincular también el segundo identificador (ej. orderId) si aún no existía.
          for (const otherId of lookupIds) {
            await kv.set(sessionPassKey(otherId), existing.code, PASS_TTL_SEC);
          }
          return existing;
        }
      }
    }

    const credits = Math.max(1, Math.round(opts?.credits ?? 3));
    const plan: PlanId = opts?.plan ?? "detective";
    let code = generatePassCode();
    for (let i = 0; i < 20; i++) {
      const clash = await kv.get<PassRecord>(passKey(code));
      if (!clash) break;
      code = generatePassCode();
    }

    const now = new Date().toISOString();
    const record: PassRecord = {
      code,
      plan,
      creditsTotal: credits,
      creditsRemaining: credits,
      unlockedFingerprints: [],
      createdAt: now,
      updatedAt: now,
      ...(opts?.sessionId ? { sessionId: opts.sessionId } : {}),
      ...(opts?.orderId ? { orderId: opts.orderId } : {}),
    };

    await kv.set(passKey(code), record, PASS_TTL_SEC);
    for (const id of lookupIds) {
      await kv.set(sessionPassKey(id), code, PASS_TTL_SEC);
    }
    return record;
  });
}

export async function getPass(rawCode: string): Promise<PassRecord | null> {
  const code = normalizePassCode(rawCode);
  if (!PASS_CODE_RE.test(code)) return null;
  const kv = getBackend();
  return kv.get<PassRecord>(passKey(code));
}

export async function getPassBySession(sessionOrOrderId: string): Promise<PassRecord | null> {
  const id = sessionOrOrderId.trim();
  if (!id) return null;
  const kv = getBackend();
  const code = await kv.get<string>(sessionPassKey(id));
  if (!code) return null;
  return kv.get<PassRecord>(passKey(code));
}

/**
 * Consume 1 crédito de un pase `FCH-XXXX` (`3 → 2 → 1 → 0`).
 * Si `chatFingerprint` ya fue desbloqueado por este pase, NO descuenta otro crédito.
 */
export async function consumePassCredit(rawCode: string, chatFingerprint?: string): Promise<ConsumePassResult> {
  const code = normalizePassCode(rawCode);
  if (!PASS_CODE_RE.test(code)) return { ok: false, reason: "not_found" };
  return withLock(async () => {
    const kv = getBackend();
    const record = await kv.get<PassRecord>(passKey(code));
    if (!record) return { ok: false, reason: "not_found" };

    const fp = chatFingerprint?.trim().slice(0, 64);
    if (fp && record.unlockedFingerprints.includes(fp)) {
      return { ok: true, pass: toPublicPass(record), consumed: false };
    }
    if (record.creditsRemaining <= 0) {
      return { ok: false, reason: "exhausted" };
    }

    const updated: PassRecord = {
      ...record,
      creditsRemaining: Math.max(0, record.creditsRemaining - 1),
      unlockedFingerprints: fp ? [...record.unlockedFingerprints, fp] : record.unlockedFingerprints,
      updatedAt: new Date().toISOString(),
    };
    await kv.set(passKey(code), updated, PASS_TTL_SEC);
    return { ok: true, pass: toPublicPass(updated), consumed: true };
  });
}

/**
 * Persiste una sesión pagada confirmada (para los 3 planes) indexada por
 * `sessionId` (checkout_id) y opcionalmente `orderId`.
 */
export async function recordPaidSession(input: {
  sessionId: string;
  orderId?: string;
  plan: PlanId;
  chatFingerprint?: string;
  passCode?: string;
}): Promise<PaidSessionRecord> {
  const kv = getBackend();
  const existing = await kv.get<PaidSessionRecord>(paidSessionKey(input.sessionId));
  const record: PaidSessionRecord = {
    sessionId: input.sessionId,
    orderId: input.orderId ?? existing?.orderId,
    plan: input.plan,
    chatFingerprint: input.chatFingerprint ?? existing?.chatFingerprint,
    passCode: input.passCode ?? existing?.passCode,
    paidAt: existing?.paidAt ?? new Date().toISOString(),
  };
  await kv.set(paidSessionKey(input.sessionId), record, SESSION_TTL_SEC);
  if (input.orderId && input.orderId !== input.sessionId) {
    await kv.set(paidSessionKey(input.orderId), record, SESSION_TTL_SEC);
  }
  return record;
}

export async function getPaidSession(sessionOrOrderId: string): Promise<PaidSessionRecord | null> {
  const id = sessionOrOrderId.trim();
  if (!id) return null;
  const kv = getBackend();
  return kv.get<PaidSessionRecord>(paidSessionKey(id));
}
