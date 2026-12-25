"use client";

import Image from "next/image";
import { useState } from "react";
import { getCardImageAspectRatio, hasCardBack, type CardType } from "@/lib/game-data";

type Props = {
  frontUrl: string;
  backUrl?: string | null;
  cardName: string;
  cardType: CardType;
  cardData: Record<string, unknown>;
  className: string;
  imageClassName?: string;
  onSideChange?: (showBack: boolean) => void;
};

export function CardImageViewer({ frontUrl, backUrl, cardName, cardType, cardData, className, imageClassName = "object-contain", onSideChange }: Props) {
  const [showBack, setShowBack] = useState(false);
  const hasBack = Boolean(backUrl?.trim()) || Boolean(onSideChange && hasCardBack(cardData));
  const imageUrl = showBack && backUrl?.trim() ? backUrl : frontUrl;
  const aspectRatio = getCardImageAspectRatio(cardType, cardData);

  function toggleSide() {
    const next = !showBack;
    setShowBack(next);
    onSideChange?.(next);
  }

  return (
    <div className={`relative ${aspectRatio} ${className}`}>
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
        onClick={toggleSide}
        className="absolute bottom-2 right-2 border border-[#d5b875]/70 bg-[#11110f]/90 px-2 py-1 text-xs text-[#e2c47e] shadow"
      >
        {showBack ? "Ver anverso" : "Ver reverso"}
      </button>}
    </div>
  );
}
