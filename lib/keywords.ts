import { slugify } from "@/lib/game-data";

export type Keyword = { id: string; name: string };

const keywordDefinitions = [
  "Ciudad de los trasgos",
  "Moria",
  "Khand",
  "Rhûn",
  "Horda Serpiente",
  "Abrakhân",
  "Kârna",
  "Rufián",
  "Corsario",
  "Hashârin",
  "Araña",
  "Elfo",
  "Rey",
  "Monstruo",
  "Infantería",
  "Bestia",
"Carro de Guerra",
  "Caballería",
  "Máquina de asedio",
  "Hombre",
  "Jabalí",
  "Dragón",
  "Trasgo",
  "Huargo",
  "Troll",
  "Orco",
  "Nazgûl",
  "Caragor",
  "Uruk",
  "Mago",
  "Enano",
  "Hobbit",
  "Ent",
  "Murciélago",
  "Ithilien",
  "Minas-Tirith",
  "Frontera de Mordor",
  "Dunharrow",
  "Senescal",
  "Bree",
  "Lorien",
  "Bosque Negro",
  "Ered Mithrin",
  "Colina de Hierro",
  "Erebor",
  "Compañía de Thorin",
  "Khazad-Dûm",
  "Forochel",
  "Balrog",
  "Mahûd",
  "Haradrim",
  "Mûmak",
  "Ghûl",
  "Graug",
  "Druedain",
  "Beornidas",
  "Compañía Gris",
  "Eregion",
  "Teleri",
  "Lindon",
  "Fieles",
  "Hombres del Rey",
  "Anfalas",
  "Belfalas",
  "Pinnath-Gelith",
  "Lossarnach",
  "Lebennin",
  "Valle de Ringló",
  "Valle de Morthond",
  "Lamedon",
  "Esgaroth",
  "Éothéod",
  "Valle",
] as const;

export const KEYWORDS: Keyword[] = keywordDefinitions.map((name) => ({
  id: slugify(name),
  name,
}));

export function getKeywordId(value: string) {
  const normalized = slugify(value);
  return KEYWORDS.find((keyword) => keyword.id === normalized)?.id ?? null;
}

export function getKeywordLabel(value: string) {
  const id = getKeywordId(value);
  return KEYWORDS.find((keyword) => keyword.id === id)?.name ?? value;
}

export function normalizeKeywordValues(value: unknown) {
  const values = Array.isArray(value)
    ? value
    : typeof value === "string" ? value.split(/\r?\n/) : [];
  const seen = new Set<string>();
  const normalizedValues: string[] = [];

  for (const rawValue of values) {
    if (typeof rawValue !== "string" || !rawValue.trim()) continue;
    const trimmed = rawValue.trim();
    const id = getKeywordId(trimmed);
    const canonicalValue = id ?? trimmed;
    const uniqueKey = id ? `id:${id}` : `legacy:${trimmed.toLocaleLowerCase()}`;
    if (seen.has(uniqueKey)) continue;
    seen.add(uniqueKey);
    normalizedValues.push(canonicalValue);
  }

  return normalizedValues;
}

function keywordKey(value: string) {
  return getKeywordId(value) ?? value.trim().toLocaleLowerCase();
}

export function getUpgradeKeywordChanges(data: Record<string, unknown>) {
  const added = normalizeKeywordValues(
    Object.hasOwn(data, "palabras_clave_que_anade")
      ? data.palabras_clave_que_anade
      : data.palabras_clave,
  );
  const addedKeys = new Set(added.map(keywordKey));
  const lost = normalizeKeywordValues(data.palabras_clave_que_pierde)
    .filter((value) => !addedKeys.has(keywordKey(value)));
  return { added, lost };
}

export function getEffectiveKeywords(baseValues: unknown, upgrades: Record<string, unknown>[]) {
  const added = normalizeKeywordValues(baseValues);
  const lostKeys = new Set<string>();
  const result = new Map(added.map((value) => [keywordKey(value), value]));

  for (const upgrade of upgrades) {
    const changes = getUpgradeKeywordChanges(upgrade);
    for (const value of changes.added) result.set(keywordKey(value), value);
    for (const value of changes.lost) lostKeys.add(keywordKey(value));
  }

  for (const key of lostKeys) result.delete(key);
  return [...result.values()];
}


