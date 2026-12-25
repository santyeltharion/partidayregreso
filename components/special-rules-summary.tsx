import { SPECIAL_RULES } from "@/lib/special-rules";

export function SpecialRulesSummary({ values, className = "" }: { values: unknown; className?: string }) {
  const ids = (Array.isArray(values) ? values : typeof values === "string" ? [values] : [])
    .filter((value): value is string => typeof value === "string" && Boolean(value.trim()))
    .map((value) => value.trim());
  const uniqueIds = [...new Set(ids)];
  if (!uniqueIds.length) return null;

  return (
    <section className={className}>
      <h4 className="text-xs font-semibold uppercase tracking-wider text-[#d5b875]">Reglas especiales</h4>
      <ul className="mt-2 space-y-2">
        {uniqueIds.map((id) => {
          const rule = SPECIAL_RULES.find((item) => item.id === id);
          return <li key={id} className="text-sm text-[#c8bea9]">
            <span className="text-[#e5d4ad]">{rule?.name ?? id}</span>
            {rule?.text && <p className="mt-1 whitespace-pre-wrap text-xs leading-5 text-[#aaa18e]">{rule.text}</p>}
          </li>;
        })}
      </ul>
    </section>
  );
}
