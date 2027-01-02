"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ActiveBattleCardsPanel, BattleDeckBoard } from "@/components/battle-deck-board";
import { MatchArmyBoard } from "@/components/match-army-board";
import { SiteShell } from "@/components/site-shell";
import type {
  ArmyEntry,
  BattleCommandChoice,
  BattleDeckSlot,
  BattleDeckState,
  BattleUnitActivation,
  BattleUsedCommand,
  Card,
  CommandDeckEntry,
  MatchOpponent,
  MatchParticipant,
  MatchPhase,
  MatchRow,
  OpponentListUnit,
  OpponentArmy,
} from "@/lib/game-data";
import { getSupabaseClient } from "@/lib/supabase";

type SavedArmy = {
  id: string;
  nombre: string;
  modo: string;
  faccion: string;
  limite_puntos: number;
  contenido: { unidades: ArmyEntry[]; mazo_mando: CommandDeckEntry[] };
};
type DisplayMatch = MatchRow & { mazo_estado: Record<string, unknown> };
const inputClass = "mt-2 w-full border border-[#a58b55]/40 bg-[#11110f] px-3 py-3 text-[#eee6d5] outline-none focus:border-[#d5b875]";
const buttonClass = "border border-[#a58b55]/40 px-4 py-2 text-sm text-[#d5b875] transition hover:border-[#d5b875] disabled:cursor-not-allowed disabled:opacity-40";

