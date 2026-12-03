/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        // ── Identidad "calle" ────────────────────────────────────────────
        // brand  = verde HOJA (acciones) → 900 es PIZARRA (el pizarrón de
        //          menú de las fondas): menú lateral y tinta de marca.
        brand: {
          50: '#eef8f2',
          100: '#d6eee0',
          200: '#aedcc2',
          300: '#7cc29e',
          400: '#4aa57a',
          500: '#2c8c61',
          600: '#1e7a52',
          700: '#186244',
          800: '#154f38',
          900: '#123a2e',
          950: '#0a231b',
        },
        // surface = neutros con un toque verde (papel frío, no crema).
        surface: {
          0: '#ffffff',
          50: '#f7f9f7',
          100: '#eef2ee',
          200: '#dde4de',
          300: '#c3cdc5',
          400: '#8f9c93',
          500: '#66736a',
          600: '#4b574f',
          700: '#364039',
          800: '#232b26',
          900: '#18211d',
          950: '#0d1310',
        },
        // signal = amarillo MARQUESINA: solo para lo que importa
        // ("la vio", "la quiere", plata). Texto encima: surface-900.
        signal: {
          50: '#fff8e6',
          100: '#ffefc2',
          200: '#ffe08a',
          300: '#ffd15c',
          400: '#ffc53d',
          500: '#f2a900',
          600: '#c98600',
          700: '#8a5a00',
        },
        ladrillo: '#c2412d',
        // Lead temperature semantics
        frio: '#3b82f6',
        tibio: '#f59e0b',
        caliente: '#ef4444',
        reunion: '#8b5cf6',
        cliente: '#10b981',
        perdido: '#94a3b8',
        // Pipeline v2: acción-sobre-temperatura (funnel demo-first)
        'en-contacto': '#3b82f6',
        'demo-enviada': '#f59e0b',
        negociando: '#ef4444',
        reactivacion: '#14b8a6',
      },
      fontFamily: {
        sans: ['"Instrument Sans"', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
        display: ['"Bricolage Grotesque"', '"Instrument Sans"', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        // Bordes antes que sombras: la sombra queda para lo que flota.
        card: '0 1px 0 0 rgb(24 33 29 / 0.04)',
        'card-hover': '0 6px 16px -8px rgb(24 33 29 / 0.18)',
        pop: '0 18px 40px -12px rgb(13 19 16 / 0.35)',
      },
      borderRadius: {
        // Un radio por jerarquía: controles 10px, contenedores 14px, hojas 20px.
        lg: '0.625rem',
        xl: '0.875rem',
        '2xl': '1.25rem',
      },
      keyframes: {
        'fade-in': {
          '0%': { opacity: '0', transform: 'translateY(4px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        'scale-in': {
          '0%': { opacity: '0', transform: 'scale(0.97)' },
          '100%': { opacity: '1', transform: 'scale(1)' },
        },
      },
      animation: {
        'fade-in': 'fade-in 0.2s ease-out',
        'scale-in': 'scale-in 0.15s ease-out',
      },
    },
  },
  plugins: [require('@tailwindcss/forms')],
}
