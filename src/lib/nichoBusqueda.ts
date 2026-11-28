// ============================================================================
// nichoBusqueda — catálogo CURADO de nichos para el buscador del Minero.
// Independiente de `nicheCatalog.ts` (scoring web/aaas) y de `ProspectoSegment`
// (clasificación del prospecto): acá el usuario elige un RUBRO y el sistema lo
// convierte en el `businessType` exacto que se le pasa a Apify (Google Maps).
//
// Regla de negocio (sep 2026): lead generation para empresas ESTABLECIDAS que
// facturan $5-15K/mes. Cada rubro tiene el término de búsqueda que mejor
// recupera negocios reales y con dinero en Google Maps LATAM.
// ============================================================================

export interface NichoBusqueda {
  key: string;
  label: string;
  /** Término que se manda a Apify como `businessType` (Google Maps query). */
  query: string;
  /** Categoría del rubro (para agrupar el selector). */
  categoria: string;
}

export const CATEGORIAS_BUSQUEDA = [
  'Salud',
  'Servicios profesionales',
  'Auto / taller',
  'Belleza y bienestar',
  'Alimentación',
  'Educación',
  'Inmobiliario / construcción',
  'Comercio / retail',
  'Otros servicios',
] as const;

export const NICHOS_BUSQUEDA: NichoBusqueda[] = [
  // --- Salud ----------------------------------------------------------------
  { key: 'clinica-dental', label: 'Clínica dental', query: 'clínica dental', categoria: 'Salud' },
  { key: 'clinica-estetica', label: 'Clínica estética', query: 'clínica estética', categoria: 'Salud' },
  { key: 'centro-medico', label: 'Centro médico / consultorio', query: 'centro médico', categoria: 'Salud' },
  { key: 'veterinaria', label: 'Veterinaria', query: 'veterinaria', categoria: 'Salud' },
  { key: 'farmacia', label: 'Farmacia', query: 'farmacia', categoria: 'Salud' },
  { key: 'fisioterapia', label: 'Fisioterapia / kinesiología', query: 'fisioterapia', categoria: 'Salud' },

  // --- Servicios profesionales ---------------------------------------------
  { key: 'abogados', label: 'Bufete / estudio jurídico', query: 'bufete de abogados', categoria: 'Servicios profesionales' },
  { key: 'contabilidad', label: 'Contabilidad / asesor fiscal', query: 'estudio contable', categoria: 'Servicios profesionales' },
  { key: 'arquitectos', label: 'Arquitectura', query: 'estudio de arquitectura', categoria: 'Servicios profesionales' },
  { key: 'inmobiliaria', label: 'Inmobiliaria', query: 'inmobiliaria', categoria: 'Inmobiliario / construcción' },
  { key: 'consultoria', label: 'Consultoría / agencia', query: 'agencia de publicidad', categoria: 'Servicios profesionales' },

  // --- Auto / taller --------------------------------------------------------
  { key: 'taller-mecanico', label: 'Taller mecánico', query: 'taller mecánico', categoria: 'Auto / taller' },
  { key: 'concesionaria', label: 'Concesionaria / usados', query: 'concesionaria de autos', categoria: 'Auto / taller' },
  { key: 'lubricentro', label: 'Lubricentro / lavado', query: 'lubricentro', categoria: 'Auto / taller' },

  // --- Belleza y bienestar --------------------------------------------------
  { key: 'spa', label: 'Spa / centro estético', query: 'spa', categoria: 'Belleza y bienestar' },
  { key: 'peluqueria', label: 'Peluquería / barbería', query: 'peluquería', categoria: 'Belleza y bienestar' },
  { key: 'gimnasio', label: 'Gimnasio / fitness', query: 'gimnasio', categoria: 'Belleza y bienestar' },

  // --- Alimentación ---------------------------------------------------------
  { key: 'restaurante', label: 'Restaurante', query: 'restaurante', categoria: 'Alimentación' },
  { key: 'cafeteria', label: 'Cafetería / pastelería', query: 'cafetería', categoria: 'Alimentación' },

  // --- Educación ------------------------------------------------------------
  { key: 'colegio', label: 'Colegio privado', query: 'colegio privado', categoria: 'Educación' },
  { key: 'academia', label: 'Academia / instituto', query: 'academia', categoria: 'Educación' },
  { key: 'idiomas', label: 'Centro de idiomas', query: 'academia de idiomas', categoria: 'Educación' },
  { key: 'preuniversitario', label: 'Preuniversitario', query: 'preuniversitario', categoria: 'Educación' },

  // --- Comercio / retail ----------------------------------------------------
  { key: 'joyeria', label: 'Joyería', query: 'joyería', categoria: 'Comercio / retail' },
  { key: 'muebles', label: 'Mueblería', query: 'mueblería', categoria: 'Comercio / retail' },
  { key: 'electronica', label: 'Electrónica / tecnología', query: 'tienda de tecnología', categoria: 'Comercio / retail' },

  // --- Otros servicios ------------------------------------------------------
  { key: 'hotel', label: 'Hotel / hostería', query: 'hotel boutique', categoria: 'Otros servicios' },
  { key: 'eventos', label: 'Eventos / catering', query: 'servicio de catering', categoria: 'Otros servicios' },
  { key: 'limpieza', label: 'Servicios de limpieza', query: 'empresa de limpieza', categoria: 'Otros servicios' },
  { key: 'seguridad', label: 'Seguridad privada', query: 'empresa de seguridad privada', categoria: 'Otros servicios' },
];

/** Nicho por key (para el selector). */
export function nichoBusquedaByKey(key: string): NichoBusqueda | undefined {
  return NICHOS_BUSQUEDA.find((n) => n.key === key);
}

/** Todos los nichos, ordenados por categoría (orden estable de la lista). */
export function nichosPorCategoria(): { categoria: string; nichos: NichoBusqueda[] }[] {
  const out: { categoria: string; nichos: NichoBusqueda[] }[] = [];
  for (const cat of CATEGORIAS_BUSQUEDA) {
    const nichos = NICHOS_BUSQUEDA.filter((n) => n.categoria === cat);
    if (nichos.length) out.push({ categoria: cat, nichos });
  }
  return out;
}

/**
 * Mapea un nicho de búsqueda → segmento del prospecto. Los segmentos son la
 * clasificación interna del Minero (educación + 'otro'); un nicho de cualquier
 * rubro que no sea educación cae a 'otro' (la señal que importa para facturación
 * son las reseñas/empleados, no el segmento).
 */
export function segmentoDeNicho(nichoKey: string): 'colegio' | 'preuniversitario' | 'academia' | 'instituto' | 'capacitacion' | 'otro' {
  switch (nichoKey) {
    case 'colegio':
      return 'colegio';
    case 'preuniversitario':
      return 'preuniversitario';
    case 'academia':
    case 'idiomas':
      return 'academia';
    case 'instituto':
      return 'instituto';
    case 'capacitacion':
      return 'capacitacion';
    default:
      return 'otro';
  }
}