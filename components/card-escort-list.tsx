import { CARD_TYPE_LABELS, type Card } from "@/lib/game-data";

export function CardEscortList({ values, cards, className = "", label = "Séquito" }: { values: unknown; cards: Card[]; className?: string; label?: string }) {
  const references = (Array.isArray(values) ? values : typeof values === "string" ? [values] : [])
    .filter((value): value is string => typeof value === "string" && Boolean(value.trim()))
    .map((value) => value.trim());
  const uniqueReferences = [...new Set(references)];
  if (!uniqueReferences.length) return null;

  return (
    <section aria-label={label} className={className}>
      <h4 className="text-xs font-semibold uppercase tracking-wider text-[#d5b875]">{label}</h4>
      <ul className="mt-2 flex flex-wrap gap-2">
        {uniqueReferences.map((reference) => {
          const referencedCard = cards.find((card) => card.id === reference || card.nombre.toLocaleLowerCase() === reference.toLocaleLowerCase());
          return <li key={reference} className="border border-[#a58b55]/30 bg-[#1a1915] px-2 py-1 text-xs text-[#c8bea9]">
            {referencedCard ? `${referencedCard.nombre} · ${CARD_TYPE_LABELS[referencedCard.tipo_carta]}` : reference}
          </li>;
        })}
      </ul>
    </section>
  );
}
