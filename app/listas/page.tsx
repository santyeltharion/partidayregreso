"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useState } from "react";
import { SiteShell } from "@/components/site-shell";
import {
  CATEGORY_LABELS,
  LIST_LIMITS,
  type ArmyEntry,
  type Card,
  type Category,
  type Army,
  type ListContent,
} from "@/lib/game-data";
import { getSupabaseClient } from "@/lib/supabase";

type Mode = "escaramuza" | "batalla";
type ArmyRow = { id: string; nombre: string; modo: string; faccion: string; limite_puntos: number; contenido: ListContent; created_at: string };
type CommandSlot = { carta_id: string; nombre: string; prioridad: 1 | 2 | 3 | 4 };
type LocalBackup = {
  name: string;
  mode: Mode;
  factionSlug: string;
  margin: number;
  units: ArmyEntry[];
  deck: CommandSlot[];
  notes: string;
  armyId: string | null;
};

const storageKey = "partida-y-regreso-lista-v1";
const deckPriorities = [1, 1, 2, 2, 3, 3, 4] as const;
const emptyDeck = (): CommandSlot[] => deckPriorities.map((prioridad) => ({ carta_id: "", nombre: "", prioridad }));
const defaultName = "Nueva lista";
const inputClass = "mt-2 w-full border border-[#a58b55]/40 bg-[#11110f] px-3 py-3 text-[#eee6d5] outline-none focus:border-[#d5b875]";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function armyIcon(army: Army | undefined) {
  if (!army) return null;
  return <Image src={army.icono_url || "/logo-partida-regreso.webp.png"} alt="" width={28} height={28} unoptimized className="h-7 w-7 rounded-full object-contain" />;
}

