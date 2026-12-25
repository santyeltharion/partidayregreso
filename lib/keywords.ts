import { slugify } from "@/lib/game-data";

export type KeywordGroup = "facciones-grupos" | "razas-criaturas-lugares";
export type Keyword = { id: string; name: string; group: KeywordGroup };

const keywordDefinitions = [
  ["facciones-grupos", "Ciudad de los trasgos"],
  ["facciones-grupos", "Moria"],
  ["facciones-grupos", "Khand"],
  ["facciones-grupos", "Rhûn"],
  ["facciones-grupos", "Horda Serpiente"],
  ["facciones-grupos", "Abrakhân"],
  ["facciones-grupos", "Kârna"],
  ["facciones-grupos", "Rufián"],
  ["facciones-grupos", "Corsario"],
  ["facciones-grupos", "Hashârin"],
  ["razas-criaturas-lugares", "Araña"],
  ["razas-criaturas-lugares", "Elfo"],
  ["razas-criaturas-lugares", "Hombre"],
  ["razas-criaturas-lugares", "Jabalí"],
  ["razas-criaturas-lugares", "Dragón"],
  ["razas-criaturas-lugares", "Trasgo"],
  ["razas-criaturas-lugares", "Huargo"],
  ["razas-criaturas-lugares", "Troll"],
  ["razas-criaturas-lugares", "Orco"],
  ["razas-criaturas-lugares", "Nazgûl"],
  ["razas-criaturas-lugares", "Caragor"],
  ["razas-criaturas-lugares", "Uruk"],
  ["razas-criaturas-lugares", "Mago"],
  ["razas-criaturas-lugares", "Enano"],
  ["razas-criaturas-lugares", "Hobbit"],
  ["razas-criaturas-lugares", "Ent"],
  ["razas-criaturas-lugares", "Murciélago"],
  ["razas-criaturas-lugares", "Ithilien"],
  ["razas-criaturas-lugares", "Minas-Tirith"],
  ["razas-criaturas-lugares", "Frontera de Mordor"],
  ["razas-criaturas-lugares", "Dunharrow"],
  ["razas-criaturas-lugares", "Senescal"],
  ["razas-criaturas-lugares", "Bree"],
  ["razas-criaturas-lugares", "Lorien"],
  ["razas-criaturas-lugares", "Bosque Negro"],
  ["razas-criaturas-lugares", "Ered Mithrin"],
  ["razas-criaturas-lugares", "Colina de Hierro"],
  ["razas-criaturas-lugares", "Erebor"],
  ["razas-criaturas-lugares", "Compañía de Thorin"],
  ["razas-criaturas-lugares", "Khazad-Dûm"],
  ["razas-criaturas-lugares", "Forochel"],
  ["razas-criaturas-lugares", "Balrog"],
  ["razas-criaturas-lugares", "Mahûd"],
  ["razas-criaturas-lugares", "Haradrim"],
  ["razas-criaturas-lugares", "Mûmak"],
  ["razas-criaturas-lugares", "Ghûl"],
  ["razas-criaturas-lugares", "Graug"],
  ["razas-criaturas-lugares", "Druedain"],
  ["razas-criaturas-lugares", "Beornidas"],
  ["razas-criaturas-lugares", "Compañía Gris"],
  ["razas-criaturas-lugares", "Eregion"],
  ["razas-criaturas-lugares", "Teleri"],
  ["razas-criaturas-lugares", "Lindon"],
  ["razas-criaturas-lugares", "Fieles"],
  ["razas-criaturas-lugares", "Hombres del Rey"],
  ["razas-criaturas-lugares", "Anfalas"],
  ["razas-criaturas-lugares", "Belfalas"],
  ["razas-criaturas-lugares", "Pinnath-Gelith"],
  ["razas-criaturas-lugares", "Lossarnach"],
  ["razas-criaturas-lugares", "Lebennin"],
  ["razas-criaturas-lugares", "Valle de Ringló"],
  ["razas-criaturas-lugares", "Valle de Morthond"],
  ["razas-criaturas-lugares", "Lamedon"],
  ["razas-criaturas-lugares", "Esgaroth"],
  ["razas-criaturas-lugares", "Éothéod"],
  ["razas-criaturas-lugares", "Valle"],
] as const satisfies readonly (readonly [KeywordGroup, string])[];

export const KEYWORDS: Keyword[] = keywordDefinitions.map(([group, name]) => ({
  id: slugify(name),
  name,
  group,
}));

export const KEYWORD_GROUP_LABELS: Record<KeywordGroup, string> = {
  "facciones-grupos": "Facciones / Grupos",
  "razas-criaturas-lugares": "Razas / Criaturas / Lugares",
};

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
