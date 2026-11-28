import { defineConfig } from 'vitest/config';

// Vitest cubre SOLO la app (src/). ZerionScraperAI tiene sus propios tests con
// el runner de Node (node:test) — no mezclar runners en una misma corrida.
export default defineConfig({
  test: {
    // + lógica pura compartida de las edge functions (sin APIs de Deno).
    include: ['src/**/*.test.{ts,tsx}', 'supabase/functions/_shared/**/*.test.ts'],
  },
});
