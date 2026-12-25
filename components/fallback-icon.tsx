"use client";

import Image from "next/image";
import { useState } from "react";

type Props = {
  src?: string | null;
  fallback?: string;
  className?: string;
};

export function FallbackIcon({ src, fallback = "✦", className = "" }: Props) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showFallback = !src || failedSrc === src;

  return (
    <span className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#a58b55]/50 bg-[#4a1212] p-1 text-[#d5b875] ${className}`}>
      {!showFallback ? (
        <Image
          src={src}
          alt=""
          width={64}
          height={64}
          unoptimized
          onError={() => setFailedSrc(src)}
          className="h-full w-full object-contain"
        />
      ) : <span aria-hidden>{fallback}</span>}
    </span>
  );
}
