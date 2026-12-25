import { getKeywordLabel, normalizeKeywordValues } from "@/lib/keywords";

export function KeywordChips({ values, className = "" }: { values: unknown; className?: string }) {
  const keywords = normalizeKeywordValues(values);
  if (!keywords.length) return null;

  return (
    <ul aria-label="Palabras clave" className={`flex flex-wrap gap-2 ${className}`}>
      {keywords.map((keyword) => <li key={keyword} className="border border-[#a58b55]/30 bg-[#1a1915] px-2 py-1 text-xs text-[#d5b875]">
        {getKeywordLabel(keyword)}
      </li>)}
    </ul>
  );
}
