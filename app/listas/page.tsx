"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useState } from "react";
import { DieMarker } from "@/components/die-marker";
import { CardImageViewer } from "@/components/card-image-viewer";
import { CardDetailsDialog } from "@/components/card-details-dialog";
import { CardEscortList } from "@/components/card-escort-list";
import { AssociatedDefectChips } from "@/components/associated-defect-chips";
import { FullCardPickerPanel, type FullCardPickerEntry } from "@/components/full-card-picker-panel";
import { AttackReserveSummary } from "@/components/attack-reserve-summary";
import { FallbackIcon } from "@/components/fallback-icon";
import { KeywordChips } from "@/components/keyword-chips";
import { SiteShell } from "@/components/site-shell";
import { WeaponDiceSummary } from "@/components/weapon-dice-summary";
import {
  CATEGORY_LABELS,
  CATEGORY_ICON_SLUGS,
  getCardFactionSlugs,
  getAssociatedCommanderCard,
  getAssociatedCommanderLabel,
  getCardIconUrl,
  getAssociatedDefectCards,
  getEffectiveUpgradeSlotCounts,
  getUnitDependencyCard,
  getMandatoryEquipment,
  getUpgradeCategorySlug,
  getUpgradeSlotChanges,
  getDefenseDieColor,
  getUnitPortraitUrl,
  getUnitMaxCopies,
  isCommanderUnit,
  isCounterpartUnit,
  getWeaponRangeLabel,
  LIST_LIMITS,
  parseUnitWeapons,
  type ArmyEntry,
  type Card,
  type Category,
  type Army,
  type ListContent,
  slugify,
  UNIT_CATEGORIES,
  UPGRADE_CATEGORIES,
} from "@/lib/game-data";
import { getConvenienceAllyUnitNames, hasConvenienceAllies } from "@/lib/convenience-allies";
import { getCardsPermissionHint, getSupabaseClient } from "@/lib/supabase";
import { getEffectiveKeywords } from "@/lib/keywords";
import { UpgradeSlotSummary } from "@/components/upgrade-slot-summary";
import { UpgradeKeywordChanges } from "@/components/upgrade-keyword-changes";

type Mode = "escaramuza" | "batalla";
type ArmyRow = { id: string; user_id: string; nombre: string; modo: string; faccion: string; limite_puntos: number; contenido: ListContent; created_at: string };
type CommandSlot = { carta_id: string; nombre: string; prioridad: 1 | 2 | 3 | 4 };
type CardPickerState =
  | { mode: "upgrade"; unitIndex: number; upgradeType: string }
  | { mode: "command"; slotIndex: number }
  | { mode: "scenario"; subtype: "mision" | "despliegue" | "condicion" };
type LocalBackup = {
  name: string;
  mode: Mode;
  factionSlug: string;
  margin: number;
  units: ArmyEntry[];
  deck: CommandSlot[];
  objectiveCardId: string;
  deploymentCardId: string;
  objectiveCardIds?: string[];
  deploymentCardIds?: string[];
  conditionCardIds?: string[];
  notes: string;
  armyId: string | null;
};

const storageKey = "partida-y-regreso-lista-v1";
const deckPriorities = [1, 1, 2, 2, 3, 3, 4] as const;
const battleScenarioDeckLimit = 4;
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

function getUnitRuleMessages(card: Card, units: ArmyEntry[], deck: CommandSlot[], cards: Card[], currentUnitIndex?: number) {
  const messages: string[] = [];
  const otherUnits = currentUnitIndex === undefined ? units : units.filter((_, index) => index !== currentUnitIndex);
  const dependencyReference = card.datos.depende_de;
  const hasDependency = typeof dependencyReference === "string"
    ? Boolean(dependencyReference.trim())
    : Array.isArray(dependencyReference) || isRecord(dependencyReference);
  const dependency = getUnitDependencyCard(card, cards);
  if (hasDependency && !otherUnits.some((unit) =>
    unit.carta_id === dependency?.id || (typeof dependencyReference === "string" && unit.carta_id === dependencyReference.trim()),
  )) {
    messages.push(`Debe incluir «${dependency?.nombre ?? "la unidad requerida"}» antes de añadir esta unidad.`);
  }

  const forbiddenId = typeof card.datos.imposible_si === "string" ? card.datos.imposible_si : "";
  const forbiddenIsPresent = forbiddenId && (
    otherUnits.some((unit) => unit.carta_id === forbiddenId || unit.mejoras.some((upgrade) => upgrade.carta_id === forbiddenId)) ||
    deck.some((slot) => slot.carta_id === forbiddenId)
  );
  if (forbiddenIsPresent) {
    const forbiddenCard = cards.find((item) => item.id === forbiddenId);
    messages.push(`No puede estar en la lista junto con «${forbiddenCard?.nombre ?? "la carta incompatible"}».`);
  }
  const existingSolitary = otherUnits.find((unit) => cards.find((item) => item.id === unit.carta_id)?.datos.solitario === true);
  if (card.datos.solitario === true && otherUnits.length) {
    messages.push("Una unidad Solitaria no puede añadirse junto con otras unidades.");
  } else if (existingSolitary) {
    const solitaryCard = cards.find((item) => item.id === existingSolitary.carta_id);
    messages.push(`No se pueden añadir otras unidades junto con «${solitaryCard?.nombre ?? existingSolitary.nombre}», que es Solitaria.`);
  }
  return messages;
}

function getPermittedUpgradeIds(card: Card) {
  return Array.isArray(card.datos.mejoras_permitidas)
    ? card.datos.mejoras_permitidas.filter((value): value is string => typeof value === "string")
    : [];
}

function getMissingMandatoryEquipment(unitCard: Card, equippedUpgrades: Card[], cards: Card[]) {
  const requirements = [unitCard, ...equippedUpgrades]
    .map((card) => getMandatoryEquipment(card.datos))
    .filter((requirement): requirement is NonNullable<typeof requirement> => Boolean(requirement));
  const equippedIds = new Set(equippedUpgrades.map((upgrade) => upgrade.id));
  const equippedSlots = new Set(equippedUpgrades.map((upgrade) =>
    typeof upgrade.datos.tipo_mejora === "string" ? getUpgradeCategorySlug(upgrade.datos.tipo_mejora) : "",
  ));
  const missing = new Map<string, string>();

  for (const requirement of requirements) {
    for (const value of requirement.valores) {
      if (requirement.modo === "mejora_concreta" && !equippedIds.has(value)) {
        const requiredCard = cards.find((card) => card.id === value);
        missing.set(`${requirement.modo}:${value}`, `Mejora obligatoria: ${requiredCard?.nombre ?? value}`);
      }
      if (requirement.modo === "ranura" && !equippedSlots.has(value)) {
        const label = UPGRADE_CATEGORIES.find((slot) => slot.slug === value)?.label ?? value.replaceAll("-", " ");
        missing.set(`${requirement.modo}:${value}`, `Ranura obligatoria sin cubrir: ${label}`);
      }
    }
  }
  return [...missing.values()];
}

function getCardReferenceIds(value: unknown) {
  return (Array.isArray(value) ? value : typeof value === "string" ? [value] : [])
    .filter((item): item is string => typeof item === "string" && Boolean(item.trim()))
    .map((item) => item.trim());
}

function getUnitCopyLimitMessage(card: Card, units: ArmyEntry[]) {
  const limit = getUnitMaxCopies(card);
  if (limit === null) return "";
  const count = units.filter((unit) => unit.carta_id === card.id).length;
  return count >= limit ? `El máximo permitido para «${card.nombre}» es ${limit} copia(s).` : "";
}

type GroupedListUnit = { unit: ArmyEntry; index: number; parentIndex: number | null };

function getCounterpartParentIndex(unitIndex: number, units: ArmyEntry[], cards: Card[]) {
  const unit = units[unitIndex];
  const unitCard = cards.find((card) => card.id === unit?.carta_id);
  if (!unitCard || !isCounterpartUnit(unitCard)) return null;
  const parentCard = getUnitDependencyCard(unitCard, cards);
  if (!parentCard || parentCard.id === unitCard.id || isCounterpartUnit(parentCard)) return null;
  const parentIndex = units.findIndex((entry, index) => index !== unitIndex && entry.carta_id === parentCard.id);
  return parentIndex >= 0 ? parentIndex : null;
}

function getGroupedListUnits(units: ArmyEntry[], cards: Card[]): GroupedListUnit[] {
  const roots: GroupedListUnit[] = [];
  const childrenByParent = new Map<number, GroupedListUnit[]>();

  units.forEach((unit, index) => {
    const parentIndex = getCounterpartParentIndex(index, units, cards);
    if (parentIndex === null) {
      roots.push({ unit, index, parentIndex: null });
      return;
    }
    const children = childrenByParent.get(parentIndex) ?? [];
    children.push({ unit, index, parentIndex });
    childrenByParent.set(parentIndex, children);
  });

  return roots.flatMap((root) => [root, ...(childrenByParent.get(root.index) ?? [])]);
}

function getUnitEntryPoints(unit: ArmyEntry) {
  return unit.puntos + unit.mejoras.reduce((sum, upgrade) => sum + upgrade.puntos, 0);
}

