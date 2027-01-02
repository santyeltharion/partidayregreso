export const BATTLE_DECK_ASSOCIATED_CARD_TYPE = "carta_asociada_mazo_batalla" as const;

export const CARD_TYPES = [
  "unidad",
  "mejora",
  "mando",
  "batalla_escaramuza",
  BATTLE_DECK_ASSOCIATED_CARD_TYPE,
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
  { slug: "arma", label: "Arma" },
  { slug: "armadura", label: "Armadura" },
  { slug: "musica", label: "Música" },
  { slug: "estandarte", label: "Estandarte" },
  { slug: "heroe", label: "Héroe" },
  { slug: "montura", label: "Montura" },
  { slug: "anillo", label: "Anillo" },
  { slug: "palantir", label: "Palantir" },
  { slug: "fauna-y-flora", label: "Flora o fauna" },
  { slug: "objeto", label: "Objeto" },
  { slug: "regalo-elfico", label: "Regalo Élfico" },
  { slug: "dotacion", label: "Dotación" },
  { slug: "municion", label: "Munición" },
  { slug: "tripulacion", label: "Tripulación" },
  { slug: "mumak", label: "Mûmak" },
  { slug: "dragon", label: "Dragón" },
  { slug: "hogar-enano", label: "Hogar enano" },
  { slug: "numenor", label: "Númenor" },
  { slug: "tribu-orca", label: "Tribu Orca" },
  { slug: "espectro", label: "Sombras de Guerra" },
  { slug: "hechizo-de-consternacion", label: "Hechizo de Consternación" },
  { slug: "hechizo-de-destruccion", label: "Hechizo de Destrucción" },
  { slug: "hechizo-de-hielo", label: "Hechizo de Hielo" },
  { slug: "hechizo-de-luz", label: "Hechizo de Luz" },
  { slug: "hechizo-de-naturaleza", label: "Hechizo de Naturaleza" },
  { slug: "hechizo-de-oscuridad", label: "Hechizo de Oscuridad" },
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
  datos: CardData;
};

export function getCardFactionSlugs(value: string | string[] | null | undefined): string[] {
  let factions: unknown[] = [];
  if (Array.isArray(value)) {
    factions = value;
  } else if (typeof value === "string" && value.trim()) {
    try {
      const parsed: unknown = JSON.parse(value);
      factions = Array.isArray(parsed) ? parsed : value.split(",");
    } catch {
      factions = value.split(",");
    }
  }
  return [...new Set(factions.filter((faction): faction is string => typeof faction === "string").map((faction) => faction.trim()).filter(Boolean))];
}

