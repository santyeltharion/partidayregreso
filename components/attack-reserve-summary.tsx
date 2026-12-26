import { WeaponDiceSummary } from "@/components/weapon-dice-summary";
import { parseUnitWeapons } from "@/lib/game-data";

export function AttackReserveSummary({ value, className = "" }: {
  value: unknown;
  className?: string;
}) {
  const attacks = parseUnitWeapons(value);
  if (!attacks.length) return null;

  return (
    <section className={className}>
      <h3 className="font-serif text-lg text-[#d5b875]">Reserva de ataque</h3>
      <ul className="mt-2 space-y-3">
        {attacks.map((attack, index) => <li key={`${attack.nombre}-${index}`} className="text-sm text-[#c8bea9]">
          <p className="font-medium text-[#e5d4ad]">
            {attack.nombre || `Ataque ${index + 1}`} · {attack.tipo_ataque}
            {attack.tipo_ataque === "Ataque a distancia" ? ` (${attack.alcance_min}-${attack.alcance_max})` : ""}
            {attack.gana_incremento_impacto ? " · Impacto +" : ""}
          </p>
          <div className="mt-1"><WeaponDiceSummary dice={attack.dados} /></div>
          {attack.reglas && <p className="mt-1 whitespace-pre-wrap text-xs leading-5 text-[#aaa18e]">{attack.reglas}</p>}
        </li>)}
      </ul>
    </section>
  );
}
