// ============================================================================
// Plantillas por nicho: paleta, textos y servicios. El render (render.ts) es
// uno solo y bien diseñado; cada nicho cambia el tono, el color y el contenido.
// Textos en tuteo, neutros para Latinoamérica. {name} y {city} se rellenan.
// ============================================================================

export interface NicheService { title: string; text: string }

export interface Niche {
  key: string;
  label: string;
  /** Se prueba contra la categoría de Google Maps (y las adicionales). */
  match: RegExp;
  palette: { primary: string; primaryDark: string; soft: string; accent: string };
  eyebrow: string;
  heroTitle: string;
  heroText: string;
  ctaLabel: string;
  waMessage: string;
  highlights: [string, string, string];
  services: NicheService[];
  aboutTitle: string;
  aboutText: string;
  finalTitle: string;
}

export const NICHES: Niche[] = [
  {
    key: 'dental', label: 'Odontología',
    match: /dent|odont|ortodon|endodon|implant/i,
    palette: { primary: '#0e7490', primaryDark: '#155e75', soft: '#ecfeff', accent: '#f59e0b' },
    eyebrow: 'Clínica dental en {city}',
    heroTitle: 'Tu sonrisa, en las mejores manos',
    heroText: 'Odontología integral con atención cercana, tecnología moderna y planes que se ajustan a ti y a tu familia.',
    ctaLabel: 'Agenda tu cita',
    waMessage: 'Hola, vi su página y quisiera agendar una cita.',
    highlights: ['Diagnóstico claro, sin sorpresas', 'Tratamientos sin dolor', 'Facilidades de pago'],
    services: [
      { title: 'Limpieza y prevención', text: 'Profilaxis, revisión completa y consejos para mantener tus dientes sanos.' },
      { title: 'Ortodoncia', text: 'Brackets y alineadores para una sonrisa alineada a cualquier edad.' },
      { title: 'Blanqueamiento', text: 'Dientes más blancos en pocas sesiones, de forma segura.' },
      { title: 'Implantes', text: 'Recupera piezas perdidas con resultados naturales y duraderos.' },
      { title: 'Endodoncia', text: 'Tratamiento de conductos para salvar tus dientes y quitar el dolor.' },
      { title: 'Odontopediatría', text: 'Atención paciente y amable para los más pequeños de la casa.' },
    ],
    aboutTitle: 'Atención dental que te hace sentir en casa',
    aboutText: 'En {name} creemos que ir al dentista no tiene por qué ser incómodo. Te explicamos cada paso, cuidamos tu tiempo y te acompañamos hasta que tu sonrisa quede como la quieres.',
    finalTitle: '¿Listo para sonreír con confianza?',
  },
  {
    key: 'taller', label: 'Taller mecánico',
    match: /taller|mec[aá]nic|automotr|autom[oó]vil|auto ?serv|llanter|vulcaniz|lubric|car repair|auto repair|frenos|alineaci|electromec|hojalat|pintura automo|motos?\b/i,
    palette: { primary: '#ea580c', primaryDark: '#c2410c', soft: '#fff7ed', accent: '#0f172a' },
    eyebrow: 'Taller automotriz en {city}',
    heroTitle: 'Tu auto en buenas manos, sin vueltas',
    heroText: 'Diagnóstico honesto, repuestos de calidad y trabajos entregados a tiempo. Te decimos qué necesita tu auto y cuánto cuesta antes de empezar.',
    ctaLabel: 'Cotiza por WhatsApp',
    waMessage: 'Hola, vi su página y quisiera cotizar un servicio para mi auto.',
    highlights: ['Presupuesto antes de trabajar', 'Repuestos garantizados', 'Entrega a tiempo'],
    services: [
      { title: 'Mantenimiento preventivo', text: 'Cambio de aceite, filtros y revisión general según el kilometraje.' },
      { title: 'Frenos y suspensión', text: 'Pastillas, discos, amortiguadores y revisión de seguridad.' },
      { title: 'Diagnóstico computarizado', text: 'Escaneo electrónico para encontrar la falla exacta.' },
      { title: 'Motor y transmisión', text: 'Reparaciones mayores con mecánicos con experiencia.' },
      { title: 'Alineación y balanceo', text: 'Manejo estable y llantas que duran más.' },
      { title: 'Sistema eléctrico', text: 'Batería, alternador, luces y arranque.' },
    ],
    aboutTitle: 'Mecánicos de confianza en {city}',
    aboutText: 'En {name} trabajamos como nos gustaría que trabajaran en nuestro propio auto: con transparencia, buenos repuestos y explicándote todo antes de cobrar.',
    finalTitle: '¿Tu auto necesita revisión?',
  },
  {
    key: 'restaurante', label: 'Restaurante',
    match: /restaur|comida|cocina|pizz|taquer|tacos|marisc|cevich|asader|parrill|cafeter|caf[eé]\b|coffee|panader|pasteler|food|sushi|burger|hamburg|poller|pollo|bar\b|cantina|fonda|picanter|chifa|antojit|helad|brunch|bistr/i,
    palette: { primary: '#b91c1c', primaryDark: '#991b1b', soft: '#fef7ed', accent: '#d97706' },
    eyebrow: 'Restaurante en {city}',
    heroTitle: 'Sabor que te hace volver',
    heroText: 'Platos preparados al momento con ingredientes frescos. Ven a comer con nosotros o pide para llevar.',
    ctaLabel: 'Haz tu pedido',
    waMessage: 'Hola, vi su página y quisiera hacer un pedido.',
    highlights: ['Ingredientes frescos', 'Pedidos para llevar', 'Ambiente familiar'],
    services: [
      { title: 'Especialidades de la casa', text: 'Los platos que nuestros clientes piden una y otra vez.' },
      { title: 'Almuerzos del día', text: 'Menú variado y económico, listo cuando lo necesitas.' },
      { title: 'Para llevar y domicilio', text: 'Pide por WhatsApp y recoge o recíbelo en tu puerta.' },
      { title: 'Eventos y reservas', text: 'Cumpleaños, reuniones y celebraciones con atención especial.' },
      { title: 'Bebidas y postres', text: 'El cierre perfecto para cualquier comida.' },
      { title: 'Opciones para todos', text: 'Pregúntanos por opciones vegetarianas y porciones para niños.' },
    ],
    aboutTitle: 'Cocina hecha con cariño',
    aboutText: '{name} nació para compartir buena comida en {city}. Cada plato se prepara al momento, con recetas que cuidamos y precios justos.',
    finalTitle: '¿Se te antojó?',
  },
  {
    key: 'belleza', label: 'Belleza',
    match: /sal[oó]n|belleza|barber|peluquer|est[eé]tic|spa\b|u[ñn]as|nail|manicur|pesta[ñn]|cejas|maquill|beauty|depila|cosmet|hair/i,
    palette: { primary: '#be185d', primaryDark: '#9d174d', soft: '#fdf2f8', accent: '#a16207' },
    eyebrow: 'Belleza y cuidado personal en {city}',
    heroTitle: 'Luce y siéntete increíble',
    heroText: 'Cortes, color, uñas y tratamientos con profesionales que escuchan lo que quieres. Reserva tu turno en minutos.',
    ctaLabel: 'Reserva tu turno',
    waMessage: 'Hola, vi su página y quisiera reservar un turno.',
    highlights: ['Profesionales certificados', 'Productos de calidad', 'Reserva fácil por WhatsApp'],
    services: [
      { title: 'Corte y peinado', text: 'Estilos actuales pensados para ti.' },
      { title: 'Color y mechas', text: 'Tintes, balayage y matices con productos que cuidan tu cabello.' },
      { title: 'Uñas', text: 'Manicure, pedicure, gel y diseños.' },
      { title: 'Tratamientos capilares', text: 'Hidratación, keratina y reparación profunda.' },
      { title: 'Cejas y pestañas', text: 'Diseño, laminado y lifting.' },
      { title: 'Novias y eventos', text: 'Peinado y maquillaje para tu día especial.' },
    ],
    aboutTitle: 'Tu momento de cuidado',
    aboutText: 'En {name} queremos que salgas sintiéndote como la mejor versión de ti. Te asesoramos con honestidad y cuidamos cada detalle.',
    finalTitle: '¿Te animas a un cambio de look?',
  },
  {
    key: 'gimnasio', label: 'Gimnasio',
    match: /gimnas|gym|fitness|crossfit|yoga|pilates|entrenam|boxeo|artes marciales|spinning|funcional|danza|baile/i,
    palette: { primary: '#4d7c0f', primaryDark: '#3f6212', soft: '#f7fee7', accent: '#0f172a' },
    eyebrow: 'Entrenamiento en {city}',
    heroTitle: 'Empieza hoy. Nota el cambio en semanas.',
    heroText: 'Equipos completos, clases grupales y entrenadores que te guían desde el primer día, sin importar tu nivel.',
    ctaLabel: 'Pide tu clase de prueba',
    waMessage: 'Hola, vi su página y quisiera una clase de prueba.',
    highlights: ['Clase de prueba', 'Entrenadores certificados', 'Horarios amplios'],
    services: [
      { title: 'Sala de máquinas', text: 'Pesas, cardio y equipos para entrenar completo.' },
      { title: 'Clases grupales', text: 'Funcional, spinning, baile y más para entrenar motivado.' },
      { title: 'Entrenamiento personal', text: 'Un plan hecho para tu objetivo, con seguimiento.' },
      { title: 'Plan nutricional', text: 'Orientación para que el esfuerzo se note.' },
      { title: 'Evaluación física', text: 'Medimos tu punto de partida y tu progreso.' },
      { title: 'Planes flexibles', text: 'Mensual, trimestral o por clases.' },
    ],
    aboutTitle: 'Un lugar para entrenar en serio, sin intimidarte',
    aboutText: 'En {name} da igual si es tu primer día o llevas años: te ayudamos a avanzar con un ambiente que motiva a volver.',
    finalTitle: '¿Empezamos?',
  },
  {
    key: 'veterinaria', label: 'Veterinaria',
    match: /veterin|mascota|pet\b|pets|grooming|animal|canin|felin/i,
    palette: { primary: '#15803d', primaryDark: '#166534', soft: '#f0fdf4', accent: '#ea580c' },
    eyebrow: 'Veterinaria en {city}',
    heroTitle: 'Cuidamos a tu mascota como parte de la familia',
    heroText: 'Consultas, vacunas, cirugías y peluquería con veterinarios que aman a los animales tanto como tú.',
    ctaLabel: 'Agenda una consulta',
    waMessage: 'Hola, vi su página y quisiera agendar una consulta para mi mascota.',
    highlights: ['Veterinarios con experiencia', 'Trato amoroso', 'Atención de urgencias'],
    services: [
      { title: 'Consulta general', text: 'Chequeos y diagnóstico para perros y gatos.' },
      { title: 'Vacunación y desparasitación', text: 'Calendario completo para que crezca sano.' },
      { title: 'Cirugía', text: 'Esterilizaciones y procedimientos con cuidado y seguimiento.' },
      { title: 'Peluquería y baño', text: 'Tu mascota limpia, cómoda y feliz.' },
      { title: 'Laboratorio', text: 'Análisis para diagnósticos rápidos y precisos.' },
      { title: 'Alimentos y accesorios', text: 'Lo que tu mascota necesita, en un solo lugar.' },
    ],
    aboutTitle: 'Amor y medicina para tu mejor amigo',
    aboutText: 'En {name} atendemos a cada paciente con paciencia y cariño, y te explicamos todo para que tomes las mejores decisiones.',
    finalTitle: '¿Tu mascota necesita atención?',
  },
  {
    key: 'legal', label: 'Servicios legales',
    match: /abogad|jur[ií]dic|notar|legal|bufete|law|asesor[ií]a legal|contad|contab|tribut|impuest/i,
    palette: { primary: '#1e3a8a', primaryDark: '#172554', soft: '#eff6ff', accent: '#b45309' },
    eyebrow: 'Asesoría profesional en {city}',
    heroTitle: 'Respaldo profesional cuando más lo necesitas',
    heroText: 'Te explicamos tu caso en lenguaje claro, con honorarios transparentes y seguimiento en cada etapa.',
    ctaLabel: 'Agenda una asesoría',
    waMessage: 'Hola, vi su página y quisiera agendar una asesoría.',
    highlights: ['Primera orientación clara', 'Honorarios transparentes', 'Confidencialidad total'],
    services: [
      { title: 'Derecho civil y familia', text: 'Divorcios, pensiones, herencias y contratos.' },
      { title: 'Derecho laboral', text: 'Despidos, liquidaciones y defensa de trabajadores y empresas.' },
      { title: 'Empresas', text: 'Constitución, contratos y cumplimiento.' },
      { title: 'Trámites y documentos', text: 'Poderes, escrituras y gestiones sin complicaciones.' },
      { title: 'Defensa y litigio', text: 'Representación sólida ante cualquier instancia.' },
      { title: 'Asesoría preventiva', text: 'Evita problemas antes de que lleguen.' },
    ],
    aboutTitle: 'Experiencia que te da tranquilidad',
    aboutText: '{name} acompaña a personas y empresas de {city} con un trato cercano y estrategias claras para cada caso.',
    finalTitle: '¿Necesitas orientación sobre tu caso?',
  },
  {
    key: 'salud', label: 'Salud',
    match: /m[eé]dic|cl[ií]nic|consultorio|doctor|pediatr|ginec|dermat|psic[oó]l|psiqui|fisiot|kinesi|laborator|hospital|salud|nutri|[oó]ptic|oftalm|cardi|traumat|terapi|quiropr/i,
    palette: { primary: '#1d4ed8', primaryDark: '#1e40af', soft: '#eff6ff', accent: '#0d9488' },
    eyebrow: 'Atención médica en {city}',
    heroTitle: 'Tu salud merece atención de calidad',
    heroText: 'Profesionales que te escuchan, diagnósticos claros y un trato humano en cada consulta.',
    ctaLabel: 'Agenda tu consulta',
    waMessage: 'Hola, vi su página y quisiera agendar una consulta.',
    highlights: ['Profesionales especializados', 'Citas sin largas esperas', 'Trato humano'],
    services: [
      { title: 'Consulta especializada', text: 'Evaluación completa y un plan claro para tu caso.' },
      { title: 'Chequeos preventivos', text: 'Detecta a tiempo y cuida tu salud a largo plazo.' },
      { title: 'Exámenes y diagnóstico', text: 'Resultados confiables para decidir bien.' },
      { title: 'Tratamientos', text: 'Seguimiento cercano hasta tu recuperación.' },
      { title: 'Atención familiar', text: 'Cuidamos a todos en casa, de niños a adultos mayores.' },
      { title: 'Telemedicina', text: 'Consultas de seguimiento sin salir de casa.' },
    ],
    aboutTitle: 'Cuidamos de ti con ciencia y calidez',
    aboutText: 'En {name} combinamos experiencia médica con un trato cercano, para que te sientas acompañado en cada paso.',
    finalTitle: '¿Agendamos tu consulta?',
  },
  {
    key: 'inmobiliaria', label: 'Inmobiliaria',
    match: /inmobil|bienes ra[ií]ces|real estate|arriendo|alquiler|propiedad|corredor/i,
    palette: { primary: '#065f46', primaryDark: '#064e3b', soft: '#ecfdf5', accent: '#b45309' },
    eyebrow: 'Bienes raíces en {city}',
    heroTitle: 'Encuentra el lugar donde quieres vivir',
    heroText: 'Compra, venta y arriendo con asesoría honesta, propiedades verificadas y acompañamiento hasta firmar.',
    ctaLabel: 'Habla con un asesor',
    waMessage: 'Hola, vi su página y quisiera información sobre propiedades.',
    highlights: ['Propiedades verificadas', 'Asesoría legal incluida', 'Acompañamiento total'],
    services: [
      { title: 'Venta de propiedades', text: 'Casas, departamentos y terrenos en las mejores zonas.' },
      { title: 'Arriendo', text: 'Opciones para vivir o invertir, con contratos claros.' },
      { title: 'Vende tu propiedad', text: 'Valoración, fotos profesionales y difusión.' },
      { title: 'Avalúos', text: 'Conoce el valor real de tu inmueble.' },
      { title: 'Trámites y créditos', text: 'Te guiamos con bancos, notarías y papeles.' },
      { title: 'Inversión', text: 'Oportunidades con buena rentabilidad.' },
    ],
    aboutTitle: 'Conocemos {city} calle por calle',
    aboutText: 'En {name} te ayudamos a tomar una de las decisiones más importantes con información clara y sin presiones.',
    finalTitle: '¿Buscas, vendes o arriendas?',
  },
  {
    key: 'hogar', label: 'Servicios para el hogar',
    match: /plomer|gasfit|electric|cerrajer|construc|ferreter|pintur|carpinter|limpieza|fumig|mudanz|aire acondicionado|refriger|vidrier|alumin|herrer|jardin|techad|remodel|instalaci/i,
    palette: { primary: '#b45309', primaryDark: '#92400e', soft: '#fffbeb', accent: '#0f172a' },
    eyebrow: 'Servicio profesional en {city}',
    heroTitle: 'Lo resolvemos rápido y bien hecho',
    heroText: 'Técnicos con experiencia, presupuesto sin compromiso y trabajos garantizados en tu casa o negocio.',
    ctaLabel: 'Pide tu presupuesto',
    waMessage: 'Hola, vi su página y quisiera un presupuesto.',
    highlights: ['Presupuesto sin compromiso', 'Trabajo garantizado', 'Puntualidad'],
    services: [
      { title: 'Reparaciones', text: 'Solucionamos el problema de raíz, no con parches.' },
      { title: 'Instalaciones', text: 'Equipos y sistemas instalados según norma.' },
      { title: 'Mantenimiento', text: 'Evita daños mayores con revisiones periódicas.' },
      { title: 'Urgencias', text: 'Respuesta rápida cuando no puede esperar.' },
      { title: 'Proyectos y remodelaciones', text: 'De la idea al acabado final.' },
      { title: 'Materiales de calidad', text: 'Usamos lo que dura, no lo más barato.' },
    ],
    aboutTitle: 'Gente de confianza en tu casa',
    aboutText: 'En {name} trabajamos con orden, limpieza y puntualidad, porque sabemos que nos abres la puerta de tu hogar.',
    finalTitle: '¿Qué necesitas resolver?',
  },
];