export type CardData = Record<string, unknown> & {
  aliados_conveniencia?: string[] | string | boolean;
  aliados_conveniencia_legacy?: boolean;
  comandante_asociado?: unknown;
  comandante_asociado_id?: unknown;
  cartas_vinculadas?: unknown;
  max_copias?: unknown;
  palabras_clave?: unknown;
  palabras_clave_que_anade?: unknown;
  palabras_clave_que_pierde?: unknown;
  reglas_especiales?: unknown;
  reserva_ataque?: unknown;
  descartable?: boolean;
  equipo_obligatorio?: MandatoryEquipment | null;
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
  "Arrollar",
  "Ataque en función de heridas"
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

export function parseWeaponRangeValue(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) && value >= 0 ? value : null;
  if (typeof value !== "string") return null;

  const text = value.trim();
  const fraction = /^(\d+)\s*\/\s*(\d+)$/.exec(text);
  if (fraction) {
    const denominator = Number(fraction[2]);
    return denominator > 0 ? Number(fraction[1]) / denominator : null;
  }
  if (!/^(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(text)) return null;

  const parsed = Number(text.replace(",", "."));
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

export function formatWeaponRangeValue(value: number) {
  return value === 0.5 ? "1/2" : String(value);
}

export function getUpgradeCategorySlug(value: string) {
  const slug = slugify(value);
  return UPGRADE_CATEGORIES.find((category) => category.slug === slug || slugify(category.label) === slug)?.slug ?? slug;
}

export type MandatoryEquipment =
  | { modo: "mejora_concreta"; valores: string[] }
  | { modo: "ranura"; valores: string[] };

export function getMandatoryEquipment(data: Record<string, unknown>): MandatoryEquipment | null {
  const saved = data.equipo_obligatorio;
  if (!isRecord(saved) || (saved.modo !== "mejora_concreta" && saved.modo !== "ranura") || !Array.isArray(saved.valores)) {
    return null;
  }
  const values = [...new Set(saved.valores.filter((value): value is string => typeof value === "string" && Boolean(value.trim()))
    .map((value) => saved.modo === "ranura" ? getUpgradeCategorySlug(value) : value.trim())
    .filter(Boolean))];
  return { modo: saved.modo, valores: values };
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
    const min = parseWeaponRangeValue(value.min ?? value.alcance_min) ?? 0;
    return { min, max: parseWeaponRangeValue(value.max ?? value.alcance_max ?? min) ?? min };
  }
  if (typeof value === "number") {
    const reach = parseWeaponRangeValue(value) ?? 0;
    return { min: reach, max: reach };
  }
  const values = typeof value === "string"
    ? value.match(/\d+\s*\/\s*\d+|\d+(?:[.,]\d+)?|[.,]\d+/g)?.map(parseWeaponRangeValue) ?? []
    : [];
  const min = values[0] ?? 0;
  return { min, max: values[1] ?? min };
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
    const {
      nombre,
      tipo_ataque,
      alcance,
      alcance_min,
      alcance_max,
      dados,
      dados_original,
      alcance_original,
      reglas,
      gana_incremento_impacto,
      ...extra
    } = weapon;
    const attackType = normalizeWeaponAttackType(tipo_ataque);
    const explicitMin = parseWeaponRangeValue(alcance_min);
    const explicitMax = parseWeaponRangeValue(alcance_max);
    const range = alcance_min !== undefined || alcance_max !== undefined
      ? {
          min: explicitMin ?? 0,
          max: explicitMax ?? explicitMin ?? 0,
        }
      : parseWeaponRange(alcance);
    const normalizedRange = attackType === "Área"
      ? { min: range.max, max: range.max }
      : range;
    return {
      nombre: typeof nombre === "string" ? nombre : "",
      tipo_ataque: attackType,
      alcance_min: normalizedRange.min,
      alcance_max: normalizedRange.max,
      dados: parseWeaponDice(dados),
      reglas: Array.isArray(reglas)
        ? reglas.filter((rule): rule is string => typeof rule === "string").join("\n")
        : typeof reglas === "string" ? reglas : "",
      gana_incremento_impacto: gana_incremento_impacto === true,
      extra,
      dados_original: dados_original ?? dados,
      alcance_original: alcance_original ?? alcance,
    };
  });
}

export function getWeaponRangeLabel(weapon: Pick<UnitWeapon, "tipo_ataque" | "alcance_min" | "alcance_max">) {
  if (weapon.tipo_ataque === "Área") return formatWeaponRangeValue(weapon.alcance_max);
  if (weapon.tipo_ataque !== "Ataque a distancia") return "";
  return weapon.alcance_min === weapon.alcance_max
    ? formatWeaponRangeValue(weapon.alcance_min)
    : `${formatWeaponRangeValue(weapon.alcance_min)}–${formatWeaponRangeValue(weapon.alcance_max)}`;
}

export function getUnitMaxCopies(card: Pick<Card, "es_unica" | "nombre" | "datos">) {
  if (!card.es_unica && !card.nombre.includes("*")) return null;
  const savedLimit = Number(card.datos.max_copias);
  return Number.isFinite(savedLimit) && savedLimit >= 1 ? Math.floor(savedLimit) : 1;
}

export function isCounterpartUnit(card: Card | null | undefined) {
  return card?.tipo_carta === "unidad" && card.datos.es_contrapartida === true;
}

function getUnitDependencyReferences(value: unknown): string[] {
  if (typeof value === "string") return value.trim() ? [value.trim()] : [];
  if (Array.isArray(value)) return value.flatMap(getUnitDependencyReferences);
  if (isRecord(value)) return ["id", "slug", "nombre"].flatMap((key) => getUnitDependencyReferences(value[key]));
  return [];
}