function getEntourageExemptUnitIndexes(units: ArmyEntry[], cards: Card[]) {
  const exemptIndexes = new Set<number>();
  const exemptedCardIds = new Set<string>();

  for (const [ownerIndex, ownerUnit] of units.entries()) {
    const ownerCard = cards.find((card) => card.id === ownerUnit.carta_id && card.tipo_carta === "unidad");
    if (!ownerCard) continue;

    const references = getCardReferenceIds(ownerCard.datos.sequito)
      .flatMap((reference) => reference.split(/\r?\n/).map((value) => value.trim()).filter(Boolean));
    const keywords = Array.isArray(ownerCard.datos.palabras_clave)
      ? ownerCard.datos.palabras_clave
      : typeof ownerCard.datos.palabras_clave === "string" ? [ownerCard.datos.palabras_clave] : [];
    const specialRules = Array.isArray(ownerCard.datos.reglas_especiales)
      ? ownerCard.datos.reglas_especiales
      : typeof ownerCard.datos.reglas_especiales === "string" ? [ownerCard.datos.reglas_especiales] : [];
    const textSources = [
      ownerCard.reglas_texto,
      ...keywords,
      ...specialRules,
    ].filter((value): value is string => typeof value === "string");
    for (const text of textSources) {
      const regex = /(?:séquito|sequito)(?:\s*\([^)]*\))?\s*:\s*([^;\n.]+)/giu;
      for (const match of text.matchAll(regex)) {
        const target = match[1]?.trim();
        if (target) references.push(target);
      }
    }

    for (const reference of new Set(references)) {
      const normalizedReference = slugify(reference);
      const targetCards = cards.filter((card) =>
        card.tipo_carta === "unidad" &&
        (card.id === reference || slugify(card.nombre) === normalizedReference),
      );
      const targetCardIds = new Set(targetCards.map((card) => card.id));
      const targetIndex = units.findIndex((unit, index) => {
        if (index === ownerIndex || !targetCardIds.has(unit.carta_id) || exemptIndexes.has(index)) return false;
        const targetCard = cards.find((card) => card.id === unit.carta_id);
        return Boolean(targetCard && !isCounterpartUnit(targetCard));
      });
      if (targetIndex < 0) continue;
      const targetCardId = units[targetIndex].carta_id;
      if (exemptedCardIds.has(targetCardId)) continue;
      exemptIndexes.add(targetIndex);
      exemptedCardIds.add(targetCardId);
    }
  }

  return exemptIndexes;
}

function getUpgradeSlotCapacityIssues(unit: ArmyEntry, unitCard: Card, cards: Card[]) {
  const { slots, retainedSlots, usedByType } = getUpgradeSlotCapacityState(unitCard, unit.mejoras, cards);
  return [...usedByType].flatMap(([slug, used]) => {
    const available = slots[slug] ?? 0;
    const additionalOccupied = used - (retainedSlots.get(slug) ?? 0);
    if (additionalOccupied <= available) return [];
    const label = UPGRADE_CATEGORIES.find((item) => item.slug === slug)?.label ?? slug.replaceAll("-", " ");
    return [`${label}: ${additionalOccupied} mejora(s) ocupan ranuras adicionales, pero solo quedan ${available} ranura(s) efectiva(s).`];
  });
}

function getUpgradeSlotCapacityState(unitCard: Card, upgrades: ArmyEntry["mejoras"], cards: Card[]) {
  const equippedUpgradeCards = upgrades
    .map((equipped) => cards.find((item) => item.id === equipped.carta_id && item.tipo_carta === "mejora"))
    .filter((item): item is Card => Boolean(item));
  const slots = getEffectiveUpgradeSlotCounts(unitCard.datos, equippedUpgradeCards.map((item) => item.datos));
  const retainedSlots = getSelfRetainedUpgradeSlots(equippedUpgradeCards);
  const usedByType = new Map<string, number>();
  for (const equipped of upgrades) {
    const slug = getUpgradeCategorySlug(equipped.tipo_mejora);
    usedByType.set(slug, (usedByType.get(slug) ?? 0) + 1);
  }
  return { slots, retainedSlots, usedByType };
}

function getUpgradeSlotCleanupPlan(
  unitCard: Card,
  upgrades: ArmyEntry["mejoras"],
  upgrade: Card,
  cards: Card[],
) {
  const upgradeType = upgrade.datos.tipo_mejora;
  if (typeof upgradeType !== "string") return null;

  const addedUpgrade = {
    carta_id: upgrade.id,
    nombre: upgrade.nombre,
    tipo_mejora: upgradeType,
    puntos: upgrade.puntos,
  };
  const nextUpgrades = [...upgrades, addedUpgrade];
  const removedUpgrades: ArmyEntry["mejoras"] = [];

  while (true) {
    const { slots, retainedSlots, usedByType } = getUpgradeSlotCapacityState(unitCard, nextUpgrades, cards);
    const excessCategory = [...usedByType].find(([slug, used]) =>
      used - (retainedSlots.get(slug) ?? 0) > (slots[slug] ?? 0),
    );
    if (!excessCategory) return { upgrades: nextUpgrades, removed: removedUpgrades };

    let removableIndex = -1;
    for (let index = nextUpgrades.length - 1; index >= 0; index -= 1) {
      if (nextUpgrades[index] !== addedUpgrade &&
          getUpgradeCategorySlug(nextUpgrades[index].tipo_mejora) === excessCategory[0]) {
        removableIndex = index;
        break;
      }
    }
    if (removableIndex < 0) return null;
    removedUpgrades.push(nextUpgrades[removableIndex]);
    nextUpgrades.splice(removableIndex, 1);
  }
}

function getSelfRetainedUpgradeSlots(upgrades: Card[]) {
  const retained = new Map<string, number>();
  for (const upgrade of upgrades) {
    const category = typeof upgrade.datos.tipo_mejora === "string"
      ? getUpgradeCategorySlug(upgrade.datos.tipo_mejora)
      : "";
    if (category && (getUpgradeSlotChanges(upgrade.datos)[category] ?? 0) < 0) {
      retained.set(category, (retained.get(category) ?? 0) + 1);
    }
  }
  return retained;
}

