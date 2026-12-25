export const CARD_TYPES = [
  "unidad",
  "mejora",
  "mando",
  "batalla_escaramuza",
  "defecto",
] as const;

export type CardType = (typeof CARD_TYPES)[number];
export type Category = "comandante" | "basica" | "especial" | "apoyo" | "pesada";

export const UNIT_CATEGORIES: Array<{ id: Category; label: string }> = [
  { id: "basica", label: "Básica" },
  { id: "especial", label: "Especial" },
  { id: "apoyo", label: "Apoyo" },
  { id: "pesada", label: "Apoyo Pesado" },
  { id: "comandante", label: "Comandante" },
];

export const UPGRADE_CATEGORIES = [
  { slug: "anillo", label: "Anillo" },
  { slug: "arma", label: "Arma" },
  { slug: "armadura", label: "Armadura" },
  { slug: "dotacion", label: "Dotación" },
  { slug: "dragon", label: "Dragón" },
  { slug: "estandarte", label: "Estandarte" },
  { slug: "fauna-y-flora", label: "Fauna y Flora" },
  { slug: "heroe", label: "Héroe" },
  { slug: "hechizo-de-consternacion", label: "Hechizo de Consternación" },
  { slug: "hechizo-de-destruccion", label: "Hechizo de Destrucción" },
  { slug: "hechizo-de-hielo", label: "Hechizo de Hielo" },
  { slug: "hechizo-de-luz", label: "Hechizo de Luz" },
  { slug: "hechizo-de-naturaleza", label: "Hechizo de Naturaleza" },
  { slug: "hechizo-de-oscuridad", label: "Hechizo de Oscuridad" },
  { slug: "montura", label: "Montura" },
  { slug: "mumak", label: "Mumak" },
  { slug: "municion", label: "Munición" },
  { slug: "musica", label: "Música" },
  { slug: "numenor", label: "Númenor" },
  { slug: "objeto", label: "Objeto" },
  { slug: "palantir", label: "Palantir" },
  { slug: "regalo-elfico", label: "Regalo Élfico" },
  { slug: "tripulacion", label: "Tripulación" },
  { slug: "espectro", label: "Espectro" },
  { slug: "hogar-enano", label: "Hogar Enano" },
  { slug: "tribu-orca", label: "Tribu Orca" },
] as const;

export type Army = {
  id: string;
  nombre: string;
  slug: string;
  bando: "luz" | "oscuridad";
  icono_url: string | null;
  imagen_portada_url: string | null;
  color_hex: string | null;
  descripcion: string | null;
  aliados: string[] | null;
};

export type Card = {
  id: string;
  nombre: string;
  es_unica: boolean;
  tipo_carta: CardType;
  faccion: string | null;
  puntos: number;
  imagen_url: string | null;
  reglas_texto: string | null;
  datos: Record<string, unknown>;
};

export type ArmyEntry = {
  carta_id: string;
  nombre: string;
  categoria: Category;
  puntos: number;
  mejoras: Array<{
    carta_id: string;
    nombre: string;
    tipo_mejora: string;
    puntos: number;
  }>;
};

export type ListContent = {
  es_oficial?: boolean;
  es_destacada?: boolean;
  unidades: ArmyEntry[];
  mazo_mando: Array<{ carta_id: string; nombre: string; prioridad: 1 | 2 | 3 | 4 }>;
  notas?: string;
};

export const CARD_TYPE_LABELS: Record<CardType, string> = {
  unidad: "Unidad",
  mejora: "Mejora",
  mando: "Mando",
  batalla_escaramuza: "Batalla / Escaramuza",
  defecto: "Defecto",
};

export const CATEGORY_LABELS: Record<Category, string> = {
  comandante: "Comandante",
  basica: "Básica",
  especial: "Especial",
  apoyo: "Apoyo",
  pesada: "Apoyo Pesado",
};

export function getUpgradeSlotCounts(data: Record<string, unknown>) {
  const counts: Record<string, number> = {};
  const savedCounts = data.mejoras_slots;
  if (typeof savedCounts === "object" && savedCounts !== null && !Array.isArray(savedCounts)) {
    for (const [rawSlug, value] of Object.entries(savedCounts)) {
      const slug = slugify(rawSlug);
      const count = typeof value === "number" ? value : Number(value);
      if (slug && Number.isFinite(count) && count >= 0) {
        counts[slug] = Math.floor(count);
      }
    }
  }

  if (Object.keys(counts).length) return counts;

  const legacySlots = data.ranuras_mejora;
  if (Array.isArray(legacySlots)) {
    for (const value of legacySlots) {
      if (typeof value !== "string") continue;
      const slug = slugify(value);
      if (slug) counts[slug] = (counts[slug] ?? 0) + 1;
    }
  }
  return counts;
}

export const LIST_LIMITS: Record<
  "escaramuza" | "batalla",
  Record<Category, { min: number; max: number }>
> = {
  escaramuza: {
    comandante: { min: 1, max: 1 },
    basica: { min: 2, max: 4 },
    especial: { min: 0, max: 2 },
    apoyo: { min: 0, max: 2 },
    pesada: { min: 0, max: 1 },
  },
  batalla: {
    comandante: { min: 1, max: 2 },
    basica: { min: 3, max: 6 },
    especial: { min: 0, max: 3 },
    apoyo: { min: 0, max: 3 },
    pesada: { min: 0, max: 2 },
  },
};

export function slugify(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export function isCardType(value: string): value is CardType {
  return CARD_TYPES.includes(value as CardType);
}
