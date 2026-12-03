import { NavLink } from 'react-router-dom';
import { LogOut, X } from 'lucide-react';
import { useMemo } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { followUpBucket } from '../../lib/followUp';
import { canAccessScope } from '../../lib/productModules';
import { CORE_NAV, PLATFORM_NAV, TEAM_NAV, type NavItem } from './nav';
import { Avatar } from '../ui/Avatar';
import { roleLabel } from '../../lib/constants';
import { cn } from '../../lib/utils';

function Item({ to, label, icon: Icon, badge, onClick }: NavItem & { badge?: React.ReactNode; onClick: () => void }) {
  return (
    <NavLink
      to={to}
      end={to === '/'}
      onClick={onClick}
      className={({ isActive }) =>
        cn(
          'group flex items-center gap-3 rounded-lg px-3 py-2 text-[14px] font-medium transition-colors',
          isActive ? 'bg-white/10 text-white' : 'text-brand-100/70 hover:bg-white/5 hover:text-white',
        )
      }
    >
      {({ isActive }) => (
        <>
          <span className={cn('h-5 w-1 rounded-full transition-colors', isActive ? 'bg-signal-400' : 'bg-transparent')} aria-hidden />
          <Icon className="-ml-1.5 h-[18px] w-[18px] flex-none" />
          <span className="truncate">{label}</span>
          {badge}
        </>
      )}
    </NavLink>
  );
}

export function Sidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user, isAdmin, signOut } = useAuth();
  const { leads } = useData();
  const visible = (n: NavItem) => (!n.adminOnly || isAdmin) && canAccessScope(n.scope ?? 'product', user);

  // Seguimientos pendientes HOY (atrasados + de hoy) → contador en el ítem.
  const followUp = useMemo(() => {
    let overdue = 0;
    let today = 0;
    for (const l of leads) {
      const b = followUpBucket(l.nextActionAt);
      if (b === 'overdue') overdue += 1;
      else if (b === 'today') today += 1;
    }
    return { overdue, total: overdue + today };
  }, [leads]);

  const platform = PLATFORM_NAV.filter(visible);

  return (
    <>
      <div
        className={cn(
          'fixed inset-0 z-30 bg-surface-950/50 backdrop-blur-sm transition-opacity lg:hidden',
          open ? 'opacity-100' : 'pointer-events-none opacity-0',
        )}
        onClick={onClose}
      />
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-brand-900 text-white transition-transform lg:static lg:translate-x-0',
          open ? 'translate-x-0' : '-translate-x-full',
        )}
        aria-label="Menú principal"
      >
        <div className="flex items-center justify-between px-5 pb-6 pt-6">
          <div className="min-w-0">
            <p className="font-display text-[26px] font-extrabold leading-none tracking-tight">fachi<span className="text-signal-400">.</span></p>
            <p className="mt-1 truncate text-xs text-brand-100/60">{user?.workspace?.name ?? 'Tu espacio'}</p>
          </div>
          <button className="rounded-lg p-1.5 text-brand-100/70 hover:bg-white/10 lg:hidden" onClick={onClose} aria-label="Cerrar menú">
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-6 overflow-y-auto px-3 pb-4">
          <div className="space-y-0.5">
            {CORE_NAV.filter(visible).map((n) => <Item key={n.to} {...n} onClick={onClose} />)}
          </div>

          <div className="space-y-0.5">
            <p className="px-3 pb-1.5 text-xs font-medium text-brand-100/40">Seguimiento y equipo</p>
            {TEAM_NAV.filter(visible).map((n) => (
              <Item
                key={n.to}
                {...n}
                onClick={onClose}
                badge={n.to === '/hoy' && followUp.total > 0 ? (
                  <span
                    className={cn(
                      'ml-auto rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums',
                      followUp.overdue > 0 ? 'bg-ladrillo text-white' : 'bg-signal-400 text-surface-900',
                    )}
                    title={followUp.overdue > 0 ? `${followUp.overdue} atrasados` : 'Para hoy'}
                  >
                    {followUp.total}
                  </span>
                ) : undefined}
              />
            ))}
          </div>

          {platform.length > 0 && (
            <div className="space-y-0.5">
              <p className="px-3 pb-1.5 text-xs font-medium text-brand-100/40">Solo ZerionStudio</p>
              {platform.map((n) => <Item key={n.to} {...n} onClick={onClose} />)}
            </div>
          )}
        </nav>

        <div className="border-t border-white/10 p-3">
          <div className="flex items-center gap-3 rounded-lg px-2 py-2">
            <Avatar name={user?.name ?? ''} color={user?.avatarColor} size="md" className="ring-brand-900" />
            <div className="min-w-0 flex-1 leading-tight">
              <p className="truncate text-sm font-medium">{user?.name}</p>
              <p className="truncate text-xs text-brand-100/50">{user && roleLabel(user.role)}</p>
            </div>
            <button
              onClick={() => signOut()}
              className="rounded-lg p-2 text-brand-100/60 hover:bg-white/10 hover:text-white"
              title="Cerrar sesión"
              aria-label="Cerrar sesión"
            >
              <LogOut className="h-[18px] w-[18px]" />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
