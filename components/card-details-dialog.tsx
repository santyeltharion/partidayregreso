"use client";

import { useEffect } from "react";
import { CardImageViewer } from "@/components/card-image-viewer";
import { CardEscortList } from "@/components/card-escort-list";
import { KeywordChips } from "@/components/keyword-chips";
import type { Card } from "@/lib/game-data";

export function CardDetailsDialog({ card, cards = [], onClose }: { card: Card | null; cards?: Card[]; onClose: () => void }) {
  useEffect(() => {
    if (!card) return;
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [card, onClose]);

  if (!card) return null;

  return (
    <div role="presentation" onClick={onClose} className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <section role="dialog" aria-modal="true" aria-labelledby={`card-detail-${card.id}`} onClick={(event) => event.stopPropagation()} className="max-h-[90vh] w-full max-w-4xl overflow-y-auto border border-[#a58b55]/50 bg-[#1a1915] p-5 shadow-2xl sm:p-7">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs uppercase tracking-[0.2em] text-[#a58b55]">{card.tipo_carta.replaceAll("_", " ")}</p>
            <h2 id={`card-detail-${card.id}`} className="mt-1 font-serif text-2xl text-[#e5d4ad]">{card.nombre}</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Cerrar carta" className="border border-[#a58b55]/40 px-3 py-2 text-sm text-[#d5b875]">Cerrar</button>
        </div>
        <div className="mt-5 grid gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          {card.imagen_url && <div className="flex items-center justify-center">
            <CardImageViewer frontUrl={card.imagen_url} backUrl={typeof card.datos.reverso_url === "string" ? card.datos.reverso_url : null} cardName={card.nombre} cardType={card.tipo_carta} cardData={card.datos} className="h-[60vh] max-h-[480px] w-auto max-w-full" />
          </div>}
          <div className="space-y-4">
            <p className="text-sm text-[#d5b875]">{card.puntos} pt{card.es_unica ? " · Única" : ""}</p>
            {card.tipo_carta === "unidad" && card.datos.solitario === true && <p className="inline-flex border border-[#a58b55]/35 px-2 py-1 text-xs text-[#e2c47e]">Solitario</p>}
            {card.reglas_texto && <p className="whitespace-pre-wrap text-sm leading-6 text-[#c8bea9]">{card.reglas_texto}</p>}
            <CardEscortList values={card.datos.sequito} cards={cards} />
            <KeywordChips values={card.datos.palabras_clave} />
          </div>
        </div>
      </section>
    </div>
  );
}