function getSavedListErrorMessage(error: { code?: string; message: string }, action: string) {
  if (error.code === "PGRST116") {
    return `No se encontró la lista para ${action}; puede haber sido borrada o no pertenecer a tu usuario.`;
  }
  if (error.code === "42501" || /permission denied|row.level security|policy/i.test(error.message)) {
    return `Supabase denegó ${action} tus listas. Aplica la migración 20261225131000_isolate_saved_armies.sql, habilita Anonymous Sign-Ins en Supabase Auth y comprueba los grants y políticas RLS de public.ejercitos. Detalle: ${error.message}`;
  }
  if (error.code === "42703" && /user_id/i.test(error.message)) {
    return `Falta public.ejercitos.user_id. Aplica la migración 20261225131000_isolate_saved_armies.sql. Detalle: ${error.message}`;
  }
  return `No se pudo ${action} tus listas: ${error.message}`;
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
  const [objectiveCardIds, setObjectiveCardIds] = useState<string[]>([]);
  const [deploymentCardIds, setDeploymentCardIds] = useState<string[]>([]);
  const [conditionCardIds, setConditionCardIds] = useState<string[]>([]);
  const [notes, setNotes] = useState("");
  const [showAllFactions, setShowAllFactions] = useState(false);
  const [factionPickerOpen, setFactionPickerOpen] = useState(false);
  const [unitPickerCategory, setUnitPickerCategory] = useState<Category | null>(null);
  const [unitSearch, setUnitSearch] = useState("");
  const [upgradePickerTypes, setUpgradePickerTypes] = useState<Record<string, string>>({});
  const [cardPicker, setCardPicker] = useState<CardPickerState | null>(null);
  const closeCardPicker = useCallback(() => setCardPicker(null), []);
  const [detailCard, setDetailCard] = useState<Card | null>(null);
  const [detailEquippedUpgrades, setDetailEquippedUpgrades] = useState<Card[]>([]);
  const [armyId, setArmyId] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dataError, setDataError] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const basePoints = mode === "escaramuza" ? 500 : 800;
  const allowedPoints = basePoints + margin;
  const mainArmy = armies.find((army) => army.slug === factionSlug);
  const alliedSlugs = mainArmy?.aliados ?? [];
  const allowedFactionSlugs = [factionSlug, ...alliedSlugs];

  const loadData = useCallback(async () => {
    setDataError("");
    try {
      const supabase = getSupabaseClient();
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw new Error(`No se pudo comprobar la sesión de Supabase: ${sessionError.message}`);
      let ownerId = sessionData.session?.user.id;
      if (!ownerId) {
        const { data: anonymousData, error: anonymousError } = await supabase.auth.signInAnonymously();
        if (anonymousError) {
          throw new Error(`No se pudo iniciar una sesión aislada para tus listas: ${anonymousError.message}. Habilita Anonymous Sign-Ins en Supabase Auth → Sign In / Providers.`);
        }
        ownerId = anonymousData.user?.id;
      }
      if (!ownerId) throw new Error("Supabase no devolvió un usuario para guardar listas. Reintenta o revisa la configuración de Auth.");
      setUserId(ownerId);
      const [armyResult, cardResult, listResult] = await Promise.all([
        supabase.from("facciones").select("id,nombre,slug,bando,icono_url,color_hex,descripcion,aliados").order("nombre"),
        supabase.from("cartas").select("id,nombre,es_unica,tipo_carta,faccion,puntos,imagen_url,reglas_texto,datos").order("nombre"),
        supabase.from("ejercitos").select("id,user_id,nombre,modo,faccion,limite_puntos,contenido,created_at").eq("user_id", ownerId).order("created_at", { ascending: false }),
      ]);
      if (cardResult.error) {
        throw new Error(getCardsPermissionHint(cardResult.error) ?? `No se pudieron cargar las cartas: ${cardResult.error.message}`);
      }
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
      if (listResult.error) throw new Error(getSavedListErrorMessage(listResult.error, "leer"));
      setArmies((armyResult.data ?? []) as Army[]);
      setCards((cardResult.data ?? []) as Card[]);
      setSavedLists((listResult.data ?? []) as ArmyRow[]);
      setFactionSlug((previous) => previous || (armyResult.data?.[0]?.slug ?? ""));
      setError("");
    } catch (loadError) {
      setDataError(loadError instanceof Error ? loadError.message : "No se pudo cargar el creador de listas.");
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
    const hasDraft = Boolean(
      armyId ||
      name !== defaultName ||
      mode !== "escaramuza" ||
      margin > 0 ||
      units.length ||
      deck.some((slot) => slot.carta_id) ||
      objectiveCardIds.length ||
      deploymentCardIds.length ||
      conditionCardIds.length ||
      notes.trim(),
    );
    if (!hasDraft) return;

    const backup: LocalBackup = {
      name, mode, factionSlug, margin, units, deck,
      objectiveCardIds, deploymentCardIds, conditionCardIds,
      objectiveCardId: objectiveCardIds[0] ?? "",
      deploymentCardId: deploymentCardIds[0] ?? "",
      notes, armyId,
    };
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(backup));
    } catch {
      window.setTimeout(() => setError("No se pudo guardar el respaldo local. Comprueba el espacio disponible del navegador."), 0);
    }
  }, [armyId, conditionCardIds, deck, deploymentCardIds, factionSlug, margin, mode, name, notes, objectiveCardIds, units]);

  const totalPoints = useMemo(() => units.reduce((total, unit) => total + unit.puntos + unit.mejoras.reduce((sum, upgrade) => sum + upgrade.puntos, 0), 0), [units]);
  const groupedListUnits = useMemo(() => getGroupedListUnits(units, cards), [cards, units]);
  const counterpartUnitIndexes = useMemo(() => new Set(units.flatMap((unit, index) => {
    const card = cards.find((item) => item.id === unit.carta_id);
    return isCounterpartUnit(card) ? [index] : [];
  })), [cards, units]);
  const categoryCounts = useMemo(() => units.reduce<Record<Category, number>>((counts, unit, index) => {
    if (!counterpartUnitIndexes.has(index)) counts[unit.categoria] += 1;
    return counts;
  }, { comandante: 0, basica: 0, especial: 0, apoyo: 0, pesada: 0 }), [counterpartUnitIndexes, units]);
  const entourageExemptIndexes = useMemo(() => getEntourageExemptUnitIndexes(units, cards), [cards, units]);
  const entourageExemptCounts = useMemo(() => units.reduce<Record<Category, number>>((counts, unit, index) => {
    if (!counterpartUnitIndexes.has(index) && entourageExemptIndexes.has(index)) counts[unit.categoria] += 1;
    return counts;
  }, { comandante: 0, basica: 0, especial: 0, apoyo: 0, pesada: 0 }), [counterpartUnitIndexes, entourageExemptIndexes, units]);
  const unitCopyLimitWarnings = useMemo(() => {
    const countById = new Map<string, number>();
    for (const unit of units) countById.set(unit.carta_id, (countById.get(unit.carta_id) ?? 0) + 1);
    return [...countById.entries()].flatMap(([cardId, count]) => {
      const card = cards.find((item) => item.id === cardId && item.tipo_carta === "unidad");
      const limit = card ? getUnitMaxCopies(card) : null;
      return card && limit !== null && count > limit
        ? [`«${card.nombre}» está incluida ${count} veces; el máximo permitido es ${limit}.`]
        : [];
    });
  }, [cards, units]);

  const unitChoices = cards.filter((card) => {
    if (card.tipo_carta !== "unidad") return false;
    if (typeof card.datos.categoria !== "string") return false;
    const cardFactions = getCardFactionSlugs(card.faccion);
    const declaredAllies = card.datos.aliados_de;
    const factionAllowed = !cardFactions.length || cardFactions.includes(factionSlug) || (
      cardFactions.some((faction) => alliedSlugs.includes(faction)) &&
      (!Array.isArray(declaredAllies) || declaredAllies.length === 0 || declaredAllies.includes(factionSlug))
    );
    return showAllFactions || factionAllowed;
  });
  const categoryUnitChoices = unitPickerCategory
    ? unitChoices.filter((card) =>
      card.datos.categoria === unitPickerCategory &&
      card.nombre.toLocaleLowerCase().includes(unitSearch.trim().toLocaleLowerCase()),
    )
    : [];
  const upgradeChoices = cards.filter((card) => card.tipo_carta === "mejora");
  const commandCards = cards.filter((card) => card.tipo_carta === "mando");
  const commanderCards = cards.filter(isCommanderUnit);
  const listedCommanderIds = new Set(units.map((unit) => unit.carta_id).filter((cardId) => commanderCards.some((card) => card.id === cardId)));
  const hasAssociatedCommander = (commandCard: Card) => {
    const associatedCommander = getAssociatedCommanderCard(commandCard.datos, commanderCards, commandCard.faccion);
    if (associatedCommander) return listedCommanderIds.has(associatedCommander.id);
    const associatedName = getAssociatedCommanderLabel(commandCard.datos, commanderCards, commandCard.faccion);
    const savedCommanderId = typeof commandCard.datos.comandante_asociado_id === "string"
      ? commandCard.datos.comandante_asociado_id.trim()
      : "";
    return !associatedName && !savedCommanderId;
  };
  const selectedObjectives = objectiveCardIds.map((id) => cards.find((card) => card.id === id)).filter((card): card is Card => Boolean(card));
  const selectedDeployments = deploymentCardIds.map((id) => cards.find((card) => card.id === id)).filter((card): card is Card => Boolean(card));
  const selectedConditions = conditionCardIds.map((id) => cards.find((card) => card.id === id)).filter((card): card is Card => Boolean(card));
  const scenarioGroups: Array<{ title: string; cards: Card[]; ids: string[]; setIds: (ids: string[]) => void }> = [
    { title: "Objetivos y misiones", cards: selectedObjectives, ids: objectiveCardIds, setIds: setObjectiveCardIds },
    { title: "Despliegues", cards: selectedDeployments, ids: deploymentCardIds, setIds: setDeploymentCardIds },
    { title: "Condiciones", cards: selectedConditions, ids: conditionCardIds, setIds: setConditionCardIds },
  ];
  const scenarioDeckStatuses = [
    { subtype: "despliegue", label: "Despliegue", count: deploymentCardIds.length },
    { subtype: "mision", label: "Misión", count: objectiveCardIds.length },
    { subtype: "condicion", label: "Condición", count: conditionCardIds.length },
  ];
  const scenarioDecksValid = scenarioDeckStatuses.every(({ count }) => count === battleScenarioDeckLimit);
  const scenarioDecksOverLimit = scenarioDeckStatuses.some(({ count }) => count > battleScenarioDeckLimit);
  const scenarioDeckValidationLabel = scenarioDecksValid
    ? "Válidos"
    : scenarioDecksOverLimit ? "Superan el máximo" : "Incompletos";

  function openCardDetails(card: Card, equippedUpgradeIds: string[] = []) {
    setDetailCard(card);
    setDetailEquippedUpgrades(equippedUpgradeIds
      .map((id) => cards.find((item) => item.id === id && item.tipo_carta === "mejora"))
      .filter((item): item is Card => Boolean(item)));
  }

  function getUpgradeUnavailableReason(unitIndex: number, upgrade: Card) {
    const unit = units[unitIndex];
    if (!unit) return "No se encuentra la unidad.";
    if (unit.mejoras.some((equipped) => equipped.carta_id === upgrade.id)) return "Ya equipada";
    const upgradeFactions = getCardFactionSlugs(upgrade.faccion);
    if (!showAllFactions && upgradeFactions.length && !upgradeFactions.some((faction) => allowedFactionSlugs.includes(faction))) {
      return "No compatible con la facción";
    }

    const unitCard = cards.find((card) => card.id === unit.carta_id);
    if (!unitCard) return "No se encuentra la carta de unidad";
    if (getUpgradeSlotCapacityIssues(unit, unitCard, cards).length) {
      return "Las mejoras ya equipadas exceden las ranuras efectivas; quita una mejora antes de continuar.";
    }
    const permittedUpgradeIds = getPermittedUpgradeIds(unitCard);
    if (permittedUpgradeIds.length && !permittedUpgradeIds.includes(upgrade.id)) return "No permitida por las reglas de la unidad";

    const conflictingUnit = units.find((entry) => {
      const entryCard = cards.find((item) => item.id === entry.carta_id);
      return entryCard?.datos.imposible_si === upgrade.id;
    });
    if (conflictingUnit) return `Incompatible con ${conflictingUnit.nombre}`;

    const upgradeIncompatibilities = getCardReferenceIds(upgrade.datos.incompatible_con);
    if (upgradeIncompatibilities.includes(unitCard.id) || getCardReferenceIds(unitCard.datos.incompatible_con).includes(upgrade.id)) {
      return `Incompatible con ${unitCard.nombre}`;
    }
    const incompatibleUpgrade = unit.mejoras.find((equipped) => {
      const equippedCard = cards.find((item) => item.id === equipped.carta_id);
      return upgradeIncompatibilities.includes(equipped.carta_id) ||
        Boolean(equippedCard && getCardReferenceIds(equippedCard.datos.incompatible_con).includes(upgrade.id));
    });
    if (incompatibleUpgrade) return `Incompatible con ${incompatibleUpgrade.nombre}`;

    if (typeof upgrade.datos.tipo_mejora !== "string") return "La mejora no tiene una categoría válida";
    const upgradeSlug = getUpgradeCategorySlug(upgrade.datos.tipo_mejora);
    const { slots, retainedSlots, usedByType } = getUpgradeSlotCapacityState(unitCard, unit.mejoras, cards);
    const usedSlotsForType = usedByType.get(upgradeSlug) ?? 0;
    const availableSlotsForType = (slots[upgradeSlug] ?? 0) + (retainedSlots.get(upgradeSlug) ?? 0);
    if (!upgradeSlug || availableSlotsForType <= usedSlotsForType) return "No hay una ranura disponible de este tipo";
    if (!getUpgradeSlotCleanupPlan(unitCard, unit.mejoras, upgrade, cards)) {
      return "Esta mejora no puede añadirse sin dejar una ranura ocupada sin espacio.";
    }
    return "";
  }

  function getCommandUnavailableReason(commandCard: Card, slotIndex: number) {
    const slot = deck[slotIndex];
    if (!slot) return "No se encuentra la ranura del mazo.";
    const priority = Number(commandCard.datos.prioridad);
    if (priority !== slot.prioridad) return `Prioridad ${Number.isFinite(priority) ? priority : "no definida"}; esta ranura requiere prioridad ${slot.prioridad}.`;
    const commandFactions = getCardFactionSlugs(commandCard.faccion);
    if (commandFactions.length && !commandFactions.some((faction) => allowedFactionSlugs.includes(faction))) {
      return "No compatible con la facción de la lista.";
    }
    if (!hasAssociatedCommander(commandCard)) {
      const associatedCommander = getAssociatedCommanderLabel(commandCard.datos, commanderCards, commandCard.faccion);
      return associatedCommander
        ? `Requiere incluir al comandante «${associatedCommander}».`
        : "La asociación de comandante no coincide con una unidad disponible.";
    }
    const isUnique = commandCard.es_unica || commandCard.nombre.includes("*");
    if (isUnique && deck.some((other, otherIndex) => otherIndex !== slotIndex && other.carta_id === commandCard.id)) {
      return "Esta carta de mando única ya está seleccionada en otra ranura.";
    }
    return "";
  }

  function getScenarioUnavailableReason(card: Card) {
    const cardMode = typeof card.datos.modo === "string" ? slugify(card.datos.modo) : "";
    if (cardMode && cardMode !== "ambos" && cardMode !== mode) return `No disponible para el modo ${mode}.`;
    const cardFactions = getCardFactionSlugs(card.faccion);
    if (!showAllFactions && cardFactions.length && !cardFactions.some((faction) => allowedFactionSlugs.includes(faction))) {
      return "No compatible con el ejército ni sus aliados.";
    }
    return "";
  }

  function addUnit(card: Card) {
    if (card.tipo_carta !== "unidad") return;
    const ruleMessages = [...getUnitRuleMessages(card, units, deck, cards), getUnitCopyLimitMessage(card, units)].filter(Boolean);
    if (ruleMessages.length) {
      setNotice(ruleMessages.join(" "));
      return;
    }
    const category = card.datos.categoria;
    if (typeof category !== "string" || !Object.hasOwn(CATEGORY_LABELS, category)) {
      setError(`La carta «${card.nombre}» no tiene una categoría válida en datos.categoria.`);
      return;
    }
    setUnits((current) => [...current, { carta_id: card.id, nombre: card.nombre, categoria: category as Category, puntos: card.puntos, mejoras: [] }]);
    setNotice("");
    setUnitPickerCategory(null);
    setUnitSearch("");
  }

  function addUpgrade(unitIndex: number, upgradeId: string) {
    const unit = units[unitIndex];
    if (!unit) return;
    const unitCard = cards.find((card) => card.id === unit.carta_id);
    const upgrade = cards.find((card) => card.id === upgradeId && card.tipo_carta === "mejora");
    if (!unitCard || !upgrade) return;
    const unavailableReason = getUpgradeUnavailableReason(unitIndex, upgrade);
    if (unavailableReason) {
      setNotice(unavailableReason);
      return;
    }
    const upgradeType = upgrade.datos.tipo_mejora;
    if (typeof upgradeType !== "string") {
      setNotice("La mejora no tiene una categoría válida.");
      return;
    }
    const cleanupPlan = getUpgradeSlotCleanupPlan(unitCard, unit.mejoras, upgrade, cards);
    if (!cleanupPlan) {
      setNotice("Esta mejora no puede añadirse sin dejar una ranura ocupada sin espacio.");
      return;
    }
    setUnits((current) => current.map((item, index) => index === unitIndex ? {
      ...item,
      mejoras: cleanupPlan.upgrades,
    } : item));
    const equippedUpgradeCards = cleanupPlan.upgrades
      .map((equipped) => cards.find((item) => item.id === equipped.carta_id && item.tipo_carta === "mejora"))
      .filter((item): item is Card => Boolean(item));
    const nextSlots = getEffectiveUpgradeSlotCounts(unitCard.datos, equippedUpgradeCards.map((item) => item.datos));
    clearInactiveUpgradeSelection(unit.carta_id, nextSlots);
    const removedNames = cleanupPlan.removed.map((item) => `«${item.nombre}»`).join(", ");
    setNotice(cleanupPlan.removed.length
      ? `Se retir${cleanupPlan.removed.length === 1 ? "ó" : "aron"} ${removedNames} por falta de ranura disponible.`
      : "");
  }

  function removeUnit(index: number) {
    setUnits((current) => {
      const removedUnit = current[index];
      if (!removedUnit) return current;
      const removedCard = cards.find((card) => card.id === removedUnit.carta_id);
      const isLastParentCopy = !isCounterpartUnit(removedCard) &&
        !current.some((unit, unitIndex) => unitIndex !== index && unit.carta_id === removedUnit.carta_id);
      return current.filter((unit, unitIndex) => {
        if (unitIndex === index) return false;
        if (!isLastParentCopy) return true;
        const unitCard = cards.find((card) => card.id === unit.carta_id);
        if (!unitCard || !isCounterpartUnit(unitCard)) return true;
        return getUnitDependencyCard(unitCard, cards)?.id !== removedUnit.carta_id;
      });
    });
    setCardPicker(null);
  }

  function removeUpgrade(unitIndex: number, upgradeId: string) {
    const unit = units[unitIndex];
    const remaining = unit?.mejoras.filter((upgrade) => upgrade.carta_id !== upgradeId) ?? [];
    setUnits((current) => current.map((item, index) => index === unitIndex ? { ...item, mejoras: remaining } : item));
    const unitCard = unit ? cards.find((card) => card.id === unit.carta_id) : null;
    if (unit && unitCard) {
      const remainingUpgradeCards = remaining
        .map((equipped) => cards.find((item) => item.id === equipped.carta_id && item.tipo_carta === "mejora"))
        .filter((item): item is Card => Boolean(item));
      clearInactiveUpgradeSelection(
        unit.carta_id,
        getEffectiveUpgradeSlotCounts(unitCard.datos, remainingUpgradeCards.map((item) => item.datos)),
      );
    }
  }

  function clearInactiveUpgradeSelection(unitCardId: string, slots: Record<string, number>) {
    const selectedType = upgradePickerTypes[unitCardId];
    if (!selectedType || (slots[selectedType] ?? 0) > 0) return;
    setUpgradePickerTypes((current) => ({ ...current, [unitCardId]: "" }));
    setCardPicker((current) =>
      current?.mode === "upgrade" && units[current.unitIndex]?.carta_id === unitCardId
        ? null
        : current,
    );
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
      const cardFactions = getCardFactionSlugs(card?.faccion);
      if (!card || !cardFactions.length || cardFactions.includes(factionSlug)) continue;
      const declaredAllies = card.datos.aliados_de;
      const factionIsAlly = cardFactions.some((faction) => alliedSlugs.includes(faction));
      const cardAllowsAlly = !Array.isArray(declaredAllies) || declaredAllies.length === 0 || declaredAllies.includes(factionSlug);
      if (factionIsAlly && cardAllowsAlly) continue;
      const factionNames = cardFactions.map((slug) => armies.find((item) => item.slug === slug)?.nombre ?? slug);
      warnings.push(`${unit.nombre} (${factionNames.join(", ")}) no tiene una alianza válida con ${mainArmy?.nombre ?? "este ejército"}.`);
    }
    return warnings;
  }

  const visibleAllianceWarnings = allianceWarnings();
  const unitRuleWarnings = units.flatMap((unit, index) => {
    const card = cards.find((item) => item.id === unit.carta_id);
    return card ? getUnitRuleMessages(card, units, deck, cards, index).map((message) => `${unit.nombre}: ${message}`) : [];
  });
  const totalDeckCards = deck.filter((slot) => slot.carta_id).length;

  function getCounterpartGroupPoints(parentIndex: number) {
    return groupedListUnits
      .filter((entry) => entry.parentIndex === parentIndex)
      .reduce((total, entry) => total + getUnitEntryPoints(entry.unit), 0);
  }

  function listText() {
    const lines = [
      `${name} — ${mainArmy?.nombre ?? "Ejército"} (${mode}, ${totalPoints}/${basePoints}+${margin} pt)`,
      "",
      "UNIDADES",
      ...groupedListUnits.map(({ unit, index, parentIndex }) =>
        `${parentIndex === null ? "- " : "  ↳ "}${parentIndex === null ? "" : "Contrapartida: "}${unit.nombre} (${CATEGORY_LABELS[unit.categoria]}): ${getUnitEntryPoints(unit)} pt${parentIndex === null && getCounterpartGroupPoints(index) > 0 ? ` · Grupo: ${getUnitEntryPoints(unit) + getCounterpartGroupPoints(index)} pt` : ""}${unit.mejoras.length ? `; mejoras: ${unit.mejoras.map((upgrade) => upgrade.nombre).join(", ")}` : ""}`,
      ),
      "",
      "MAZO DE MANDO",
      ...deck.filter((slot) => slot.carta_id).map((slot) => `- Prioridad ${slot.prioridad}: ${slot.nombre}`),
      "",
      `OBJETIVOS: ${selectedObjectives.map((card) => card.nombre).join(", ") || "Sin seleccionar"}`,
      `DESPLIEGUES: ${selectedDeployments.map((card) => card.nombre).join(", ") || "Sin seleccionar"}`,
      `CONDICIONES: ${selectedConditions.map((card) => card.nombre).join(", ") || "Sin seleccionar"}`,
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

  function exportPdf() {
    const body = document.body;
    const cleanup = () => body.classList.remove("printing-list");
    body.classList.add("printing-list");
    window.addEventListener("afterprint", cleanup, { once: true });
    window.print();
  }

  function validateBeforeSave() {
    if (!name.trim()) return "Escribe un nombre para la lista.";
    if (!factionSlug) return "Selecciona un ejército principal.";
    if (unitCopyLimitWarnings.length) return "Una o más unidades superan su máximo de copias permitido.";
    if (unitRuleWarnings.length) return "Corrige las dependencias e incompatibilidades de las unidades antes de guardar.";
    if (totalDeckCards !== 7 || [1, 2, 3, 4].some((priority) => priorityCounts[priority] !== (priority === 4 ? 1 : 2))) return "Completa el mazo con 2 cartas de prioridad 1, 2 de prioridad 2, 2 de prioridad 3 y 1 de prioridad 4.";
    if (!scenarioDecksValid) return "Completa los mazos de batalla con 4 cartas de Despliegue, 4 de Misión y 4 de Condición.";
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
    if (!userId) {
      setError("No hay una sesión de Supabase para guardar esta lista. Recarga la página y comprueba la configuración de Auth.");
      setSaving(false);
      return;
    }
    const currentContent = savedLists.find((list) => list.id === armyId)?.contenido;
    const contenido: ListContent = {
      unidades: units,
      mazo_mando: deck,
      ...(objectiveCardIds.length ? { objetivos_ids: objectiveCardIds, objetivo_id: objectiveCardIds[0] } : {}),
      ...(deploymentCardIds.length ? { despliegues_ids: deploymentCardIds, despliegue_id: deploymentCardIds[0] } : {}),
      ...(conditionCardIds.length ? { condiciones_ids: conditionCardIds } : {}),
      notas: notes,
      es_oficial: currentContent?.es_oficial,
      es_destacada: currentContent?.es_destacada,
    };
    const payload = { nombre: name.trim(), modo: mode, faccion: factionSlug, limite_puntos: Math.floor(allowedPoints), contenido };
    try {
      const supabase = getSupabaseClient();
      const result = armyId
        ? await supabase.from("ejercitos").update(payload).eq("id", armyId).eq("user_id", userId).select("id").single()
        : await supabase.from("ejercitos").insert({ ...payload, user_id: userId }).select("id").single();
      if (result.error) throw new Error(getSavedListErrorMessage(result.error, "guardar"));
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
    setObjectiveCardIds(row.contenido.objetivos_ids ?? (row.contenido.objetivo_id ? [row.contenido.objetivo_id] : []));
    setDeploymentCardIds(row.contenido.despliegues_ids ?? (row.contenido.despliegue_id ? [row.contenido.despliegue_id] : []));
    setConditionCardIds(row.contenido.condiciones_ids ?? []);
    setNotes(row.contenido.notas ?? "");
    setArmyId(row.id);
    setError("");
    setNotice(`Se cargó «${row.nombre}».`);
  }

  async function deleteSavedList() {
    if (!armyId || !window.confirm("¿Borrar la lista guardada seleccionada?")) return;
    if (!userId) {
      setError("No hay una sesión de Supabase para borrar esta lista. Recarga la página y comprueba la configuración de Auth.");
      return;
    }
    try {
      const { data, error: deleteError } = await getSupabaseClient()
        .from("ejercitos")
        .delete()
        .eq("id", armyId)
        .eq("user_id", userId)
        .select("id")
        .maybeSingle();
      if (deleteError) setError(getSavedListErrorMessage(deleteError, "borrar"));
      else if (!data) setError("No se borró ninguna lista: puede haber sido eliminada o no pertenecer a tu usuario.");
      else {
        setArmyId(null);
        setName(defaultName);
        setUnits([]);
        setDeck(emptyDeck());
        setObjectiveCardIds([]);
        setDeploymentCardIds([]);
        setConditionCardIds([]);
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
      if (Array.isArray(backup.objectiveCardIds)) setObjectiveCardIds(backup.objectiveCardIds.filter((value): value is string => typeof value === "string"));
      else if (typeof backup.objectiveCardId === "string") setObjectiveCardIds(backup.objectiveCardId ? [backup.objectiveCardId] : []);
      if (Array.isArray(backup.deploymentCardIds)) setDeploymentCardIds(backup.deploymentCardIds.filter((value): value is string => typeof value === "string"));
      else if (typeof backup.deploymentCardId === "string") setDeploymentCardIds(backup.deploymentCardId ? [backup.deploymentCardId] : []);
      if (Array.isArray(backup.conditionCardIds)) setConditionCardIds(backup.conditionCardIds.filter((value): value is string => typeof value === "string"));
      if (typeof backup.notes === "string") setNotes(backup.notes);
      if (typeof backup.armyId === "string" || backup.armyId === null) setArmyId(backup.armyId);
      setNotice("Se restauró el respaldo local.");
      setError("");
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "No se pudo cargar el respaldo local.");
    }
  }

  function renderCardPicker() {
    if (!cardPicker) return null;

    if (cardPicker.mode === "upgrade") {
      const { unitIndex, upgradeType } = cardPicker;
      const unit = units[unitIndex];
      const upgradeTypeLabel = UPGRADE_CATEGORIES.find((item) => item.slug === upgradeType)?.label ?? upgradeType;
      const entries: FullCardPickerEntry[] = unit
        ? upgradeChoices
          .filter((upgrade) =>
            typeof upgrade.datos.tipo_mejora === "string" &&
            getUpgradeCategorySlug(upgrade.datos.tipo_mejora) === upgradeType,
          )
          .map((upgrade) => {
            const selected = unit.mejoras.some((equipped) => equipped.carta_id === upgrade.id);
            const reason = selected ? "" : getUpgradeUnavailableReason(unitIndex, upgrade);
            return { card: upgrade, selected, reason, disabled: Boolean(reason) };
          })
        : [];

      return <FullCardPickerPanel
        title={`Mejoras · ${upgradeTypeLabel}`}
        description={unit ? `Para ${unit.nombre}. Solo se muestran las mejoras permitidas; las ya asignadas permanecen visibles para poder quitarlas.` : "La unidad de esta ranura ya no está en la lista."}
        entries={entries}
        cards={cards}
        onSelect={(upgrade) => {
          if (!unit) return;
          if (unit.mejoras.some((equipped) => equipped.carta_id === upgrade.id)) {
            removeUpgrade(unitIndex, upgrade.id);
            return;
          }
          const reason = getUpgradeUnavailableReason(unitIndex, upgrade);
          if (reason) {
            setNotice(reason);
            return;
          }
          addUpgrade(unitIndex, upgrade.id);
        }}
        onClose={closeCardPicker}
      />;
    }

    if (cardPicker.mode === "scenario") {
      const { subtype } = cardPicker;
      const selectedIds = subtype === "mision" ? objectiveCardIds : subtype === "despliegue" ? deploymentCardIds : conditionCardIds;
      const matchingSubtypes = subtype === "mision" ? ["mision", "objetivo"] : [subtype];
      const entries: FullCardPickerEntry[] = cards
        .filter((card) =>
          card.tipo_carta === "batalla_escaramuza" &&
          matchingSubtypes.includes(slugify(String(card.datos.subtipo ?? ""))),
        )
        .map((card) => {
          const selected = selectedIds.includes(card.id);
          const reason = getScenarioUnavailableReason(card) ||
            (!selected && selectedIds.length >= battleScenarioDeckLimit
              ? `Máximo ${battleScenarioDeckLimit} cartas de este tipo.`
              : "");
          return { card, selected, reason, disabled: Boolean(reason) };
        });
      const title = subtype === "mision" ? "Objetivos y misiones" : subtype === "despliegue" ? "Despliegues" : "Condiciones";
      return <FullCardPickerPanel
        title={title}
        description="Elige una o varias cartas compatibles con el modo y el ejército de la lista."
        entries={entries}
        cards={cards}
        onSelect={(scenario) => {
          if (selectedIds.includes(scenario.id)) {
            const next = selectedIds.filter((id) => id !== scenario.id);
            if (subtype === "mision") setObjectiveCardIds(next);
            else if (subtype === "despliegue") setDeploymentCardIds(next);
            else setConditionCardIds(next);
            return;
          }
          if (selectedIds.length >= battleScenarioDeckLimit) {
            setNotice(`El mazo de ${subtype === "mision" ? "misiones" : subtype === "despliegue" ? "despliegue" : "condiciones"} admite como máximo ${battleScenarioDeckLimit} cartas.`);
            return;
          }
          const reason = getScenarioUnavailableReason(scenario);
          if (reason) {
            setNotice(reason);
            return;
          }
          const next = [...selectedIds, scenario.id];
          if (subtype === "mision") setObjectiveCardIds(next);
          else if (subtype === "despliegue") setDeploymentCardIds(next);
          else setConditionCardIds(next);
        }}
        onClose={closeCardPicker}
      />;
    }

    const { slotIndex } = cardPicker;
    const slot = deck[slotIndex];
    const entries: FullCardPickerEntry[] = slot
      ? commandCards.map((commandCard) => {
        const selected = slot.carta_id === commandCard.id;
        const reason = getCommandUnavailableReason(commandCard, slotIndex);
        return { card: commandCard, selected, reason, disabled: Boolean(reason) };
      })
      : [];

    return <FullCardPickerPanel
      title={`Cartas de mando · Prioridad ${slot?.prioridad ?? "—"}`}
      description="Solo se muestran cartas compatibles con la prioridad, facción y comandantes incluidos; las ya asignadas permanecen visibles para poder quitarlas."
      entries={entries}
      cards={cards}
      onSelect={(commandCard) => {
        if (!slot) return;
        if (slot.carta_id === commandCard.id) {
          updateDeck(slotIndex, "");
          setCardPicker(null);
          return;
        }
        const reason = getCommandUnavailableReason(commandCard, slotIndex);
        if (reason) return;
        updateDeck(slotIndex, commandCard.id);
        setCardPicker(null);
      }}
      onClose={closeCardPicker}
    />;
  }

  if (loading) return <SiteShell><main className="mx-auto max-w-7xl px-6 py-12 text-[#aaa18e]">Comprobando sesión, ejércitos y listas guardadas...</main></SiteShell>;
  if (dataError) return <SiteShell><main className="mx-auto max-w-3xl px-6 py-12">
    <h1 className="font-serif text-3xl text-[#f0dfb8]">No se pudo cargar el creador</h1>
    <p role="alert" className="mt-5 border border-red-400/40 bg-red-950/30 px-4 py-3 text-red-200">{dataError}</p>
    <button type="button" onClick={() => { setLoading(true); void loadData(); }} className="mt-5 bg-[#c5a96b] px-5 py-3 text-sm font-semibold uppercase tracking-widest text-[#11110f]">Reintentar</button>
  </main></SiteShell>;

  return (
    <SiteShell>
      <main className="mx-auto max-w-7xl px-5 py-10 sm:px-8">
        <p className="text-xs uppercase tracking-[0.3em] text-[#b69a61]">Prepara tus fuerzas</p>
        <h1 className="mt-3 font-serif text-4xl text-[#f0dfb8]">Creador de listas</h1>
        <p className="mt-3 text-[#aaa18e]">Construye una fuerza, valida sus límites y guárdala para continuar más tarde.</p>

        <section aria-label="Unidades por categoría" className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {UNIT_CATEGORIES.map((category) => {
            const count = categoryCounts[category.id];
            const exemptCount = entourageExemptCounts[category.id];
            const effectiveCount = count - exemptCount;
            return <button key={category.id} type="button" aria-expanded={unitPickerCategory === category.id} onClick={() => { setUnitPickerCategory((current) => current === category.id ? null : category.id); setUnitSearch(""); }} className={`flex items-center gap-3 border p-3 text-left transition ${unitPickerCategory === category.id ? "border-[#d5b875] bg-[#29261f]" : "border-[#a58b55]/25 bg-[#1a1915] hover:border-[#d5b875]"}`}>
              <FallbackIcon src={`/iconos/categorias/${CATEGORY_ICON_SLUGS[category.id]}.png`} fallback={category.label.slice(0, 1)} className="h-11 w-11" />
              <span className="min-w-0 flex-1">
                <span className="block text-sm text-[#c8bea9]">{category.label}</span>
                {exemptCount > 0 && <span className="mt-1 block text-[10px] text-[#d5b875]">{exemptCount} por Séquito</span>}
              </span>
              <span className="flex h-8 w-8 items-center justify-center rounded-full border border-[#c5a96b] bg-[#11110f] text-sm font-semibold text-[#e2c47e]" aria-label={`${category.label}: ${effectiveCount} computan de ${count}; ${exemptCount} exentas por Séquito`}>{effectiveCount}</span>
            </button>;
          })}
        </section>
        {unitPickerCategory && <section aria-label={`Unidades de categoría ${CATEGORY_LABELS[unitPickerCategory]}`} className="mt-4 border border-[#a58b55]/35 bg-[#1a1915] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-serif text-xl text-[#e5d4ad]">Unidades · {CATEGORY_LABELS[unitPickerCategory]}</h2>
            <button type="button" onClick={() => setUnitPickerCategory(null)} className="border border-[#a58b55]/40 px-3 py-2 text-sm text-[#d5b875]">Cerrar</button>
          </div>
          <label className="mt-3 block text-sm text-[#c8bea9]">Buscar unidad<input type="search" value={unitSearch} onChange={(event) => setUnitSearch(event.target.value)} placeholder="Nombre de la unidad..." className={inputClass} /></label>
          {categoryUnitChoices.length ? <ul className="mt-4 space-y-2">{categoryUnitChoices.map((card) => {
            const ruleMessages = [...getUnitRuleMessages(card, units, deck, cards), getUnitCopyLimitMessage(card, units)].filter(Boolean);
            const copyLimit = getUnitMaxCopies(card);
            const includedCopies = units.filter((unit) => unit.carta_id === card.id).length;
            return <li key={card.id} className="flex flex-wrap items-center gap-3 border border-[#a58b55]/20 bg-[#11110f] p-3">
              <button type="button" onClick={() => openCardDetails(card)} className="flex min-w-[220px] flex-1 items-center gap-3 text-left">
                <FallbackIcon src={getUnitPortraitUrl(card) ?? `/iconos/categorias/${CATEGORY_ICON_SLUGS[unitPickerCategory]}.png`} fallback={card.nombre.slice(0, 1)} className="h-11 w-11" />
                <span className="min-w-0"><span className="block text-[#e5d4ad]">{card.nombre}{card.es_unica || card.nombre.includes("*") ? " *" : ""}</span><span className="block text-xs text-[#a58b55]">{card.puntos} pt{getCardFactionSlugs(card.faccion).length ? ` · ${getCardFactionSlugs(card.faccion).map((slug) => armies.find((army) => army.slug === slug)?.nombre ?? slug).join(", ")}` : " · Común"}{copyLimit !== null ? ` · ${includedCopies}/${copyLimit} copias` : ""}</span>
                  {card.datos.solitario === true && <span className="mt-1 inline-block border border-[#a58b55]/35 px-2 py-0.5 text-[10px] uppercase text-[#e2c47e]">Solitario</span>}
                </span>
              </button>
              <button type="button" onClick={() => addUnit(card)} disabled={ruleMessages.length > 0} className="border border-[#a58b55]/40 px-3 py-2 text-sm text-[#d5b875] disabled:cursor-not-allowed disabled:opacity-40">Añadir unidad</button>
              {ruleMessages.length > 0 && <p className={`w-full text-xs ${getUnitCopyLimitMessage(card, units) ? "text-red-300" : "text-amber-200"}`}>{ruleMessages.join(" ")}</p>}
              <CardEscortList values={card.datos.sequito} cards={cards} className="w-full" />
            </li>;
          })}</ul> : <p className="mt-4 text-sm text-[#817967]">No hay unidades disponibles de esta categoría para el ejército y los filtros actuales.</p>}
        </section>}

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
              <label className="mt-4 flex items-center gap-2 text-xs text-[#aaa18e]"><input type="checkbox" checked={showAllFactions} onChange={(e) => setShowAllFactions(e.target.checked)} />Incluir cartas de ejércitos no aliados (se mostrarán avisos)</label>
              {units.length ? <ul className="mt-5 space-y-3">{groupedListUnits.map(({ unit, index, parentIndex }) => {
                const card = cards.find((item) => item.id === unit.carta_id);
                const associatedDefects = card ? getAssociatedDefectCards(card, cards) : [];
                const equippedUpgradeCards = unit.mejoras
                  .map((upgrade) => cards.find((item) => item.id === upgrade.carta_id && item.tipo_carta === "mejora"))
                  .filter((upgrade): upgrade is Card => Boolean(upgrade));
                const slots = card ? getEffectiveUpgradeSlotCounts(card.datos, equippedUpgradeCards.map((upgrade) => upgrade.datos)) : {};
                const retainedSlots = getSelfRetainedUpgradeSlots(equippedUpgradeCards);
                const totalSlots = Object.values(slots).reduce((sum, count) => sum + count, 0) +
                  [...retainedSlots.values()].reduce((sum, count) => sum + count, 0);
                const slotIcons = Object.entries(slots).flatMap(([slug, count]) => Array.from({ length: count }, () => slug));
                const upgradeSlotIssues = card ? getUpgradeSlotCapacityIssues(unit, card, cards) : [];
                const permittedIds = card ? getPermittedUpgradeIds(card) : [];
                const disallowedEquipped = permittedIds.length
                  ? unit.mejoras.filter((upgrade) => !permittedIds.includes(upgrade.carta_id))
                  : [];
                const activeUpgradeTypeCandidate = upgradePickerTypes[unit.carta_id] ?? "";
                const activeUpgradeType = (slots[activeUpgradeTypeCandidate] ?? 0) > 0 ? activeUpgradeTypeCandidate : "";
                const effectiveKeywords = card ? getEffectiveKeywords(card.datos.palabras_clave, equippedUpgradeCards.map((upgrade) => upgrade.datos)) : [];
                const convenienceAllyNames = card ? getConvenienceAllyUnitNames(card.datos, cards) : [];
                const missingMandatoryEquipment = card ? getMissingMandatoryEquipment(card, equippedUpgradeCards, cards) : [];
                const unitTotal = getUnitEntryPoints(unit);
                const counterpartGroupPoints = parentIndex === null ? getCounterpartGroupPoints(index) : 0;
                const portraitUrl = card ? getUnitPortraitUrl(card) : null;
                const weapons = card ? parseUnitWeapons(card.datos.armas) : [];
                const attackIncrement = typeof card?.datos.incrementos_ataque === "string" ? card.datos.incrementos_ataque : "";
                const defenseIncrement = typeof card?.datos.incrementos_defensa === "string" ? card.datos.incrementos_defensa : "";
                const defenseDie = getDefenseDieColor(card?.datos.tipo_dado_defensa);
                const unitMaxCopies = card ? getUnitMaxCopies(card) : null;
                const unitCopies = units.filter((entry) => entry.carta_id === unit.carta_id).length;
                const unitCopyLimitExceeded = unitMaxCopies !== null && unitCopies > unitMaxCopies;
                return <li key={`${unit.carta_id}-${index}`} className={`border p-4 ${parentIndex !== null ? "ml-8 border-l-2 border-l-[#d5b875]/50 pl-4" : ""} ${missingMandatoryEquipment.length || unitCopyLimitExceeded ? "border-red-500/70 bg-red-950/20" : "border-[#a58b55]/20 bg-[#11110f]"}`}>
                  <div><div className="flex flex-wrap items-center gap-3"><button type="button" disabled={!card} onClick={() => card && openCardDetails(card, unit.mejoras.map((upgrade) => upgrade.carta_id))} className="flex min-w-[220px] flex-1 items-center gap-3 text-left disabled:cursor-default">{portraitUrl ? <Image src={portraitUrl} alt={`Icono de ${unit.nombre}`} width={48} height={48} unoptimized className="h-12 w-12 rounded-full border border-[#a58b55]/50 object-cover" /> : <FallbackIcon src={`/iconos/categorias/${CATEGORY_ICON_SLUGS[unit.categoria]}.png`} fallback={CATEGORY_LABELS[unit.categoria].slice(0, 1)} className="h-12 w-12" />}<span className="min-w-0"><span className="block text-[#e5d4ad]">{parentIndex !== null ? "↳ Contrapartida · " : ""}{unit.nombre}{card?.es_unica || unit.nombre.includes("*") ? " *" : ""}</span><span className="block text-xs text-[#a58b55]">{CATEGORY_LABELS[unit.categoria]} · {unitTotal} pt · {unit.mejoras.length}/{totalSlots} ranuras{counterpartGroupPoints > 0 ? ` · Grupo ${unitTotal + counterpartGroupPoints} pt` : ""}</span>{card?.datos.solitario === true && <span className="mt-2 inline-flex border border-[#a58b55]/35 px-2 py-1 text-[10px] uppercase tracking-wide text-[#e2c47e]">Solitario</span>}</span></button><button type="button" onClick={() => removeUnit(index)} className="text-sm text-red-300">Quitar</button></div>{card && <KeywordChips values={effectiveKeywords} className="ml-15 mt-2" />}</div>
                  {card && <CardEscortList values={card.datos.sequito} cards={cards} className="ml-15 mt-3" />}
                  {card && hasConvenienceAllies(card.datos) && <p className="ml-15 mt-2 text-xs text-[#d5b875]">Aliados de conveniencia: {convenienceAllyNames.join(", ") || "configuración anterior sin unidades específicas"}</p>}
                  <div className="ml-15 mt-2 flex flex-wrap items-center gap-3 text-xs text-[#aaa18e]">
                    <span className="inline-flex items-center gap-2"><DieMarker color={defenseDie} shape="cuadrado" decorative />Defensa: {defenseDie === "rojo" ? "Rojo" : "Blanco"}</span>
                    {attackIncrement && <span>Ataque: {attackIncrement}</span>}
                    {defenseIncrement && <span>Incremento en defensa: {defenseIncrement}</span>}
                  </div>
                  {weapons.length > 0 && <details className="ml-15 mt-2 text-xs text-[#c8bea9]"><summary className="cursor-pointer text-[#d5b875]">Armas ({weapons.length})</summary><ul className="mt-2 space-y-2">{weapons.map((weapon, weaponIndex) => <li key={`${weapon.nombre}-${weaponIndex}`}><div className="flex flex-wrap items-center gap-2"><span className="text-[#e5d4ad]">{weapon.nombre || `Arma ${weaponIndex + 1}`}</span> · {weapon.tipo_ataque}{getWeaponRangeLabel(weapon) ? ` (${getWeaponRangeLabel(weapon)})` : ""}{weapon.gana_incremento_impacto && <span className="border border-[#a58b55]/30 px-2 py-0.5 text-[10px] uppercase tracking-wide text-[#d5b875]">Impacto +</span>}</div><div className="mt-1"><WeaponDiceSummary dice={weapon.dados} /></div>{weapon.reglas && <p className="mt-1 whitespace-pre-wrap text-[#aaa18e]">{weapon.reglas}</p>}</li>)}</ul></details>}
                  {missingMandatoryEquipment.length > 0 && <div role="alert" className="ml-15 mt-3 border border-red-500/50 bg-red-950/30 px-3 py-2 text-xs text-red-200">
                    <p className="font-semibold">Equipo obligatorio pendiente</p>
                    <ul className="mt-1 list-inside list-disc">{missingMandatoryEquipment.map((requirement) => <li key={requirement}>{requirement}</li>)}</ul>
                  </div>}
                  {upgradeSlotIssues.length > 0 && <div role="alert" className="ml-15 mt-3 border border-red-500/50 bg-red-950/30 px-3 py-2 text-xs text-red-200">
                    <p className="font-semibold">Ranuras de mejora insuficientes</p>
                    <ul className="mt-1 list-inside list-disc">{upgradeSlotIssues.map((issue) => <li key={issue}>{issue}</li>)}</ul>
                  </div>}
                  <div className="ml-15 mt-3 flex flex-wrap items-center gap-2" role="group" aria-label="Seleccionar ranura de mejora">
                    {slotIcons.length ? slotIcons.map((slug, slotIndex) => {
                      const category = UPGRADE_CATEGORIES.find((item) => item.slug === slug);
                      const selected = activeUpgradeType === slug;
                      const panelOpen = cardPicker?.mode === "upgrade" && cardPicker.unitIndex === index && cardPicker.upgradeType === slug;
                      return <button key={`${slug}-${slotIndex}`} type="button" aria-label={`Mostrar mejoras de ${category?.label ?? slug}`} aria-expanded={panelOpen} onClick={() => {
                        if (panelOpen) {
                          setCardPicker(null);
                          setUpgradePickerTypes((current) => ({ ...current, [unit.carta_id]: "" }));
                        } else {
                          setUpgradePickerTypes((current) => ({ ...current, [unit.carta_id]: slug }));
                          setCardPicker({ mode: "upgrade", unitIndex: index, upgradeType: slug });
                        }
                      }} className={`rounded-full border p-1 ${selected ? "border-[#d5b875] bg-[#29261f]" : "border-[#a58b55]/30 hover:border-[#d5b875]"}`}>
                        <FallbackIcon src={`/iconos/mejoras/${slug}.png`} fallback={(category?.label ?? slug).slice(0, 1)} className="h-8 w-8" />
                      </button>;
                    }) : <span className="text-xs text-[#817967]">Sin ranuras disponibles</span>}
                  </div>
                  <AssociatedDefectChips defects={associatedDefects} className="ml-15 mt-3" />
                  {unit.mejoras.map((upgrade) => {
                    const upgradeCard = cards.find((item) => item.id === upgrade.carta_id);
                    const iconUrl = upgradeCard ? getCardIconUrl(upgradeCard) : `/iconos/mejoras/${getUpgradeCategorySlug(upgrade.tipo_mejora)}.png`;
                    const convenienceAllyNames = upgradeCard ? getConvenienceAllyUnitNames(upgradeCard.datos, cards) : [];
                    return <div key={upgrade.carta_id} className="ml-10 mt-2 flex items-start gap-3 text-sm text-[#c8bea9]">
                      <FallbackIcon src={iconUrl} fallback={upgrade.nombre.slice(0, 1)} variant="portrait" className="h-9 w-9" />
                      <div className="min-w-0 flex-1">
                        <span>↳ {upgrade.nombre} ({upgrade.tipo_mejora}, {upgrade.puntos} pt)</span>
                        {upgradeCard && <UpgradeKeywordChanges data={upgradeCard.datos} className="mt-2" />}
                        {upgradeCard && <AttackReserveSummary value={upgradeCard.datos.reserva_ataque} className="mt-2" />}
                        {upgradeCard?.datos.descartable === true && <p className="mt-2 text-xs text-[#d5b875]">Descartable</p>}
                        {upgradeCard && <UpgradeSlotSummary data={upgradeCard.datos} className="mt-1" />}
                        {upgradeCard && hasConvenienceAllies(upgradeCard.datos) && <p className="mt-1 text-xs text-[#d5b875]">Aliados de conveniencia: {convenienceAllyNames.join(", ") || "configuración anterior sin unidades específicas"}</p>}
                        {upgradeCard?.datos.es_comandante_campo === true && <p className="mt-1 text-xs text-[#d5b875]">Comandante de campo</p>}
                        {upgradeCard && <CardEscortList values={upgradeCard.datos.sequito} cards={cards} className="mt-2" />}
                        {upgradeCard && <CardEscortList values={upgradeCard.datos.incompatible_con} cards={cards} label="Incompatible con" className="mt-2" />}
                      </div>
                      <button type="button" onClick={() => removeUpgrade(index, upgrade.carta_id)} className="text-red-300">Quitar</button>
                    </div>;
                  })}
                  {disallowedEquipped.map((upgrade) => <p key={`disallowed-${upgrade.carta_id}`} className="ml-10 mt-2 text-xs text-amber-200">Aviso: «{upgrade.nombre}» ya equipada no está en las mejoras permitidas actuales.</p>)}
                </li>;
              })}</ul> : <p className="mt-5 text-sm text-[#817967]">Añade unidades para ver sus categorías y mejoras.</p>}
            </section>

            <section className="border border-[#a58b55]/25 bg-[#1a1915] p-5">
              <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-serif text-2xl text-[#e5d4ad]">Mazo de mando</h2><span className={`text-sm ${totalDeckCards === 7 ? "text-green-300" : "text-[#d5b875]"}`}>{totalDeckCards} / 7 cartas</span></div>
              <div className="mt-4 grid gap-3 md:grid-cols-2">{deck.map((slot, index) => {
                const selected = cards.find((card) => card.id === slot.carta_id);
                const associatedCommanderLabel = selected?.tipo_carta === "mando" ? getAssociatedCommanderLabel(selected.datos, commanderCards, selected.faccion) : "";
                return <div key={index} className="border border-[#a58b55]/20 bg-[#11110f] p-3">
                  <p className="text-sm text-[#c8bea9]">Prioridad {slot.prioridad} · ranura {deck.slice(0, index + 1).filter((item) => item.prioridad === slot.prioridad).length}</p>
                  <button type="button" aria-haspopup="dialog" onClick={() => setCardPicker({ mode: "command", slotIndex: index })} className="mt-2 flex w-full items-center gap-3 border border-[#a58b55]/40 bg-[#11110f] px-3 py-3 text-left hover:border-[#d5b875]">
                    {selected && <FallbackIcon src={getCardIconUrl(selected)} fallback={selected.nombre.slice(0, 1)} className="h-10 w-10 shrink-0" />}
                    {selected && armyIcon(armies.find((army) => getCardFactionSlugs(selected.faccion).includes(army.slug)))}
                    <span className="min-w-0 flex-1 text-sm text-[#e5d4ad]">{selected?.nombre ?? "Elegir carta de mando"}</span>
                    <span className="text-xs text-[#d5b875]">Ver cartas</span>
                  </button>
                  {associatedCommanderLabel && <p className={`mt-2 text-xs ${selected && !hasAssociatedCommander(selected) ? "text-red-300" : "text-[#d5b875]"}`}>Comandante asociado: {associatedCommanderLabel}{selected && !hasAssociatedCommander(selected) ? " · no está incluido en la lista" : ""}</p>}
                  {selected && <button type="button" onClick={() => updateDeck(index, "")} className="mt-2 text-xs text-red-300">Quitar carta</button>}
                </div>;
              })}</div>
              <div className="mt-4 flex flex-wrap gap-3 text-xs">{[1, 2, 3, 4].map((priority) => <span key={priority} className={`border px-3 py-2 ${priorityCounts[priority] === (priority === 4 ? 1 : 2) ? "border-green-500/30 text-green-300" : "border-[#a58b55]/30 text-[#d5b875]"}`}>Prioridad {priority}: {priorityCounts[priority]}/{priority === 4 ? 1 : 2}</span>)}</div>
            </section>

            <section className="border border-[#a58b55]/25 bg-[#1a1915] p-5">
              <h2 className="font-serif text-2xl text-[#e5d4ad]">Cartas de batalla</h2>
              <p className="mt-2 text-sm text-[#817967]">Selecciona una o varias cartas de cada tipo. Se filtran por modo de partida y ejército aliado.</p>
              <div className="mt-4 flex flex-wrap gap-3">
                {([
                  ["mision", "+ Misión", "bg-[#24426e] hover:bg-[#31578d]"],
                  ["despliegue", "+ Despliegue", "bg-[#7f2c2c] hover:bg-[#963b3b]"],
                  ["condicion", "+ Condición", "bg-[#355e3b] hover:bg-[#44784c]"],
                ] as const).map(([subtype, label, colorClass]) => <button
                  key={subtype}
                  type="button"
                  aria-haspopup="dialog"
                  aria-expanded={cardPicker?.mode === "scenario" && cardPicker.subtype === subtype}
                  onClick={() => setCardPicker((current) => current?.mode === "scenario" && current.subtype === subtype ? null : { mode: "scenario", subtype })}
                  className={`rounded-full px-5 py-3 text-sm font-semibold text-white transition ${colorClass}`}
                >{label}</button>)}
              </div>
              <ul aria-label="Contadores del mazo de batalla" aria-live="polite" className="mt-4 flex flex-wrap gap-2">
                {scenarioDeckStatuses.map(({ subtype, label, count }) => {
                  const complete = count === battleScenarioDeckLimit;
                  const overLimit = count > battleScenarioDeckLimit;
                  return <li key={subtype} className={`border px-3 py-2 text-xs ${complete ? "border-green-500/30 text-green-300" : overLimit ? "border-red-500/30 text-red-300" : "border-[#a58b55]/30 text-[#d5b875]"}`}>
                    {label} {count}/{battleScenarioDeckLimit} · {complete ? "Completo" : overLimit ? "Supera máximo" : "Incompleto"}
                  </li>;
                })}
              </ul>
              {scenarioGroups.map((group) => {
                return <section key={group.title} className="mt-5">
                  <h3 className="mb-2 text-sm font-semibold text-[#d5b875]">{group.title} ({group.cards.length})</h3>
                  {group.cards.length ? <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{group.cards.map((scenario) => <article key={scenario.id} className="flex items-start gap-3 border border-[#a58b55]/25 bg-[#11110f] p-3">
                    {scenario.imagen_url ? <CardImageViewer frontUrl={scenario.imagen_url} cardName={scenario.nombre} cardType={scenario.tipo_carta} cardData={scenario.datos} className="h-28 w-auto max-w-full shrink-0" /> : <FallbackIcon src={getCardIconUrl(scenario)} fallback={scenario.nombre.slice(0, 1)} className="h-12 w-12 shrink-0" />}
                    <div className="min-w-0 flex-1"><p className="text-sm text-[#e5d4ad]">{scenario.nombre}</p><p className="mt-1 text-xs capitalize text-[#817967]">{String(scenario.datos.subtipo ?? "escenario")} · {String(scenario.datos.modo ?? "ambos")}</p><button type="button" onClick={() => openCardDetails(scenario)} className="mt-2 text-xs text-[#d5b875]">Ver carta</button></div>
                    <button type="button" aria-label={`Quitar ${scenario.nombre}`} onClick={() => group.setIds(group.ids.filter((id) => id !== scenario.id))} className="text-red-300">×</button>
                  </article>)}</div> : <p className="text-xs text-[#817967]">No hay cartas seleccionadas.</p>}
                </section>;
              })}
            </section>
          </div>

          <aside className="space-y-6">
            <section className="border border-[#a58b55]/25 bg-[#1a1915] p-5">
              <h2 className="font-serif text-2xl text-[#e5d4ad]">Validación</h2>
              <p className={`mt-4 text-lg ${totalPoints <= allowedPoints ? "text-green-300" : "text-red-300"}`}>Puntos: {totalPoints} / {allowedPoints}</p>
              <p className={`mt-2 text-sm ${scenarioDecksValid ? "text-green-300" : scenarioDecksOverLimit ? "text-red-300" : "text-[#e2c47e]"}`}>Mazos de batalla: {scenarioDeckValidationLabel}</p>
              {totalPoints > basePoints && totalPoints <= allowedPoints && <p className="mt-2 text-sm text-[#e2c47e]">La lista supera el límite base, pero cabe dentro del margen configurable.</p>}
              {totalPoints > allowedPoints && <p className="mt-2 text-sm text-red-300">La lista supera el tope de puntos y el margen elegido.</p>}
              {unitCopyLimitWarnings.map((warning) => <p key={warning} className="mt-3 border border-red-500/30 bg-red-950/20 px-3 py-2 text-sm text-red-300">{warning}</p>)}
              {unitRuleWarnings.map((warning, index) => <p key={index} className="mt-3 border border-amber-500/20 bg-amber-950/20 px-3 py-2 text-xs text-amber-200">Aviso: {warning}</p>)}
              <ul className="mt-5 space-y-2">{(Object.keys(CATEGORY_LABELS) as Category[]).map((category) => {
                const limit = LIST_LIMITS[mode][category];
                const count = categoryCounts[category];
                const exemptCount = entourageExemptCounts[category];
                const effectiveCount = count - exemptCount;
                const valid = effectiveCount >= limit.min && effectiveCount <= limit.max;
                return <li key={category} className={`flex justify-between gap-3 border px-3 py-2 text-sm ${valid ? "border-green-500/20 text-[#c8bea9]" : "border-[#d5b875]/40 text-[#e2c47e]"}`}>
                  <span>{CATEGORY_LABELS[category]}{exemptCount > 0 && <span className="ml-2 text-xs text-[#d5b875]">{count} total, {exemptCount} por Séquito</span>}</span>
                  <span className="shrink-0">{effectiveCount} / {limit.min}-{limit.max} {valid ? "✓" : "!"}</span>
                </li>;
              })}</ul>
              <h3 className="mt-5 text-sm font-semibold text-[#d5b875]">Alianzas</h3>
              <p className="mt-1 text-xs text-[#817967]">{mainArmy?.nombre ?? "Elige un ejército"} permite: {alliedSlugs.map((slug) => armies.find((army) => army.slug === slug)?.nombre ?? slug).join(", ") || "ningún aliado"}</p>
              {visibleAllianceWarnings.map((warning, index) => <p key={index} className="mt-2 border border-amber-500/20 bg-amber-950/20 px-3 py-2 text-xs text-amber-200">Aviso: {warning} La lista se puede editar, pero revisa la alianza.</p>)}
              {notice && <p className="mt-3 text-sm text-[#e2c47e]">{notice}</p>}
            </section>

            <section className="border border-[#a58b55]/25 bg-[#1a1915] p-5">
              <h2 className="font-serif text-xl text-[#e5d4ad]">Guardar y compartir</h2>
              <label className="mt-4 block text-sm text-[#c8bea9]">Notas<textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} className={inputClass} /></label>
              <div className="mt-4 flex flex-wrap gap-2"><button type="button" onClick={() => void copyList()} className="border border-[#a58b55]/40 px-3 py-2 text-sm text-[#d5b875]">Copiar texto</button><button type="button" onClick={exportList} className="border border-[#a58b55]/40 px-3 py-2 text-sm text-[#d5b875]">Exportar .txt</button><button type="button" onClick={exportPdf} className="border border-[#a58b55]/40 px-3 py-2 text-sm text-[#d5b875]" title="Abre el diálogo de impresión; selecciona Guardar como PDF.">Exportar PDF</button><button type="button" onClick={() => void saveList()} disabled={saving} className="bg-[#c5a96b] px-4 py-2 text-sm font-semibold text-[#11110f] disabled:opacity-50">{saving ? "Guardando..." : armyId ? "Guardar cambios" : "Guardar en Supabase"}</button></div>
              {armyId && <button type="button" onClick={() => void deleteSavedList()} className="mt-3 text-sm text-red-300">Borrar esta lista guardada</button>}
              <div className="mt-5 border-t border-[#a58b55]/20 pt-4"><label className="block text-sm text-[#c8bea9]">Cargar lista guardada<select defaultValue="" onChange={(e) => { const selected = savedLists.find((item) => item.id === e.target.value); if (selected) loadSavedList(selected); }} className={inputClass}><option value="">Selecciona una lista</option>{savedLists.map((item) => <option key={item.id} value={item.id}>{item.nombre} · {item.faccion} · {item.modo}</option>)}</select></label><button type="button" onClick={loadBackup} className="mt-3 text-sm text-[#d5b875]">Restaurar respaldo de este navegador</button></div>
            </section>
          </aside>
        </section>
      </main>
      <section id="list-print-view" className="hidden" aria-label="Versión imprimible de la lista">
        <h1>{name || "Lista"}</h1>
        <p>{mainArmy?.nombre ?? "Ejército"} · {mode === "batalla" ? "Batalla" : "Escaramuza"} · {totalPoints} / {allowedPoints} pt</p>
        <h2>Unidades</h2>
        <ul className="print-unit-groups">
          {groupedListUnits.filter((entry) => entry.parentIndex === null).map((parent) => {
            const children = groupedListUnits.filter((entry) => entry.parentIndex === parent.index);
            return <li key={`${parent.unit.carta_id}-${parent.index}`}>
              <div className="print-unit-row">
                <span><strong>{parent.unit.nombre}</strong> · {CATEGORY_LABELS[parent.unit.categoria]}{parent.unit.mejoras.length ? ` · Mejoras: ${parent.unit.mejoras.map((upgrade) => upgrade.nombre).join(", ")}` : ""}</span>
                <strong>{getUnitEntryPoints(parent.unit)} pt{children.length ? ` · Grupo ${getUnitEntryPoints(parent.unit) + children.reduce((sum, child) => sum + getUnitEntryPoints(child.unit), 0)} pt` : ""}</strong>
              </div>
              {children.length > 0 && <ul className="print-counterparts">
                {children.map((child) => <li key={`${child.unit.carta_id}-${child.index}`} className="print-unit-row">
                  <span><strong>{child.unit.nombre}</strong> · Contrapartida · {CATEGORY_LABELS[child.unit.categoria]}{child.unit.mejoras.length ? ` · Mejoras: ${child.unit.mejoras.map((upgrade) => upgrade.nombre).join(", ")}` : ""}</span>
                  <strong>{getUnitEntryPoints(child.unit)} pt</strong>
                </li>)}
              </ul>}
            </li>;
          })}
        </ul>
        <h2>Mazo de mando</h2>
        <ul>{deck.filter((slot) => slot.carta_id).map((slot, index) => <li key={`${slot.carta_id}-${index}`}>Prioridad {slot.prioridad}: {slot.nombre}</li>)}</ul>
        <h2>Mazo de batalla</h2>
        <p>Misión: {selectedObjectives.map((card) => card.nombre).join(", ") || "Sin seleccionar"}</p>
        <p>Despliegue: {selectedDeployments.map((card) => card.nombre).join(", ") || "Sin seleccionar"}</p>
        <p>Condición: {selectedConditions.map((card) => card.nombre).join(", ") || "Sin seleccionar"}</p>
        {notes && <><h2>Notas</h2><p>{notes}</p></>}
      </section>
      {renderCardPicker()}
      <CardDetailsDialog card={detailCard} cards={cards} equippedUpgrades={detailEquippedUpgrades} onClose={() => { setDetailCard(null); setDetailEquippedUpgrades([]); }} />
    </SiteShell>
  );
}
