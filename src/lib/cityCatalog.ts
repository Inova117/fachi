// ============================================================================
// cityCatalog — catálogo curado de ciudades LATAM por poder adquisitivo.
// Fuente de datos: investigación de Hermes (no IA especulativa). El decisor
// diario SOLO elige de esta lista; nunca genera ciudades nuevas.
//
// Fuentes (ago 2026): PIB per cápita urbano — Quito $9.707, Guayaquil $9.301
// (La Hora, abr 2026); ranking de actividad (Quito/Guayaquil motores; bloque
// intermedio Machala/Cuenca/Manta); sectores ricos: Cumbayá/Tumbaco/La Carolina
// (Quito), Samborondón/Vía a la Costa/Puerto Santa Ana (Guayaquil).
//
// LATAM (sep 2026): se expande a México, Colombia y Perú para lead generation
// de empresas establecidas ($5-15K/mes). Tier por tamaño de mercado audible.
// ============================================================================

export interface CityEntry {
  key: string; // 'quito' | 'mex-cdmx'
  label: string; // 'Quito' | 'CDMX'
  country: 'Ecuador' | 'México' | 'Colombia' | 'Perú';
  /** 1 = motores (mayor mercado), 2 = intermedio, 3 = secundarias. */
  tier: 1 | 2 | 3;
  /** USD. PIB per cápita urbano, si lo tenemos. */
  gdpPerCapita?: number;
  /** Por qué (poder adquisitivo / sectores ricos). */
  note: string;
  /** Sectores ricos para refinar la búsqueda. */
  zones: string[];
}

