import type { Card } from "@/lib/game-data";

export function getConvenienceAllyUnitIds(value: unknown): string[] {
  const values = Array.isArray(value)
    ? value
    : typeof value === "string" && value.trim() && !["true", "false"].includes(value.trim().toLowerCase())
      ? [value]
      : [];
  return [...new Set(values
    .filter((item): item is string => typeof item === "string")
    .map((id) => id.trim())
    .filter(Boolean))];
}

export function hasConvenienceAllies(data: Record<string, unknown>): boolean {
  return data.aliados_conveniencia === true ||
    data.aliados_conveniencia_legacy === true ||
    getConvenienceAllyUnitIds(data.aliados_conveniencia).length > 0;
}

export function getConvenienceAllyUnitNames(data: Record<string, unknown>, cards: Card[]): string[] {
  return getConvenienceAllyUnitIds(data.aliados_conveniencia).map((id) =>
    cards.find((card) => card.id === id && card.tipo_carta === "unidad")?.nombre ??
      `Unidad no disponible (${id.slice(0, 8)})`,
  );
}
