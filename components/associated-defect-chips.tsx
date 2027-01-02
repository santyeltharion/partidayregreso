"use client";

import { FallbackIcon } from "@/components/fallback-icon";
import { getCardIconUrl, type Card } from "@/lib/game-data";

export function AssociatedDefectChips({ defects, className = "" }: {
  defects: Card[];
  className?: string;
}) {
  if (!defects.length) return null;

  return (
    <ul aria-label="Defectos asociados" className={`flex flex-wrap gap-2 ${className}`}>
      {defects.map((defect) => <li
        key={defect.id}
        aria-label={`Defecto: ${defect.nombre}`}
        className="inline-flex items-center gap-2 rounded-full border border-[#a58b55]/35 bg-[#1a1915] py-1 pl-1 pr-3 text-xs text-[#e2c47e]"
      >
        <FallbackIcon
          src={getCardIconUrl(defect)}
          fallback={defect.nombre.slice(0, 1)}
          variant="portrait"
          className="h-8 w-8 border-0"
        />
        <span>{defect.nombre}</span>
      </li>)}
    </ul>
  );
}
