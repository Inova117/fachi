import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { classifyWeb, cleanCity, countryCode, countryFromLocation, mapMapsRow, toE164 } from './places';

describe('classifyWeb', () => {
  it('web propia', () => {
    expect(classifyWeb('http://dentalartex.com/')).toEqual({ webStatus: 'own', website: 'http://dentalartex.com/', profileUrl: null });
    expect(classifyWeb('tallerperez.com.co').webStatus).toBe('own');
  });
  it.each(['https://www.facebook.com/tallerX', 'instagram.com/dentista', 'https://wa.me/593999', 'https://linktr.ee/x',
    'https://www.doctoralia.com.mx/dr-x', 'https://www.rappi.com.ec/r/1', 'https://x.business.site'])('perfil: %s', (u) => {
    expect(classifyWeb(u).webStatus).toBe('profile');
  });
  it('vacío o inválido → sin web', () => {
    expect(classifyWeb(null).webStatus).toBe('none');
    expect(classifyWeb('  ').webStatus).toBe('none');
  });
});

describe('cleanCity', () => {
  it('quita barrios y prefijos', () => {
    expect(cleanCity('Medellín, Laureles, Medellín')).toBe('Medellín');
    expect(cleanCity('Cercado De Arequipa')).toBe('Arequipa');
    expect(cleanCity(null)).toBeNull();
  });
});

describe('countryFromLocation', () => {
  it('ciudad conocida o país escrito; si no, null (usa el del workspace)', () => {
    expect(countryFromLocation('Medellín')).toBe('co');
    expect(countryFromLocation('Lima, Perú')).toBe('pe');
    expect(countryFromLocation('Guadalajara, México')).toBe('mx');
    expect(countryFromLocation('Quito')).toBe('ec');
    expect(countryFromLocation('Santiago, Chile')).toBe('cl');
    expect(countryFromLocation('Cali, Colombia')).toBe('co');
    expect(countryFromLocation('Barrio Laureles, Medellín')).toBe('co');
    expect(countryFromLocation('Pueblito Inventado')).toBeNull();
    expect(countryFromLocation('')).toBeNull();
  });
});

describe('toE164', () => {
  it('formato nacional → internacional según el país de la búsqueda', () => {
    expect(toE164('(604) 3611815', 'co')).toBe('+576043611815');
    expect(toE164('322 6979886', 'co')).toBe('+573226979886');
    expect(toE164('099 123 4567', 'ec')).toBe('+593991234567');
    expect(toE164('959 599 989', 'pe')).toBe('+51959599989');
    expect(toE164('33 4511 1233', 'mx')).toBe('+523345111233');
  });
  it('respeta los que ya traen código', () => {
    expect(toE164('+57 604 3611815', 'ec')).toBe('+576043611815');
    expect(toE164('593991234567', 'ec')).toBe('+593991234567');
  });
  it('vacío o corto → null', () => {
    expect(toE164('', 'co')).toBeNull();
    expect(toE164('123', 'co')).toBeNull();
  });
});

describe('countryCode', () => {
  it('nombres del workspace con y sin tilde', () => {
    expect(countryCode('México')).toBe('mx');
    expect(countryCode('Peru')).toBe('pe');
    expect(countryCode('Ecuador')).toBe('ec');
    expect(countryCode('Colombia')).toBe('co');
    expect(countryCode(undefined)).toBe('ec');
  });
});

describe('mapMapsRow', () => {
  const row = {
    title: 'Dental Artex', domain: 'dentalartex.com', url: 'http://dentalartex.com/', phone: '+523312836043',
    is_claimed: false, rating: { value: 4.9, votes_count: 249 }, category: 'Dentista',
    additional_categories: ['Ortodoncista', 'Dentista'], place_id: 'ChIJ1', cid: '123',
    address: 'Av. Manuel Acuña 3184', address_info: { city: 'Guadalajara' }, latitude: 20.67, longitude: -103.39,
    main_image: 'https://lh3.googleusercontent.com/x', total_photos: 152,
    work_hours: { timetable: { sunday: null, monday: [{ open: { hour: 9, minute: 0 }, close: { hour: 20, minute: 30 } }] } },
  };
  it('mapea los campos que usa el producto', () => {
    const p = mapMapsRow(row);
    expect(p).toMatchObject({
      company: 'Dental Artex', webStatus: 'own', website: 'http://dentalartex.com/', phone: '+523312836043',
      claimed: false, rating: 4.9, reviewCount: 249, type: 'Dentista', city: 'Guadalajara', photos: 152,
      categories: ['Dentista', 'Ortodoncista'], mapsUrl: 'https://maps.google.com/?cid=123',
    });
    expect(p.hours?.[0]).toEqual([{ open: '09:00', close: '20:30' }]);
    expect(p.hours?.[6]).toBeNull();
    expect(p.hours?.[1]).toEqual([]);
  });
  it('formato SerpApi (respaldo de Treg) no pierde foto, nota ni categoría', () => {
    const p = mapMapsRow({
      title: 'Talleres Siamotors', rating: 4.7, reviews: 56, phone: '099 257 6718', type: 'Taller mecánico',
      types: ['Taller mecánico', 'Mecánico'], thumbnail: 'https://lh3.googleusercontent.com/t', place_id: 'ChIJx',
      data_cid: '987', gps_coordinates: { latitude: -0.2, longitude: -78.5 }, website: 'https://siamotors.ec',
    });
    expect(p).toMatchObject({
      rating: 4.7, reviewCount: 56, type: 'Taller mecánico', image: 'https://lh3.googleusercontent.com/t',
      lat: -0.2, lng: -78.5, webStatus: 'own', mapsUrl: 'https://maps.google.com/?cid=987',
    });
  });
  it('fila mínima no revienta', () => {
    expect(mapMapsRow({ title: 'X' })).toMatchObject({ company: 'X', webStatus: 'none', hours: null, rating: null });
  });
  it('respuesta real de producción (Guadalajara)', () => {
    let real: { result: { output: { places: Record<string, unknown>[] } } };
    try {
      real = JSON.parse(readFileSync(`${__dirname}/__fixtures__/maps_mx.json`, 'utf8'));
    } catch {
      return; // fixture opcional
    }
    const places = real.result.output.places.map(mapMapsRow);
    expect(places.length).toBeGreaterThan(50);
    expect(places.every((p) => p.company)).toBe(true);
    expect(places.filter((p) => p.webStatus === 'none').length).toBeGreaterThan(10);
  });
});
