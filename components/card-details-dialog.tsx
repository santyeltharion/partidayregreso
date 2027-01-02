"use client";

import { useEffect, useState } from "react";
import { CardImageViewer } from "@/components/card-image-viewer";
import { CardEscortList } from "@/components/card-escort-list";
import { AttackReserveSummary } from "@/components/attack-reserve-summary";
import { MandatoryEquipmentSummary } from "@/components/mandatory-equipment-summary";
import { FallbackIcon } from "@/components/fallback-icon";
import { KeywordChips } from "@/components/keyword-chips";
import { UpgradeSlotSummary } from "@/components/upgrade-slot-summary";
import { UpgradeKeywordChanges } from "@/components/upgrade-keyword-changes";
import { SpecialRulesSummary } from "@/components/special-rules-summary";
import { WeaponDiceSummary } from "@/components/weapon-dice-summary";
import { BATTLE_DECK_ASSOCIATED_CARD_TYPE, CARD_TYPE_LABELS, getAssociatedCommanderLabel, getCardIconUrl, getLegacyCardBackText, getUnitMaxCopies, getWeaponRangeLabel, hasCardBack, isCommanderUnit, parseUnitWeapons, type Card } from "@/lib/game-data";
import { getConvenienceAllyUnitNames, hasConvenienceAllies } from "@/lib/convenience-allies";
import { SPECIAL_RULES } from "@/lib/special-rules";

