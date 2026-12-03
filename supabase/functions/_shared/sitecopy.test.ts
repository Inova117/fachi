import { describe, expect, it } from 'vitest';
import { copyMessages, pickReviews, sanitizeCopy, shortAuthor } from './sitecopy';

describe('shortAuthor', () => {
  it('nombre + inicial', () => {
    expect(shortAuthor('Sergio Gomez')).toBe('Sergio G.');
    expect(shortAuthor('maría josé de la ñústez')).toBe('María Ñ.');
    expect(shortAuthor('JOSE XIMENEZ')).toBe('Jose X.');
    expect(shortAuthor('Ana')).toBe('Ana');
    expect(shortAuthor('')).toBe('Cliente');
  });
});

describe('pickReviews', () => {
  const r = (rating: number, text: string, name = 'Luis Pérez') => ({ rating, text, author: { name } });
  it('solo 4-5★, con texto útil, sin links/teléfonos ni duplicados', () => {
    const out = pickReviews([
      r(5, 'Siempre llevo mi carro donde Alex, mecánico de confianza y honrado. Recomendado.'),
      r(5, 'Excelente'),                                              // muy corta
      r(2, 'Pésimo servicio, me cobraron de más y tardaron una semana.'), // mala
      r(5, 'Escríbanme a mi web www.spam.com para ofertas increíbles hoy'), // link
      r(4, 'Buen trabajo, llamen al 3001234567 que atienden rápido siempre'), // teléfono
      r(5, 'Siempre llevo mi carro donde Alex, mecánico de confianza y honrado. Recomendado.', 'Otro'), // duplicada
      r(4, 'Muy transparentes con los precios y entregaron el carro a tiempo.'),
    ]);
    expect(out.map((x) => x.rating)).toEqual([5, 4]);
    expect(out[0].author).toBe('Luis P.');
  });
});

describe('copyMessages', () => {
  it('incluye reglas anti-invención y las reseñas', () => {
    const m = copyMessages({ name: 'Taller A&C', category: 'Taller mecánico', city: 'Medellín', nicheLabel: 'Taller mecánico', rating: 4.9, reviewCount: 69, reviews: [{ author: 'S. G.', rating: 5, text: 'Mecánico honrado', date: null }] });
    expect(m[0].content).toContain('no inventes datos');
    expect(m[1].content).toContain('Medellín');
    expect(m[1].content).toContain('(5★) Mecánico honrado');
  });
});

describe('sanitizeCopy', () => {
  const ok = {
    heroTitle: 'El taller de confianza en Medellín', heroText: 'Diagnóstico honesto y precios claros.',
    highlights: ['Honestidad', 'Precios claros', 'Entrega a tiempo'],
    services: [{ title: 'Frenos', text: 'Revisión completa.' }, { title: 'Motor', text: 'Reparación.' }, { title: 'Aceite', text: 'Cambio rápido.' }],
    aboutTitle: 'Somos A&C', aboutText: 'Clientes que vuelven por la confianza.', finalTitle: '¿Tu carro necesita revisión?',
  };
  it('acepta JSON envuelto en texto', () => {
    expect(sanitizeCopy(`Aquí está:\n${JSON.stringify(ok)}\nListo`)?.heroTitle).toBe('El taller de confianza en Medellín');
  });
  it('quita HTML y recorta lo largo', () => {
    const c = sanitizeCopy({ ...ok, heroTitle: '<b>Hola</b> mundo', aboutText: 'palabra '.repeat(100) });
    expect(c?.heroTitle).toBe('Hola mundo');
    expect(c!.aboutText.length).toBeLessThanOrEqual(361);
    expect(c!.aboutText.endsWith('…')).toBe(true);
  });
  it('descarta campos con links o teléfonos', () => {
    expect(sanitizeCopy({ ...ok, heroTitle: 'Visita www.otro.com' })).toBeNull();
  });
  it('null si falta algo o no es JSON', () => {
    expect(sanitizeCopy('no json')).toBeNull();
    expect(sanitizeCopy({ ...ok, services: [] })).toBeNull();
  });
});
