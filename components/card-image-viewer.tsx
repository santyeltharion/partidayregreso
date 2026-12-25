"use client";

import Image from "next/image";
import { useState } from "react";

type Props = {
  frontUrl: string;
  backUrl?: string | null;
  cardName: string;
  className: string;
  imageClassName?: string;
};

export function CardImageViewer({ frontUrl, backUrl, cardName, className, imageClassName = "object-contain" }: Props) {
  const [showBack, setShowBack] = useState(false);
  const hasBack = Boolean(backUrl?.trim());
  const imageUrl = showBack && hasBack ? backUrl ?? frontUrl : frontUrl;

  return (
    <div className={`relative ${className}`}>
      <Image
        src={imageUrl}
        alt={`${cardName} — ${showBack ? "reverso" : "anverso"}`}
        fill
        unoptimized
        sizes="(max-width: 640px) 100vw, 33vw"
        className={imageClassName}
      />
      {hasBack && <button
        type="button"
        aria-pressed={showBack}
        onClick={() => setShowBack((current) => !current)}
        className="absolute bottom-2 right-2 border border-[#d5b875]/70 bg-[#11110f]/90 px-2 py-1 text-xs text-[#e2c47e] shadow"
      >
        {showBack ? "Ver anverso" : "Ver reverso"}
      </button>}
    </div>
  );
}
