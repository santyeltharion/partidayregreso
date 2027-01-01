import { FallbackIcon } from "@/components/fallback-icon";
import { getUpgradeSlotChanges, UPGRADE_CATEGORIES } from "@/lib/game-data";

export function UpgradeSlotSummary({ data, className = "" }: { data: Record<string, unknown>; className?: string }) {
  const changes = getUpgradeSlotChanges(data);
  const entries = [
    ...UPGRADE_CATEGORIES
      .filter(({ slug }) => changes[slug] !== undefined)
      .map(({ slug, label }) => ({ slug, label, count: changes[slug] })),
    ...Object.entries(changes)
      .filter(([slug]) => !UPGRADE_CATEGORIES.some((category) => category.slug === slug))
      .map(([slug, count]) => ({ slug, label: slug.replaceAll("-", " "), count })),
  ];

  if (!entries.length) return null;

  return (
    <ul aria-label="Cambios en ranuras de mejora" className={`flex flex-wrap gap-2 ${className}`}>
      {entries.map(({ slug, label, count }) => {
        const signedCount = count > 0 ? `+${count}` : String(count);
        return <li key={slug} title={`${label}: ${signedCount}`} className="inline-flex items-center gap-1.5 border border-[#a58b55]/25 bg-[#11110f] px-2 py-1 text-xs text-[#c8bea9]">
          <FallbackIcon src={`/iconos/mejoras/${slug}.png`} fallback={label.slice(0, 1)} variant="portrait" className="h-6 w-6" />
          <span>{signedCount}</span>
        </li>;
      })}
    </ul>
  );
}
