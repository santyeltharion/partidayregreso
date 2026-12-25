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

export const CATEGORY_ICON_SLUGS: Record<Category, string> = {
  comandante: "comandante",
  basica: "basica",
  especial: "especial",
  apoyo: "apoyo",
  pesada: "apoyo-pesado",
};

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

const legacyBackTextKeys = ["reverso_texto", "texto_reverso", "reglas_reverso", "reverso_reglas"] as const;

export function getLegacyCardBackText(data: Record<string, unknown>) {
  for (const key of legacyBackTextKeys) {
    const value = data[key];
    if (typeof value === "string" && value.trim()) return value;
  }
  return "";
}

export function hasCardBack(data: Record<string, unknown>) {
  return data.tiene_reverso === true ||
    (typeof data.reverso_url === "string" && Boolean(data.reverso_url.trim())) ||
    (Array.isArray(data.armas_reverso) && data.armas_reverso.length > 0) ||
    (Array.isArray(data.reglas_especiales_reverso) && data.reglas_especiales_reverso.length > 0) ||
    Boolean(getLegacyCardBackText(data));
}

export const WEAPON_ATTACK_TYPES = [
  "Cuerpo a cuerpo",
  "Ataque a distancia",
  "Área",
] as const;

export type WeaponAttackType = (typeof WEAPON_ATTACK_TYPES)[number];
export type WeaponDice = { blanco: number; rojo: number; negro: number };
export type DefenseDieColor = "blanco" | "rojo";
export type UnitWeapon = {
  nombre: string;
  tipo_ataque: string;
  alcance_min: number;
  alcance_max: number;
  dados: WeaponDice;
  reglas: string;
  gana_incremento_impacto: boolean;
  extra?: Record<string, unknown>;
  dados_original?: unknown;
  alcance_original?: unknown;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function numberValue(value: unknown) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(0, Math.floor(parsed)) : 0;
}

function parseWeaponDice(value: unknown): WeaponDice {
  const dice: WeaponDice = { blanco: 0, rojo: 0, negro: 0 };
  if (isRecord(value)) {
    for (const [color, aliases] of Object.entries({
      blanco: ["blanco", "white"],
      rojo: ["rojo", "red"],
      negro: ["negro", "black"],
    } satisfies Record<keyof WeaponDice, string[]>)) {
      const saved = aliases.map((alias) => value[alias]).find((item) => item !== undefined);
      dice[color as keyof WeaponDice] = numberValue(saved);
    }
    return dice;
  }

  const text = typeof value === "string" ? value : typeof value === "number" ? String(value) : "";
  for (const [color, aliases] of Object.entries({
    blanco: ["blanco", "white"],
    rojo: ["rojo", "red"],
    negro: ["negro", "black"],
  } satisfies Record<keyof WeaponDice, string[]>)) {
    const colorPattern = aliases.join("|");
    const countBefore = new RegExp(`(\\d+)\\s*(?:dados?\\s*)?(?:${colorPattern})\\b`, "i").exec(text);
    const countAfter = new RegExp(`(?:${colorPattern})\\s*[:=]?\\s*(\\d+)`, "i").exec(text);
    dice[color as keyof WeaponDice] = numberValue(countBefore?.[1] ?? countAfter?.[1]);
  }
  if (!Object.values(dice).some(Boolean) && /^\s*\d+\s*$/.test(text)) dice.blanco = numberValue(text);
  return dice;
}

function parseWeaponRange(value: unknown) {
  if (isRecord(value)) {
    return { min: numberValue(value.min), max: numberValue(value.max) };
  }
  const numbers = typeof value === "string" ? value.match(/\d+/g)?.map(Number) ?? [] : [];
  return { min: numberValue(numbers[0]), max: numberValue(numbers[1] ?? numbers[0]) };
}

function normalizeWeaponAttackType(value: unknown) {
  if (typeof value !== "string" || !value.trim()) return WEAPON_ATTACK_TYPES[0];
  const normalized = slugify(value);
  if (/cuerpo|melee|close/.test(normalized)) return WEAPON_ATTACK_TYPES[0];
  if (/distancia|ranged|range|distance/.test(normalized)) return WEAPON_ATTACK_TYPES[1];
  if (/area/.test(normalized)) return WEAPON_ATTACK_TYPES[2];
  return value;
}

export function parseUnitWeapons(value: unknown): UnitWeapon[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isRecord).map((weapon) => {
    const { nombre, tipo_ataque, alcance, dados, reglas, gana_incremento_impacto, ...extra } = weapon;
    const range = parseWeaponRange(alcance);
    return {
      nombre: typeof nombre === "string" ? nombre : "",
      tipo_ataque: normalizeWeaponAttackType(tipo_ataque),
      alcance_min: range.min,
      alcance_max: range.max,
      dados: parseWeaponDice(dados),
      reglas: Array.isArray(reglas)
        ? reglas.filter((rule): rule is string => typeof rule === "string").join("\n")
        : typeof reglas === "string" ? reglas : "",
      gana_incremento_impacto: gana_incremento_impacto === true,
      extra,
      dados_original: dados,
      alcance_original: alcance,
    };
  });
}

export function getDefenseDieColor(value: unknown): DefenseDieColor {
  if (typeof value !== "string") return "blanco";
  const normalized = slugify(value);
  return normalized === "rojo" || normalized === "red" ? "rojo" : "blanco";
}

export function getUnitPortraitUrl(card: Card) {
  if (Object.hasOwn(card.datos, "icono_url")) {
    return typeof card.datos.icono_url === "string" ? card.datos.icono_url.trim() || null : null;
  }
  return card.imagen_url;
}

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

export function getCardImageAspectRatio(cardType: CardType, data: Record<string, unknown> = {}) {
  if (cardType === "unidad") return "aspect-[1063/768]";
  if (cardType === "mejora") return "aspect-[496/768]";
  if (cardType === "batalla_escaramuza" && data.modo === "batalla") return "aspect-[1063/768]";
  return "aspect-[768/1063]";
}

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
