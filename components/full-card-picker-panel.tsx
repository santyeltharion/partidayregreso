"use client";

import { useEffect, useState } from "react";
import { CardImageViewer } from "@/components/card-image-viewer";
import { AttackReserveSummary } from "@/components/attack-reserve-summary";
import { CardEscortList } from "@/components/card-escort-list";
import { FallbackIcon } from "@/components/fallback-icon";
import { MandatoryEquipmentSummary } from "@/components/mandatory-equipment-summary";
import { KeywordChips } from "@/components/keyword-chips";
import { SpecialRulesSummary } from "@/components/special-rules-summary";
import { UpgradeKeywordChanges } from "@/components/upgrade-keyword-changes";
import { UpgradeSlotSummary } from "@/components/upgrade-slot-summary";
import { getConvenienceAllyUnitNames, hasConvenienceAllies } from "@/lib/convenience-allies";
import {
  getAssociatedCommanderLabel,
  getCardFactionSlugs,
  getCardIconUrl,
  isCommanderUnit,
  type Card,
} from "@/lib/game-data";

export type FullCardPickerEntry = {
  card: Card;
  selected: boolean;
  reason: string;
  disabled: boolean;
};

export function FullCardPickerPanel({
  title,
  description,
  entries,
  cards,
  onSelect,
  onClose,
}: {
  title: string;
  description: string;
  entries: FullCardPickerEntry[];
  cards: Card[];
  onSelect: (card: Card) => void;
  onClose: () => void;
}) {
  const [showIncompatible, setShowIncompatible] = useState(false);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [onClose]);

  const commanders = cards.filter(isCommanderUnit);
  const hiddenIncompatibleCount = entries.filter((entry) => entry.disabled && !entry.selected).length;
  const visibleEntries = showIncompatible
    ? entries
    : entries.filter((entry) => entry.selected || !entry.disabled);

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/75 md:items-stretch md:justify-end md:p-4">
      <button type="button" aria-label="Cerrar selector de cartas" onClick={onClose} className="absolute inset-0 cursor-default" />
      <section role="dialog" aria-modal="true" aria-labelledby="full-card-picker-title" className="relative flex max-h-[92dvh] w-full max-w-6xl flex-col border border-[#a58b55]/50 bg-[#11110f] shadow-2xl md:h-full md:max-h-full">
        <header className="flex items-start justify-between gap-4 border-b border-[#a58b55]/25 bg-[#1a1915] px-5 py-4 sm:px-7">
          <div>
            <h2 id="full-card-picker-title" className="font-serif text-2xl text-[#e5d4ad]">{title}</h2>
            <p className="mt-1 text-sm text-[#aaa18e]">{description}</p>
            <p className="mt-1 text-xs text-[#817967]">
              {showIncompatible
                ? `${visibleEntries.length} cartas visibles · compatibilidad desactivada`
                : `${visibleEntries.length} cartas visibles · ${hiddenIncompatibleCount} no compatibles ocultas`}
            </p>
            {hiddenIncompatibleCount > 0 && <label className="mt-2 inline-flex items-center gap-2 text-xs text-[#aaa18e]">
              <input type="checkbox" checked={showIncompatible} onChange={(event) => setShowIncompatible(event.target.checked)} />
              Mostrar no compatibles
            </label>}
          </div>
          <button type="button" aria-label="Cerrar" onClick={onClose} className="flex h-10 w-10 shrink-0 items-center justify-center border border-[#a58b55]/40 text-xl text-[#d5b875] hover:border-[#d5b875]">×</button>
        </header>
        {visibleEntries.length ? <ul className="min-h-0 grid gap-4 overflow-y-auto p-4 sm:grid-cols-2 sm:p-6 2xl:grid-cols-3">
          {visibleEntries.map(({ card, selected, reason, disabled }) => {
            const backUrl = typeof card.datos.reverso_url === "string" ? card.datos.reverso_url : null;
            const isScenario = card.tipo_carta === "batalla_escaramuza";
            const scenarioSubtype = String(card.datos.subtipo ?? "escenario");
            const commanderLabel = card.tipo_carta === "mando"
              ? getAssociatedCommanderLabel(card.datos, commanders, card.faccion)
              : "";
            const factionLabel = getCardFactionSlugs(card.faccion).join(", ");
            const convenienceAllyNames = getConvenienceAllyUnitNames(card.datos, cards);
            return <li key={card.id} className={`flex flex-col border bg-[#1a1915] p-4 ${reason && !selected ? "border-amber-500/30 opacity-75" : selected ? "border-[#d5b875]/70" : "border-[#a58b55]/25"}`}>
              <div className="flex items-start gap-3">
                <FallbackIcon src={getCardIconUrl(card)} fallback={card.nombre.slice(0, 1)} variant={card.tipo_carta === "mando" || card.tipo_carta === "mejora" ? "portrait" : "default"} className="h-12 w-12 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] uppercase tracking-[0.18em] text-[#a58b55]">{isScenario ? scenarioSubtype : card.tipo_carta === "mando" ? "Carta de mando" : "Mejora"}{!isScenario ? ` · ${factionLabel || "Común"}` : ""}</p>
                  <h3 className="mt-1 font-serif text-xl leading-tight text-[#e5d4ad]">{card.nombre}{card.es_unica ? " *" : ""}</h3>
                  {isScenario
                    ? <p className="mt-1 text-xs capitalize text-[#d5b875]">{String(card.datos.modo ?? "ambos")}</p>
                    : card.tipo_carta === "mando"
                    ? <p className="mt-1 text-xs text-[#d5b875]">Prioridad {String(card.datos.prioridad ?? "—")} · {String(card.datos.ambito ?? "Ámbito no indicado")}</p>
                    : <p className="mt-1 text-sm text-[#d5b875]">{card.puntos} pt</p>}
                </div>
              </div>

              {card.imagen_url
                ? <div className="mt-4 flex justify-center border-y border-[#a58b55]/15 bg-[#11110f] px-2 py-4">
                  <CardImageViewer frontUrl={card.imagen_url} backUrl={backUrl} cardName={card.nombre} cardType={card.tipo_carta} cardData={card.datos} className="h-[340px] w-full max-w-[230px]" />
                </div>
                : <div className="mt-4 flex min-h-24 items-center justify-center border-y border-[#a58b55]/15 bg-[#11110f] p-4">
                  <FallbackIcon src={getCardIconUrl(card)} fallback={card.nombre.slice(0, 1)} variant={card.tipo_carta === "mando" || card.tipo_carta === "mejora" ? "portrait" : "default"} className="h-16 w-16" />
                </div>}

              <div className="mt-4 flex-1 space-y-3">
                {!isScenario && card.reglas_texto && <p className="whitespace-pre-wrap text-sm leading-6 text-[#c8bea9]">{card.reglas_texto}</p>}
                {!isScenario && <SpecialRulesSummary values={card.datos.reglas_especiales} />}
                {(card.tipo_carta === "unidad" || card.tipo_carta === "mejora") && hasConvenienceAllies(card.datos) && <p className="text-xs text-[#d5b875]">Aliados de conveniencia: {convenienceAllyNames.join(", ") || "configuración anterior sin unidades específicas"}</p>}
                {card.tipo_carta === "mejora" ? <>
                  <UpgradeKeywordChanges data={card.datos} />
                  <AttackReserveSummary value={card.datos.reserva_ataque} />
                  {card.datos.descartable === true && <p className="inline-flex border border-[#a58b55]/35 px-2 py-1 text-xs text-[#e2c47e]">Descartable</p>}
                  <UpgradeSlotSummary data={card.datos} />
                  <MandatoryEquipmentSummary data={card.datos} cards={cards} />
                  <CardEscortList values={card.datos.sequito} cards={cards} />
                  <CardEscortList values={card.datos.incompatible_con} cards={cards} label="Incompatible con" />
                  {card.datos.es_comandante_campo === true && <p className="text-xs text-[#d5b875]">Comandante de campo</p>}
                </> : isScenario ? <CardEscortList values={card.datos.cartas_vinculadas} cards={cards} label="Cartas vinculadas" /> : <>
                  <KeywordChips values={card.datos.palabras_clave} />
                  {commanderLabel && <p className="text-sm text-[#d5b875]">Comandante asociado: {commanderLabel}</p>}
                </>}
              </div>

              {reason && <p className={`mt-4 border px-3 py-2 text-xs ${selected ? "border-amber-500/25 bg-amber-950/20 text-amber-200" : "border-red-500/25 bg-red-950/20 text-red-200"}`}>
                {selected ? `Seleccionada, pero ahora ${reason.toLocaleLowerCase()}.` : reason}
              </p>}
              <button type="button" disabled={disabled && !selected} aria-pressed={selected} onClick={() => onSelect(card)} className={`mt-4 w-full border px-4 py-3 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${selected ? "border-[#d5b875] bg-[#29261f] text-[#e2c47e] hover:bg-red-950/40" : "border-[#a58b55]/40 text-[#d5b875] hover:border-[#d5b875] hover:bg-[#29261f]"}`}>
                {selected ? "Quitar de la lista" : disabled ? "No compatible" : "Seleccionar carta"}
              </button>
            </li>;
          })}
        </ul> : <p className="p-8 text-center text-sm text-[#817967]">{entries.length ? "No hay cartas compatibles. Activa «Mostrar no compatibles» para ver el resto." : "No hay cartas disponibles para mostrar en este selector."}</p>}
      </section>
    </div>
  );
}
