// ============================================================================
// Tests del gate de visibilidad del Roadmap / módulos internos. Desde F1 el
// dueño es el super-admin de plataforma (platform_admins → isPlatformAdmin);
// ningún marcador en nombre/email da acceso.
// ============================================================================
import { describe, expect, it } from 'vitest';
import type { User } from '../types';
import { isRoadmapOwner } from './roadmapGate';

const user = (over: Partial<User>): User => ({
  id: '4d2f8a1b-0000-4000-8000-000000000001',
  email: 'lucia@zerionstudio.com',
  name: 'Lucía Fernández',
  role: 'employee',
  avatarColor: '#6366f1',
  active: true,
  createdAt: '2026-08-01T00:00:00.000Z',
  ...over,
});

describe('isRoadmapOwner', () => {
  it('super-admin de plataforma → dueño', () => {
    expect(isRoadmapOwner(user({ role: 'admin', isPlatformAdmin: true }))).toBe(true);
  });

  it('el viejo marcador "117mgd" ya NO da acceso', () => {
    expect(isRoadmapOwner(user({ role: 'admin', name: '117mgd', email: '117mgd@gmail.com' }))).toBe(false);
  });

  it('admin de otro workspace → NO dueño', () => {
    expect(isRoadmapOwner(user({ role: 'admin', isPlatformAdmin: false }))).toBe(false);
  });

  it('dato sin cargar (undefined) → NO dueño', () => {
    expect(isRoadmapOwner(user({ role: 'admin' }))).toBe(false);
  });

  it('usuario nulo → NO dueño', () => {
    expect(isRoadmapOwner(null)).toBe(false);
  });
});
