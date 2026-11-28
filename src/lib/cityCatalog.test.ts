import { describe, expect, it } from 'vitest';
import { CITIES, cityByKey, citiesByTier, countriesInCatalog, citiesByCountry, defaultCityOrder } from './cityCatalog';

describe('cityCatalog — catálogo curado LATAM (Ecuador + México + Colombia + Perú)', () => {
  it('tiene las 27 ciudades de los 4 países', () => {
    expect(CITIES).toHaveLength(27);
  });

  it('quito y guayaquil son tier 1 Ecuador con PIB per cápita real', () => {
    const quito = cityByKey('quito');
    const gye = cityByKey('guayaquil');
    expect(quito?.tier).toBe(1);
    expect(quito?.country).toBe('Ecuador');
    expect(quito?.gdpPerCapita).toBe(9707);
    expect(quito?.zones).toContain('Cumbayá');
    expect(gye?.tier).toBe(1);
    expect(gye?.gdpPerCapita).toBe(9301);
    expect(gye?.zones).toContain('Samborondón');
  });

  it('los 4 países están en el catálogo', () => {
    expect(countriesInCatalog()).toEqual(['Ecuador', 'México', 'Colombia', 'Perú']);
  });

  it('citiesByCountry devuelve solo las de ese país', () => {
    const mx = citiesByCountry('México');
    expect(mx.map((c) => c.key)).toEqual([
      'mex-cdmx', 'mex-guadalajara', 'mex-monterrey',
      'mex-puebla', 'mex-queretaro', 'mex-merida', 'mex-tijuana',
    ]);
    expect(citiesByCountry('Colombia').map((c) => c.key)).toEqual([
      'col-bogota', 'col-medellin', 'col-cali', 'col-barranquilla', 'col-bucaramanga',
    ]);
    expect(citiesByCountry('Perú').map((c) => c.key)).toEqual(['per-lima', 'per-arequipa', 'per-trujillo']);
  });

  it('tier 1 son motores: Quito, Guayaquil, CDMX, GDL, MTY, Bogotá, Medellín, Lima', () => {
    expect(citiesByTier(1).map((c) => c.key)).toEqual([
      'quito', 'guayaquil',
      'mex-cdmx', 'mex-guadalajara', 'mex-monterrey',
      'col-bogota', 'col-medellin',
      'per-lima',
    ]);
  });

  it('defaultCityOrder: tier 1 → 2 → 3, orden estable', () => {
    const order = defaultCityOrder().map((c) => c.key);
    expect(order.slice(0, 2)).toEqual(['quito', 'guayaquil']);
    expect(order.indexOf('quito')).toBeLessThan(order.indexOf('cuenca'));
    expect(order.indexOf('cuenca')).toBeLessThan(order.indexOf('loja'));
    expect(order).toHaveLength(CITIES.length);
  });

  it('cityByKey desconocida → undefined', () => {
    expect(cityByKey('atlantis')).toBeUndefined();
  });
});