export const GENERIC_NICHE: Niche = {
  key: 'generico', label: 'Negocio local',
  match: /.^/,
  palette: { primary: '#4338ca', primaryDark: '#3730a3', soft: '#eef2ff', accent: '#d97706' },
  eyebrow: '{category} en {city}',
  heroTitle: 'Calidad y atención en la que puedes confiar',
  heroText: 'Te atendemos con dedicación y te damos soluciones claras. Escríbenos y te respondemos en minutos.',
  ctaLabel: 'Escríbenos',
  waMessage: 'Hola, vi su página y quisiera más información.',
  highlights: ['Atención personalizada', 'Respuesta rápida', 'Clientes satisfechos'],
  services: [
    { title: 'Atención personalizada', text: 'Escuchamos lo que necesitas y te proponemos la mejor opción.' },
    { title: 'Calidad garantizada', text: 'Trabajamos con estándares que nuestros clientes reconocen.' },
    { title: 'Precios justos', text: 'Sin cobros sorpresa: sabes cuánto pagas desde el inicio.' },
    { title: 'Respuesta rápida', text: 'Te contestamos por WhatsApp en minutos.' },
  ],
  aboutTitle: 'Somos {name}',
  aboutText: 'Un negocio de {city} que crece gracias a la confianza de sus clientes. Nos encantará atenderte.',
  finalTitle: '¿Hablamos?',
};

/** Elige el nicho por la categoría principal y luego las adicionales. */
export function pickNiche(categories: Array<string | null | undefined>): Niche {
  for (const c of categories) {
    if (!c) continue;
    const n = NICHES.find((x) => x.match.test(c));
    if (n) return n;
  }
  return GENERIC_NICHE;
}
