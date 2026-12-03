import { describe, expect, it } from 'vitest';
import { followUpMessage, outreachMessage, whatsappLink } from './outreach';

const base = { business: 'Dentista Guadalajara - Dr. Víctor Martínez', city: 'Guadalajara', sellerName: 'Martín Gómez', link: 'https://app.test/w/dr-victor-abc' };

describe('outreachMessage', () => {
  it('sin web: nombre limpio, vendedor y link en su línea', () => {
    const m = outreachMessage({ ...base, webStatus: 'none' });
    expect(m).toContain('¿hablo con Dr. Víctor Martínez? Soy Martín.');
    expect(m).toContain('todavía no tienen página web');
    expect(m).toContain('\n\nhttps://app.test/w/dr-victor-abc\n\n');
  });
  it('solo redes y web propia cambian el motivo', () => {
    expect(outreachMessage({ ...base, webStatus: 'profile' })).toContain('solo los encuentran por redes');
    expect(outreachMessage({ ...base, webStatus: 'own' })).toContain('propuesta de página web renovada');
  });
  it('sin nombre de vendedor no inventa uno', () => {
    expect(outreachMessage({ ...base, sellerName: null })).not.toContain('Soy');
  });
  it('seguimiento', () => {
    expect(followUpMessage(base)).toContain('¿pudieron ver la página que les preparé para Dr. Víctor Martínez?');
  });
});

describe('whatsappLink', () => {
  it('codifica el texto y usa solo dígitos', () => {
    expect(whatsappLink('+57 604 361 1815', 'Hola ñ & ?')).toBe('https://wa.me/576043611815?text=Hola%20%C3%B1%20%26%20%3F');
    expect(whatsappLink(null, 'x')).toBeNull();
  });
});
