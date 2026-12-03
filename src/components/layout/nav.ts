// Menú del producto (compartido por Sidebar y la barra inferior del celular).
import {
  Home, CalendarDays, Radar, KanbanSquare, CheckSquare, ClipboardList, BarChart3,
  PhoneCall, Users, Map, Crosshair, Search, Send, LayoutDashboard,
} from 'lucide-react';
import type { ModuleScope } from '../../lib/productModules';

export interface NavItem {
  to: string;
  label: string;
  icon: typeof Home;
  adminOnly?: boolean;
  /** 'platform' = herramienta interna de ZerionStudio, fuera del producto. */
  scope?: ModuleScope;
}

// El ciclo del producto: encontrar → mostrar la web → que la pidan → cobrar.
export const CORE_NAV: NavItem[] = [
  { to: '/', label: 'Inicio', icon: Home },
  { to: '/monid', label: 'Buscar negocios', icon: Search },
  { to: '/webs', label: 'Webs enviadas', icon: Send },
  { to: '/leads', label: 'Prospectos', icon: KanbanSquare },
];

// Seguimiento y equipo: útil, pero secundario al ciclo.
export const TEAM_NAV: NavItem[] = [
  { to: '/hoy', label: 'Seguimientos de hoy', icon: CalendarDays },
  { to: '/tareas', label: 'Tareas', icon: CheckSquare },
  { to: '/actividad', label: 'Actividad', icon: ClipboardList },
  { to: '/copilot/metricas', label: 'Llamadas', icon: PhoneCall },
  { to: '/reportes', label: 'Reportes', icon: BarChart3 },
  { to: '/crm', label: 'Panel del CRM', icon: LayoutDashboard },
  { to: '/equipo', label: 'Equipo', icon: Users, adminOnly: true },
];

// Plataforma ZerionStudio (fuera del producto vendible).
export const PLATFORM_NAV: NavItem[] = [
  { to: '/roadmap', label: 'Roadmap', icon: Map, scope: 'platform' },
  { to: '/prospectos', label: 'Minero', icon: Crosshair, scope: 'platform' },
  { to: '/lead-finder', label: 'Lead Finder', icon: Radar, scope: 'platform' },
];
