"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { DieMarker } from "@/components/die-marker";
import { CardImageViewer } from "@/components/card-image-viewer";
import { CardDetailsDialog } from "@/components/card-details-dialog";
import { CardEscortList } from "@/components/card-escort-list";
import { AttackReserveSummary } from "@/components/attack-reserve-summary";
import { MandatoryEquipmentSummary } from "@/components/mandatory-equipment-summary";
import { FallbackIcon } from "@/components/fallback-icon";
import { KeywordChips } from "@/components/keyword-chips";
import { SiteShell } from "@/components/site-shell";
import { SpecialRulesSummary } from "@/components/special-rules-summary";
import { UpgradeSlotSummary } from "@/components/upgrade-slot-summary";
import { UpgradeKeywordChanges } from "@/components/upgrade-keyword-changes";
import { WeaponDiceSummary } from "@/components/weapon-dice-summary";
import { BATTLE_DECK_ASSOCIATED_CARD_TYPE, CARD_TYPE_LABELS, CARD_TYPES, getAssociatedCommanderLabel, getCardFactionSlugs, getCardIconUrl, getDefenseDieColor, getUnitMaxCopies, getUnitPortraitUrl, getUnitValueLabel, getWeaponRangeLabel, isCommanderUnit, parseUnitWeapons, type Army, type Card } from "@/lib/game-data";
import { getConvenienceAllyUnitNames, hasConvenienceAllies } from "@/lib/convenience-allies";
import { getSupabaseClient } from "@/lib/supabase";

const COMMON_ARMY = "__common";
const BATTLE_DECK_ASSOCIATED_CARDS = "__battle_deck_associated";

