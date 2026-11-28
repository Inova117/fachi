import { describe, expect, it } from 'vitest';
import type { User } from '../types';
import { canAccessScope, isPlatformOwner } from './productModules';

const user = (over: Partial<User>): User =>
  ({ id: 'u-1', name: 'Ana', email: 'ana@cliente.com', role: 'admin', ...over }) as User;

describe('productModules — gate de modo producto', () => {
  it('cualquier usuario ve los módulos de producto', () => {
    expect(canAccessScope('product', user({ role: 'employee' }))).toBe(true);
    expect(canAccessScope('product', null)).toBe(true);
  });

  it('un admin de otra empresa NO ve los módulos de plataforma', () => {
    expect(isPlatformOwner(user({}))).toBe(false);
    expect(canAccessScope('platform', user({}))).toBe(false);
  });

  it('el super-admin de la plataforma sí los ve', () => {
    expect(canAccessScope('platform', user({ isPlatformAdmin: true }))).toBe(true);
  });

  it('el viejo marcador "117mgd" ya no abre la plataforma', () => {
    expect(canAccessScope('platform', user({ name: '117mgd' }))).toBe(false);
  });

  it('sin sesión no se ve plataforma', () => {
    expect(canAccessScope('platform', undefined)).toBe(false);
  });
});
