import Image from "next/image";
import { FallbackIcon } from "@/components/fallback-icon";
import type { BattleDeckSlot } from "@/lib/game-data";

type BattleDeckRowKey = "despliegue" | "mision" | "condicion";

const rowDefinitions: Array<{ key: BattleDeckRowKey; title: string; subtitle: string }> = [
  { key: "despliegue", title: "Despliegue", subtitle: "Elige la primera carta disponible de esta fila para vetarla." },
  { key: "mision", title: "Misión", subtitle: "Elige la primera carta disponible de esta fila para vetarla." },
  { key: "condicion", title: "Condición", subtitle: "Elige la primera carta disponible de esta fila para vetarla." },
];

const finalRowDefinitions: Array<{ key: BattleDeckRowKey; title: string }> = [
  { key: "despliegue", title: "Despliegue" },
  { key: "mision", title: "Misión" },
  { key: "condicion", title: "Condición" },
];

function getRowKey(subtype: string | null | undefined): BattleDeckRowKey | null {
  const normalized = (subtype ?? "mision")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase()
    .replace(/[\s_-]+/g, "");
  if (normalized === "objetivo" || normalized === "mision") return "mision";
  if (normalized === "despliegue") return "despliegue";
  if (normalized === "condicion") return "condicion";
  return null;
}

export function ActiveBattleCardsPanel({ cards, source }: { cards: BattleDeckSlot[]; source: "veto" | "azar" }) {
  const activeByRow = new Map<BattleDeckRowKey, BattleDeckSlot>();
  for (const card of cards) {
    const rowKey = getRowKey(card.subtipo);
    if (rowKey && card.carta_id && !activeByRow.has(rowKey)) activeByRow.set(rowKey, card);
  }
  return <section className="border border-green-500/30 bg-green-950/10 p-4">
    <h2 className="font-serif text-xl text-green-100">Mazo de batalla activo</h2>
    <div className="mt-3 grid gap-3 sm:grid-cols-3">
      {finalRowDefinitions.map((row) => {
        const card = activeByRow.get(row.key);
        return <article key={row.key} className="border border-green-500/25 bg-[#11110f] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs uppercase tracking-wide text-green-300">{row.title}</p>
            <span className="text-[10px] uppercase tracking-wide text-[#aaa18e]">{source === "azar" ? "Sorteada al azar" : "Elegida tras veto"}</span>
          </div>
          {card?.imagen_url
            ? <div className="relative mt-2 h-40 overflow-hidden bg-[#1a1915]">
              <Image src={card.imagen_url} alt={card.nombre ?? row.title} fill unoptimized sizes="(max-width: 640px) 100vw, 33vw" className="object-contain p-2" />
            </div>
            : <div className="mt-2 flex h-40 items-center justify-center bg-[#1a1915]">
              {card ? <FallbackIcon src={card.icono_url ?? null} fallback={card.nombre?.slice(0, 1) ?? "?"} className="h-14 w-14" /> : <span className="text-sm text-[#817967]">Sin carta disponible</span>}
            </div>}
          <p className="mt-2 text-sm text-[#e5d4ad]">{card?.nombre ?? "Sin carta disponible"}</p>
          {card?.origen === "catalogo" && <p className="mt-1 text-[10px] uppercase tracking-wide text-amber-200">Añadida desde el catálogo por falta de carta en la lista</p>}
        </article>;
      })}
    </div>
  </section>;
}