export default function CardsCatalogPage() {
  const [cards, setCards] = useState<Card[]>([]);
  const [armies, setArmies] = useState<Army[]>([]);
  const [selectedArmySlug, setSelectedArmySlug] = useState<string | null>(null);
  const [type, setType] = useState("");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [hasSession, setHasSession] = useState(false);
  const [detailCard, setDetailCard] = useState<Card | null>(null);

  useEffect(() => {
    let active = true;
    let subscription: { unsubscribe: () => void } | undefined;
    void Promise.resolve().then(async () => {
      try {
        const supabase = getSupabaseClient();
        subscription = supabase.auth.onAuthStateChange((_event, session) => {
          if (active) setHasSession(Boolean(session));
        }).data.subscription;
        void supabase.auth.getSession().then(({ data, error: sessionError }) => {
          if (!active) return;
          if (sessionError) setError(`No se pudo comprobar la sesión de administración: ${sessionError.message}`);
          else setHasSession(Boolean(data.session));
        }).catch((sessionError: unknown) => {
          if (active) setError(sessionError instanceof Error ? `No se pudo comprobar la sesión de administración: ${sessionError.message}` : "No se pudo comprobar la sesión de administración.");
        });
        const [cardsResult, armiesResult] = await Promise.all([
          supabase.from("cartas").select("id,nombre,es_unica,tipo_carta,faccion,puntos,imagen_url,reglas_texto,datos").order("nombre"),
          supabase.from("facciones").select("id,nombre,slug,bando,icono_url,imagen_portada_url,color_hex,descripcion,aliados").order("nombre"),
        ]);
        if (!active) return;
        if (cardsResult.error) setError(`No se pudieron cargar las cartas: ${cardsResult.error.message}`);
        else setCards(((cardsResult.data ?? []) as Card[]).filter((card) => CARD_TYPES.includes(card.tipo_carta)));
        if (armiesResult.error) setError(`No se pudieron cargar los ejércitos: ${armiesResult.error.message}`);
        else setArmies((armiesResult.data ?? []) as Army[]);
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "No se pudo conectar con Supabase.");
      } finally {
        if (active) setLoading(false);
      }
    });
    return () => {
      active = false;
      subscription?.unsubscribe();
    };
  }, []);

  const selectedArmy = armies.find((army) => army.slug === selectedArmySlug);
  const isCommonSelected = selectedArmySlug === COMMON_ARMY;
  const isBattleDeckAssociatedSelected = selectedArmySlug === BATTLE_DECK_ASSOCIATED_CARDS;
  const hasBattleDeckAssociatedCards = cards.some((card) => card.tipo_carta === BATTLE_DECK_ASSOCIATED_CARD_TYPE);
  const hasCommonCards = cards.some((card) => card.tipo_carta !== BATTLE_DECK_ASSOCIATED_CARD_TYPE && getCardFactionSlugs(card.faccion).length === 0);
  const commanderCards = useMemo(() => cards.filter(isCommanderUnit), [cards]);

  const visibleCards = useMemo(() => cards.filter((card) => {
    const cardFactions = getCardFactionSlugs(card.faccion);
    const belongsToArmy = isBattleDeckAssociatedSelected
      ? card.tipo_carta === BATTLE_DECK_ASSOCIATED_CARD_TYPE
      : card.tipo_carta !== BATTLE_DECK_ASSOCIATED_CARD_TYPE && (isCommonSelected
        ? cardFactions.length === 0
        : cardFactions.length === 0 || cardFactions.includes(selectedArmySlug ?? ""));
    const matchesType = !type || card.tipo_carta === type;
    const commanderLabel = card.tipo_carta === "mando" ? getAssociatedCommanderLabel(card.datos, commanderCards, card.faccion) : "";
    const searchText = `${card.nombre} ${card.reglas_texto ?? ""} ${card.faccion ?? ""} ${commanderLabel} ${JSON.stringify(card.datos)}`.toLowerCase();
    return belongsToArmy && matchesType && searchText.includes(query.toLowerCase());
  }), [cards, commanderCards, isBattleDeckAssociatedSelected, isCommonSelected, query, selectedArmySlug, type]);

  function chooseArmy(slug: string) {
    setSelectedArmySlug(slug);
    setType("");
    setQuery("");
  }

  function chooseBattleDeckAssociatedCards() {
    setSelectedArmySlug(BATTLE_DECK_ASSOCIATED_CARDS);
    setType(BATTLE_DECK_ASSOCIATED_CARD_TYPE);
    setQuery("");
  }

  return (
    <SiteShell>
      <main className="mx-auto max-w-7xl px-5 py-12 sm:px-8">
        <p className="text-xs uppercase tracking-[0.3em] text-[#b69a61]">Archivo de la Tierra Media</p>
        <h1 className="mt-3 font-serif text-4xl text-[#f0dfb8]">Catálogo de cartas</h1>
        <p className="mt-3 max-w-2xl text-[#aaa18e]">Elige un ejército para consultar sus cartas, o explora las cartas comunes.</p>

        {error && <p role="alert" className="mt-6 border border-red-400/40 bg-red-950/30 px-4 py-3 text-red-200">{error}</p>}
        {loading ? <p className="mt-8 text-[#aaa18e]">Cargando catálogo...</p> : selectedArmySlug === null ? (
          <section aria-label="Ejércitos del catálogo" className="mt-8">
            <div className="mb-5 flex items-end justify-between gap-4">
              <div>
                <h2 className="font-serif text-2xl text-[#e5d4ad]">Elige un ejército</h2>
                <p className="mt-1 text-sm text-[#817967]">Selecciona una portada para ver sus cartas.</p>
              </div>
              <span className="text-sm text-[#817967]">{armies.length} ejércitos</span>
            </div>
            {armies.length || hasCommonCards || hasBattleDeckAssociatedCards ? (
              <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {armies.map((army) => (
                  <li key={army.id}>
                    <button
                      type="button"
                      onClick={() => chooseArmy(army.slug)}
                      className="group relative block h-64 w-full overflow-hidden border border-[#a58b55]/35 bg-[#1a1915] text-left sm:h-72"
                    >
                      {army.imagen_portada_url ? (
                        <Image src={army.imagen_portada_url} alt="" fill unoptimized sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw" className="object-cover transition-transform duration-500 group-hover:scale-105" />
                      ) : army.icono_url ? (
                        <div className="absolute inset-0 flex items-center justify-center bg-[radial-gradient(ellipse_at_center,#3b3424,#11110f_70%)]">
                          <Image src={army.icono_url} alt="" width={144} height={144} unoptimized className="h-28 w-28 rounded-full object-cover opacity-70" />
                        </div>
                      ) : (
                        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,#3b3424,#11110f_70%)]" />
                      )}
                      <span className="absolute inset-0 bg-gradient-to-t from-[#090908] via-[#090908]/35 to-transparent" />
                      <span className="absolute inset-x-0 bottom-0 p-6">
                        <span className="block text-xs uppercase tracking-[0.2em] text-[#c5a96b]">{army.bando === "luz" ? "Bando de la luz" : "Bando de la oscuridad"}</span>
                        <span className="mt-2 block font-serif text-3xl text-[#e2c47e] drop-shadow-lg">{army.nombre}</span>
                      </span>
                    </button>
                  </li>
                ))}
                {hasCommonCards && (
                  <li>
                    <button type="button" onClick={() => chooseArmy(COMMON_ARMY)} className="group relative block h-64 w-full overflow-hidden border border-[#a58b55]/35 bg-[radial-gradient(ellipse_at_center,#3b3424,#11110f_70%)] text-left sm:h-72">
                      <span className="absolute inset-0 bg-gradient-to-t from-[#090908] via-[#090908]/30 to-transparent" />
                      <span className="absolute inset-x-0 bottom-0 p-6">
                        <span className="block text-xs uppercase tracking-[0.2em] text-[#c5a96b]">Sin adscripción</span>
                        <span className="mt-2 block font-serif text-3xl text-[#e2c47e]">Común / Sin ejército</span>
                      </span>
                    </button>
                  </li>
                )}
                {hasBattleDeckAssociatedCards && (
                  <li>
                    <button type="button" onClick={chooseBattleDeckAssociatedCards} className="group relative block h-64 w-full overflow-hidden border border-[#a58b55]/35 bg-[radial-gradient(ellipse_at_center,#3b3424,#11110f_70%)] text-left sm:h-72">
                      <span className="absolute inset-0 bg-gradient-to-t from-[#090908] via-[#090908]/30 to-transparent" />
                      <span className="absolute inset-x-0 bottom-0 p-6">
                        <span className="block text-xs uppercase tracking-[0.2em] text-[#c5a96b]">Mazo de batalla</span>
                        <span className="mt-2 block font-serif text-2xl text-[#e2c47e]">Cartas asociadas al mazo de batalla</span>
                      </span>
                    </button>
                  </li>
                )}
              </ul>
            ) : <p className="border border-[#a58b55]/20 bg-[#1a1915] p-6 text-[#aaa18e]">No hay ejércitos ni cartas comunes disponibles.</p>}
          </section>
        ) : (
          <section className="mt-8">
            <button type="button" onClick={() => setSelectedArmySlug(null)} className="border border-[#a58b55]/40 px-4 py-2 text-sm text-[#e2c47e] transition hover:border-[#d5b875]">
              ← Volver al catálogo
            </button>
            <div className="mt-6 flex items-center gap-4">
              {selectedArmy?.icono_url && <Image src={selectedArmy.icono_url} alt="" width={52} height={52} unoptimized className="h-13 w-13 rounded-full border border-[#a58b55]/40 object-cover" />}
              <div>
                <p className="text-xs uppercase tracking-[0.2em] text-[#a58b55]">{isBattleDeckAssociatedSelected ? "Mazo de batalla" : isCommonSelected ? "Cartas comunes" : selectedArmy?.bando === "luz" ? "Bando de la luz" : "Bando de la oscuridad"}</p>
                <h2 className="font-serif text-3xl text-[#e2c47e]">{isBattleDeckAssociatedSelected ? "Cartas asociadas al mazo de batalla" : isCommonSelected ? "Común / Sin ejército" : selectedArmy?.nombre ?? "Ejército"}</h2>
              </div>
            </div>

            <section aria-label="Filtros de cartas" className="mt-7 grid gap-4 border border-[#a58b55]/25 bg-[#1a1915] p-5 md:grid-cols-2">
              <label className="text-sm text-[#c8bea9]">Buscar<input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Nombre, reglas..." className="mt-2 w-full border border-[#a58b55]/40 bg-[#11110f] px-3 py-3 outline-none focus:border-[#d5b875]" /></label>
              <label className="text-sm text-[#c8bea9]">Tipo<select value={type} onChange={(e) => setType(e.target.value)} className="mt-2 w-full border border-[#a58b55]/40 bg-[#11110f] px-3 py-3"><option value="">Todos los tipos</option>{CARD_TYPES.map((cardType) => <option key={cardType} value={cardType}>{CARD_TYPE_LABELS[cardType]}</option>)}</select></label>
            </section>

            <p className="mt-7 text-sm text-[#817967]">{visibleCards.length} cartas</p>
            {visibleCards.length ? <ul className="mt-4 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {visibleCards.map((card) => {
                const weapons = parseUnitWeapons(card.datos.armas);
                const portraitUrl = card.tipo_carta === "unidad" ? getUnitPortraitUrl(card) : null;
                const improvementIconUrl = card.tipo_carta === "mejora" ? getCardIconUrl(card) : null;
                const commandIconUrl = card.tipo_carta === "mando" ? getCardIconUrl(card) : null;
                const scenarioIconUrl = card.tipo_carta === "batalla_escaramuza" ? getCardIconUrl(card) : null;
                const battleDeckAssociatedIconUrl = card.tipo_carta === BATTLE_DECK_ASSOCIATED_CARD_TYPE ? getCardIconUrl(card) : null;
                const isScenario = card.tipo_carta === "batalla_escaramuza";
                const isBattleDeckAssociatedCard = card.tipo_carta === BATTLE_DECK_ASSOCIATED_CARD_TYPE;
                const isMinimalCard = isScenario || isBattleDeckAssociatedCard;
                const associatedCommander = card.tipo_carta === "mando" ? getAssociatedCommanderLabel(card.datos, commanderCards, card.faccion) : "";
                const convenienceAllyNames = getConvenienceAllyUnitNames(card.datos, cards);
                const attackIncrement = typeof card.datos.incrementos_ataque === "string" ? card.datos.incrementos_ataque : "";
                const defenseIncrement = typeof card.datos.incrementos_defensa === "string" ? card.datos.incrementos_defensa : "";
                const defenseDie = getDefenseDieColor(card.datos.tipo_dado_defensa);
                return (
                <li key={card.id} className="overflow-hidden border border-[#a58b55]/25 bg-[#1a1915]">
                  {card.imagen_url && <div className="flex items-center justify-center p-3"><CardImageViewer frontUrl={card.imagen_url} backUrl={typeof card.datos.reverso_url === "string" ? card.datos.reverso_url : null} cardName={card.nombre} cardType={card.tipo_carta} cardData={card.datos} className="h-64 w-auto max-w-full" /></div>}
                  <div className="p-5">
                    <div className="flex items-start justify-between gap-3"><div className="flex min-w-0 items-center gap-3">{portraitUrl && <Image src={portraitUrl} alt={`Icono de ${card.nombre}`} width={48} height={48} unoptimized className="h-12 w-12 shrink-0 rounded-full object-cover" />}{improvementIconUrl && <FallbackIcon src={improvementIconUrl} fallback={card.nombre.slice(0, 1)} variant="portrait" className="h-12 w-12" />}{card.tipo_carta === "mando" && <FallbackIcon src={commandIconUrl} fallback={card.nombre.slice(0, 1)} variant="portrait" className="h-12 w-12" />}{isScenario && <FallbackIcon src={scenarioIconUrl} fallback={card.nombre.slice(0, 1)} className="h-12 w-12" />}{isBattleDeckAssociatedCard && <FallbackIcon src={battleDeckAssociatedIconUrl} fallback={card.nombre.slice(0, 1)} variant="portrait" className="h-12 w-12" />}<div><p className="text-[11px] uppercase tracking-[0.2em] text-[#a58b55]">{CARD_TYPE_LABELS[card.tipo_carta]}</p><h3 className="mt-1 font-serif text-xl text-[#e5d4ad]">{card.nombre}{!isMinimalCard && card.es_unica ? " *" : ""}</h3>{isScenario && <p className="mt-1 text-xs capitalize text-[#aaa18e]">{String(card.datos.subtipo ?? "escenario")} · {String(card.datos.modo ?? "ambos")}</p>}{card.tipo_carta === "unidad" && getUnitMaxCopies(card) !== null && <p className="mt-1 text-xs text-[#aaa18e]">Máximo: {getUnitMaxCopies(card)} {getUnitMaxCopies(card) === 1 ? "copia" : "copias"}</p>}</div></div>{card.tipo_carta !== "mando" && !isMinimalCard && <span className="whitespace-nowrap border border-[#a58b55]/40 px-2 py-1 text-sm text-[#d5b875]">{card.puntos} pt</span>}</div>
                    {!isMinimalCard && card.reglas_texto && <p className="mt-4 whitespace-pre-wrap text-sm leading-6 text-[#aaa18e]">{card.reglas_texto}</p>}
                    {associatedCommander && <p className="mt-3 text-sm text-[#d5b875]">Comandante asociado: {associatedCommander}</p>}
                    {card.tipo_carta === "mando" && <SpecialRulesSummary values={card.datos.reglas_especiales} className="mt-4" />}
                    {card.tipo_carta === "mejora" && <SpecialRulesSummary values={card.datos.reglas_especiales} className="mt-4" />}
                    {!isMinimalCard && <MandatoryEquipmentSummary data={card.datos} cards={cards} className="mt-4" />}
                    {isScenario && <CardEscortList values={card.datos.cartas_vinculadas} cards={cards} label="Cartas vinculadas" className="mt-4" />}
                    {!isMinimalCard && <CardEscortList values={card.datos.sequito} cards={cards} className="mt-4" />}
                    {(card.tipo_carta === "unidad" || card.tipo_carta === "mejora") && hasConvenienceAllies(card.datos) && <p className="mt-3 text-sm text-[#d5b875]">Aliados de conveniencia: {convenienceAllyNames.join(", ") || "configuración anterior sin unidades específicas"}</p>}
                    {card.tipo_carta === "mejora" && <>
                      <AttackReserveSummary value={card.datos.reserva_ataque} className="mt-4" />
                      {card.datos.descartable === true && <p className="mt-3 inline-flex border border-[#a58b55]/35 px-2 py-1 text-xs text-[#e2c47e]">Descartable</p>}
                      <UpgradeSlotSummary data={card.datos} className="mt-4" />
                      <div className="mt-3 flex flex-wrap gap-2 text-xs">
                        {card.datos.es_comandante_campo === true && <span className="border border-[#a58b55]/35 px-2 py-1 text-[#e2c47e]">Comandante de campo</span>}
                      </div>
                      <CardEscortList values={card.datos.incompatible_con} cards={cards} label="Incompatible con" className="mt-4" />
                    </>}
                    {!isMinimalCard && (card.tipo_carta === "mejora" ? <UpgradeKeywordChanges data={card.datos} className="mt-4" /> : <KeywordChips values={card.datos.palabras_clave} className="mt-4" />)}
                    {!isMinimalCard && Object.keys(card.datos ?? {}).length > 0 && <dl className="mt-4 grid grid-cols-2 gap-2 border-t border-[#a58b55]/20 pt-4 text-xs">{Object.entries(card.datos).filter(([key, value]) => value != null && value !== "" && !["armas", "reserva_ataque", "icono_url", "max_copias", "palabras_clave", "palabras_clave_que_anade", "palabras_clave_que_pierde", "reglas_especiales", "mejoras_slots", "ranuras_mejora", "depende_de", "imposible_si", "mejoras_permitidas", "tipo_dado_defensa", "incrementos_ataque", "incrementos_defensa", "resistencia", "defensa", "sequito", "cambios_ranuras", "otorga_ranuras", "incompatible_con", "aliados_conveniencia", "aliados_conveniencia_legacy", "es_comandante_campo", "descartable", "restricciones", "es_heroe", "comandante_asociado", "comandante_asociado_id"].includes(key) && typeof value !== "object").slice(0, 8).map(([key, value]) => <div key={key}><dt className="text-[#817967]">{key === "valor" && card.tipo_carta === "unidad" ? getUnitValueLabel(card.datos) : key.replaceAll("_", " ")}</dt><dd className="mt-1 text-[#d1c5aa]">{typeof value === "boolean" ? value ? "Sí" : "No" : String(value)}</dd></div>)}</dl>}
                    {card.tipo_carta === "unidad" && <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-[#a58b55]/20 pt-4 text-xs text-[#c8bea9]"><span className="inline-flex items-center gap-2"><DieMarker color={defenseDie} shape="cuadrado" decorative />Defensa: {defenseDie === "rojo" ? "Rojo" : "Blanco"}</span>{attackIncrement && <span>Ataque: {attackIncrement}</span>}{defenseIncrement && <span>Incremento en defensa: {defenseIncrement}</span>}{card.datos.solitario === true && <span className="border border-[#a58b55]/35 px-2 py-1 text-[#e2c47e]">Solitario</span>}</div>}
                    {weapons.length > 0 && <section className="mt-4 border-t border-[#a58b55]/20 pt-4"><h4 className="text-xs font-semibold uppercase tracking-wider text-[#d5b875]">Armas</h4><ul className="mt-2 space-y-3">{weapons.map((weapon, index) => <li key={`${weapon.nombre}-${index}`} className="text-xs text-[#c8bea9]"><div className="flex flex-wrap items-center gap-2"><p className="font-medium text-[#e5d4ad]">{weapon.nombre || `Arma ${index + 1}`} · {weapon.tipo_ataque}{getWeaponRangeLabel(weapon) ? ` (${getWeaponRangeLabel(weapon)})` : ""}</p>{weapon.gana_incremento_impacto && <span className="border border-[#a58b55]/30 px-2 py-0.5 text-[10px] uppercase tracking-wide text-[#d5b875]">Impacto +</span>}</div><div className="mt-1"><WeaponDiceSummary dice={weapon.dados} /></div>{weapon.reglas && <p className="mt-1 whitespace-pre-wrap text-[#aaa18e]">{weapon.reglas}</p>}</li>)}</ul></section>}
                    <div className="mt-5 flex flex-wrap gap-2">
                      <button type="button" onClick={() => setDetailCard(card)} className="border border-[#a58b55]/35 px-3 py-2 text-xs text-[#c5a96b] transition hover:border-[#d5b875] hover:text-[#e2c47e]">Ver carta</button>
                      {hasSession && <Link href={`/admin?tab=cartas&edit=${encodeURIComponent(card.id)}`} className="inline-flex border border-[#a58b55]/35 px-3 py-2 text-xs text-[#c5a96b] transition hover:border-[#d5b875] hover:text-[#e2c47e]">Editar carta</Link>}
                    </div>
                  </div>
                </li>
              );
              })}
            </ul> : <p className="mt-8 border border-[#a58b55]/20 bg-[#1a1915] p-6 text-[#aaa18e]">No hay cartas que coincidan con esos filtros.</p>}
          </section>
        )}
      </main>
      <CardDetailsDialog card={detailCard} cards={cards} onClose={() => setDetailCard(null)} />
    </SiteShell>
  );
}
