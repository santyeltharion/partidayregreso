import { DieMarker } from "@/components/die-marker";
import type { WeaponDice } from "@/lib/game-data";

const colors = [
  { color: "blanco", label: "Dados blancos" },
  { color: "rojo", label: "Dados rojos" },
  { color: "negro", label: "Dados negros" },
] as const;

export function WeaponDiceSummary({ dice }: { dice: WeaponDice }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-3" role="group" aria-label="Dados del arma">
      {colors.map(({ color, label }) => (
        <span key={color} className="inline-flex items-center gap-2" role="img" aria-label={`${label}: ${dice[color]}`}>
          <DieMarker color={color} decorative />
          <span aria-hidden="true">{dice[color]}</span>
        </span>
      ))}
    </span>
  );
}