export default function ListsPage() {
  const [armies, setArmies] = useState<Army[]>([]);
  const [cards, setCards] = useState<Card[]>([]);
  const [savedLists, setSavedLists] = useState<ArmyRow[]>([]);
  const [name, setName] = useState(defaultName);
  const [mode, setMode] = useState<Mode>("escaramuza");
  const [factionSlug, setFactionSlug] = useState("");
  const [margin, setMargin] = useState(0);
  const [units, setUnits] = useState<ArmyEntry[]>([]);
  const [deck, setDeck] = useState<CommandSlot[]>(emptyDeck);
  const [notes, setNotes] = useState("");
  const [showAllFactions, setShowAllFactions] = useState(false);
  const [factionPickerOpen, setFactionPickerOpen] = useState(false);
  const [selectedCardId, setSelectedCardId] = useState("");
  const [selectedUpgradeIds, setSelectedUpgradeIds] = useState<Record<string, string>>({});
  const [armyId, setArmyId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const basePoints = mode === "escaramuza" ? 500 : 800;
  const allowedPoints = basePoints + margin;
  const mainArmy = armies.find((army) => army.slug === factionSlug);
  const alliedSlugs = mainArmy?.aliados ?? [];
  const allowedFactionSlugs = [factionSlug, ...alliedSlugs];

  const loadData = useCallback(async () => {
    try {
      const supabase = getSupabaseClient();
      const [armyResult, cardResult, listResult] = await Promise.all([
        supabase.from("facciones").select("id,nombre,slug,bando,icono_url,color_hex,descripcion,aliados").order("nombre"),
        supabase.from("cartas").select("id,nombre,es_unica,tipo_carta,faccion,puntos,imagen_url,reglas_texto,datos").order("nombre"),
        supabase.from("ejercitos").select("id,nombre,modo,faccion,limite_puntos,contenido,created_at").order("created_at", { ascending: false }),
      ]);
      if (armyResult.error) {
        const armyError = armyResult.error;
        const denied = armyError.code === "42501" ||
          /row.level security|permission denied|not allowed|policy/i.test(armyError.message);
        if (denied) {
          throw new Error(
            "Supabase denegó la lectura de los ejércitos por permisos o RLS. Añade una política SELECT para el rol anon (esta página es pública) o revisa los permisos de la tabla.",
          );
        }
        throw new Error(`No se pudieron cargar los ejércitos: ${armyError.message}`);
      }
      if (cardResult.error) throw new Error(`Cartas: ${cardResult.error.message}`);
      if (listResult.error) throw new Error(`Listas guardadas: ${listResult.error.message}`);
      setArmies((armyResult.data ?? []) as Army[]);
      setCards((cardResult.data ?? []) as Card[]);
      setSavedLists((listResult.data ?? []) as ArmyRow[]);
      setFactionSlug((previous) => previous || (armyResult.data?.[0]?.slug ?? ""));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "No se pudo cargar el creador de listas.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(async () => {
      if (!active) return;
      await loadData();
    });
    return () => { active = false; };
  }, [loadData]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      try {
        const rawBackup = window.localStorage.getItem(storageKey);
        if (rawBackup) {
          const backup: unknown = JSON.parse(rawBackup);
          if (isRecord(backup)) {
            if (typeof backup.name === "string") setName(backup.name);
            if (backup.mode === "escaramuza" || backup.mode === "batalla") setMode(backup.mode);
            if (typeof backup.factionSlug === "string") setFactionSlug(backup.factionSlug);
            if (typeof backup.margin === "number") setMargin(Math.floor(Math.max(0, backup.margin)));
            if (Array.isArray(backup.units)) setUnits(backup.units as ArmyEntry[]);
            if (Array.isArray(backup.deck)) setDeck(backup.deck as CommandSlot[]);
            if (typeof backup.notes === "string") setNotes(backup.notes);
            if (typeof backup.armyId === "string" || backup.armyId === null) setArmyId(backup.armyId);
          }
        }
      } catch {
        if (active) setError("No se pudo leer el respaldo local de la lista.");
      } finally {
        if (active) setHydrated(true);
      }
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    const backup: LocalBackup = { name, mode, factionSlug, margin, units, deck, notes, armyId };
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(backup));
    } catch {
      window.setTimeout(() => setError("No se pudo guardar el respaldo local. Comprueba el espacio disponible del navegador."), 0);
    }
  }, [armyId, deck, factionSlug, hydrated, margin, mode, name, notes, units]);

  const totalPoints = useMemo(() => units.reduce((total, unit) => total + unit.puntos + unit.mejoras.reduce((sum, upgrade) => sum + upgrade.puntos, 0), 0), [units]);
  const categoryCounts = useMemo(() => units.reduce<Record<Category, number>>((counts, unit) => {
    counts[unit.categoria] += 1;
    return counts;
  }, { comandante: 0, basica: 0, especial: 0, apoyo: 0, pesada: 0 }), [units]);
  const duplicateUnique = useMemo(() => {
    const countById = new Map<string, number>();
    for (const unit of units) countById.set(unit.carta_id, (countById.get(unit.carta_id) ?? 0) + 1);
    return units.some((unit) => {
      const card = cards.find((item) => item.id === unit.carta_id);
      return card && (card.es_unica || card.nombre.includes("*")) && (countById.get(card.id) ?? 0) > 1;
    });
  }, [cards, units]);

  const unitChoices = cards.filter((card) => {
    if (card.tipo_carta !== "unidad") return false;
    if (typeof card.datos.categoria !== "string") return false;
    const declaredAllies = card.datos.aliados_de;
    const factionAllowed = !card.faccion || card.faccion === factionSlug || (
      alliedSlugs.includes(card.faccion) &&
      (!Array.isArray(declaredAllies) || declaredAllies.length === 0 || declaredAllies.includes(factionSlug))
    );
    return showAllFactions || factionAllowed;
  });
  const upgradeChoices = cards.filter((card) => card.tipo_carta === "mejora");
  const commandChoices = cards.filter((card) => card.tipo_carta === "mando" && (!card.faccion || allowedFactionSlugs.includes(card.faccion)));
  const selectedCard = cards.find((card) => card.id === selectedCardId);
  const selectedCardFaction = armies.find((army) => army.slug === selectedCard?.faccion);

  function addUnit() {
    const card = cards.find((item) => item.id === selectedCardId);
    if (!card || card.tipo_carta !== "unidad") return;
    if ((card.es_unica || card.nombre.includes("*")) && units.some((unit) => unit.carta_id === card.id)) {
      setNotice("Las cartas únicas (*) solo pueden incluirse una vez.");
      return;
    }
    const category = card.datos.categoria;
    if (typeof category !== "string" || !Object.hasOwn(CATEGORY_LABELS, category)) {
      setError(`La carta «${card.nombre}» no tiene una categoría válida en datos.categoria.`);
      return;
    }
    setUnits((current) => [...current, { carta_id: card.id, nombre: card.nombre, categoria: category as Category, puntos: card.puntos, mejoras: [] }]);
    setNotice("");
  }

  function addUpgrade(unitIndex: number) {
    const unit = units[unitIndex];
    const unitCard = cards.find((card) => card.id === unit.carta_id);
    const upgrade = cards.find((card) => card.id === selectedUpgradeIds[unit.carta_id] && card.tipo_carta === "mejora");
    if (!unit || !unitCard || !upgrade) return;
    const slots = Array.isArray(unitCard.datos.ranuras_mejora) ? unitCard.datos.ranuras_mejora : [];
    const upgradeType = upgrade.datos.tipo_mejora;
    if (typeof upgradeType !== "string" || !slots.includes(upgradeType)) {
      setNotice("La mejora no coincide con ninguna ranura compatible.");
      return;
    }
    if (unit.mejoras.length >= slots.length) {
      setNotice(`Esta unidad solo tiene ${slots.length} ranuras de mejora.`);
      return;
    }
    if (unit.mejoras.some((item) => item.carta_id === upgrade.id)) {
      setNotice("No puedes repetir la misma mejora en una unidad.");
      return;
    }
    setUnits((current) => current.map((item, index) => index === unitIndex ? {
      ...item,
      mejoras: [...item.mejoras, { carta_id: upgrade.id, nombre: upgrade.nombre, tipo_mejora: upgradeType, puntos: upgrade.puntos }],
    } : item));
    setNotice("");
  }

  function removeUnit(index: number) {
    setUnits((current) => current.filter((_, unitIndex) => unitIndex !== index));
  }

  function removeUpgrade(unitIndex: number, upgradeId: string) {
    setUnits((current) => current.map((unit, index) => index === unitIndex ? { ...unit, mejoras: unit.mejoras.filter((upgrade) => upgrade.carta_id !== upgradeId) } : unit));
  }

  function updateDeck(slotIndex: number, cardId: string) {
    const card = cards.find((item) => item.id === cardId);
    setDeck((current) => current.map((slot, index) => index === slotIndex ? {
      ...slot,
      carta_id: card?.id ?? "",
      nombre: card?.nombre ?? "",
      prioridad: slot.prioridad,
    } : slot));
  }

  const priorityCounts = deck.reduce<Record<number, number>>((counts, slot) => {
    if (slot.carta_id) counts[slot.prioridad] += 1;
    return counts;
  }, { 1: 0, 2: 0, 3: 0, 4: 0 });

  function allianceWarnings() {
    const warnings: string[] = [];
    for (const unit of units) {
      const card = cards.find((item) => item.id === unit.carta_id);
      if (!card?.faccion || card.faccion === factionSlug) continue;
      const declaredAllies = card.datos.aliados_de;
      const factionIsAlly = alliedSlugs.includes(card.faccion);
      const cardAllowsAlly = !Array.isArray(declaredAllies) || declaredAllies.length === 0 || declaredAllies.includes(factionSlug);
      if (factionIsAlly && cardAllowsAlly) continue;
      const allyFaction = armies.find((item) => item.slug === card.faccion);
      warnings.push(`${unit.nombre} (${allyFaction?.nombre ?? card.faccion}) no tiene una alianza válida con ${mainArmy?.nombre ?? "este ejército"}.`);
    }
    return warnings;
  }

  const visibleAllianceWarnings = allianceWarnings();
  const totalDeckCards = deck.filter((slot) => slot.carta_id).length;

  function listText() {
    const lines = [
      `${name} — ${mainArmy?.nombre ?? "Ejército"} (${mode}, ${totalPoints}/${basePoints}+${margin} pt)`,
      "",
      "UNIDADES",
      ...units.map((unit) => `- ${unit.nombre} (${CATEGORY_LABELS[unit.categoria]}): ${unit.puntos + unit.mejoras.reduce((sum, upgrade) => sum + upgrade.puntos, 0)} pt${unit.mejoras.length ? `; mejoras: ${unit.mejoras.map((upgrade) => upgrade.nombre).join(", ")}` : ""}`),
      "",
      "MAZO DE MANDO",
      ...deck.filter((slot) => slot.carta_id).map((slot) => `- Prioridad ${slot.prioridad}: ${slot.nombre}`),
      notes ? `\nNotas: ${notes}` : "",
    ];
    return lines.join("\n");
  }

  async function copyList() {
    try {
      await navigator.clipboard.writeText(listText());
      setNotice("Lista copiada al portapapeles.");
    } catch (copyError) {
      setError(copyError instanceof Error ? `No se pudo copiar: ${copyError.message}` : "No se pudo copiar la lista.");
    }
  }

  function exportList() {
    const blob = new Blob([listText()], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${name.trim().replace(/[^a-zA-Z0-9-_]+/g, "-") || "lista"}.txt`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  function validateBeforeSave() {
    if (!name.trim()) return "Escribe un nombre para la lista.";
    if (!factionSlug) return "Selecciona un ejército principal.";
    if (duplicateUnique) return "La lista repite una carta única (*).";
    if (totalDeckCards !== 7 || [1, 2, 3, 4].some((priority) => priorityCounts[priority] !== (priority === 4 ? 1 : 2))) return "Completa el mazo con 2 cartas de prioridad 1, 2 de prioridad 2, 2 de prioridad 3 y 1 de prioridad 4.";
    return "";
  }

  async function saveList() {
    const validationError = validateBeforeSave();
    if (validationError) {
      setError(validationError);
      return;
    }
    setSaving(true);
    setError("");
    setNotice("");
    const currentContent = savedLists.find((list) => list.id === armyId)?.contenido;
    const contenido: ListContent = {
      unidades: units,
      mazo_mando: deck,
      notas: notes,
      es_oficial: currentContent?.es_oficial,
      es_destacada: currentContent?.es_destacada,
    };
    const payload = { nombre: name.trim(), modo: mode, faccion: factionSlug, limite_puntos: Math.floor(allowedPoints), contenido };
    try {
      const supabase = getSupabaseClient();
      const result = armyId
        ? await supabase.from("ejercitos").update(payload).eq("id", armyId).select("id").single()
        : await supabase.from("ejercitos").insert(payload).select("id").single();
      if (result.error) throw new Error(result.error.message);
      setArmyId(result.data.id);
      setNotice("Lista guardada en Supabase y respaldada en este navegador.");
      await loadData();
    } catch (saveError) {
      setError(`No se pudo guardar la lista en Supabase: ${saveError instanceof Error ? saveError.message : "error desconocido"}`);
    } finally {
      setSaving(false);
    }
  }

  function loadSavedList(row: ArmyRow) {
    if (!isRecord(row.contenido) || !Array.isArray(row.contenido.unidades) || !Array.isArray(row.contenido.mazo_mando)) {
      setError("El contenido guardado no coincide con el formato de lista esperado.");
      return;
    }
    setName(row.nombre);
    setMode(row.modo === "escaramuza" ? "escaramuza" : "batalla");
    setFactionSlug(row.faccion);
    setMargin(Math.floor(Math.max(0, row.limite_puntos - (row.modo === "escaramuza" ? 500 : 800))));
    setUnits(row.contenido.unidades);
    setDeck(row.contenido.mazo_mando);
    setNotes(row.contenido.notas ?? "");
    setArmyId(row.id);
    setError("");
    setNotice(`Se cargó «${row.nombre}».`);
  }

  async function deleteSavedList() {
    if (!armyId || !window.confirm("¿Borrar la lista guardada seleccionada?")) return;
    try {
      const { error: deleteError } = await getSupabaseClient().from("ejercitos").delete().eq("id", armyId);
      if (deleteError) setError(`No se pudo borrar: ${deleteError.message}`);
      else {
        setArmyId(null);
        setName(defaultName);
        setUnits([]);
        setDeck(emptyDeck());
        setNotes("");
        setNotice("Lista borrada de Supabase.");
        await loadData();
      }
    } catch (deleteError) {
      setError(deleteError instanceof Error ? `No se pudo borrar: ${deleteError.message}` : "No se pudo borrar la lista guardada.");
    }
  }

  function loadBackup() {
    try {
      const rawBackup = window.localStorage.getItem(storageKey);
      if (!rawBackup) {
        setNotice("No hay respaldo local todavía.");
        return;
      }
      const backup: unknown = JSON.parse(rawBackup);
      if (!isRecord(backup)) throw new Error("Formato de respaldo no válido.");
      if (typeof backup.name === "string") setName(backup.name);
      if (backup.mode === "escaramuza" || backup.mode === "batalla") setMode(backup.mode);
      if (typeof backup.factionSlug === "string") setFactionSlug(backup.factionSlug);
      if (typeof backup.margin === "number") setMargin(Math.max(0, backup.margin));
      if (Array.isArray(backup.units)) setUnits(backup.units as ArmyEntry[]);
      if (Array.isArray(backup.deck)) setDeck(backup.deck as CommandSlot[]);
      if (typeof backup.notes === "string") setNotes(backup.notes);
      if (typeof backup.armyId === "string" || backup.armyId === null) setArmyId(backup.armyId);
      setNotice("Se restauró el respaldo local.");
      setError("");
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "No se pudo cargar el respaldo local.");
    }
  }

  if (loading) return <SiteShell><main className="mx-auto max-w-7xl px-6 py-12 text-[#aaa18e]">Cargando ejércitos y cartas...</main></SiteShell>;

  return (
    <SiteShell>
      <main className="mx-auto max-w-7xl px-5 py-10 sm:px-8">
        <p className="text-xs uppercase tracking-[0.3em] text-[#b69a61]">Prepara tus fuerzas</p>
        <h1 className="mt-3 font-serif text-4xl text-[#f0dfb8]">Creador de listas</h1>
        <p className="mt-3 text-[#aaa18e]">Construye una fuerza, valida sus límites y guárdala para continuar más tarde.</p>

        {error && <p role="alert" className="mt-6 border border-red-400/40 bg-red-950/30 px-4 py-3 text-red-200">{error}</p>}
        {notice && <p role="status" className="mt-6 border border-[#a58b55]/35 bg-[#1a1915] px-4 py-3 text-[#e2c47e]">{notice}</p>}

        <section className="mt-7 grid gap-4 border border-[#a58b55]/25 bg-[#1a1915] p-5 md:grid-cols-2 xl:grid-cols-5">
          <label className="text-sm text-[#c8bea9] xl:col-span-2">Nombre de la lista<input value={name} onChange={(e) => setName(e.target.value)} className={inputClass} /></label>
          <div className="relative text-sm text-[#c8bea9]">
            <p id="army-picker-label">Ejército principal</p>
            <button type="button" aria-labelledby="army-picker-label" aria-expanded={factionPickerOpen} onClick={() => setFactionPickerOpen((open) => !open)} className={`${inputClass} flex items-center gap-3 text-left`}>
              {armyIcon(mainArmy)}
              <span className="min-w-0 flex-1 truncate">{mainArmy ? `${mainArmy.nombre} · ${mainArmy.bando}` : "Selecciona un ejército"}</span>
              <span aria-hidden>▾</span>
            </button>
            {factionPickerOpen && <ul className="absolute left-0 right-0 z-30 mt-1 max-h-64 overflow-auto border border-[#a58b55]/50 bg-[#11110f] shadow-xl">{armies.map((army) => <li key={army.id}><button type="button" aria-pressed={army.slug === factionSlug} onClick={() => { setFactionSlug(army.slug); setFactionPickerOpen(false); }} className={`flex w-full items-center gap-3 px-3 py-3 text-left hover:bg-[#29261f] ${army.slug === factionSlug ? "text-[#e2c47e]" : "text-[#c8bea9]"}`}>{armyIcon(army)}<span className="min-w-0 flex-1 truncate">{army.nombre}</span><span className="text-xs uppercase text-[#a58b55]">{army.bando}</span></button></li>)}</ul>}
          </div>
          <label className="text-sm text-[#c8bea9]">Modo<select value={mode} onChange={(e) => setMode(e.target.value as Mode)} className={inputClass}><option value="escaramuza">Escaramuza · 500 pt</option><option value="batalla">Batalla · 800 pt</option></select></label>
          <label className="text-sm text-[#c8bea9]">Margen de puntos<input type="number" min="0" step="1" value={margin} onChange={(e) => setMargin(Math.floor(Math.max(0, Number(e.target.value) || 0)))} className={inputClass} /></label>
          <div className="flex items-center gap-3 text-sm text-[#c8bea9] md:col-span-2 xl:col-span-5"><span>{mainArmy ? `Ejército elegido: ${mainArmy.nombre}` : "Selecciona un ejército para filtrar unidades"}</span><span className="ml-auto font-serif text-lg text-[#e2c47e]">{totalPoints} / {basePoints}{margin ? ` (+${margin})` : ""} pt</span></div>
        </section>

        <section className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1.15fr)_minmax(320px,0.85fr)]">
          <div className="space-y-6">
            <section className="border border-[#a58b55]/25 bg-[#1a1915] p-5">
              <h2 className="font-serif text-2xl text-[#e5d4ad]">Unidades</h2>
              <div className="mt-4 flex flex-wrap items-end gap-3">
                <label className="min-w-[220px] flex-1 text-sm text-[#c8bea9]">Añadir unidad<select value={selectedCardId} onChange={(e) => setSelectedCardId(e.target.value)} className={inputClass}><option value="">Selecciona una carta de unidad</option>{unitChoices.map((card) => <option key={card.id} value={card.id}>{card.nombre}{card.es_unica || card.nombre.includes("*") ? " *" : ""} · {CATEGORY_LABELS[card.datos.categoria as Category]} · {card.puntos} pt{card.faccion ? ` · ${armies.find((army) => army.slug === card.faccion)?.nombre ?? card.faccion}` : " · Común"}</option>)}</select></label>
                <button type="button" onClick={addUnit} disabled={!selectedCard} className="bg-[#c5a96b] px-5 py-3 text-sm font-semibold uppercase tracking-widest text-[#11110f] disabled:opacity-50">Añadir</button>
                {selectedCardFaction && <span className="flex items-center gap-2 text-sm text-[#aaa18e]">{armyIcon(selectedCardFaction)}{selectedCardFaction.nombre}</span>}
              </div>
              <label className="mt-4 flex items-center gap-2 text-xs text-[#aaa18e]"><input type="checkbox" checked={showAllFactions} onChange={(e) => setShowAllFactions(e.target.checked)} />Incluir cartas de ejércitos no aliados (se mostrarán avisos)</label>
              {units.length ? <ul className="mt-5 space-y-3">{units.map((unit, index) => {
                const card = cards.find((item) => item.id === unit.carta_id);
                const sourceFaction = armies.find((army) => army.slug === card?.faccion);
                const slots = Array.isArray(card?.datos.ranuras_mejora) ? card.datos.ranuras_mejora : [];
                const compatible = upgradeChoices.filter((upgrade) => typeof upgrade.datos.tipo_mejora === "string" && slots.includes(upgrade.datos.tipo_mejora) && !unit.mejoras.some((chosen) => chosen.carta_id === upgrade.id));
                const unitTotal = unit.puntos + unit.mejoras.reduce((sum, upgrade) => sum + upgrade.puntos, 0);
                return <li key={`${unit.carta_id}-${index}`} className="border border-[#a58b55]/20 bg-[#11110f] p-4">
                  <div className="flex flex-wrap items-center gap-3">{armyIcon(sourceFaction)}<div className="min-w-0 flex-1"><h3 className="text-[#e5d4ad]">{unit.nombre}{card?.es_unica || unit.nombre.includes("*") ? " *" : ""}</h3><p className="text-xs text-[#a58b55]">{CATEGORY_LABELS[unit.categoria]} · {unitTotal} pt · {unit.mejoras.length}/{slots.length} ranuras</p></div><button type="button" onClick={() => removeUnit(index)} className="text-sm text-red-300">Quitar</button></div>
                  {unit.mejoras.map((upgrade) => <div key={upgrade.carta_id} className="ml-10 mt-2 flex items-center gap-3 text-sm text-[#c8bea9]"><span className="flex-1">↳ {upgrade.nombre} ({upgrade.tipo_mejora}, {upgrade.puntos} pt)</span><button type="button" onClick={() => removeUpgrade(index, upgrade.carta_id)} className="text-red-300">Quitar</button></div>)}
                  {slots.length > unit.mejoras.length && <div className="ml-10 mt-3 flex flex-wrap gap-2"><select aria-label={`Mejora para ${unit.nombre}`} value={selectedUpgradeIds[unit.carta_id] ?? ""} onChange={(e) => setSelectedUpgradeIds({ ...selectedUpgradeIds, [unit.carta_id]: e.target.value })} className="min-w-[200px] flex-1 border border-[#a58b55]/30 bg-[#1a1915] px-3 py-2 text-sm"><option value="">Mejora compatible...</option>{compatible.map((upgrade) => <option key={upgrade.id} value={upgrade.id}>{upgrade.nombre} · {String(upgrade.datos.tipo_mejora)} · {upgrade.puntos} pt</option>)}</select><button type="button" onClick={() => addUpgrade(index)} className="border border-[#a58b55]/40 px-3 py-2 text-sm text-[#d5b875]">Equipar</button></div>}
                </li>;
              })}</ul> : <p className="mt-5 text-sm text-[#817967]">Añade unidades para ver sus categorías y mejoras.</p>}
            </section>

            <section className="border border-[#a58b55]/25 bg-[#1a1915] p-5">
              <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-serif text-2xl text-[#e5d4ad]">Mazo de mando</h2><span className={`text-sm ${totalDeckCards === 7 ? "text-green-300" : "text-[#d5b875]"}`}>{totalDeckCards} / 7 cartas</span></div>
              <div className="mt-4 grid gap-3 md:grid-cols-2">{deck.map((slot, index) => {
                const eligible = commandChoices.filter((card) => Number(card.datos.prioridad) === slot.prioridad && (!card.es_unica && !card.nombre.includes("*") || !deck.some((other, otherIndex) => otherIndex !== index && other.carta_id === card.id)));
                const selected = cards.find((card) => card.id === slot.carta_id);
                return <label key={index} className="text-sm text-[#c8bea9]">Prioridad {slot.prioridad} · ranura {deck.slice(0, index + 1).filter((item) => item.prioridad === slot.prioridad).length}
                  <span className="mt-1 flex items-center gap-2">{selected && armyIcon(armies.find((army) => army.slug === selected.faccion))}<select value={slot.carta_id} onChange={(e) => updateDeck(index, e.target.value)} className="min-w-0 flex-1 border border-[#a58b55]/40 bg-[#11110f] px-3 py-2"><option value="">Selecciona carta de mando</option>{eligible.map((card) => <option key={card.id} value={card.id}>{card.nombre} · {String(card.datos.ambito ?? "")}</option>)}</select></span>
                </label>;
              })}</div>
              <div className="mt-4 flex flex-wrap gap-3 text-xs">{[1, 2, 3, 4].map((priority) => <span key={priority} className={`border px-3 py-2 ${priorityCounts[priority] === (priority === 4 ? 1 : 2) ? "border-green-500/30 text-green-300" : "border-[#a58b55]/30 text-[#d5b875]"}`}>Prioridad {priority}: {priorityCounts[priority]}/{priority === 4 ? 1 : 2}</span>)}</div>
            </section>
          </div>

          <aside className="space-y-6">
            <section className="border border-[#a58b55]/25 bg-[#1a1915] p-5">
              <h2 className="font-serif text-2xl text-[#e5d4ad]">Validación</h2>
              <p className={`mt-4 text-lg ${totalPoints <= allowedPoints ? "text-green-300" : "text-red-300"}`}>Puntos: {totalPoints} / {allowedPoints}</p>
              {totalPoints > basePoints && totalPoints <= allowedPoints && <p className="mt-2 text-sm text-[#e2c47e]">La lista supera el límite base, pero cabe dentro del margen configurable.</p>}
              {totalPoints > allowedPoints && <p className="mt-2 text-sm text-red-300">La lista supera el tope de puntos y el margen elegido.</p>}
              {duplicateUnique && <p className="mt-3 text-sm text-red-300">Hay una carta única repetida; elimina las copias extra.</p>}
              <ul className="mt-5 space-y-2">{(Object.keys(CATEGORY_LABELS) as Category[]).map((category) => {
                const limit = LIST_LIMITS[mode][category];
                const count = categoryCounts[category];
                const valid = count >= limit.min && count <= limit.max;
                return <li key={category} className={`flex justify-between border px-3 py-2 text-sm ${valid ? "border-green-500/20 text-[#c8bea9]" : "border-[#d5b875]/40 text-[#e2c47e]"}`}><span>{CATEGORY_LABELS[category]}</span><span>{count} / {limit.min}-{limit.max} {valid ? "✓" : "!"}</span></li>;
              })}</ul>
              <h3 className="mt-5 text-sm font-semibold text-[#d5b875]">Alianzas</h3>
              <p className="mt-1 text-xs text-[#817967]">{mainArmy?.nombre ?? "Elige un ejército"} permite: {alliedSlugs.map((slug) => armies.find((army) => army.slug === slug)?.nombre ?? slug).join(", ") || "ningún aliado"}</p>
              {visibleAllianceWarnings.map((warning, index) => <p key={index} className="mt-2 border border-amber-500/20 bg-amber-950/20 px-3 py-2 text-xs text-amber-200">Aviso: {warning} La lista se puede editar, pero revisa la alianza.</p>)}
              {notice && <p className="mt-3 text-sm text-[#e2c47e]">{notice}</p>}
            </section>

            <section className="border border-[#a58b55]/25 bg-[#1a1915] p-5">
              <h2 className="font-serif text-xl text-[#e5d4ad]">Guardar y compartir</h2>
              <label className="mt-4 block text-sm text-[#c8bea9]">Notas<textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} className={inputClass} /></label>
              <div className="mt-4 flex flex-wrap gap-2"><button type="button" onClick={() => void copyList()} className="border border-[#a58b55]/40 px-3 py-2 text-sm text-[#d5b875]">Copiar texto</button><button type="button" onClick={exportList} className="border border-[#a58b55]/40 px-3 py-2 text-sm text-[#d5b875]">Exportar .txt</button><button type="button" onClick={() => void saveList()} disabled={saving} className="bg-[#c5a96b] px-4 py-2 text-sm font-semibold text-[#11110f] disabled:opacity-50">{saving ? "Guardando..." : armyId ? "Guardar cambios" : "Guardar en Supabase"}</button></div>
              {armyId && <button type="button" onClick={() => void deleteSavedList()} className="mt-3 text-sm text-red-300">Borrar esta lista guardada</button>}
              <div className="mt-5 border-t border-[#a58b55]/20 pt-4"><label className="block text-sm text-[#c8bea9]">Cargar lista guardada<select defaultValue="" onChange={(e) => { const selected = savedLists.find((item) => item.id === e.target.value); if (selected) loadSavedList(selected); }} className={inputClass}><option value="">Selecciona una lista</option>{savedLists.map((item) => <option key={item.id} value={item.id}>{item.nombre} · {item.faccion} · {item.modo}</option>)}</select></label><button type="button" onClick={loadBackup} className="mt-3 text-sm text-[#d5b875]">Restaurar respaldo de este navegador</button></div>
            </section>
          </aside>
        </section>
      </main>
    </SiteShell>
  );
}
