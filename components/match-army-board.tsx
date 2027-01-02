"use client";

import Image from "next/image";
import { getCardIconUrl, type ArmyEntry, type BattleCommandChoice, type Card, type CommandDeckEntry, type OpponentListUnit } from "@/lib/game-data";

type MatchUnit = ArmyEntry | OpponentListUnit;

type MatchSide = {
  label: "Jugador Azul" | "Jugador Rojo";
  playerId: string;
  armyName: string;
  points: number | null;
  units: MatchUnit[];
  isLocalPlayer: boolean;
  activatedIndices: number[];
  commands: CommandDeckEntry[];
  selectedCommand: BattleCommandChoice | null;
  usedCommandIds: string[];
};

function CardPortrait({ cardId, fallback, cardsById, size = "h-11 w-11" }: {
  cardId: string;
  fallback: string;
  cardsById: Map<string, Card>;
  size?: string;
}) {
  const card = cardsById.get(cardId);
  const imageUrl = card ? getCardIconUrl(card) : null;
  return imageUrl
    ? <Image src={imageUrl} alt="" width={44} height={44} unoptimized className={`${size} shrink-0 rounded-full border border-[#a58b55]/50 object-cover`} />
    : <span aria-hidden className={`${size} flex shrink-0 items-center justify-center rounded-full border border-[#a58b55]/50 bg-[#11110f] text-sm text-[#d5b875]`}>{fallback.slice(0, 1)}</span>;
}

