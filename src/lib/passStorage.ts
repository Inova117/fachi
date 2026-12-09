/**
 * Persistencia ligera en localStorage del "Pase Detective" (3 chats) sin pedir
 * registro ni contraseña. El estado real de créditos siempre se valida en backend.
 */
import type { PlanId } from "./pricing";

export interface SavedPass {
  code: string;
  plan: PlanId;
  creditsTotal: number;
  creditsRemaining: number;
  updatedAt: number;
}

const STORAGE_KEY = "fachi_detective_pass_v1";
export const PASS_CODE_RE = /^FCH-[A-Z0-9]{4}$/;

/** Normaliza entradas del usuario: quita espacios, pasa a mayúsculas y formatea FCH-XXXX. */
export function normalizePassCode(input: string): string {
  const clean = input.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (clean.startsWith("FCH") && clean.length === 7) {
    return `FCH-${clean.slice(3)}`;
  }
  return input.trim().toUpperCase();
}

export function isValidPassFormat(code: string): boolean {
  return PASS_CODE_RE.test(normalizePassCode(code));
}

export function loadSavedPass(): SavedPass | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as Partial<SavedPass> | null;
    if (
      !p ||
      typeof p.code !== "string" ||
      !PASS_CODE_RE.test(p.code) ||
      typeof p.creditsTotal !== "number" ||
      typeof p.creditsRemaining !== "number"
    ) {
      return null;
    }
    return {
      code: p.code,
      plan: p.plan === "simple" || p.plan === "completa" || p.plan === "detective" ? p.plan : "detective",
      creditsTotal: Math.max(1, Math.round(p.creditsTotal)),
      creditsRemaining: Math.max(0, Math.round(p.creditsRemaining)),
      updatedAt: typeof p.updatedAt === "number" ? p.updatedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

export function savePass(pass: Omit<SavedPass, "updatedAt">): SavedPass {
  const record: SavedPass = { ...pass, updatedAt: Date.now() };
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(record));
    } catch {
      // Modo privado o cuota llena: seguimos funcionando en memoria.
    }
  }
  return record;
}

export function clearSavedPass(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}