export function getUnitDependencyCard(card: Card, cards: Card[]) {
  if (card.tipo_carta !== "unidad") return null;
  for (const reference of getUnitDependencyReferences(card.datos.depende_de)) {
    const normalizedReference = slugify(reference);
    const matchedCard = cards.find((candidate) =>
      candidate.tipo_carta === "unidad" && candidate.id === reference,
    ) ?? cards.find((candidate) =>
      candidate.tipo_carta === "unidad" &&
      [candidate.nombre, candidate.datos.slug].some((value) =>
        typeof value === "string" && slugify(value) === normalizedReference,
      ),
    );
    if (matchedCard) return matchedCard;
  }
  return null;
}

export function isCommanderUnit(card: Card) {
  if (card.tipo_carta !== "unidad" || isCounterpartUnit(card)) return false;
  return ["categoria", "rango", "rango_unidad"].some((key) => {
    const value = card.datos[key];
    return typeof value === "string" && slugify(value) === "comandante";
  });
}

export function getAssociatedCommanderCard(
  data: Record<string, unknown>,
  commanders: Card[],
  preferredFaction?: string | string[] | null,
) {
  const savedId = typeof data.comandante_asociado_id === "string"
    ? data.comandante_asociado_id.trim()
    : "";
  const legacyValue = typeof data.comandante_asociado === "string"
    ? data.comandante_asociado.trim()
    : "";
  const commanderId = savedId || legacyValue;
  const byId = commanders.find((commander) => commander.id === commanderId);
  if (byId) return byId;
  if (!legacyValue) return null;

  const normalizedName = slugify(legacyValue);
  const matchingCommanders = commanders.filter((commander) => slugify(commander.nombre) === normalizedName);
  const preferredFactions = getCardFactionSlugs(preferredFaction);
  return matchingCommanders.find((commander) =>
    getCardFactionSlugs(commander.faccion).some((faction) => preferredFactions.includes(faction)),
  ) ?? matchingCommanders[0] ?? null;
}

