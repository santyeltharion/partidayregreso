import { KeywordChips } from "@/components/keyword-chips";
import { getUpgradeKeywordChanges } from "@/lib/keywords";

export function UpgradeKeywordChanges({ data, className = "" }: {
  data: Record<string, unknown>;
  className?: string;
}) {
  const { added, lost } = getUpgradeKeywordChanges(data);
  if (!added.length && !lost.length) return null;

  return (
    <div className={`space-y-2 ${className}`}>
      {added.length > 0 && <div>
        <p className="mb-1 text-xs text-[#aaa18e]">Añade:</p>
        <KeywordChips values={added} />
      </div>}
      {lost.length > 0 && <div>
        <p className="mb-1 text-xs text-[#aaa18e]">Pierde:</p>
        <KeywordChips values={lost} />
      </div>}
    </div>
  );
}
