import { describe, expect, it } from 'vitest';
import { assertPublicUrl, isPublicIp } from './netguard';

describe('assertPublicUrl', () => {
  it.each([
    'https://dentistaquito.com',
    'http://www.ejemplo.com.ec/contacto',
    'ejemplo.mx',
    'https://8.8.8.8/',
    'https://ejemplo.com:443/',
  ])('permite %s', (u) => {
    expect(() => assertPublicUrl(u)).not.toThrow();
  });

  it.each([
    'http://localhost:3000',
    'http://127.0.0.1/',
    'http://10.0.0.5/',
    'http://172.20.1.1/',
    'http://192.168.1.1/',
    'http://169.254.169.254/latest/meta-data',
    'http://100.64.0.1/',
    'http://0.0.0.0/',
    'http://[::1]/',
    'http://[fd00::1]/',
    'http://[fe80::1]/',
    'http://[::ffff:10.0.0.1]/',
    'http://2130706433/', // = 127.0.0.1 en decimal
    'http://0x7f.0.0.1/',
    'http://db.supabase.internal/',
    'http://intranet/',
    'file:///etc/passwd',
    'ftp://ejemplo.com/',
    'https://ejemplo.com:5432/',
    'https://user:pass@ejemplo.com/',
  ])('bloquea %s', (u) => {
    expect(() => assertPublicUrl(u)).toThrow(/bloqueada/);
  });
});

describe('isPublicIp', () => {
  it('distingue públicas y privadas', () => {
    expect(isPublicIp('1.1.1.1')).toBe(true);
    expect(isPublicIp('2606:4700::1111')).toBe(true);
    expect(isPublicIp('172.16.0.1')).toBe(false);
    expect(isPublicIp('::ffff:7f00:1')).toBe(false);
  });
});
