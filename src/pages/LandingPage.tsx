import { Link } from 'react-router-dom';
import { ArrowRight, BellRing, Camera, MessageCircle, Wallet } from 'lucide-react';

// Página pública de fachi.app para quien todavía no tiene cuenta.
// Comprador: agencias, freelancers y emprendedores que venden webs a negocios
// locales. Solo promete lo que la app ya hace hoy. Mientras Whop no esté
// conectado, el botón lleva a un DM de X con Martín.
const ACCESO_URL = 'https://x.com/messages/compose?recipient_id=1755625359884660736';

const WORDMARK = (
  <>
    fachi<span className="text-signal-400">.</span>
  </>
);

const pasos = [
  { t: 'Eliges rubro y ciudad', d: 'Dentistas en Quito, talleres en Monterrey, barberías en Houston.' },
  { t: 'Fachi te trae los negocios', d: 'Los que no tienen web, o la tienen vieja, con teléfono y buenas reseñas.' },
  { t: 'Cada uno ya tiene su web de muestra', d: 'Hecha con sus fotos y sus reseñas reales de Google.' },
  { t: 'Se la mandas y te avisamos', d: 'Cuando el dueño la abre, lo sabes. Lo llamas en ese momento.' },
];

const porQue = [
  { icon: Camera, t: 'Con sus fotos y sus reseñas', d: 'No con plantillas genéricas. El dueño ve su negocio, no una demo cualquiera.' },
  { icon: BellRing, t: 'Sabes cuándo la mira', d: 'Te avisamos cuando abre su web. Llamas cuando está interesado, no a ciegas.' },
  { icon: MessageCircle, t: 'Hecho para WhatsApp', d: 'En español, con guion de llamada y respuestas a "¿cuánto cuesta?" y "ya tengo Facebook".' },
  { icon: Wallet, t: 'Pagas una vez', d: 'Sin mensualidades que se coman tu ganancia. Cobras a tus clientes con tu propio link de pago.' },
];

const dolores = [
  'Te dejan en visto porque llegas con las manos vacías.',
  'Pasas la noche buscando en Google Maps negocio por negocio.',
  'Mandas un prototipo y ni lo abren.',
];

const tramos = [
  { precio: '$99', cupos: 'Primeros 10 cupos', activo: true },
  { precio: '$150', cupos: 'Siguientes 10' },
  { precio: '$225', cupos: 'Siguientes 10' },
  { precio: '$299', cupos: 'Precio final' },
];

function CTA({ className = '', children }: { className?: string; children: React.ReactNode }) {
  return (
    <a href={ACCESO_URL} target="_blank" rel="noreferrer" className={`btn-signal h-12 px-6 text-base ${className}`}>
      {children} <ArrowRight className="h-4 w-4" />
    </a>
  );
}

export function LandingPage() {
  return (
    <div className="min-h-full bg-surface-100 text-surface-900">
      <header className="bg-brand-900 text-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
          <p className="font-display text-2xl font-extrabold tracking-tight">{WORDMARK}</p>
          <Link to="/login" className="text-sm font-semibold text-brand-100/80 hover:text-white">Entrar</Link>
        </div>

        <div className="mx-auto grid max-w-6xl gap-10 px-5 pb-20 pt-10 lg:grid-cols-[1.15fr_1fr] lg:pt-16">
          <div>
            <p className="text-sm font-semibold uppercase tracking-wider text-signal-400">Para quien vende páginas web a negocios locales</p>
            <h1 className="mt-4 font-display text-[44px] font-extrabold leading-[1.02] tracking-tight sm:text-6xl">
              Hazle la web antes de hablarle.
            </h1>
            <p className="mt-6 max-w-xl text-lg text-brand-100/85">
              Fachi encuentra negocios sin web o con una web vieja y les arma una web de muestra con sus fotos y sus
              reseñas de Google. Tú solo se la mandas.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <CTA>Quiero uno de los 10 cupos</CTA>
              <Link to="/login" className="text-sm font-semibold text-brand-100/80 hover:text-white">Ya tengo cuenta</Link>
            </div>
            <p className="mt-4 text-sm text-brand-100/60">Pago único de $99 para los primeros 10. Después sube.</p>
          </div>

          <ol className="space-y-3 self-center">
            {pasos.map((p, i) => (
              <li key={p.t} className="flex gap-4 rounded-2xl bg-white/[0.06] p-4">
                <span className="w-6 flex-none font-display text-2xl font-extrabold text-signal-400">{i + 1}</span>
                <div>
                  <p className="font-semibold">{p.t}</p>
                  <p className="mt-0.5 text-sm text-brand-100/70">{p.d}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </header>

      <main>
        <section className="mx-auto max-w-6xl px-5 py-16" aria-labelledby="dolor">
          <h2 id="dolor" className="display text-3xl">Vender webs no debería ser así</h2>
          <ul className="mt-8 grid gap-4 md:grid-cols-3">
            {dolores.map((d) => (
              <li key={d} className="rounded-2xl border border-surface-200 bg-white p-6 text-lg font-semibold leading-snug">{d}</li>
            ))}
          </ul>
          <p className="mt-6 max-w-2xl text-surface-600">
            Con Fachi llegas con algo que el dueño puede ver y tocar: su propio negocio, ya en internet. Es más difícil
            decir que no a algo que ya existe.
          </p>
        </section>

        <section className="bg-white py-16" aria-labelledby="porque">
          <div className="mx-auto max-w-6xl px-5">
            <h2 id="porque" className="display text-3xl">Lo que cambia</h2>
            <div className="mt-8 grid gap-6 sm:grid-cols-2">
              {porQue.map(({ icon: Icon, t, d }) => (
                <div key={t} className="flex gap-4">
                  <span className="grid h-11 w-11 flex-none place-items-center rounded-xl bg-brand-900 text-signal-400">
                    <Icon className="h-5 w-5" />
                  </span>
                  <div>
                    <p className="font-semibold">{t}</p>
                    <p className="mt-1 text-surface-600">{d}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-5 py-16" aria-labelledby="precio">
          <h2 id="precio" className="display text-3xl">Un solo pago. Es tuyo.</h2>
          <p className="mt-2 max-w-2xl text-surface-600">
            El precio sube cada 10 licencias vendidas. Las búsquedas de negocios y las webs de muestra vienen incluidas.
          </p>
          <ol className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {tramos.map((t) => (
              <li
                key={t.precio}
                className={
                  t.activo
                    ? 'rounded-2xl bg-brand-900 p-6 text-white ring-4 ring-signal-400'
                    : 'rounded-2xl border border-surface-200 bg-white p-6 text-surface-400'
                }
              >
                <p className="font-display text-4xl font-extrabold">{t.precio}</p>
                <p className={t.activo ? 'mt-1 text-sm text-brand-100/80' : 'mt-1 text-sm'}>{t.cupos}</p>
                {t.activo && <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-signal-400">Abierto ahora</p>}
              </li>
            ))}
          </ol>
          <CTA className="mt-10">Quiero uno de los 10 cupos</CTA>
          <p className="mt-3 text-sm text-surface-500">Te escribo por mensaje directo y activamos tu cuenta el mismo día.</p>
        </section>
      </main>

      <footer className="border-t border-surface-200">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-6 text-sm text-surface-500">
          <p className="font-display text-lg font-extrabold text-surface-900">{WORDMARK}</p>
          <p>Hecho en Ecuador para quien vende webs en todo LATAM.</p>
        </div>
      </footer>
    </div>
  );
}