export function getAssociatedCommanderLabel(
  data: Record<string, unknown>,
  commanders: Card[],
  preferredFaction?: string | string[] | null,
) {
  const commander = getAssociatedCommanderCard(data, commanders, preferredFaction);
  if (commander) return commander.nombre;
  return typeof data.comandante_asociado === "string" ? data.comandante_asociado.trim() : "";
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

export function getCardIconUrl(card: Card) {
  if (card.tipo_carta === "unidad") return getUnitPortraitUrl(card);
  if (card.tipo_carta === "defecto") {
    const savedIcon = card.datos.icono_url;
    return typeof savedIcon === "string" && savedIcon.trim() ? savedIcon.trim() : card.imagen_url;
  }
  if (card.tipo_carta === "batalla_escaramuza") {
    const savedIcon = card.datos.icono_url;
    return typeof savedIcon === "string" ? savedIcon.trim() || null : null;
  }
  if (card.tipo_carta === "mando") {
    const savedIcon = card.datos.icono_url;
    return typeof savedIcon === "string" ? savedIcon.trim() || null : null;
  }
  if (card.tipo_carta === BATTLE_DECK_ASSOCIATED_CARD_TYPE) {
    const savedIcon = card.datos.icono_url;
    return typeof savedIcon === "string" ? savedIcon.trim() || null : null;
  }
  if (card.tipo_carta !== "mejora") return null;
  const savedIcon = card.datos.icono_url;
  if (typeof savedIcon === "string" && savedIcon.trim()) return savedIcon.trim();
  const upgradeType = typeof card.datos.tipo_mejora === "string" ? getUpgradeCategorySlug(card.datos.tipo_mejora) : "";
  const category = UPGRADE_CATEGORIES.find((item) => item.slug === upgradeType);
  return category ? `/iconos/mejoras/${category.slug}.png` : null;
}

function getAssociatedUnitReferences(value: unknown): string[] {
  if (typeof value === "string") return value.split(/[\r\n,;|]/).map((reference) => reference.trim()).filter(Boolean);
  if (Array.isArray(value)) return value.flatMap(getAssociatedUnitReferences);
  if (isRecord(value)) {
    return ["id", "slug", "nombre"].flatMap((key) => getAssociatedUnitReferences(value[key]));
  }
  return [];
}

export function getAssociatedDefectCards(unitCard: Card, cards: Card[]) {
  if (unitCard.tipo_carta !== "unidad") return [];
  const associatedUnitSlugs = new Set([
    unitCard.id,
    unitCard.nombre,
    unitCard.datos.slug,
    unitCard.datos.id,
  ].filter((value): value is string => typeof value === "string" && Boolean(value.trim())).map(slugify));
  const associatedDefectIds = new Set<string>();

  return cards.filter((card) => {
    if (card.tipo_carta !== "defecto" || associatedDefectIds.has(card.id)) return false;
    const references = [
      card.datos.unidad_asociada,
      card.datos.unidad_asociada_id,
      card.datos.unidad_asociada_slug,
      card.datos.unidad_asociada_nombre,
    ].flatMap(getAssociatedUnitReferences);
    const matchesUnit = references.some((reference) =>
      reference === unitCard.id || associatedUnitSlugs.has(slugify(reference)),
    );
    if (matchesUnit) associatedDefectIds.add(card.id);
    return matchesUnit;
  });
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

export type CommandDeckEntry = {
  carta_id: string;
  nombre: string;
  prioridad: 1 | 2 | 3 | 4;
};

export type ListContent = {
  es_oficial?: boolean;
  es_destacada?: boolean;
  unidades: ArmyEntry[];
  mazo_mando: CommandDeckEntry[];
  carta_mando_base_id?: string;
  carta_mando_base_nombre?: string;
  objetivo_id?: string;
  despliegue_id?: string;
  objetivos_ids?: string[];
  despliegues_ids?: string[];
  condiciones_ids?: string[];
  notas?: string;
};

export type MatchPhase = "preparacion" | "mazo_batalla" | "en_curso";
export type MatchRow = {
  id: string;
  codigo_invitacion: string;
  creador_id: string;
  fase: MatchPhase;
  mazo_estado: Record<string, unknown>;
  created_at: string;
};
export type MatchParticipant = {
  partida_id: string;
  jugador_id: string;
  asiento: 1 | 2;
  lista_id: string | null;
  puntos_snapshot: number | null;
};
export type BattleDeckSlot = {
  posicion: number;
  carta_id: string | null;
  nombre?: string;
  subtipo?: string;
  icono_url?: string | null;
  imagen_url?: string | null;
  datos?: Record<string, unknown>;
  estado: string;
  retirado_por?: string;
  origen?: "lista" | "catalogo";
};
export type BattleDeckTurn = { jugador_id: string; ronda: 1 | 2 };
export type BattleCommandChoice = CommandDeckEntry;
export type BattleUnitActivation = { jugador_id: string; unidad_indice: number };
export type BattleUsedCommand = { jugador_id: string; carta_id: string; turno: number; nombre?: string };
export type BattleDeckState = {
  version: number;
  jugador_con_menos_puntos: string;
  jugador_aportador_id?: string;
  jugador_azul_id?: string;
  jugador_rojo_id?: string;
  puntos_aportador?: number;
  origen_seleccion_mazo?: "veto" | "azar";
  relleno_catalogo?: boolean;
  cartas: BattleDeckSlot[];
  fila: BattleDeckSlot[];
  descartadas: BattleDeckSlot[];
  cartas_vetadas?: BattleDeckSlot[];
  cartas_finales?: BattleDeckSlot[];
  turnos: BattleDeckTurn[];
  indice_turno: number;
  acciones: Array<{ jugador_id: string; ronda: 1 | 2; accion: "pasar" | "vetar" | "quitar_izquierda"; carta_id?: string | null }>;
  catalogo_conectado: boolean;
  turno_actual?: number;
  activaciones_turno?: BattleUnitActivation[];
  mandos_por_turno?: Record<string, Record<string, BattleCommandChoice>>;
  mandos_usados?: BattleUsedCommand[];
};
export type OpponentListUnit = {
  carta_id: string;
  nombre: string;
  categoria: string;
  puntos: number;
  mejoras: Array<{ carta_id: string; nombre: string; tipo_mejora: string; puntos: number }>;
};
export type OpponentArmy = {
  id: string;
  nombre: string;
  modo: string;
  faccion: string;
  limite_puntos: number;
  contenido: { unidades: OpponentListUnit[] };
};
export type MatchOpponent = {
  jugador_id: string;
  asiento: 1 | 2;
  puntos_snapshot: number | null;
  lista: OpponentArmy | null;
} | null;

export const CARD_TYPE_LABELS: Record<CardType, string> = {
  unidad: "Unidad",
  mejora: "Mejora",
  mando: "Mando",
  batalla_escaramuza: "Batalla / Escaramuza",
  [BATTLE_DECK_ASSOCIATED_CARD_TYPE]: "Cartas asociadas al mazo de batalla",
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
      const slug = getUpgradeCategorySlug(rawSlug);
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
      const slug = getUpgradeCategorySlug(value);
      if (slug) counts[slug] = (counts[slug] ?? 0) + 1;
    }
  }
  return counts;
}

