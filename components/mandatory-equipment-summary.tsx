import { getMandatoryEquipment, UPGRADE_CATEGORIES, type Card } from "@/lib/game-data";

export function MandatoryEquipmentSummary({ data, cards = [], className = "" }: {
  data: Record<string, unknown>;
  cards?: Card[];
  className?: string;
}) {
  const requirement = getMandatoryEquipment(data);
  if (!requirement?.valores.length) return null;

  return (
    <section className={className}>
      <h3 className="text-xs font-semibold uppercase tracking-wider text-[#d5b875]">Equipo obligatorio</h3>
      <ul className="mt-1 space-y-1 text-xs text-[#c8bea9]">
        {requirement.valores.map((value) => {
          const label = requirement.modo === "mejora_concreta"
            ? cards.find((card) => card.id === value)?.nombre ?? value
            : UPGRADE_CATEGORIES.find((slot) => slot.slug === value)?.label ?? value.replaceAll("-", " ");
          return <li key={`${requirement.modo}:${value}`}>
            {requirement.modo === "mejora_concreta" ? `Mejora: ${label}` : `Ranura: ${label}`}
          </li>;
        })}
      </ul>
    </section>
  );
}