export function BattleDeckBoard({
  cards,
  availableCards,
  vetoedCards,
  finalCards,
  showFinal,
  canVeto,
  busy,
  bluePlayerId,
  redPlayerId,
  onVeto,
}: {
  cards: BattleDeckSlot[];
  availableCards: BattleDeckSlot[];
  vetoedCards: BattleDeckSlot[];
  finalCards: BattleDeckSlot[];
  showFinal: boolean;
  canVeto: boolean;
  busy: boolean;
  bluePlayerId: string;
  redPlayerId: string;
  onVeto: (cardId: string) => void;
}) {
  const availableIds = new Set(availableCards.map((card) => card.carta_id).filter((id): id is string => Boolean(id)));
  const vetoedById = new Map(vetoedCards.filter((card) => card.carta_id).map((card) => [card.carta_id as string, card]));
  const finalIds = new Set(finalCards.map((card) => card.carta_id).filter((id): id is string => Boolean(id)));
  const groupedCards = new Map<BattleDeckRowKey, BattleDeckSlot[]>();
  for (const card of cards) {
    const key = getRowKey(card.subtipo);
    if (!key) continue;
    groupedCards.set(key, [...(groupedCards.get(key) ?? []), card]);
  }

  const rows = rowDefinitions.map((row) => {
    const rowCards = (groupedCards.get(row.key) ?? []).slice(0, 4);
    while (rowCards.length < 4) {
      rowCards.push({
        posicion: rowCards.length + 1,
        carta_id: null,
        nombre: "Sin carta disponible",
        subtipo: row.key,
        estado: "sin_carta",
      });
    }
    const firstAvailable = rowCards.find((card) => card.carta_id && availableIds.has(card.carta_id)) ?? null;
    const activeCard = showFinal
      ? rowCards.find((card) => card.carta_id && finalIds.has(card.carta_id)) ?? null
      : null;
    return { ...row, cards: rowCards, firstAvailable, activeCard };
  });

  return (
    <div className="mt-5 space-y-6">
      {rows.map((row) => (
        <section key={row.key} aria-label={`Fila de ${row.title}`} className="border border-[#a58b55]/25 bg-[#11110f] p-4">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="font-serif text-xl text-[#e5d4ad]">{row.title}</h3>
            <p className="text-xs text-[#817967]">{row.subtitle}</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {row.cards.map((card, index) => {
              const isVetoed = Boolean(card.carta_id && vetoedById.has(card.carta_id));
              const isAvailable = Boolean(card.carta_id && availableIds.has(card.carta_id));
              const isFirstAvailable = Boolean(card.carta_id && row.firstAvailable?.carta_id === card.carta_id);
              const isActive = Boolean(card.carta_id && row.activeCard?.carta_id === card.carta_id);
              const vetoedBy = card.carta_id ? vetoedById.get(card.carta_id)?.retirado_por : undefined;
              const vetoedByLabel = vetoedBy === bluePlayerId ? "Jugador Azul" : vetoedBy === redPlayerId ? "Jugador Rojo" : "un jugador";
              const cardKey = card.carta_id ?? `${row.key}-vacía-${index}`;
              return <article
                key={cardKey}
                className={`overflow-hidden border bg-[#1a1915] ${isVetoed
                  ? "border-red-500/35 opacity-70"
                  : isActive
                    ? "border-green-400/70 shadow-[0_0_18px_rgba(74,180,112,0.12)]"
                    : isFirstAvailable && canVeto ? "border-[#d5b875]/80" : "border-[#a58b55]/25"}`}
              >
                <div className="relative flex h-44 items-center justify-center bg-[#11110f]">
                  {card.estado === "sin_carta"
                    ? <span aria-hidden className="text-4xl text-[#4c4638]">—</span>
                    : card.imagen_url
                    ? <Image src={card.imagen_url} alt={card.nombre ?? "Carta de batalla"} fill unoptimized sizes="(max-width: 640px) 100vw, 25vw" className={`object-contain p-2 ${isVetoed ? "grayscale" : ""}`} />
                    : <FallbackIcon src={card.icono_url ?? null} fallback={card.nombre?.slice(0, 1) ?? "?"} className="h-14 w-14" />}
                  <span className="absolute left-2 top-2 border border-[#a58b55]/40 bg-[#11110f]/90 px-2 py-1 text-xs text-[#d5b875]">#{index + 1}</span>
                  {isVetoed && <span className="absolute right-2 top-2 border border-red-400/50 bg-red-950/90 px-2 py-1 text-[10px] uppercase tracking-wide text-red-200">Vetada</span>}
                  {isActive && <span className="absolute right-2 top-2 border border-green-300/50 bg-green-950/90 px-2 py-1 text-[10px] uppercase tracking-wide text-green-200">Activa</span>}
                  {card.origen === "catalogo" && <span className="absolute bottom-2 left-2 border border-amber-400/40 bg-amber-950/90 px-2 py-1 text-[10px] uppercase tracking-wide text-amber-100">Catálogo</span>}
                  {isVetoed && <span aria-hidden className="pointer-events-none absolute inset-x-0 top-1/2 border-t-2 border-red-400/90" />}
                </div>
                <div className="p-3">
                  <p className={`min-h-10 text-sm ${isVetoed ? "text-red-200 line-through" : isActive ? "font-semibold text-green-100" : "text-[#e5d4ad]"}`}>
                    {card.nombre ?? "Carta de batalla"}
                  </p>
                  {isVetoed
                    ? <p className="mt-1 text-xs text-red-300">Vetada por {vetoedByLabel}</p>
                    : isActive
                      ? <p className="mt-1 text-xs text-green-200">Selección activa para la partida</p>
                      : isFirstAvailable && canVeto
                        ? <button type="button" disabled={busy} onClick={() => card.carta_id && onVeto(card.carta_id)} className="mt-3 w-full border border-red-400/40 bg-red-950/25 px-3 py-2 text-xs font-semibold text-red-200 transition hover:border-red-300 disabled:cursor-not-allowed disabled:opacity-40">Vetarla · primera disponible</button>
                        : isAvailable && canVeto
                          ? <p className="mt-3 text-xs text-[#817967]">Se habilita cuando la carta anterior de la fila se retire.</p>
                          : <p className="mt-3 text-xs text-[#817967]">{card.carta_id ? "En espera" : "Espacio de reserva"}</p>}
                </div>
              </article>;
            })}
          </div>
        </section>
      ))}

      {showFinal && <section className="border border-green-500/30 bg-green-950/10 p-4">
        <h3 className="font-serif text-xl text-green-100">Selección activa de la partida</h3>
        <ul className="mt-3 grid gap-3 sm:grid-cols-3">
          {rows.map((row) => <li key={row.key} className="border border-green-500/25 bg-[#11110f] p-3">
            <p className="text-xs uppercase tracking-wide text-green-300">{row.title}</p>
            <p className="mt-1 text-sm text-[#e5d4ad]">{row.activeCard?.nombre ?? "No quedó una carta disponible"}</p>
          </li>)}
        </ul>
      </section>}
    </div>
  );
}
