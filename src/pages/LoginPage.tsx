import { useState } from 'react';
import { useNavigate, Navigate, useLocation } from 'react-router-dom';
import { Lock, Mail, Loader2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { USE_SUPABASE } from '../lib/supabaseClient';

export function LoginPage() {
  const { user, signIn } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Where the user was headed before being bounced to /login — preserve the full
  // location (path + query + hash), not just the pathname. (bugs #14, #22)
  const fromLoc = (location.state as { from?: { pathname?: string; search?: string; hash?: string } } | null)
    ?.from;
  const from = fromLoc
    ? `${fromLoc.pathname ?? '/'}${fromLoc.search ?? ''}${fromLoc.hash ?? ''}`
    : '/';

  if (user) return <Navigate to={from} replace />;

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const err = await signIn(email, password);
    setLoading(false);
    if (err) setError(err);
    else navigate(from, { replace: true });
  }

  // El ciclo real del producto: es una secuencia, por eso va numerado.
  const steps = [
    'Busca negocios sin página web en cualquier ciudad.',
    'Muéstrale a cada uno su web, hecha con sus fotos y reseñas.',
    'Cuando la abre, te avisamos. Si la quiere, te deja sus datos.',
    'Cobra con tu propio link de pago.',
  ];

  return (
    <div className="grid min-h-full bg-surface-100 lg:grid-cols-[1.05fr_1fr]">
      <div className="relative hidden flex-col justify-between overflow-hidden bg-brand-900 p-12 text-white lg:flex">
        <p className="font-display text-3xl font-extrabold tracking-tight">fachi<span className="text-signal-400">.</span></p>
        <div className="max-w-lg">
          <h2 className="font-display text-[52px] font-extrabold leading-[1.02] tracking-tight">
            Hazle la web antes de hablarle.
          </h2>
          <ol className="mt-10 space-y-4">
            {steps.map((t, i) => (
              <li key={t} className="flex items-baseline gap-4 text-lg text-brand-100/85">
                <span className="w-6 flex-none font-display text-2xl font-extrabold text-signal-400">{i + 1}</span>
                {t}
              </li>
            ))}
          </ol>
        </div>
        <p className="text-sm text-brand-100/50">Para freelancers y agencias que venden webs a negocios locales.</p>
      </div>

      <div className="flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-sm">
          <div className="mb-10 lg:hidden">
            <p className="font-display text-3xl font-extrabold tracking-tight text-brand-900">fachi<span className="text-signal-400">.</span></p>
            <p className="mt-3 font-display text-3xl font-extrabold leading-tight tracking-tight text-surface-900">Hazle la web antes de hablarle.</p>
          </div>
          <h1 className="display text-2xl">Entra a tu cuenta</h1>
          <p className="mt-1 text-sm text-surface-600">
            Usa el correo y la contraseña de tu cuenta.
          </p>

          <form onSubmit={onSubmit} className="mt-8 space-y-5">
            <div>
              <label className="label" htmlFor="email">
                Correo
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-surface-400" />
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  className="input h-12 pl-10 text-base"
                  placeholder="tu@correo.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
            </div>

            <div>
              <label className="label" htmlFor="password">
                Contraseña
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-surface-400" />
                <input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  className="input h-12 pl-10 text-base"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>
            </div>

            {error && (
              <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">{error}</p>
            )}

            <button type="submit" className="btn-primary h-12 w-full text-base" disabled={loading}>
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              {loading ? 'Entrando…' : 'Entrar'}
            </button>
          </form>

          {/* Demo credentials only make sense in the local mock — never in production. */}
          {!USE_SUPABASE && (
            <div className="mt-8 rounded-lg border border-surface-200 bg-surface-50 px-4 py-3 text-xs text-surface-500">
              <p className="font-medium text-surface-600">Cuentas de demostración</p>
              <p className="mt-1">
                Admin: <span className="font-mono">admin@zerionstudio.com</span> ·{' '}
                <span className="font-mono">zerion2026</span>
              </p>
              <p>
                Staff: <span className="font-mono">lucia@zerionstudio.com</span> ·{' '}
                <span className="font-mono">lucia123</span>
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