export const CITIES: CityEntry[] = [
  // --- Ecuador --------------------------------------------------------------
  {
    key: 'quito', label: 'Quito', country: 'Ecuador', tier: 1, gdpPerCapita: 9707,
    note: 'Capital; mayor PIB per cápita. PYMES con capacidad de pago en norte y valles.',
    zones: ['Cumbayá', 'Tumbaco', 'La Carolina', 'Iñaquito', 'Valle de los Chillos'],
  },
  {
    key: 'guayaquil', label: 'Guayaquil', country: 'Ecuador', tier: 1, gdpPerCapita: 9301,
    note: 'Motor comercial; puerto. Zona rica: Samborondón, Vía a la Costa, norte.',
    zones: ['Samborondón', 'Puerto Santa Ana', 'Urdesa', 'Kennedy', 'Vía a la Costa', 'Daule'],
  },
  { key: 'cuenca', label: 'Cuenca', country: 'Ecuador', tier: 2, note: '3ra ciudad; clase media sólida, servicios, alto costo de vida.', zones: [] },
  { key: 'machala', label: 'Machala', country: 'Ecuador', tier: 2, note: 'Agroexportación (banano/oro); bloque intermedio de PIB.', zones: [] },
  { key: 'manta', label: 'Manta', country: 'Ecuador', tier: 2, note: 'Puerto + turismo; zona top para invertir (2025).', zones: [] },
  { key: 'ambato', label: 'Ambato', country: 'Ecuador', tier: 2, note: 'Comercio y manufactura; economía intermedia.', zones: [] },
  { key: 'loja', label: 'Loja', country: 'Ecuador', tier: 3, note: 'Economía media; polo universitario.', zones: [] },
  { key: 'riobamba', label: 'Riobamba', country: 'Ecuador', tier: 3, note: 'Economía media.', zones: [] },
  { key: 'ibarra', label: 'Ibarra', country: 'Ecuador', tier: 3, note: 'Economía media.', zones: [] },
  { key: 'santo-domingo', label: 'Santo Domingo', country: 'Ecuador', tier: 3, note: 'Comercio agro.', zones: [] },
  { key: 'portoviejo', label: 'Portoviejo', country: 'Ecuador', tier: 3, note: 'Capital de Manabí.', zones: [] },
  { key: 'salinas', label: 'Salinas / La Libertad', country: 'Ecuador', tier: 3, note: 'Costa, turismo y retiro.', zones: [] },

  // --- México ---------------------------------------------------------------
  {
    key: 'mex-cdmx', label: 'CDMX', country: 'México', tier: 1,
    note: 'Mercado #1 LATAM; PYMES y empresas medianas con capacidad de pago alta.',
    zones: ['Polanco', 'Condesa', 'Roma', 'Santa Fe', 'Reforma'],
  },
  {
    key: 'mex-guadalajara', label: 'Guadalajara', country: 'México', tier: 1,
    note: 'Segundo mercado; polo tech y de servicios.',
    zones: ['Zapopan', 'Providencia', 'Andares'],
  },
  {
    key: 'mex-monterrey', label: 'Monterrey', country: 'México', tier: 1,
    note: 'Mayor poder adquisitivo per cápita de México; industrial.',
    zones: ['San Pedro Garza García', 'Valle Oriente', 'Cumbres'],
  },
  { key: 'mex-puebla', label: 'Puebla', country: 'México', tier: 2, note: 'Clase media sólida; manufactura y servicios.', zones: [] },
  { key: 'mex-queretaro', label: 'Querétaro', country: 'México', tier: 2, note: 'Crecimiento rápido; nearshoring.', zones: ['Juriquilla', 'El Campanario'] },
  { key: 'mex-merida', label: 'Mérida', country: 'México', tier: 2, note: 'Crecimiento y calidad de vida; turismo y servicios.', zones: ['Altabrisa', 'Montebello'] },
  { key: 'mex-tijuana', label: 'Tijuana', country: 'México', tier: 2, note: 'Frontera; comercio y manufactura.', zones: [] },

  // --- Colombia -------------------------------------------------------------
  {
    key: 'col-bogota', label: 'Bogotá', country: 'Colombia', tier: 1,
    note: 'Mercado #1 Colombia; PYMES y empresas medianas.',
    zones: ['Chapinero', 'Usaquén', 'Chicó', 'Multicentro'],
  },
  {
    key: 'col-medellin', label: 'Medellín', country: 'Colombia', tier: 1,
    note: 'Motor de servicios/tecnología; crecimiento sólido.',
    zones: ['El Poblado', 'Envigado', 'Laureles'],
  },
  {
    key: 'col-cali', label: 'Cali', country: 'Colombia', tier: 2,
    note: 'Tercer mercado; comercio y agroindustria.',
    zones: ['Ciudad Jardín', 'El Peñón'],
  },
  {
    key: 'col-barranquilla', label: 'Barranquilla', country: 'Colombia', tier: 2,
    note: 'Puerto caribe; comercio en crecimiento.',
    zones: ['Alto Prado', 'Villa Country'],
  },
  { key: 'col-bucaramanga', label: 'Bucaramanga', country: 'Colombia', tier: 3, note: 'Clase media; servicios.', zones: [] },

  // --- Perú ---------------------------------------------------------------
  {
    key: 'per-lima', label: 'Lima', country: 'Perú', tier: 1,
    note: 'Mercado #1 Perú; concentra la mayor actividad económica.',
    zones: ['San Isidro', 'Miraflores', 'La Molina', 'Surco'],
  },
  { key: 'per-arequipa', label: 'Arequipa', country: 'Perú', tier: 2, note: 'Segundo mercado; comercio y agro.', zones: [] },
  { key: 'per-trujillo', label: 'Trujillo', country: 'Perú', tier: 2, note: 'Norte; agroindustria.', zones: [] },
];

export function cityByKey(key: string): CityEntry | undefined {
  return CITIES.find((c) => c.key === key);
}

export function citiesByTier(tier: 1 | 2 | 3): CityEntry[] {
  return CITIES.filter((c) => c.tier === tier);
}

/** Lista de países disponibles (para agrupar el selector). */
export function countriesInCatalog(): Array<'Ecuador' | 'México' | 'Colombia' | 'Perú'> {
  const seen = new Set<string>();
  const out: Array<'Ecuador' | 'México' | 'Colombia' | 'Perú'> = [];
  for (const c of CITIES) {
    if (!seen.has(c.country)) {
      seen.add(c.country);
      out.push(c.country);
    }
  }
  return out;
}

/** Ciudades de un país, orden estable de la lista. */
export function citiesByCountry(country: CityEntry['country']): CityEntry[] {
  return CITIES.filter((c) => c.country === country);
}

/** Orden de selección por defecto: tier 1 → 2 → 3, orden estable de la lista. */
export function defaultCityOrder(): CityEntry[] {
  return [...CITIES].sort((a, b) => a.tier - b.tier);
}