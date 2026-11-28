import type { User } from '../types';

// ============================================================================
// Gate de visibilidad del módulo Roadmap Zerion (y demás módulos internos).
// Multi-workspace (F1): el dueño ya NO se detecta por un marcador en el
// nombre/email ("117mgd"); es quien está en la tabla platform_admins
// (super-admin de la plataforma). authService lo carga en user.isPlatformAdmin.
// Los empleados y los admins de otros workspaces NUNCA lo ven.
// ============================================================================
export function isRoadmapOwner(u: User | null | undefined): boolean {
  return u?.isPlatformAdmin === true;
}