function parseUpgradeSlotMap(value: unknown) {
  const changes: Record<string, number> = {};
  if (!isRecord(value)) return changes;
  for (const [rawSlug, rawCount] of Object.entries(value)) {
    const slug = getUpgradeCategorySlug(rawSlug);
    const count = typeof rawCount === "number" ? rawCount : Number(rawCount);
    if (slug && Number.isFinite(count)) {
      const integerCount = Math.trunc(count);
      if (integerCount !== 0) changes[slug] = integerCount;
    }
  }
  return changes;
}

export function getUpgradeSlotChanges(data: Record<string, unknown>) {
  if (Object.hasOwn(data, "cambios_ranuras")) {
    return parseUpgradeSlotMap(data.cambios_ranuras);
  }
  if (isRecord(data.otorga_ranuras)) return parseUpgradeSlotMap(data.otorga_ranuras);

  const legacyValues = Array.isArray(data.otorga_ranuras)
    ? data.otorga_ranuras
    : typeof data.otorga_ranuras === "string" ? data.otorga_ranuras.split(/\r?\n/) : [];
  const changes: Record<string, number> = {};
  for (const value of legacyValues) {
    if (typeof value !== "string") continue;
    const slug = getUpgradeCategorySlug(value);
    if (slug) changes[slug] = (changes[slug] ?? 0) + 1;
  }
  return changes;
}

export function getEffectiveUpgradeSlotCounts(
  unitData: Record<string, unknown>,
  equippedUpgradeData: Record<string, unknown>[],
) {
  const counts = getUpgradeSlotCounts(unitData);
  const changes: Record<string, number> = {};
  for (const data of equippedUpgradeData) {
    for (const [slug, change] of Object.entries(getUpgradeSlotChanges(data))) {
      changes[slug] = (changes[slug] ?? 0) + change;
    }
  }
  for (const [slug, change] of Object.entries(changes)) {
    counts[slug] = Math.max(0, (counts[slug] ?? 0) + change);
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

const DAMAGE_UNIT_SLUGS = new Set(["maquina-de-asedio", "carro-de-guerra"]);

export function getUnitValueLabel(data: Record<string, unknown> | null | undefined) {
  const unitType = typeof data?.tipo_unidad === "string" ? [data.tipo_unidad] : [];
  const rawKeywords = data?.palabras_clave;
  const keywords = Array.isArray(rawKeywords)
    ? rawKeywords
    : typeof rawKeywords === "string" ? rawKeywords.split(/[\r\n,]/) : [];

  return [...unitType, ...keywords].some((value) =>
    typeof value === "string" && DAMAGE_UNIT_SLUGS.has(slugify(value)),
  ) ? "Daño" : "Valor";
}

export function isCardType(value: string): value is CardType {
  return CARD_TYPES.includes(value as CardType);
}
