import { afterEach, describe, expect, it } from 'vitest';
import { getActiveCountry, getActiveCurrency, setActiveLocale, whatsappDigits } from './locale';
import { fmtMoney, waLink } from './utils';

afterEach(() => setActiveLocale('Ecuador', 'USD'));

describe('whatsappDigits — formato nacional → wa.me por país', () => {
  it('Ecuador: 09… → 5939…', () => {
    expect(whatsappDigits('0983175145', 'Ecuador')).toBe('593983175145');
  });
  it('México: 10 dígitos → 52…', () => {
    expect(whatsappDigits('33 1234 5678', 'México')).toBe('523312345678');
  });
  it('Colombia: móvil 3… → 57…', () => {
    expect(whatsappDigits('300 123 4567', 'Colombia')).toBe('573001234567');
  });
  it('Perú: móvil 9 dígitos → 51…', () => {
    expect(whatsappDigits('987 654 321', 'Perú')).toBe('51987654321');
  });
  it('con + ya es internacional: no se toca', () => {
    expect(whatsappDigits('+593 98 565 7880', 'México')).toBe('593985657880');
  });
  it('formato que no calza con el país: se deja tal cual', () => {
    expect(whatsappDigits('0983175145', 'Perú')).toBe('0983175145');
  });
});

describe('locale activo del workspace', () => {
  it('default Ecuador/USD y país desconocido cae a Ecuador', () => {
    setActiveLocale('Atlantis');
    expect(getActiveCountry()).toBe('Ecuador');
    expect(getActiveCurrency()).toBe('USD');
  });
  it('waLink usa el país del workspace', () => {
    setActiveLocale('Colombia');
    expect(waLink('3001234567')).toBe('https://wa.me/573001234567');
  });
  it('moneda del país si el workspace no la define', () => {
    setActiveLocale('México');
    expect(getActiveCurrency()).toBe('MXN');
    expect(fmtMoney(1500)).toContain('1,500');
  });
});
