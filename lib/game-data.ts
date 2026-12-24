export const CARD_TYPES = [
  "unidad",
  "mejora",
  "mando",
  "batalla_escaramuza",
  "defecto",
] as const;

export type CardType = (typeof CARD_TYPES)[number];
export type Category = "comandante" | "basica" | "especial" | "apoyo" | "pesada";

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
  pesada: "Pesada",
};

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