function SidePanel({ side, cardsById, commandsReady, busy, onToggleUnit, onChooseCommand }: {
  side: MatchSide;
  cardsById: Map<string, Card>;
  commandsReady: boolean;
  busy: boolean;
  onToggleUnit: (index: number) => void;
  onChooseCommand: (cardId: string) => void;
}) {
  const activated = new Set(side.activatedIndices);
  const selectedCommand = side.selectedCommand;
  const titleColor = side.label === "Jugador Azul" ? "text-blue-200" : "text-red-200";
  const activatedCount = side.activatedIndices.length;

  return <section className={`border bg-[#11110f] p-4 ${side.label === "Jugador Azul" ? "border-blue-300/30" : "border-red-300/30"}`}>
    <header className="flex items-start justify-between gap-3 border-b border-[#a58b55]/20 pb-3">
      <div>
        <p className={`text-xs uppercase tracking-[0.18em] ${titleColor}`}>{side.label}</p>
        <h3 className="mt-1 font-serif text-xl text-[#e5d4ad]">{side.armyName || "Lista sin nombre"}</h3>
        <p className="mt-1 text-xs text-[#aaa18e]">{side.points === null ? "Puntos sin definir" : `${side.points} pt`} · {side.units.length} unidades</p>
      </div>
      <span className={`border px-2 py-1 text-[10px] uppercase tracking-wide ${activatedCount === side.units.length ? "border-green-400/40 bg-green-950/20 text-green-200" : "border-[#a58b55]/30 text-[#c8bea9]"}`}>
        {activatedCount}/{side.units.length} activadas
      </span>
    </header>

    <div className="mt-4 border border-[#a58b55]/20 bg-[#1a1915] p-3">
      <p className="text-xs uppercase tracking-wide text-[#a58b55]">Mando de este turno</p>
      {side.isLocalPlayer ? <>
        <label className="sr-only" htmlFor={`command-${side.playerId}`}>Selecciona tu carta de mando</label>
        <select
          id={`command-${side.playerId}`}
          value={selectedCommand?.carta_id ?? ""}
          disabled={busy || !side.commands.length}
          onChange={(event) => {
            if (event.target.value) onChooseCommand(event.target.value);
          }}
          className="mt-2 w-full border border-[#a58b55]/40 bg-[#11110f] px-3 py-2 text-sm text-[#eee6d5] disabled:opacity-50"
        >
          <option value="">{side.commands.length ? "Pendiente de elegir mando" : "Tu lista no tiene cartas de mando"}</option>
          {side.commands.map((command) => {
            const used = side.usedCommandIds.includes(command.carta_id) && command.carta_id !== selectedCommand?.carta_id;
            return <option key={command.carta_id} value={command.carta_id} disabled={used}>
              {command.nombre} · Prioridad {command.prioridad}{used ? " · Usada" : ""}
            </option>;
          })}
        </select>
      </> : selectedCommand
        ? <div className="mt-2 flex items-center gap-3">
          <CardPortrait cardId={selectedCommand.carta_id} fallback={selectedCommand.nombre} cardsById={cardsById} size="h-10 w-10" />
          <p className="text-sm text-[#e5d4ad]">{selectedCommand.nombre} · Prioridad {selectedCommand.prioridad}</p>
        </div>
        : <p className="mt-2 text-sm text-amber-200">Pendiente de elegir mando</p>}
      {side.isLocalPlayer && selectedCommand && <div className="mt-2 flex items-center gap-2">
        <CardPortrait cardId={selectedCommand.carta_id} fallback={selectedCommand.nombre} cardsById={cardsById} size="h-8 w-8" />
        <p className="text-xs text-[#aaa18e]">Elegida para el Turno actual</p>
      </div>}
    </div>

    <ul className="mt-4 space-y-3">
      {side.units.map((unit, index) => {
        const isActivated = activated.has(index);
        const upgrades = unit.mejoras ?? [];
        return <li key={`${unit.carta_id}-${index}`} className="border border-[#a58b55]/20 bg-[#1a1915] p-3">
          <div className="flex items-center gap-3">
            <CardPortrait cardId={unit.carta_id} fallback={unit.nombre} cardsById={cardsById} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm text-[#e5d4ad]">{unit.nombre}</p>
              <p className="text-xs text-[#817967]">{unit.categoria} · {unit.puntos} pt</p>
            </div>
            {side.isLocalPlayer
              ? <button
                type="button"
                aria-pressed={isActivated}
                disabled={busy || !commandsReady}
                onClick={() => onToggleUnit(index)}
                className={`border px-2 py-2 text-[10px] uppercase tracking-wide disabled:cursor-not-allowed disabled:opacity-40 ${isActivated ? "border-green-400/40 bg-green-950/25 text-green-200" : "border-[#a58b55]/30 text-[#c8bea9] hover:border-[#d5b875]"}`}
              >{isActivated ? "Activada" : "Pendiente"}</button>
              : <span className={`border px-2 py-2 text-[10px] uppercase tracking-wide ${isActivated ? "border-green-400/40 text-green-200" : "border-[#a58b55]/30 text-[#817967]"}`}>{isActivated ? "Activada" : "Pendiente"}</span>}
          </div>
          {upgrades.length > 0 && <ul className="mt-3 flex flex-wrap gap-2 border-t border-[#a58b55]/15 pt-3">
            {upgrades.map((upgrade) => <li key={upgrade.carta_id} className="flex items-center gap-2 border border-[#a58b55]/15 px-2 py-1 text-xs text-[#c8bea9]">
              <CardPortrait cardId={upgrade.carta_id} fallback={upgrade.nombre} cardsById={cardsById} size="h-7 w-7" />
              <span>{upgrade.nombre}</span>
            </li>)}
          </ul>}
        </li>;
      })}
      {!side.units.length && <li className="text-sm text-[#817967]">La lista no tiene unidades.</li>}
    </ul>
  </section>;
}

export function MatchArmyBoard({ turn, blue, red, cardsById, busy, canAdvance, advanceReason, onToggleUnit, onChooseCommand, onAdvanceTurn, onResetCommands }: {
  turn: number;
  blue: MatchSide;
  red: MatchSide;
  cardsById: Map<string, Card>;
  busy: boolean;
  canAdvance: boolean;
  advanceReason: string;
  onToggleUnit: (index: number) => void;
  onChooseCommand: (cardId: string) => void;
  onAdvanceTurn: () => void;
  onResetCommands: () => void;
}) {
  const commandsReady = Boolean(blue.selectedCommand && red.selectedCommand);
  return <section className="border border-[#a58b55]/35 bg-[#1a1915] p-5">
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <p className="text-xs uppercase tracking-[0.2em] text-[#a58b55]">Partida activa</p>
        <h2 className="mt-1 font-serif text-2xl text-[#e5d4ad]">Turno {turn}</h2>
        <p className="mt-1 text-sm text-[#aaa18e]">Ambos jugadores eligen mando; después activan todas sus unidades.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={onResetCommands} className="border border-[#a58b55]/35 px-3 py-2 text-xs text-[#d5b875] disabled:opacity-40">Reiniciar mandos usados</button>
        <button type="button" disabled={busy || !canAdvance} onClick={onAdvanceTurn} title={canAdvance ? undefined : advanceReason} className="border border-[#d5b875]/50 bg-[#29261f] px-4 py-2 text-sm font-semibold text-[#e2c47e] disabled:cursor-not-allowed disabled:opacity-40">Siguiente turno</button>
      </div>
    </header>
    <p className={`mt-3 text-xs ${commandsReady ? "text-green-200" : "text-amber-200"}`}>
      {commandsReady ? "Ambos mandos elegidos." : "Pendiente de elegir mando para ambos jugadores."}
      {!canAdvance && advanceReason && ` ${advanceReason}`}
    </p>
    <div className="mt-5 grid gap-4 lg:grid-cols-2">
      <SidePanel side={blue} cardsById={cardsById} commandsReady={commandsReady} busy={busy} onToggleUnit={onToggleUnit} onChooseCommand={onChooseCommand} />
      <SidePanel side={red} cardsById={cardsById} commandsReady={commandsReady} busy={busy} onToggleUnit={onToggleUnit} onChooseCommand={onChooseCommand} />
    </div>
  </section>;
}
