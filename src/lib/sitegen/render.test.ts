import { describe, expect, it } from 'vitest';
import { pickNiche } from './niches';
import { displayName, formatMoney, phoneDigits, renderSite, safePaymentUrl, safeUrl } from './render';

const base = {
  name: 'Dental Artex Dentista en Guadalajara zona joyas del nilo',
  category: 'Dentista', city: 'Guadalajara', address: 'Av. Manuel Acuña 3184',
  phone: '+52 33 1283 6043', rating: 4.9, reviewCount: 249,
  image: 'https://lh3.googleusercontent.com/x=w408', lat: 20.67, lng: -103.39,
  hours: [[{ open: '09:00', close: '20:00' }], [], [], [], [], [{ open: '09:00', close: '14:00' }], null],
};

describe('pickNiche', () => {
  it.each([
    ['Dentista', 'dental'], ['Taller de reparación de automóviles', 'taller'], ['Restaurante', 'restaurante'],
    ['Barbería', 'belleza'], ['Salón de belleza', 'belleza'], ['Gimnasio', 'gimnasio'], ['Veterinario', 'veterinaria'],
    ['Abogado', 'legal'], ['Médico', 'salud'], ['Agencia inmobiliaria', 'inmobiliaria'], ['Cerrajero', 'hogar'],
    ['Tienda de regalos', 'generico'],
  ])('%s → %s', (cat, key) => {
    expect(pickNiche([cat]).key).toBe(key);
  });
  it('usa las categorías adicionales si la principal no encaja', () => {
    expect(pickNiche(['Tienda', 'Ortodoncista']).key).toBe('dental');
  });
});

describe('renderSite', () => {
  it('web completa con WhatsApp, llamada, horario, mapa y reseñas', () => {
    const { html, niche } = renderSite(base);
    expect(niche.key).toBe('dental');
    expect(html).toContain('<title>Dental Artex Dentista · Dentista en Guadalajara</title>');
    expect(html).toContain('https://wa.me/523312836043?text=');
    expect(html).toContain('tel:+523312836043');
    expect(html).toContain('249 reseñas en Google');
    expect(html).toContain('<span>Domingo</span><span><span class="closed">Cerrado</span>');
    expect(html).toContain('maps.google.com/maps?q=20.67,-103.39');
    expect(html).not.toContain('<script');
  });
  it('escapa datos de Google (sin inyección de HTML ni javascript:)', () => {
    const { html } = renderSite({ ...base, name: '<img src=x onerror=alert(1)>Evil', address: '"><script>alert(1)</script>', image: 'javascript:alert(1)' });
    expect(html).not.toContain('<script>alert');
    expect(html).not.toContain('<img src=x');
    expect(html).not.toContain('javascript:');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;Evil');
  });
  it('sin teléfono, foto, horario ni coordenadas sigue siendo una web válida', () => {
    const { html } = renderSite({ name: 'Ferretería Don Pepe', category: 'Ferretería' });
    expect(html).not.toContain('wa.me');
    expect(html).not.toContain('class="hours"');
    expect(html).toContain('hero-mono');
    expect(html).toContain('Ferretería Don Pepe');
  });
  it('modo vista previa: franja, noindex y tarjeta de WhatsApp (og)', () => {
    const { html } = renderSite(base, { preview: true });
    expect(html).toContain('class="pv-bar"');
    expect(html).toContain('<meta name="robots" content="noindex, nofollow">');
    expect(html).toContain('<meta property="og:image" content="https://lh3.googleusercontent.com/x=w408">');
    expect(renderSite(base).html).not.toContain('noindex');
  });
  it('usa los textos de la IA (escapados) y muestra testimonios reales', () => {
    const { html } = renderSite({
      ...base,
      copy: {
        heroTitle: 'El dentista que <b>te</b> escucha', heroText: 'Atención sin prisas.',
        highlights: ['Paciencia', 'Claridad', 'Puntualidad'],
        services: [{ title: 'Limpieza', text: 'x' }, { title: 'Ortodoncia', text: 'y' }, { title: 'Implantes', text: 'z' }],
        aboutTitle: 'Somos Artex', aboutText: 'Texto', finalTitle: '¿Agendamos?',
      },
      reviews: [{ author: 'Sergio G.', rating: 5, text: 'Muy honesto <script>x</script>' }, { author: 'Ana', rating: 3, text: 'meh' }],
    });
    expect(html).toContain('<h1>El dentista que &lt;b&gt;te&lt;/b&gt; escucha</h1>');
    expect(html).toContain('<h3>Ortodoncia</h3>');
    expect(html).not.toContain('Brackets y alineadores');
    expect(html).toContain('Lo que dicen nuestros clientes');
    expect(html).toContain('Sergio G. · Google');
    expect(html).not.toContain('<script>x');
    expect(html).not.toContain('meh');
  });
  it('copy incompleto cae a la plantilla del nicho', () => {
    const { html } = renderSite({ ...base, copy: { heroTitle: '', services: [{ title: 'Solo uno', text: 'x' }] } });
    expect(html).toContain('Tu sonrisa, en las mejores manos');
    expect(html).toContain('Brackets y alineadores');
    expect(html).not.toContain('Lo que dicen nuestros clientes');
  });
  it('vista previa con oferta: precio, hosting anual, pago https y formulario', () => {
    const { html } = renderSite(base, {
      preview: true, formAction: '/w/dr-x-abc',
      offer: { priceOnce: 250, hostingYearly: 60, currency: 'USD', paymentUrl: 'https://mpago.la/x', sellerName: 'Martín' },
    });
    expect(html).toContain('<a href="#quiero">Quiero esta web →</a>');
    expect(html).toContain('action="/w/dr-x-abc"');
    expect(html).toContain('name="empresa"'); // honeypot
    expect(html).toMatch(/US\$\s?250|USD\s?250/);
    expect(html).toContain('al año de hosting');
    expect(html).toContain('href="https://mpago.la/x"');
    expect(html).toContain('Martín te contactará');
  });
  it('link de pago no https no se muestra; sin precio no hay bloque de precio', () => {
    const { html } = renderSite(base, { preview: true, formAction: '/w/x', offer: { priceOnce: 100, paymentUrl: 'http://pago.com' } });
    expect(html).not.toContain('http://pago.com');
    expect(renderSite(base, { preview: true, formAction: '/w/x', offer: null }).html).not.toContain('class="price"');
  });
  it('estados del formulario y sin formulario fuera de la vista previa', () => {
    expect(renderSite(base, { preview: true, formAction: '/w/x', requestState: 'ok' }).html).toContain('Recibimos tu solicitud');
    expect(renderSite(base, { preview: true, formAction: '/w/x', requestState: 'invalid' }).html).toContain('Revisa tu nombre');
    expect(renderSite(base, { formAction: '/w/x' }).html).not.toContain('id="quiero"');
  });
  it('nicho forzado', () => {
    expect(renderSite(base, { nicheKey: 'salud' }).niche.key).toBe('salud');
  });
});

