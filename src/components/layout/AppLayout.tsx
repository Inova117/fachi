import { useState } from 'react';
import type { ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import { Menu, MoreHorizontal } from 'lucide-react';
import { Sidebar } from './Sidebar';
import { CORE_NAV } from './nav';
import { cn } from '../../lib/utils';

interface AppLayoutProps {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
  /** Let the page own scrolling (e.g. the Kanban board that scrolls horizontally). */
  fullBleed?: boolean;
}

export function AppLayout({ title, subtitle, actions, children, fullBleed }: AppLayoutProps) {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className="flex h-full">
      <Sidebar open={menuOpen} onClose={() => setMenuOpen(false)} />

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 border-b border-surface-200 bg-surface-100/90 backdrop-blur">
          <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-4 sm:px-8 sm:py-5">
            <button
              className="-ml-1 rounded-lg p-2 text-surface-600 hover:bg-surface-200 lg:hidden"
              onClick={() => setMenuOpen(true)}
              aria-label="Abrir menú"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0 flex-1">
              <h1 className="display truncate text-[22px] leading-tight sm:text-[26px]">{title}</h1>
              {subtitle && <p className="mt-0.5 line-clamp-2 max-w-2xl text-sm text-surface-500">{subtitle}</p>}
            </div>
            {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
          </div>
        </header>

        <main
          className={
            fullBleed
              ? 'min-h-0 flex-1 overflow-hidden pb-16 lg:pb-0'
              : 'min-h-0 flex-1 overflow-y-auto pb-24 lg:pb-0'
          }
        >
          {fullBleed ? children : <div className="mx-auto max-w-6xl px-4 py-5 sm:px-8 sm:py-7">{children}</div>}
        </main>

        {/* Celular: las 4 pantallas del ciclo siempre a un toque. */}
        <nav className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t border-surface-200 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden" aria-label="Navegación rápida">
          {CORE_NAV.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                cn('flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium', isActive ? 'text-brand-700' : 'text-surface-500')
              }
            >
              {({ isActive }) => (
                <>
                  <span className={cn('rounded-full px-3 py-0.5', isActive && 'bg-brand-50')}><Icon className="h-5 w-5" /></span>
                  <span className="truncate">{label.split(' ')[0]}</span>
                </>
              )}
            </NavLink>
          ))}
          <button type="button" onClick={() => setMenuOpen(true)} className="flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium text-surface-500">
            <span className="px-3 py-0.5"><MoreHorizontal className="h-5 w-5" /></span>
            Más
          </button>
        </nav>
      </div>
    </div>
  );
}
