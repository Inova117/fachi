import type { User } from '../types';
import { isRoadmapOwner } from './roadmapGate';

// ============================================================================
// Modo producto — qué módulos ve cada usuario.
//
//   'product'  → parte del producto vendible: lo ve cualquier usuario.
//   'platform' → herramientas internas de ZerionStudio (Roadmap/Finanzas,
//                Minero, Lead Finder/Apify): solo el dueño de la plataforma.
//
// Los módulos de plataforma NO se borran: se desconectan del producto con este
// gate. Hoy el dueño se resuelve con isRoadmapOwner (hardcode "117mgd"); en F1
// se reemplaza por el rol super-admin de plataforma sin tocar a los callers.
// ============================================================================
export type ModuleScope = 'product' | 'platform';

export function isPlatformOwner(u: User | null | undefined): boolean {
  return isRoadmapOwner(u);
}

export function canAccessScope(scope: ModuleScope, u: User | null | undefined): boolean {
  return scope === 'product' || isPlatformOwner(u);
}