describe('helpers', () => {
  it('displayName recorta el relleno SEO de Google', () => {
    expect(displayName('Dental Artex Dentista en Guadalajara zona joyas')).toBe('Dental Artex Dentista');
    expect(displayName('Taller Pérez - Frenos y Suspensión')).toBe('Taller Pérez');
    expect(displayName('Café Luna')).toBe('Café Luna');
    expect(displayName('Dentista Guadalajara - Dr. Víctor Martínez', 'Guadalajara')).toBe('Dr. Víctor Martínez');
    expect(displayName('Dra. Manuela Castillo · Cirujano Maxilofacial', 'Quito')).toBe('Dra. Manuela Castillo');
    expect(displayName('Bastianelli Dental - Dentista Quito', 'Quito')).toBe('Bastianelli Dental');
    expect(displayName('Mecanico a domicilio Medellín', 'Medellín')).toBe('Mecanico a domicilio Medellín');
  });
  it('formatMoney y safePaymentUrl', () => {
    expect(formatMoney(0, 'USD')).toBeNull();
    expect(formatMoney(4500, 'MXN')).toMatch(/4[.,\s]?500/);
    expect(safePaymentUrl('https://paypal.me/x')).toBe('https://paypal.me/x');
    expect(safePaymentUrl('javascript:alert(1)')).toBeNull();
    expect(safePaymentUrl('http://x.com')).toBeNull();
  });
  it('phoneDigits y safeUrl', () => {
    expect(phoneDigits('+593 99 123 4567')).toBe('593991234567');
    expect(phoneDigits('123')).toBeNull();
    expect(safeUrl('data:text/html,x')).toBeNull();
    expect(safeUrl('https://a.com/x')).toBe('https://a.com/x');
  });
});