export function CardDetailsDialog({ card, cards = [], equippedUpgrades = [], onClose }: {
  card: Card | null;
  cards?: Card[];
  equippedUpgrades?: Card[];
  onClose: () => void;
}) {
  const [flippedCardId, setFlippedCardId] = useState<string | null>(null);
  const showBack = Boolean(card && card.tipo_carta !== "batalla_escaramuza" && flippedCardId === card.id);

  useEffect(() => {
    if (!card) return;
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [card, onClose]);

  if (!card) return null;
  const reverseImageUrl = typeof card.datos.reverso_url === "string" ? card.datos.reverso_url : null;
  const weapons = parseUnitWeapons(card.datos.armas);
  const reverseWeapons = parseUnitWeapons(card.datos.armas_reverso);
  const reverseRuleIds = Array.isArray(card.datos.reglas_especiales_reverso)
    ? card.datos.reglas_especiales_reverso.filter((value): value is string => typeof value === "string")
    : [];
  const legacyBackText = getLegacyCardBackText(card.datos);
  const isScenario = card.tipo_carta === "batalla_escaramuza";
  const isBattleDeckAssociatedCard = card.tipo_carta === BATTLE_DECK_ASSOCIATED_CARD_TYPE;
  const isMinimalCard = isScenario || isBattleDeckAssociatedCard;
  const cardIconUrl = card.tipo_carta === "mejora" || card.tipo_carta === "mando" || isMinimalCard ? getCardIconUrl(card) : null;
  const associatedCommander = card.tipo_carta === "mando"
    ? getAssociatedCommanderLabel(card.datos, cards.filter(isCommanderUnit), card.faccion)
    : "";
  const convenienceAllyNames = getConvenienceAllyUnitNames(card.datos, cards);

  return (
    <div role="presentation" onClick={onClose} className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <section role="dialog" aria-modal="true" aria-labelledby={`card-detail-${card.id}`} onClick={(event) => event.stopPropagation()} className="max-h-[90vh] w-full max-w-4xl overflow-y-auto border border-[#a58b55]/50 bg-[#1a1915] p-5 shadow-2xl sm:p-7">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            {(cardIconUrl || card.tipo_carta === "mando" || isScenario || isBattleDeckAssociatedCard) && <FallbackIcon src={cardIconUrl} fallback={card.nombre.slice(0, 1)} variant={card.tipo_carta === "mando" || card.tipo_carta === "mejora" || isBattleDeckAssociatedCard ? "portrait" : "default"} className="h-14 w-14" />}
            <div>
            <p className="text-xs uppercase tracking-[0.2em] text-[#a58b55]">{CARD_TYPE_LABELS[card.tipo_carta]}</p>
            <h2 id={`card-detail-${card.id}`} className="mt-1 font-serif text-2xl text-[#e5d4ad]">{card.nombre}</h2>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Cerrar carta" className="border border-[#a58b55]/40 px-3 py-2 text-sm text-[#d5b875]">Cerrar</button>
        </div>
        <div className="mt-5 grid gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          {(card.imagen_url || reverseImageUrl) && <div className="flex items-center justify-center">
            <CardImageViewer key={card.id} frontUrl={card.imagen_url ?? reverseImageUrl!} backUrl={reverseImageUrl} cardName={card.nombre} cardType={card.tipo_carta} cardData={card.datos} className="h-[60vh] max-h-[480px] w-auto max-w-full" onSideChange={(showingBack) => setFlippedCardId(showingBack ? card.id : null)} />
          </div>}
          <div className="space-y-4">
            {!isMinimalCard && !card.imagen_url && !reverseImageUrl && hasCardBack(card.datos) && <button type="button" aria-pressed={showBack} onClick={() => setFlippedCardId(showBack ? null : card.id)} className="border border-[#a58b55]/40 px-3 py-2 text-sm text-[#d5b875]">{showBack ? "Ver anverso" : "Ver reverso"}</button>}
            {isScenario
              ? <p className="text-sm capitalize text-[#d5b875]">{String(card.datos.subtipo ?? "escenario")} · {String(card.datos.modo ?? "ambos")}</p>
              : isBattleDeckAssociatedCard ? null : card.tipo_carta === "mando" ? card.es_unica && <p className="text-sm text-[#d5b875]">Única</p> : <p className="text-sm text-[#d5b875]">{card.puntos} pt{card.tipo_carta === "unidad" && getUnitMaxCopies(card) !== null ? ` · Máximo ${getUnitMaxCopies(card)} ${getUnitMaxCopies(card) === 1 ? "copia" : "copias"}` : card.es_unica ? " · Única" : ""}</p>}
            {associatedCommander && <p className="text-sm text-[#d5b875]">Comandante asociado: {associatedCommander}</p>}
            {showBack ? <>
              <section className="space-y-3">
                <h3 className="font-serif text-lg text-[#d5b875]">Parte trasera</h3>
                {reverseWeapons.length > 0 && <div>
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-[#d5b875]">Armas</h4>
                  <ul className="mt-2 space-y-3">{reverseWeapons.map((weapon, index) => <li key={`${weapon.nombre}-${index}`} className="text-xs text-[#c8bea9]">
                    <p className="font-medium text-[#e5d4ad]">{weapon.nombre || `Arma ${index + 1}`} · {weapon.tipo_ataque}{getWeaponRangeLabel(weapon) ? ` (${getWeaponRangeLabel(weapon)})` : ""}{weapon.gana_incremento_impacto ? " · Impacto +" : ""}</p>
                    <div className="mt-1"><WeaponDiceSummary dice={weapon.dados} /></div>
                    {weapon.reglas && <p className="mt-1 whitespace-pre-wrap text-[#aaa18e]">{weapon.reglas}</p>}
                  </li>)}</ul>
                </div>}
                {reverseRuleIds.length > 0 && <div>
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-[#d5b875]">Reglas especiales</h4>
                  <ul className="mt-2 space-y-2">{reverseRuleIds.map((id) => {
                    const rule = SPECIAL_RULES.find((item) => item.id === id);
                    return <li key={id} className="text-sm text-[#c8bea9]"><span className="text-[#e5d4ad]">{rule?.name ?? id}</span>{rule?.text && <p className="mt-1 text-xs leading-5 text-[#aaa18e]">{rule.text}</p>}</li>;
                  })}</ul>
                </div>}
                {legacyBackText && <p className="whitespace-pre-wrap text-sm leading-6 text-[#c8bea9]">{legacyBackText}</p>}
                {!reverseWeapons.length && !reverseRuleIds.length && !legacyBackText && <p className="text-sm text-[#817967]">No hay datos adicionales en el reverso.</p>}
              </section>
            </> : <>
              {card.tipo_carta === "unidad" && card.datos.solitario === true && <p className="inline-flex border border-[#a58b55]/35 px-2 py-1 text-xs text-[#e2c47e]">Solitario</p>}
              {!isMinimalCard && card.reglas_texto && <p className="whitespace-pre-wrap text-sm leading-6 text-[#c8bea9]">{card.reglas_texto}</p>}
              {!isMinimalCard && <SpecialRulesSummary values={card.datos.reglas_especiales} />}
              {!isMinimalCard && <MandatoryEquipmentSummary data={card.datos} cards={cards} />}
              {card.tipo_carta === "unidad" && weapons.length > 0 && <section>
                <h3 className="font-serif text-lg text-[#d5b875]">Armas</h3>
                <ul className="mt-2 space-y-3">{weapons.map((weapon, index) => <li key={`${weapon.nombre}-${index}`} className="text-sm text-[#c8bea9]">
                  <p className="font-medium text-[#e5d4ad]">{weapon.nombre || `Arma ${index + 1}`} · {weapon.tipo_ataque}{getWeaponRangeLabel(weapon) ? ` (${getWeaponRangeLabel(weapon)})` : ""}{weapon.gana_incremento_impacto ? " · Impacto +" : ""}</p>
                  <div className="mt-1"><WeaponDiceSummary dice={weapon.dados} /></div>
                  {weapon.reglas && <p className="mt-1 whitespace-pre-wrap text-xs leading-5 text-[#aaa18e]">{weapon.reglas}</p>}
                  <SpecialRulesSummary values={weapon.extra?.reglas_especiales} className="mt-2" />
                </li>)}</ul>
              </section>}
              {equippedUpgrades.length > 0 && <section className="space-y-3">
                <h3 className="font-serif text-lg text-[#d5b875]">Mejoras equipadas</h3>
                {equippedUpgrades.map((upgrade) => <div key={upgrade.id} className="border border-[#a58b55]/25 bg-[#11110f] p-3">
                  <h4 className="text-sm text-[#e5d4ad]">{upgrade.nombre} · {upgrade.puntos} pt</h4>
                  {upgrade.reglas_texto && <p className="mt-2 whitespace-pre-wrap text-xs leading-5 text-[#aaa18e]">{upgrade.reglas_texto}</p>}
                  <SpecialRulesSummary values={upgrade.datos.reglas_especiales} className="mt-2" />
                  <MandatoryEquipmentSummary data={upgrade.datos} cards={cards} className="mt-2" />
                  <AttackReserveSummary value={upgrade.datos.reserva_ataque} className="mt-2" />
                  <UpgradeKeywordChanges data={upgrade.datos} className="mt-2" />
                  {upgrade.datos.descartable === true && <p className="mt-2 text-xs text-[#d5b875]">Descartable</p>}
                </div>)}
              </section>}
              {isScenario && <CardEscortList values={card.datos.cartas_vinculadas} cards={cards} label="Cartas vinculadas" />}
              {!isMinimalCard && <CardEscortList values={card.datos.sequito} cards={cards} />}
              {(card.tipo_carta === "unidad" || card.tipo_carta === "mejora") && hasConvenienceAllies(card.datos) && <p className="text-sm text-[#d5b875]">Aliados de conveniencia: {convenienceAllyNames.join(", ") || "configuración anterior sin unidades específicas"}</p>}
              {card.tipo_carta === "mejora" && <>
                <AttackReserveSummary value={card.datos.reserva_ataque} />
                {card.datos.descartable === true && <p className="inline-flex border border-[#a58b55]/35 px-2 py-1 text-xs text-[#e2c47e]">Descartable</p>}
                <UpgradeSlotSummary data={card.datos} />
                <div className="flex flex-wrap gap-2 text-xs">
                  {card.datos.es_comandante_campo === true && <span className="border border-[#a58b55]/35 px-2 py-1 text-[#e2c47e]">Comandante de campo</span>}
                </div>
                <CardEscortList values={card.datos.incompatible_con} cards={cards} label="Incompatible con" />
              </>}
              {card.tipo_carta === "mejora"
                ? <UpgradeKeywordChanges data={card.datos} />
                : !isMinimalCard && <KeywordChips values={card.datos.palabras_clave} />}
            </>}
          </div>
        </div>
      </section>
    </div>
  );
}