function messageOf(error: unknown) {
  return error instanceof Error ? error.message : "Ha ocurrido un error inesperado.";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function getOpponentArmy(value: unknown): MatchOpponent {
  if (!isRecord(value) || typeof value.jugador_id !== "string") return null;
  let list: OpponentArmy | null = null;
  if (isRecord(value.lista) &&
      typeof value.lista.id === "string" &&
      typeof value.lista.nombre === "string" &&
      typeof value.lista.modo === "string" &&
      typeof value.lista.faccion === "string" &&
      typeof value.lista.limite_puntos === "number") {
    const rawContent = isRecord(value.lista.contenido) ? value.lista.contenido : {};
    const units: OpponentListUnit[] = (Array.isArray(rawContent.unidades) ? rawContent.unidades : [])
      .filter(isRecord)
      .map((unit) => ({
        carta_id: typeof unit.carta_id === "string" ? unit.carta_id : "",
        nombre: typeof unit.nombre === "string" ? unit.nombre : "Unidad",
        categoria: typeof unit.categoria === "string" ? unit.categoria : "—",
        puntos: typeof unit.puntos === "number" && Number.isFinite(unit.puntos) ? unit.puntos : 0,
        mejoras: (Array.isArray(unit.mejoras) ? unit.mejoras : [])
          .filter(isRecord)
          .map((upgrade) => ({
            carta_id: typeof upgrade.carta_id === "string" ? upgrade.carta_id : "",
            nombre: typeof upgrade.nombre === "string" ? upgrade.nombre : "Mejora",
            tipo_mejora: typeof upgrade.tipo_mejora === "string" ? upgrade.tipo_mejora : "",
            puntos: typeof upgrade.puntos === "number" && Number.isFinite(upgrade.puntos) ? upgrade.puntos : 0,
          })),
      }));
    list = {
      id: value.lista.id,
      nombre: value.lista.nombre,
      modo: value.lista.modo,
      faccion: value.lista.faccion,
      limite_puntos: value.lista.limite_puntos,
      contenido: { unidades: units },
    };
  }
  return {
    jugador_id: value.jugador_id,
    asiento: value.asiento === 2 ? 2 : 1,
    puntos_snapshot: typeof value.puntos_snapshot === "number" ? value.puntos_snapshot : null,
    lista: list,
  };
}

function getBattleState(value: Record<string, unknown>): Partial<BattleDeckState> {
  return value as Partial<BattleDeckState>;
}

function getBattleDeckSlots(value: unknown): BattleDeckSlot[] {
  if (!Array.isArray(value)) return [];
  return value.filter((slot): slot is BattleDeckSlot =>
    isRecord(slot) &&
    typeof slot.posicion === "number" &&
    typeof slot.estado === "string" &&
    (typeof slot.carta_id === "string" || slot.carta_id === null),
  );
}

function getCommandDeck(value: unknown): CommandDeckEntry[] {
  if (!Array.isArray(value)) return [];
  return value.filter((entry): entry is CommandDeckEntry =>
    isRecord(entry) &&
    typeof entry.carta_id === "string" &&
    typeof entry.nombre === "string" &&
    typeof entry.prioridad === "number" &&
    Number.isInteger(entry.prioridad) &&
    entry.prioridad >= 1 &&
    entry.prioridad <= 4,
  );
}

function getCommandChoice(value: unknown): BattleCommandChoice | null {
  if (!isRecord(value) || typeof value.carta_id !== "string" || typeof value.nombre !== "string") return null;
  return {
    carta_id: value.carta_id,
    nombre: value.nombre,
    prioridad: typeof value.prioridad === "number" && value.prioridad >= 1 && value.prioridad <= 4
      ? value.prioridad as 1 | 2 | 3 | 4
      : 4,
  };
}

function getUnitActivations(value: unknown): BattleUnitActivation[] {
  if (!Array.isArray(value)) return [];
  return value.filter((entry): entry is BattleUnitActivation =>
    isRecord(entry) &&
    typeof entry.jugador_id === "string" &&
    typeof entry.unidad_indice === "number" &&
    Number.isInteger(entry.unidad_indice) &&
    entry.unidad_indice >= 0,
  );
}

function getUsedCommands(value: unknown): BattleUsedCommand[] {
  if (!Array.isArray(value)) return [];
  return value.filter((entry): entry is BattleUsedCommand =>
    isRecord(entry) &&
    typeof entry.jugador_id === "string" &&
    typeof entry.carta_id === "string" &&
    typeof entry.turno === "number",
  );
}

function getBattleRowType(value: string | null | undefined): "despliegue" | "mision" | "condicion" | null {
  const normalized = (value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase()
    .replace(/[\s_-]+/g, "");
  if (normalized === "mision" || normalized === "objetivo") return "mision";
  if (normalized === "despliegue") return "despliegue";
  if (normalized === "condicion") return "condicion";
  return null;
}

function phaseLabel(phase: MatchPhase) {
  if (phase === "mazo_batalla") return "Preparación del mazo";
  if (phase === "en_curso") return "En curso";
  return "Preparación";
}

export default function MatchPage() {
  const [{ supabase, configurationError }] = useState(() => {
    try {
      return { supabase: getSupabaseClient(), configurationError: "" };
    } catch (error) {
      return { supabase: null, configurationError: messageOf(error) };
    }
  });
  const [userId, setUserId] = useState("");
  const [lists, setLists] = useState<SavedArmy[]>([]);
  const [cards, setCards] = useState<Card[]>([]);
  const [matches, setMatches] = useState<DisplayMatch[]>([]);
  const [participants, setParticipants] = useState<MatchParticipant[]>([]);
  const [selectedMatchId, setSelectedMatchId] = useState("");
  const [opponentResult, setOpponentResult] = useState<{ matchId: string; opponent: MatchOpponent } | null>(null);
  const [inviteCode, setInviteCode] = useState("");
  const [loading, setLoading] = useState(Boolean(supabase));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [focusedSeat, setFocusedSeat] = useState<1 | 2>(1);

  const load = useCallback(async () => {
    if (!supabase) return;
    setError("");
    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw new Error(`No se pudo comprobar la sesión: ${sessionError.message}`);
      let ownerId = sessionData.session?.user.id;
      if (!ownerId) {
        const { data, error: anonymousError } = await supabase.auth.signInAnonymously();
        if (anonymousError) throw new Error(`No se pudo iniciar una sesión para las partidas: ${anonymousError.message}`);
        ownerId = data.user?.id;
      }
      if (!ownerId) throw new Error("Supabase no devolvió un usuario para esta sesión.");
      const [listResult, cardResult, matchResult, participantResult] = await Promise.all([
        supabase.from("ejercitos")
          .select("id,nombre,modo,faccion,limite_puntos,contenido")
          .eq("user_id", ownerId)
          .order("created_at", { ascending: false }),
        supabase.from("cartas").select("id,nombre,es_unica,tipo_carta,faccion,puntos,imagen_url,reglas_texto,datos").order("nombre"),
        supabase.from("partidas")
          .select("id,codigo_invitacion,creador_id,fase,mazo_estado,created_at")
          .order("created_at", { ascending: false }),
        supabase.from("partida_participantes")
          .select("partida_id,jugador_id,asiento,lista_id,puntos_snapshot")
          .eq("jugador_id", ownerId),
      ]);
      if (listResult.error) throw new Error(`No se pudieron cargar tus listas: ${listResult.error.message}`);
      if (cardResult.error) throw new Error(`No se pudieron cargar las cartas de las listas: ${cardResult.error.message}`);
      if (matchResult.error) throw new Error(`No se pudieron cargar las partidas: ${matchResult.error.message}`);
      if (participantResult.error) throw new Error(`No se pudieron cargar tus partidas: ${participantResult.error.message}`);

      setUserId(ownerId);
      setLists((listResult.data ?? []) as SavedArmy[]);
      setCards((cardResult.data ?? []) as Card[]);
      setMatches((matchResult.data ?? []) as DisplayMatch[]);
      setParticipants((participantResult.data ?? []) as MatchParticipant[]);
    } catch (loadError) {
      setError(messageOf(loadError));
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  useEffect(() => {
    if (!supabase || loading) return;
    const interval = window.setInterval(() => { void load(); }, 8000);
    return () => window.clearInterval(interval);
  }, [load, loading, supabase]);

  useEffect(() => {
    if (!supabase || !selectedMatchId) return;
    let active = true;
    void Promise.resolve().then(async () => {
      const { data, error: opponentError } = await supabase.rpc("obtener_partida_rival", { p_partida_id: selectedMatchId });
      if (!active) return;
      if (opponentError) setError(`No se pudo consultar la lista del rival: ${opponentError.message}`);
      else setOpponentResult({ matchId: selectedMatchId, opponent: getOpponentArmy(data) });
    });
    return () => { active = false; };
  }, [selectedMatchId, supabase, matches]);

  const selectedMatch = matches.find((match) => match.id === selectedMatchId) ?? null;
  const opponent = opponentResult?.matchId === selectedMatchId ? opponentResult.opponent : null;
  const myParticipation = participants.find((participant) =>
    participant.partida_id === selectedMatchId && participant.jugador_id === userId,
  ) ?? null;
  const myList = lists.find((list) => list.id === myParticipation?.lista_id) ?? null;
  const cardsById = useMemo(() => new Map(cards.map((card) => [card.id, card])), [cards]);
  const battleState = selectedMatch ? getBattleState(selectedMatch.mazo_estado) : {};
  const battleRow = getBattleDeckSlots(battleState.fila);
  const vetoedCards = getBattleDeckSlots(battleState.cartas_vetadas);
  const finalCards = getBattleDeckSlots(battleState.cartas_finales);
  const seededBattleCards = getBattleDeckSlots(battleState.cartas);
  const battleDeckCards = seededBattleCards.length
    ? seededBattleCards
    : [...battleRow, ...vetoedCards, ...finalCards].filter((card, index, all) =>
      card.carta_id && all.findIndex((other) => other.carta_id === card.carta_id) === index,
    );
  const shortBattleRows = (["despliegue", "mision", "condicion"] as const).filter((rowType) =>
    battleDeckCards.filter((card) => getBattleRowType(card.subtipo) === rowType).length < 4,
  );
  const turns = Array.isArray(battleState.turnos) ? battleState.turnos : [];
  const currentTurnIndex = typeof battleState.indice_turno === "number" ? battleState.indice_turno : 0;
  const currentTurn = turns[currentTurnIndex];
  const isMyTurn = isRecord(currentTurn) && currentTurn.jugador_id === userId;
  const turnRound = isRecord(currentTurn) && typeof currentTurn.ronda === "number" ? currentTurn.ronda : null;
  const currentTurnPlayerId = isRecord(currentTurn) && typeof currentTurn.jugador_id === "string" ? currentTurn.jugador_id : "";
  const seatOnePlayerId = myParticipation?.asiento === 1 ? userId : opponent?.asiento === 1 ? opponent.jugador_id : "";
  const seatTwoPlayerId = myParticipation?.asiento === 2 ? userId : opponent?.asiento === 2 ? opponent.jugador_id : "";
  const seatOnePoints = myParticipation?.asiento === 1 ? myParticipation.puntos_snapshot ?? null : opponent?.asiento === 1 ? opponent.puntos_snapshot ?? null : null;
  const seatTwoPoints = myParticipation?.asiento === 2 ? myParticipation.puntos_snapshot ?? null : opponent?.asiento === 2 ? opponent.puntos_snapshot ?? null : null;
  const pointsAreTied = typeof seatOnePoints === "number" && typeof seatTwoPoints === "number" && seatOnePoints === seatTwoPoints;
  const lowerPointsPlayerId = typeof seatOnePoints === "number" && typeof seatTwoPoints === "number" && seatOnePoints !== seatTwoPoints
    ? seatOnePoints < seatTwoPoints ? seatOnePlayerId : seatTwoPlayerId
    : "";
  const deckContributorId = typeof battleState.jugador_aportador_id === "string"
    ? battleState.jugador_aportador_id
    : typeof battleState.jugador_con_menos_puntos === "string"
      ? battleState.jugador_con_menos_puntos
      : lowerPointsPlayerId;
  const savedBluePlayerId = typeof battleState.jugador_azul_id === "string" ? battleState.jugador_azul_id : "";
  const blueCandidateId = savedBluePlayerId || deckContributorId || lowerPointsPlayerId || seatOnePlayerId;
  const bluePlayerId = blueCandidateId === seatOnePlayerId || blueCandidateId === seatTwoPlayerId ? blueCandidateId : "";
  const redPlayerId = bluePlayerId === seatOnePlayerId ? seatTwoPlayerId : bluePlayerId === seatTwoPlayerId ? seatOnePlayerId : "";
  const pointsForPlayer = (playerId: string) => playerId === seatOnePlayerId ? seatOnePoints : playerId === seatTwoPlayerId ? seatTwoPoints : null;
  const bluePoints = pointsForPlayer(bluePlayerId);
  const redPoints = pointsForPlayer(redPlayerId);
  const turnNumber = typeof battleState.turno_actual === "number" && battleState.turno_actual >= 1
    ? Math.floor(battleState.turno_actual)
    : 1;
  const turnChoicesByTurn = isRecord(battleState.mandos_por_turno) ? battleState.mandos_por_turno : {};
  const currentTurnChoices = isRecord(turnChoicesByTurn[String(turnNumber)]) ? turnChoicesByTurn[String(turnNumber)] as Record<string, unknown> : {};
  const blueCommand = getCommandChoice(bluePlayerId ? currentTurnChoices[bluePlayerId] : null);
  const redCommand = getCommandChoice(redPlayerId ? currentTurnChoices[redPlayerId] : null);
  const unitActivations = getUnitActivations(battleState.activaciones_turno);
  const usedCommands = getUsedCommands(battleState.mandos_usados);
  const activatedIndicesFor = (playerId: string) => unitActivations
    .filter((activation) => activation.jugador_id === playerId)
    .map((activation) => activation.unidad_indice);
  const usedCommandIdsFor = (playerId: string) => usedCommands
    .filter((command) => command.jugador_id === playerId)
    .map((command) => command.carta_id);
  const ownCommandDeck = getCommandDeck(myList?.contenido.mazo_mando);
  const blueIsLocal = bluePlayerId === userId;
  const redIsLocal = redPlayerId === userId;
  const blueUnits = blueIsLocal ? myList?.contenido.unidades ?? [] : opponent?.lista?.contenido.unidades ?? [];
  const redUnits = redIsLocal ? myList?.contenido.unidades ?? [] : opponent?.lista?.contenido.unidades ?? [];
  const blueActivatedIndices = activatedIndicesFor(bluePlayerId);
  const redActivatedIndices = activatedIndicesFor(redPlayerId);
  const bothCommandsChosen = Boolean(blueCommand && redCommand);
  const allUnitsActivated = blueActivatedIndices.length === blueUnits.length && redActivatedIndices.length === redUnits.length;
  const hasBothLists = Boolean(myList && opponent?.lista);
  const canAdvanceTurn = selectedMatch?.fase === "en_curso" && hasBothLists && bothCommandsChosen && allUnitsActivated;
  const advanceTurnReason = !hasBothLists
    ? "Cargando las listas de ambos jugadores."
    : !bothCommandsChosen
      ? "Falta que ambos jugadores elijan su carta de mando."
    : !allUnitsActivated
      ? "Falta activar todas las unidades de ambos jugadores."
      : "";
  const hasRandomDeckSelection = selectedMatch?.fase === "mazo_batalla" && battleState.origen_seleccion_mazo === "azar";
  const playersBySide = [
    { seat: 1 as const, label: "Jugador Azul", playerId: bluePlayerId, points: bluePoints },
    { seat: 2 as const, label: "Jugador Rojo", playerId: redPlayerId, points: redPoints },
  ];
  const canStart = Boolean(
    selectedMatch?.fase === "preparacion" &&
    myParticipation?.lista_id &&
    opponent?.lista?.id,
  );
  const ownArmyChoices = useMemo(() => lists.map((list) => ({
    id: list.id,
    label: `${list.nombre} · ${list.faccion} · ${list.modo} · ${list.limite_puntos} pt`,
  })), [lists]);

  async function createMatch() {
    if (!supabase) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { data, error: createError } = await supabase.rpc("crear_partida");
      if (createError) throw new Error(createError.message);
      const created = Array.isArray(data) ? data[0] : data;
      if (!isRecord(created) || typeof created.id !== "string") throw new Error("Supabase no devolvió la partida creada.");
      setSelectedMatchId(created.id);
      setNotice(`Partida creada. Comparte este código con tu rival: ${String(created.codigo_invitacion ?? "")}`);
      await load();
    } catch (createError) {
      setError(`No se pudo crear la partida: ${messageOf(createError)}`);
    } finally {
      setBusy(false);
    }
  }

  async function joinMatch() {
    if (!supabase) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { data, error: joinError } = await supabase.rpc("unirse_partida", { p_codigo: inviteCode.trim() });
      if (joinError) throw new Error(joinError.message);
      if (typeof data !== "string") throw new Error("Supabase no devolvió la partida a la que te uniste.");
      setSelectedMatchId(data);
      setInviteCode("");
      setNotice("Te uniste a la partida.");
      await load();
    } catch (joinError) {
      setError(`No se pudo unir a la partida: ${messageOf(joinError)}`);
    } finally {
      setBusy(false);
    }
  }

  async function chooseList(listId: string) {
    if (!supabase || !selectedMatch || !userId || !myParticipation) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { error: updateError } = await supabase.from("partida_participantes")
        .update({ lista_id: listId || null })
        .eq("partida_id", selectedMatch.id)
        .eq("jugador_id", userId)
        .select("partida_id")
        .single();
      if (updateError) throw new Error(updateError.message);
      setNotice(listId ? "Tu lista quedó asociada a esta partida." : "Se quitó tu lista de la partida.");
      await load();
    } catch (updateError) {
      setError(`No se pudo actualizar tu lista: ${messageOf(updateError)}`);
    } finally {
      setBusy(false);
    }
  }

  async function startMatch() {
    if (!supabase || !selectedMatch) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { error: startError } = await supabase.rpc("iniciar_partida", { p_partida_id: selectedMatch.id });
      if (startError) throw new Error(startError.message);
      setNotice("Se preparó el mazo de batalla con las cartas disponibles.");
      await load();
    } catch (startError) {
      setError(`No se pudo empezar la partida: ${messageOf(startError)}`);
    } finally {
      setBusy(false);
    }
  }

  async function takeTurnAction(action: "pasar" | "vetar", cartaId: string | null = null) {
    if (!supabase || !selectedMatch) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { error: actionError } = await supabase.rpc("accion_mazo_partida_por_fila", {
        p_partida_id: selectedMatch.id,
        p_accion: action,
        p_carta_id: cartaId,
      });
      if (actionError) throw new Error(actionError.message);
      await load();
    } catch (actionError) {
      setError(`No se pudo actualizar el turno: ${messageOf(actionError)}`);
    } finally {
      setBusy(false);
    }
  }

  async function sortearBattleDeck() {
    if (!supabase || !selectedMatch) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { error: drawError } = await supabase.rpc("sortear_mazo_partida", { p_partida_id: selectedMatch.id });
      if (drawError) throw new Error(drawError.message);
      setNotice("Se sortearon las cartas activas. Puedes volver a sortear o confirmar para empezar.");
      await load();
    } catch (drawError) {
      setError(`No se pudo sortear el mazo de batalla: ${messageOf(drawError)}`);
    } finally {
      setBusy(false);
    }
  }

  async function confirmRandomBattleDeck() {
    if (!supabase || !selectedMatch) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { error: confirmError } = await supabase.rpc("confirmar_sorteo_mazo_partida", { p_partida_id: selectedMatch.id });
      if (confirmError) throw new Error(confirmError.message);
      setNotice("La partida ha comenzado con las tres cartas sorteadas.");
      await load();
    } catch (confirmError) {
      setError(`No se pudo confirmar el mazo sorteado: ${messageOf(confirmError)}`);
    } finally {
      setBusy(false);
    }
  }

  async function updateActiveTurn(action: "elegir_mando" | "alternar_activacion" | "siguiente_turno", unitIndex: number | null = null, commandId: string | null = null) {
    if (!supabase || !selectedMatch) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { error: updateError } = await supabase.rpc("actualizar_turno_partida", {
        p_partida_id: selectedMatch.id,
        p_accion: action,
        p_indice_unidad: unitIndex,
        p_carta_mando_id: commandId,
      });
      if (updateError) throw new Error(updateError.message);
      await load();
    } catch (updateError) {
      setError(`No se pudo actualizar el turno: ${messageOf(updateError)}`);
    } finally {
      setBusy(false);
    }
  }

  async function resetUsedCommands() {
    if (!supabase || !selectedMatch) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { error: resetError } = await supabase.rpc("reiniciar_mandos_partida", { p_partida_id: selectedMatch.id });
      if (resetError) throw new Error(resetError.message);
      setNotice("Se reinició el historial de mandos y las activaciones del turno actual.");
      await load();
    } catch (resetError) {
      setError(`No se pudieron reiniciar los mandos: ${messageOf(resetError)}`);
    } finally {
      setBusy(false);
    }
  }

  async function resetBattleVeto() {
    if (!supabase || !selectedMatch) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { error: resetError } = await supabase.rpc("reiniciar_mazo_partida", {
        p_partida_id: selectedMatch.id,
      });
      if (resetError) throw new Error(resetError.message);
      setNotice("Se reinició el veto; vuelve a empezar el Jugador Azul.");
      await load();
    } catch (resetError) {
      setError(`No se pudo reiniciar el veto: ${messageOf(resetError)}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <SiteShell>
      <main className="mx-auto max-w-7xl px-5 py-10 sm:px-8">
        <p className="text-xs uppercase tracking-[0.3em] text-[#b69a61]">Juega con otra persona</p>
        <h1 className="mt-3 font-serif text-4xl text-[#f0dfb8]">Partida compartida</h1>
        <p className="mt-3 max-w-3xl text-[#aaa18e]">Crea una partida y comparte el código de invitación, o únete a la partida de tu rival.</p>
        {(error || configurationError) && <p role="alert" className="mt-6 border border-red-400/40 bg-red-950/30 px-4 py-3 text-red-200">{error || configurationError}</p>}
        {notice && <p role="status" className="mt-6 border border-green-500/30 bg-green-950/20 px-4 py-3 text-green-200">{notice}</p>}
        {loading ? <p className="mt-8 text-[#aaa18e]">Cargando partidas y listas...</p> : (
          <div className="mt-7 grid items-start gap-6 xl:grid-cols-[minmax(0,1.15fr)_minmax(340px,0.85fr)]">
            <div className="space-y-6">
              <section className="border border-[#a58b55]/25 bg-[#1a1915] p-5">
                <h2 className="font-serif text-2xl text-[#e5d4ad]">Partida y rival</h2>
                <div className="mt-4 grid gap-4 md:grid-cols-2">
                  <label className="text-sm text-[#c8bea9]">Mis partidas
                    <select value={selectedMatchId} onChange={(event) => setSelectedMatchId(event.target.value)} className={inputClass}>
                      <option value="">Selecciona una partida</option>
                      {matches.map((match) => <option key={match.id} value={match.id}>{phaseLabel(match.fase)} · {match.codigo_invitacion.slice(0, 8)}</option>)}
                    </select>
                  </label>
                  <div className="flex items-end">
                    <button type="button" disabled={busy} onClick={() => void createMatch()} className={buttonClass}>Crear partida</button>
                  </div>
                </div>
                <div className="mt-5 flex flex-wrap items-end gap-3 border-t border-[#a58b55]/20 pt-5">
                  <label className="min-w-[220px] flex-1 text-sm text-[#c8bea9]">Código de invitación del rival
                    <input value={inviteCode} onChange={(event) => setInviteCode(event.target.value.toUpperCase())} className={inputClass} autoComplete="off" />
                  </label>
                  <button type="button" disabled={busy || !inviteCode.trim()} onClick={() => void joinMatch()} className={buttonClass}>Unirse</button>
                </div>
                {selectedMatch && <div className="mt-5 border-t border-[#a58b55]/20 pt-4 text-sm text-[#c8bea9]">
                  <p>Estado: <strong className="text-[#e2c47e]">{phaseLabel(selectedMatch.fase)}</strong></p>
                  <p className="mt-1">Código para invitar al rival: <strong className="select-all font-mono text-[#e2c47e]">{selectedMatch.codigo_invitacion}</strong></p>
                </div>}
              </section>

              {selectedMatch && <section className="border border-[#a58b55]/25 bg-[#1a1915] p-5">
                <h2 className="font-serif text-2xl text-[#e5d4ad]">Tu lista</h2>
                <label className="mt-4 block text-sm text-[#c8bea9]">Lista guardada
                  <select value={myParticipation?.lista_id ?? ""} disabled={busy || selectedMatch.fase !== "preparacion"} onChange={(event) => void chooseList(event.target.value)} className={inputClass}>
                    <option value="">Selecciona una lista guardada</option>
                    {ownArmyChoices.map((army) => <option key={army.id} value={army.id}>{army.label}</option>)}
                  </select>
                </label>
                {!lists.length && <p className="mt-3 text-sm text-[#aaa18e]">Aún no tienes listas guardadas. <Link href="/listas" className="text-[#d5b875] underline">Crea una lista</Link> y vuelve aquí.</p>}
                {myList && <p className="mt-3 text-sm text-[#c8bea9]">Puntos snapshot: <strong className="text-[#e2c47e]">{myParticipation?.puntos_snapshot ?? 0}</strong></p>}
                {selectedMatch.fase === "preparacion" && <button type="button" disabled={busy || !canStart} onClick={() => void startMatch()} className={`${buttonClass} mt-5 bg-[#c5a96b] font-semibold text-[#11110f]`}>
                  Empezar
                </button>}
                {!canStart && selectedMatch.fase === "preparacion" && <p className="mt-3 text-xs text-[#817967]">Ambos jugadores deben unirse y elegir una lista para empezar.</p>}
              </section>}

              {selectedMatch && (selectedMatch.fase === "mazo_batalla" || selectedMatch.fase === "en_curso") && <section className="border border-[#a58b55]/25 bg-[#1a1915] p-5">
                <h2 className="font-serif text-2xl text-[#e5d4ad]">Mazo de batalla</h2>
                <p className="mt-2 text-sm text-[#aaa18e]">Jugador Azul se asigna a quien tenga menos puntos, aporta el mazo y empieza vetando. En empate, el azar define al Jugador Azul. Cada jugador tiene dos oportunidades de veto o de pasar.</p>
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  {playersBySide.map((player) => {
                    const isFocused = focusedSeat === player.seat;
                    const isContributor = Boolean(player.playerId && player.playerId === deckContributorId);
                    const isCurrentTurn = Boolean(player.playerId && player.playerId === currentTurnPlayerId);
                    const isLocalPlayer = Boolean(player.playerId && player.playerId === userId);
                    return <button
                      key={player.seat}
                      type="button"
                      aria-pressed={isFocused}
                      onClick={() => setFocusedSeat(player.seat)}
                      className={`border p-4 text-left transition ${isFocused
                        ? player.seat === 1 ? "border-blue-300/70 bg-blue-950/25" : "border-red-300/70 bg-red-950/20"
                        : "border-[#a58b55]/25 bg-[#11110f] hover:border-[#d5b875]/60"}`}
                    >
                      <span className={`block text-xs uppercase tracking-[0.18em] ${player.seat === 1 ? "text-blue-200" : "text-red-200"}`}>{player.label}</span>
                      <span className="mt-1 block font-serif text-lg text-[#e5d4ad]">{isLocalPlayer ? "Tú" : player.playerId ? "Rival" : "Esperando jugador"}</span>
                      <span className="mt-1 block text-sm text-[#c8bea9]">{player.points === null ? "Puntos sin definir" : `${player.points} pt`}</span>
                      <span className="mt-3 flex flex-wrap gap-2">
                        {isContributor && <span className="border border-[#d5b875]/40 bg-[#29261f] px-2 py-1 text-[10px] uppercase tracking-wide text-[#e2c47e]">{pointsAreTied ? "Azul · aporta por desempate" : "Menos puntos · aporta"}</span>}
                        {isCurrentTurn && selectedMatch.fase === "mazo_batalla" && <span className="border border-green-400/40 bg-green-950/30 px-2 py-1 text-[10px] uppercase tracking-wide text-green-200">Turno actual · ronda {turnRound}</span>}
                      </span>
                    </button>;
                  })}
                </div>
                {pointsAreTied
                  ? <p className="mt-3 border border-[#a58b55]/25 bg-[#11110f] px-3 py-2 text-xs text-[#d5b875]">
                    Empate a {bluePoints} pt. {deckContributorId ? "El desempate aleatorio asignó el mazo y el primer veto al Jugador Azul." : "El desempate se resolverá al iniciar la partida."}
                  </p>
                  : lowerPointsPlayerId && <p className="mt-3 text-xs text-[#aaa18e]">{lowerPointsPlayerId === bluePlayerId ? "Jugador Azul" : "Jugador Rojo"} tiene menos puntos y aporta el mazo.</p>}
                <p className="mt-2 text-xs text-[#817967]">Lado enfocado: Jugador {focusedSeat === 1 ? "Azul" : "Rojo"}. La selección visual no altera el turno de la partida.</p>
                {battleState.origen_seleccion_mazo && <p className="mt-2 text-xs text-[#d5b875]">Origen de las cartas activas: {battleState.origen_seleccion_mazo === "azar" ? "sorteo al azar" : "veto manual"}.</p>}
                {battleState.relleno_catalogo === true && <p className="mt-2 border border-amber-500/25 bg-amber-950/15 px-3 py-2 text-xs text-amber-100">La lista no completaba todas las filas; se añadieron cartas compatibles del catálogo cuando había disponibilidad, sin duplicarlas.</p>}
                {shortBattleRows.length > 0 && <p className="mt-2 text-xs text-amber-200">El catálogo no ofrece cuatro cartas en: {shortBattleRows.join(", ")}. Se usarán las disponibles; las filas vacías se indican en el tablero.</p>}
                {selectedMatch.fase === "mazo_batalla" && <div className="mt-4 flex flex-wrap gap-3">
                  <button type="button" disabled={busy} onClick={() => void sortearBattleDeck()} className={buttonClass}>Sortear al azar (3 cartas)</button>
                  {hasRandomDeckSelection && <button type="button" disabled={busy} onClick={() => void confirmRandomBattleDeck()} className={`${buttonClass} border-green-400/40 text-green-200`}>Empezar partida</button>}
                </div>}
                {hasRandomDeckSelection && <div className="mt-4"><ActiveBattleCardsPanel cards={finalCards} source="azar" /></div>}
                <BattleDeckBoard
                  cards={battleDeckCards}
                  availableCards={battleRow}
                  vetoedCards={vetoedCards}
                  finalCards={finalCards.length ? finalCards : battleRow}
                  showFinal={selectedMatch.fase === "en_curso"}
                  canVeto={isMyTurn && selectedMatch.fase === "mazo_batalla" && !hasRandomDeckSelection}
                  busy={busy}
                  bluePlayerId={bluePlayerId}
                  redPlayerId={redPlayerId}
                  onVeto={(cardId) => void takeTurnAction("vetar", cardId)}
                />
                {selectedMatch.fase === "mazo_batalla" && <>
                  {!hasRandomDeckSelection && isMyTurn && <p className="mt-3 text-sm text-[#e2c47e]">Tu turno · Ronda {turnRound}</p>}
                  {!hasRandomDeckSelection && !isMyTurn && isRecord(currentTurn) && <p className="mt-3 text-sm text-[#aaa18e]">Esperando al rival · Ronda {turnRound}</p>}
                  {!hasRandomDeckSelection && isMyTurn && <div className="mt-4 flex flex-wrap gap-3">
                    <button type="button" disabled={busy} onClick={() => void takeTurnAction("pasar")} className={buttonClass}>Pasar</button>
                  </div>}
                  {!hasRandomDeckSelection && <p className="mt-4 text-xs text-[#817967]">Turnos completados: {currentTurnIndex} / {turns.length || 4}</p>}
                </>}
                <button type="button" disabled={busy} onClick={() => {
                  if (window.confirm("¿Reiniciar el veto y devolver todas las cartas a sus filas?")) void resetBattleVeto();
                }} className={`${buttonClass} mt-5 border-red-400/35 text-red-200 hover:border-red-300`}>Reiniciar veto</button>
              </section>}
            </div>

            <aside className={`border border-[#a58b55]/35 bg-[#1a1915] p-5 ${selectedMatch?.fase === "en_curso" ? "xl:col-span-2" : "xl:sticky xl:top-5"}`}>
              {selectedMatch?.fase === "en_curso" ? <>
                <ActiveBattleCardsPanel cards={finalCards.length ? finalCards : battleRow} source={battleState.origen_seleccion_mazo === "azar" ? "azar" : "veto"} />
                <div className="mt-5">
                  <MatchArmyBoard
                    turn={turnNumber}
                    blue={{
                      label: "Jugador Azul",
                      playerId: bluePlayerId,
                      armyName: blueIsLocal ? myList?.nombre ?? "Tu lista" : opponent?.lista?.nombre ?? "Esperando lista",
                      points: bluePoints,
                      units: blueUnits,
                      isLocalPlayer: blueIsLocal,
                      activatedIndices: blueActivatedIndices,
                      commands: blueIsLocal ? ownCommandDeck : [],
                      selectedCommand: blueCommand,
                      usedCommandIds: usedCommandIdsFor(bluePlayerId),
                    }}
                    red={{
                      label: "Jugador Rojo",
                      playerId: redPlayerId,
                      armyName: redIsLocal ? myList?.nombre ?? "Tu lista" : opponent?.lista?.nombre ?? "Esperando lista",
                      points: redPoints,
                      units: redUnits,
                      isLocalPlayer: redIsLocal,
                      activatedIndices: redActivatedIndices,
                      commands: redIsLocal ? ownCommandDeck : [],
                      selectedCommand: redCommand,
                      usedCommandIds: usedCommandIdsFor(redPlayerId),
                    }}
                    cardsById={cardsById}
                    busy={busy}
                    canAdvance={canAdvanceTurn}
                    advanceReason={advanceTurnReason}
                    onToggleUnit={(index) => void updateActiveTurn("alternar_activacion", index)}
                    onChooseCommand={(cardId) => void updateActiveTurn("elegir_mando", null, cardId)}
                    onAdvanceTurn={() => void updateActiveTurn("siguiente_turno")}
                    onResetCommands={() => {
                      if (window.confirm("¿Reiniciar los mandos usados y las activaciones del turno actual para ambos jugadores?")) void resetUsedCommands();
                    }}
                  />
                </div>
              </> : <>
              <p className="text-xs uppercase tracking-[0.25em] text-[#b69a61]">Vista compartida</p>
              <h2 className="mt-2 font-serif text-2xl text-[#e5d4ad]">Lista del rival</h2>
              {!selectedMatch && <p className="mt-4 text-sm text-[#aaa18e]">Crea o selecciona una partida para ver la lista que comparta tu rival.</p>}
              {selectedMatch && !opponent && <p className="mt-4 text-sm text-[#aaa18e]">Esperando a que se una el rival con el código de invitación.</p>}
              {opponent && !opponent.lista && <p className="mt-4 text-sm text-[#aaa18e]">El rival se unió. Su lista aparecerá aquí cuando la seleccione.</p>}
              {opponent?.lista && <div className="mt-4 space-y-4">
                <div className="border-b border-[#a58b55]/20 pb-3 text-sm text-[#c8bea9]">
                  <p>Jugador {opponent.asiento}</p>
                  <h3 className="mt-1 font-serif text-xl text-[#e2c47e]">{opponent.lista.nombre}</h3>
                  <p className="mt-1">{opponent.lista.faccion} · {opponent.lista.modo} · {opponent.puntos_snapshot ?? 0} / {opponent.lista.limite_puntos} pt</p>
                </div>
                <ul className="space-y-3">
                  {opponent.lista.contenido.unidades.map((unit, index) => <li key={`${unit.carta_id}-${index}`} className="border border-[#a58b55]/20 bg-[#11110f] p-3">
                    <div className="flex items-baseline justify-between gap-3">
                      <h4 className="text-sm text-[#e5d4ad]">{unit.nombre}</h4>
                      <span className="whitespace-nowrap text-xs text-[#d5b875]">{unit.puntos + unit.mejoras.reduce((sum, upgrade) => sum + upgrade.puntos, 0)} pt</span>
                    </div>
                    <p className="mt-1 text-xs text-[#817967]">{unit.categoria}</p>
                    {unit.mejoras.length > 0 && <ul className="mt-2 space-y-1 border-t border-[#a58b55]/15 pt-2 text-xs text-[#aaa18e]">
                      {unit.mejoras.map((upgrade) => <li key={upgrade.carta_id}>↳ {upgrade.nombre} · {upgrade.tipo_mejora}</li>)}
                    </ul>}
                  </li>)}
                  {!opponent.lista.contenido.unidades.length && <li className="text-sm text-[#817967]">La lista no tiene unidades.</li>}
                </ul>
                <p className="border-t border-[#a58b55]/20 pt-3 text-xs text-[#817967]">La selección del mando del rival aparecerá en el panel de partida cuando lo elija.</p>
              </div>}
              </>}
            </aside>
          </div>
        )}
      </main>
    </SiteShell>
  );
}
