"use client";

import Image from "next/image";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { CardImageViewer } from "@/components/card-image-viewer";
import { CircularImageCropper } from "@/components/circular-image-cropper";
import { CardEscortList } from "@/components/card-escort-list";
import { AttackReserveSummary } from "@/components/attack-reserve-summary";
import { SpecialRulesSummary } from "@/components/special-rules-summary";
import { UpgradeSlotSummary } from "@/components/upgrade-slot-summary";
import { UpgradeKeywordChanges } from "@/components/upgrade-keyword-changes";
import { DieMarker } from "@/components/die-marker";
import { FallbackIcon } from "@/components/fallback-icon";
import { KeywordChips } from "@/components/keyword-chips";
import { SPECIAL_RULES, type SpecialRule } from "@/lib/special-rules";
import { getKeywordId, getUpgradeKeywordChanges, KEYWORDS, normalizeKeywordValues } from "@/lib/keywords";
import {
  CARD_TYPE_LABELS,
  CARD_TYPES,
  BATTLE_DECK_ASSOCIATED_CARD_TYPE,
  type Card,
  type CardType,
  type MandatoryEquipment,
  type Army,
  type ListContent,
  type UnitWeapon,
  getCardIconUrl,
  getCardFactionSlugs,
  getAssociatedCommanderCard,
  getMandatoryEquipment,
  getUpgradeCategorySlug,
  getUpgradeSlotChanges,
  getUpgradeSlotCounts,
  getDefenseDieColor,
  getUnitPortraitUrl,
  getUnitMaxCopies,
  getUnitValueLabel,
  isCommanderUnit,
  hasCardBack,
  parseWeaponRangeValue,
  formatWeaponRangeValue,
  parseUnitWeapons,
  slugify,
  UNIT_CATEGORIES,
  CATEGORY_ICON_SLUGS,
  UPGRADE_CATEGORIES,
  WEAPON_ATTACK_TYPES,
} from "@/lib/game-data";
import { getCardsPermissionHint } from "@/lib/supabase";
import { getConvenienceAllyUnitIds, getConvenienceAllyUnitNames, hasConvenienceAllies } from "@/lib/convenience-allies";

type Props = { supabase: SupabaseClient };
const bucketName = "imagenes-cartas";

async function uploadImage(supabase: SupabaseClient, file: File, folder: string) {
  if (!file.type.startsWith("image/")) throw new Error("Selecciona un archivo de imagen válido.");
  if (file.size > 10 * 1024 * 1024) throw new Error("La imagen no puede superar los 10 MB.");
  const extension = file.name.split(".").pop()?.replace(/[^a-zA-Z0-9]/g, "") || "img";
  const path = `${folder}/${crypto.randomUUID()}.${extension}`;
  const { error } = await supabase.storage.from(bucketName).upload(path, file, {
    contentType: file.type,
  });
  if (error) throw new Error(`No se pudo subir la imagen: ${error.message}`);
  return supabase.storage.from(bucketName).getPublicUrl(path).data.publicUrl;
}

function messageOf(error: unknown) {
  return error instanceof Error ? error.message : "Ha ocurrido un error inesperado.";
}

function useObjectUrl() {
  const [url, setUrl] = useState<string | null>(null);
  const choose = useCallback((selectedFile: File | null) => {
    setUrl(selectedFile ? URL.createObjectURL(selectedFile) : null);
  }, []);
  useEffect(() => () => {
    if (url) URL.revokeObjectURL(url);
  }, [url]);
  return { url, choose };
}

const fieldClass =
  "mt-2 w-full border border-[#a58b55]/40 bg-[#11110f] px-4 py-3 text-[#eee6d5] outline-none focus:border-[#d5b875]";
const weaponRangePattern = "(?:\\d+\\s*/\\s*[1-9]\\d*|\\d+(?:[.,]\\d*)?|[.,]\\d+)";
const buttonClass =
  "bg-[#c5a96b] px-5 py-3 text-sm font-semibold uppercase tracking-widest text-[#11110f] transition hover:bg-[#d5b875] disabled:opacity-50";
const emptyWeapon = (): UnitWeapon => ({
  nombre: "",
  tipo_ataque: WEAPON_ATTACK_TYPES[0],
  alcance_min: 0,
  alcance_max: 0,
  dados: { blanco: 0, rojo: 0, negro: 0 },
  reglas: "",
  gana_incremento_impacto: false,
});

function serializeUnitWeapons(value: unknown) {
  return parseUnitWeapons(value)
    .filter((weapon) => weapon.nombre.trim() || weapon.reglas.trim() || weapon.gana_incremento_impacto || Object.values(weapon.dados).some(Boolean) || weapon.alcance_min > 0 || weapon.alcance_max > 0)
    .map((weapon) => ({
      ...weapon.extra,
      nombre: weapon.nombre.trim(),
      tipo_ataque: weapon.tipo_ataque,
      gana_incremento_impacto: weapon.gana_incremento_impacto,
      alcance: weapon.tipo_ataque === "Ataque a distancia"
        ? weapon.alcance_min === weapon.alcance_max
          ? weapon.alcance_min
          : `${weapon.alcance_min}-${weapon.alcance_max}`
        : weapon.tipo_ataque === "Área"
          ? weapon.alcance_max
          : weapon.alcance_original ?? "",
      dados: Object.values(weapon.dados).some(Boolean) || weapon.dados_original == null
        ? `blanco:${weapon.dados.blanco}; negro:${weapon.dados.negro}; rojo:${weapon.dados.rojo}`
        : weapon.dados_original,
      reglas: weapon.reglas.trim() || null,
    }));
}

function UnitWeaponsEditor({ title, value, onChange }: { title: string; value: unknown; onChange: (weapons: UnitWeapon[]) => void }) {
  const weapons = parseUnitWeapons(value);
  const [rangeDrafts, setRangeDrafts] = useState<Record<string, string>>({});

  function rangeDraftKey(index: number, part: "min" | "max") {
    return `${index}-${part}`;
  }

  function hasInvalidRangeDraft(index: number, part: "min" | "max") {
    const draft = rangeDrafts[rangeDraftKey(index, part)];
    return draft !== undefined && parseWeaponRangeValue(draft) === null;
  }

  function updateRangeInput(index: number, part: "min" | "max", value: string, mirror = false) {
    setRangeDrafts((drafts) => ({ ...drafts, [rangeDraftKey(index, part)]: value }));
    const parsed = parseWeaponRangeValue(value);
    if (parsed === null) return;
    updateWeapon(index, part === "min"
      ? { alcance_min: parsed }
      : mirror
        ? { alcance_min: parsed, alcance_max: parsed }
        : { alcance_max: parsed });
  }

  function finishRangeInput(index: number, part: "min" | "max") {
    const key = rangeDraftKey(index, part);
    if (parseWeaponRangeValue(rangeDrafts[key]) === null) return;
    setRangeDrafts((drafts) => {
      const next = { ...drafts };
      delete next[key];
      return next;
    });
  }

  function updateWeapon(index: number, patch: Partial<UnitWeapon>) {
    onChange(weapons.map((weapon, weaponIndex) => {
      if (weaponIndex !== index) return weapon;
      const typeChanged = patch.tipo_ataque !== undefined && patch.tipo_ataque !== weapon.tipo_ataque;
      if (typeChanged) {
        setRangeDrafts((drafts) => {
          const next = { ...drafts };
          delete next[rangeDraftKey(index, "min")];
          delete next[rangeDraftKey(index, "max")];
          return next;
        });
      }
      return {
        ...weapon,
        ...patch,
        alcance_min: typeChanged ? 0 : patch.alcance_min ?? weapon.alcance_min,
        alcance_max: typeChanged ? 0 : patch.alcance_max ?? weapon.alcance_max,
        alcance_original: typeChanged ? undefined : weapon.alcance_original,
        dados: patch.dados ? { ...weapon.dados, ...patch.dados } : weapon.dados,
      };
    }));
  }

  function updateWeaponDice(index: number, color: keyof UnitWeapon["dados"], count: number) {
    onChange(weapons.map((weapon, weaponIndex) => weaponIndex === index
      ? { ...weapon, dados: { ...weapon.dados, [color]: count } }
      : weapon));
  }

  return (
    <section className="space-y-4 border-t border-[#a58b55]/20 pt-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-serif text-lg text-[#d5b875]">{title}</h3>
        <button type="button" onClick={() => onChange([...weapons, emptyWeapon()])} className="border border-[#a58b55]/40 px-3 py-2 text-sm text-[#d5b875]">+ Añadir arma</button>
      </div>
      {weapons.map((weapon, index) => <fieldset key={index} className="space-y-3 border border-[#a58b55]/25 bg-[#11110f] p-4">
        <legend className="flex items-center gap-2 px-2 text-sm text-[#c8bea9]">Arma {index + 1}{weapon.gana_incremento_impacto && <span className="border border-[#a58b55]/35 px-2 py-0.5 text-[10px] uppercase tracking-wide text-[#d5b875]">Impacto +</span>}</legend>
        <div className="flex items-end gap-3">
          <label className="min-w-0 flex-1 text-sm text-[#c8bea9]">Nombre del arma<input value={weapon.nombre} onChange={(event) => updateWeapon(index, { nombre: event.target.value })} className={fieldClass} /></label>
          <button type="button" onClick={() => {
            setRangeDrafts({});
            onChange(weapons.filter((_, weaponIndex) => weaponIndex !== index));
          }} aria-label={`Eliminar arma ${index + 1}`} className="mb-0.5 border border-red-400/40 px-3 py-3 text-sm text-red-300">Eliminar</button>
        </div>
        <label className="block text-sm text-[#c8bea9]">Tipo de arma / Alcance<select value={weapon.tipo_ataque} onChange={(event) => updateWeapon(index, { tipo_ataque: event.target.value })} className={fieldClass}>
          {!WEAPON_ATTACK_TYPES.includes(weapon.tipo_ataque as (typeof WEAPON_ATTACK_TYPES)[number]) && <option value={weapon.tipo_ataque}>Mantener tipo existente: {weapon.tipo_ataque}</option>}
          {WEAPON_ATTACK_TYPES.map((attackType) => <option key={attackType} value={attackType}>{attackType}</option>)}
        </select></label>
        {weapon.tipo_ataque === "Ataque a distancia" && <>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm text-[#c8bea9]">Alcance mínimo<input type="text" required pattern={weaponRangePattern} title="Introduce un entero, decimal o fracción como 1/2." value={rangeDrafts[rangeDraftKey(index, "min")] ?? formatWeaponRangeValue(weapon.alcance_min)} onChange={(event) => updateRangeInput(index, "min", event.target.value)} onBlur={() => finishRangeInput(index, "min")} aria-invalid={hasInvalidRangeDraft(index, "min")} className={fieldClass} /></label>
            <label className="text-sm text-[#c8bea9]">Alcance máximo<input type="text" required pattern={weaponRangePattern} title="Introduce un entero, decimal o fracción como 1/2." value={rangeDrafts[rangeDraftKey(index, "max")] ?? formatWeaponRangeValue(weapon.alcance_max)} onChange={(event) => updateRangeInput(index, "max", event.target.value)} onBlur={() => finishRangeInput(index, "max")} aria-invalid={hasInvalidRangeDraft(index, "max")} className={fieldClass} /></label>
          </div>
          {(hasInvalidRangeDraft(index, "min") || hasInvalidRangeDraft(index, "max")) && <p role="alert" className="text-xs text-red-300">Introduce un entero, decimal o fracción válida como 1/2.</p>}
          {!hasInvalidRangeDraft(index, "min") && !hasInvalidRangeDraft(index, "max") && weapon.alcance_min > weapon.alcance_max && <p role="alert" className="text-xs text-red-300">El alcance mínimo no puede superar al máximo.</p>}
        </>}
        {weapon.tipo_ataque === "Área" && <label className="block text-sm text-[#c8bea9]">Alcance<input type="text" required pattern={weaponRangePattern} title="Introduce un entero, decimal o fracción como 1/2." value={rangeDrafts[rangeDraftKey(index, "max")] ?? formatWeaponRangeValue(weapon.alcance_max)} onChange={(event) => updateRangeInput(index, "max", event.target.value, true)} onBlur={() => finishRangeInput(index, "max")} aria-invalid={hasInvalidRangeDraft(index, "max")} className={fieldClass} /></label>}
        {weapon.tipo_ataque === "Área" && hasInvalidRangeDraft(index, "max") && <p role="alert" className="text-xs text-red-300">Introduce un entero, decimal o fracción válida como 1/2.</p>}
        <fieldset>
          <legend className="text-sm text-[#c8bea9]">Dados</legend>
          <div className="mt-2 grid gap-3 sm:grid-cols-3">
            {([
                    { color: "blanco", plural: "blancos" },
                    { color: "negro", plural: "negros" },
                    { color: "rojo", plural: "rojos" },
            ] as const).map(({ color, plural }) => <div key={color} role="group" aria-label={`Dados ${plural}`} title={`Dados ${plural}`} className="flex items-center gap-2 border border-[#a58b55]/20 px-2 py-2">
              <DieMarker color={color} decorative />
              <button type="button" aria-label={`Quitar un dado ${plural}`} onClick={() => updateWeaponDice(index, color, Math.max(0, weapon.dados[color] - 1))} className="h-8 w-8 border border-[#a58b55]/30 text-[#d5b875]">−</button>
              <input type="number" min="0" step="1" aria-label={`Cantidad de dados ${plural}`} value={weapon.dados[color]} onChange={(event) => updateWeaponDice(index, color, Math.max(0, Math.floor(Number(event.target.value) || 0)))} className="w-14 border border-[#a58b55]/30 bg-[#1a1915] px-1 py-1 text-center text-sm" />
              <button type="button" aria-label={`Añadir un dado ${plural}`} onClick={() => updateWeaponDice(index, color, weapon.dados[color] + 1)} className="h-8 w-8 border border-[#a58b55]/30 text-[#d5b875]">+</button>
            </div>)}
          </div>
        </fieldset>
        <label className="flex items-center gap-2 text-sm text-[#c8bea9]"><input type="checkbox" checked={weapon.gana_incremento_impacto} onChange={(event) => updateWeapon(index, { gana_incremento_impacto: event.target.checked })} />Gana Incremento a impacto</label>
        <label className="block text-sm text-[#c8bea9]">Reglas del arma (opcional)<textarea rows={2} value={weapon.reglas} onChange={(event) => updateWeapon(index, { reglas: event.target.value })} className={fieldClass} /></label>
      </fieldset>)}
      {!weapons.length && <p className="text-xs text-[#817967]">No hay armas añadidas; este campo puede dejarse vacío.</p>}
    </section>
  );
}

function Status({ error, success }: { error: string; success: string }) {
  return (
    <>
      {error && <p role="alert" className="mb-5 border border-red-400/40 bg-red-950/30 px-4 py-3 text-red-200">{error}</p>}
      {success && <p role="status" className="mb-5 border border-green-500/30 bg-green-950/20 px-4 py-3 text-green-200">{success}</p>}
    </>
  );
}

function IconPreview({ src, alt, color }: { src?: string | null; alt: string; color?: string | null }) {
  return (
    <span
      className="inline-flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#a58b55]/40 bg-[#11110f]"
      style={{ backgroundColor: color || undefined }}
    >
      {src ? <Image src={src} alt={alt} width={40} height={40} unoptimized className="h-full w-full object-contain p-1" /> : <span aria-hidden>✦</span>}
    </span>
  );
}

function CardIconEditor({ label, value, previewUrl, fallbackUrl, sourceUrl, onUrlChange, onFileChange }: {
  label: string;
  value: string;
  previewUrl: string | null;
  fallbackUrl?: string | null;
  sourceUrl: string | null;
  onUrlChange: (value: string) => void;
  onFileChange: (file: File | null) => void;
}) {
  return (
    <section className="space-y-3 border-t border-[#a58b55]/20 pt-4">
      <h3 className="font-serif text-lg text-[#d5b875]">{label}</h3>
      <label className="block text-sm text-[#c8bea9]">URL del icono circular<input value={value} onChange={(event) => onUrlChange(event.target.value)} className={fieldClass} /></label>
      {sourceUrl && <CircularImageCropper key={sourceUrl} source={sourceUrl} onCrop={onFileChange} />}
      {!sourceUrl && <p className="text-xs text-[#817967]">Selecciona o sube una imagen de carta para recortarla, o carga un archivo de icono aparte.</p>}
      <label className="block text-sm text-[#c8bea9]">Subir otro archivo para el icono<input type="file" accept="image/*" onChange={(event) => onFileChange(event.target.files?.[0] ?? null)} className={fieldClass} /></label>
      <div className="flex items-center gap-3">
        <FallbackIcon src={previewUrl ?? (value || fallbackUrl)} fallback={label.replace("Icono de ", "").slice(0, 1)} variant="portrait" className="h-28 w-28" />
        <span className="text-xs text-[#817967]">Previsualización circular</span>
      </div>
    </section>
  );
}

function findUpgradeCategory(value: string) {
  const slug = getUpgradeCategorySlug(value);
  return UPGRADE_CATEGORIES.find((category) => category.slug === value || category.slug === slug);
}

function UpgradeTypeDropdown({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const dropdownRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchId = useId();
  const menuId = useId();
  const knownCategory = value ? findUpgradeCategory(value) : undefined;
  const currentLabel = knownCategory?.label ?? value;
  const currentIconSlug = knownCategory?.slug ?? slugify(value);
  const unknownValue = Boolean(value && !knownCategory);
  const filteredCategories = UPGRADE_CATEGORIES.filter(({ slug, label }) =>
    `${slug} ${label}`.toLowerCase().includes(query.trim().toLowerCase()),
  );

  useEffect(() => {
    if (!open) return;
    function closeOnOutsideClick(event: PointerEvent) {
      if (event.target instanceof Node && !dropdownRef.current?.contains(event.target)) {
        setOpen(false);
      }
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }
    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  function choose(valueToSave: string) {
    onChange(valueToSave);
    setOpen(false);
    setQuery("");
    triggerRef.current?.focus();
  }

  return (
    <div ref={dropdownRef} className="relative mt-2">
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => {
          setOpen((currentlyOpen) => !currentlyOpen);
          setQuery("");
        }}
        className="flex w-full items-center gap-3 border border-[#a58b55]/40 bg-[#11110f] px-4 py-2 text-left text-[#eee6d5] outline-none focus:border-[#d5b875]"
      >
        {value ? <FallbackIcon src={currentIconSlug ? `/iconos/mejoras/${currentIconSlug}.png` : undefined} fallback={currentLabel.slice(0, 1)} className="h-10 w-10" /> : <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#a58b55]/50 bg-[#4a1212] p-1" />}
        <span className="min-w-0 flex-1 truncate">{currentLabel || "Selecciona un tipo de mejora"}</span>
        <span aria-hidden className="text-[#d5b875]">{open ? "▴" : "▾"}</span>
      </button>
      {open && <div id={menuId} className="absolute left-0 right-0 z-40 mt-1 max-h-80 overflow-auto border border-[#a58b55]/50 bg-[#11110f] p-2 shadow-xl">
        <label htmlFor={searchId} className="sr-only">Buscar tipo de mejora</label>
        <input id={searchId} type="search" autoComplete="off" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar mejora..." className="mb-2 w-full border border-[#a58b55]/35 bg-[#1a1915] px-3 py-2 text-sm text-[#eee6d5] outline-none focus:border-[#d5b875]" />
        <ul aria-label="Tipos de mejora">
        <li>
          <button type="button" aria-pressed={!value} onClick={() => choose("")} className="w-full px-3 py-3 text-left text-sm text-[#aaa18e] hover:bg-[#29261f]">Selecciona un tipo de mejora</button>
        </li>
        {unknownValue && (!query || currentLabel.toLowerCase().includes(query.trim().toLowerCase())) && <li>
          <button type="button" aria-pressed onClick={() => choose(value)} className="flex w-full items-center gap-3 px-3 py-2 text-left text-sm text-[#e2c47e] hover:bg-[#29261f]">
            <FallbackIcon src={currentIconSlug ? `/iconos/mejoras/${currentIconSlug}.png` : undefined} fallback={currentLabel.slice(0, 1)} className="h-9 w-9" />
            <span className="truncate">{currentLabel}</span>
          </button>
        </li>}
        {filteredCategories.map(({ slug, label }) => <li key={slug}>
          <button type="button" aria-pressed={knownCategory?.slug === slug} onClick={() => choose(slug)} className="flex w-full items-center gap-3 px-3 py-2 text-left text-sm text-[#c8bea9] hover:bg-[#29261f]">
            <FallbackIcon src={`/iconos/mejoras/${slug}.png`} fallback={label.slice(0, 1)} className="h-9 w-9" />
            <span>{label}</span>
          </button>
        </li>)}
        {!filteredCategories.length && !(unknownValue && (!query || currentLabel.toLowerCase().includes(query.trim().toLowerCase()))) && <li className="px-3 py-2 text-sm text-[#817967]">No se encontraron categorías.</li>}
        </ul>
      </div>}
    </div>
  );
}

type CardPickerProps = {
  label: string;
  value: string;
  cards: Card[];
  onChange: (value: string) => void;
  placeholder: string;
};

function SearchableCardDropdown({ label, value, cards, onChange, placeholder }: CardPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const dropdownRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const id = useId();
  const selectedCard = cards.find((card) => card.id === value);
  const unknownValue = Boolean(value && !selectedCard);
  const filteredCards = cards.filter((card) =>
    `${card.nombre} ${CARD_TYPE_LABELS[card.tipo_carta]}`.toLowerCase().includes(query.trim().toLowerCase()),
  );

  useEffect(() => {
    if (!open) return;
    function closeOnOutsideClick(event: PointerEvent) {
      if (event.target instanceof Node && !dropdownRef.current?.contains(event.target)) setOpen(false);
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }
    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    searchRef.current?.focus();
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  function choose(cardId: string) {
    onChange(cardId);
    setOpen(false);
    setQuery("");
    triggerRef.current?.focus();
  }

  return (
    <div ref={dropdownRef} className="relative text-sm text-[#c8bea9]">
      <span>{label}</span>
      <button ref={triggerRef} type="button" aria-expanded={open} aria-controls={id} onClick={() => { setOpen((currentlyOpen) => !currentlyOpen); setQuery(""); }} className="mt-2 flex w-full items-center gap-3 border border-[#a58b55]/40 bg-[#11110f] px-3 py-2 text-left text-[#eee6d5]">
        {value ? <FallbackIcon src={selectedCard ? getCardIconUrl(selectedCard) ?? selectedCard.imagen_url : undefined} fallback={(selectedCard?.nombre ?? "…").slice(0, 1)} variant={selectedCard?.tipo_carta === "mejora" || selectedCard?.tipo_carta === "mando" ? "portrait" : "default"} className="h-9 w-9" /> : <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#a58b55]/50 bg-[#4a1212] p-1" />}
        <span className="min-w-0 flex-1 truncate">{selectedCard?.nombre ?? (unknownValue ? `Referencia no encontrada: ${value}` : placeholder)}</span>
        <span aria-hidden className="text-[#d5b875]">{open ? "▴" : "▾"}</span>
      </button>
      {open && <div id={id} className="absolute left-0 right-0 z-40 mt-1 max-h-80 overflow-auto border border-[#a58b55]/50 bg-[#11110f] p-2 shadow-xl">
        <label htmlFor={`${id}-search`} className="sr-only">Buscar {label.toLowerCase()}</label>
        <input ref={searchRef} id={`${id}-search`} type="search" autoComplete="off" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={`Buscar ${label.toLowerCase()}...`} className="mb-2 w-full border border-[#a58b55]/35 bg-[#1a1915] px-3 py-2 text-sm text-[#eee6d5] outline-none focus:border-[#d5b875]" />
        <ul>
          <li><button type="button" onClick={() => choose("")} className="w-full px-3 py-2 text-left text-[#aaa18e] hover:bg-[#29261f]">{placeholder}</button></li>
          {unknownValue && <li><button type="button" onClick={() => choose(value)} className="w-full px-3 py-2 text-left text-amber-200 hover:bg-[#29261f]">Mantener referencia no encontrada</button></li>}
          {filteredCards.map((card) => <li key={card.id}><button type="button" aria-pressed={card.id === value} onClick={() => choose(card.id)} className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-[#29261f]">
            <FallbackIcon src={getCardIconUrl(card) ?? card.imagen_url} fallback={card.nombre.slice(0, 1)} variant={card.tipo_carta === "mejora" || card.tipo_carta === "mando" ? "portrait" : "default"} className="h-9 w-9" />
            <span className="min-w-0 flex-1 truncate">{card.nombre}</span>
            <span className="text-xs text-[#817967]">{CARD_TYPE_LABELS[card.tipo_carta]}</span>
          </button></li>)}
          {!filteredCards.length && !unknownValue && <li className="px-3 py-2 text-[#817967]">No se encontraron cartas.</li>}
        </ul>
      </div>}
    </div>
  );
}

function SearchableCardMultiSelect({
  cards,
  selectedIds,
  onChange,
  label = "Mejoras concretas permitidas",
  description = "Sin selección se permiten todas las mejoras compatibles con las ranuras.",
  searchPlaceholder = "Buscar mejoras...",
  emptyLabel = "Todas las compatibles",
  clearLabel = "Quitar selección (permitir todas las compatibles)",
}: {
  cards: Card[];
  selectedIds: string[];
  onChange: (values: string[]) => void;
  label?: string;
  description?: string;
  searchPlaceholder?: string;
  emptyLabel?: string;
  clearLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const dropdownRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const id = useId();
  const selectedCards = selectedIds.map((cardId) => cards.find((card) => card.id === cardId)).filter((card): card is Card => Boolean(card));
  const missingIds = selectedIds.filter((cardId) => !cards.some((card) => card.id === cardId));
  const filteredCards = cards.filter((card) => card.nombre.toLowerCase().includes(query.trim().toLowerCase()));

  useEffect(() => {
    if (!open) return;
    function closeOnOutsideClick(event: PointerEvent) {
      if (event.target instanceof Node && !dropdownRef.current?.contains(event.target)) setOpen(false);
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }
    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    searchRef.current?.focus();
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  function toggle(cardId: string) {
    onChange(selectedIds.includes(cardId) ? selectedIds.filter((selectedId) => selectedId !== cardId) : [...selectedIds, cardId]);
  }

  return (
    <div ref={dropdownRef} className="relative text-sm text-[#c8bea9]">
      <span>{label}</span>
      {description && <p className="mt-1 text-xs text-[#817967]">{description}</p>}
      <button ref={triggerRef} type="button" aria-expanded={open} aria-controls={id} onClick={() => { setOpen((currentlyOpen) => !currentlyOpen); setQuery(""); }} className="mt-2 flex min-h-12 w-full items-center gap-2 border border-[#a58b55]/40 bg-[#11110f] px-3 py-2 text-left text-[#eee6d5]">
        <span className="flex items-center -space-x-2">
          {selectedCards.slice(0, 3).map((card) => <FallbackIcon key={card.id} src={getCardIconUrl(card) ?? card.imagen_url} fallback={card.nombre.slice(0, 1)} variant={card.tipo_carta === "mejora" || card.tipo_carta === "mando" ? "portrait" : "default"} className="h-8 w-8" />)}
          {missingIds.length > 0 && <span className="flex h-8 w-8 items-center justify-center rounded-full border border-[#a58b55]/50 bg-[#1a1915] text-xs">?</span>}
        </span>
        <span className="min-w-0 flex-1 truncate">{selectedIds.length ? `${selectedIds.length} carta(s) seleccionada(s)` : emptyLabel}</span>
        <span aria-hidden className="text-[#d5b875]">{open ? "▴" : "▾"}</span>
      </button>
      {open && <div id={id} className="absolute left-0 right-0 z-40 mt-1 max-h-80 overflow-auto border border-[#a58b55]/50 bg-[#11110f] p-2 shadow-xl">
        <label htmlFor={`${id}-search`} className="sr-only">Buscar mejoras permitidas</label>
        <input ref={searchRef} id={`${id}-search`} type="search" autoComplete="off" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={searchPlaceholder} className="mb-2 w-full border border-[#a58b55]/35 bg-[#1a1915] px-3 py-2 text-sm text-[#eee6d5] outline-none focus:border-[#d5b875]" />
        {selectedIds.length > 0 && <button type="button" onClick={() => onChange([])} className="mb-2 px-3 py-1 text-xs text-[#d5b875] hover:bg-[#29261f]">{clearLabel}</button>}
        <ul>
          {filteredCards.map((card) => {
            const selected = selectedIds.includes(card.id);
            return <li key={card.id}><button type="button" aria-pressed={selected} onClick={() => toggle(card.id)} className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-[#29261f]">
              <FallbackIcon src={getCardIconUrl(card) ?? card.imagen_url} fallback={card.nombre.slice(0, 1)} variant={card.tipo_carta === "mejora" || card.tipo_carta === "mando" ? "portrait" : "default"} className="h-9 w-9" />
              <span className="min-w-0 flex-1 truncate">{card.nombre}</span>
              <span className="text-xs text-[#817967]">{CARD_TYPE_LABELS[card.tipo_carta]}</span>
              <span aria-hidden className={`flex h-5 w-5 items-center justify-center border ${selected ? "border-[#c5a96b] bg-[#c5a96b] text-[#11110f]" : "border-[#a58b55]/40"}`}>{selected ? "✓" : ""}</span>
            </button></li>;
          })}
          {!filteredCards.length && <li className="px-3 py-2 text-[#817967]">No se encontraron cartas.</li>}
        </ul>
        {missingIds.length > 0 && <p className="mt-2 px-3 text-xs text-amber-200">{missingIds.length} referencia(s) seleccionada(s) ya no están disponibles; se conservarán en el JSONB.</p>}
      </div>}
    </div>
  );
}

function SearchableUnitMultiSelect({
  units,
  factions,
  selectedIds,
  onChange,
  excludeId,
  label = "Aliados de conveniencia",
  description = "Selecciona unidades que pueden ser aliadas de conveniencia.",
  legacySelected = false,
  onClearLegacy,
}: {
  units: Card[];
  factions: Army[];
  selectedIds: string[];
  onChange: (values: string[]) => void;
  excludeId?: string | null;
  label?: string;
  description?: string;
  legacySelected?: boolean;
  onClearLegacy?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const dropdownRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const id = useId();
  const normalizedIds = [...new Set(selectedIds.filter((unitId) => unitId && unitId !== excludeId))];
  const selectableUnits = units.filter((unit) => unit.tipo_carta === "unidad" && unit.id !== excludeId);
  const selectedUnitsById = new Map(selectableUnits.map((unit) => [unit.id, unit]));
  const factionNames = (unit: Card) => getCardFactionSlugs(unit.faccion)
    .map((slug) => factions.find((faction) => faction.slug === slug)?.nombre ?? slug);
  const normalizeSearch = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase();
  const normalizedQuery = normalizeSearch(query.trim());
  const filteredUnits = selectableUnits.filter((unit) =>
    normalizeSearch(`${unit.nombre} ${factionNames(unit).join(" ")}`).includes(normalizedQuery),
  );

  useEffect(() => {
    if (!open) return;
    function closeOnOutsideClick(event: PointerEvent) {
      if (event.target instanceof Node && !dropdownRef.current?.contains(event.target)) setOpen(false);
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }
    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    searchRef.current?.focus();
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  function toggle(unitId: string) {
    const next = normalizedIds.includes(unitId)
      ? normalizedIds.filter((selectedId) => selectedId !== unitId)
      : [...normalizedIds, unitId];
    onChange([...new Set(next.filter((selectedId) => selectedId !== excludeId))]);
  }

  return (
    <div ref={dropdownRef} className="relative text-sm text-[#c8bea9]">
      <span>{label}</span>
      {description && <p className="mt-1 text-xs text-[#817967]">{description}</p>}
      {(normalizedIds.length > 0 || legacySelected) && <ul aria-label="Unidades aliadas seleccionadas" className="mt-3 flex flex-wrap gap-2">
        {normalizedIds.map((unitId) => {
          const unit = selectedUnitsById.get(unitId);
          const name = unit?.nombre ?? `Unidad no disponible · ${unitId.slice(0, 8)}`;
          return <li key={unitId} className="inline-flex max-w-full items-center gap-2 border border-[#a58b55]/35 bg-[#11110f] px-2 py-1 text-xs text-[#e2c47e]">
            <span className="truncate">{name}</span>
            <button type="button" aria-label={`Quitar ${name}`} onClick={() => toggle(unitId)} className="text-red-300 hover:text-red-200">×</button>
          </li>;
        })}
        {legacySelected && <li className="inline-flex items-center gap-2 border border-amber-500/30 bg-amber-950/20 px-2 py-1 text-xs text-amber-200">
          Configuración anterior
          {onClearLegacy && <button type="button" aria-label="Quitar configuración anterior" onClick={onClearLegacy} className="text-red-300 hover:text-red-200">×</button>}
        </li>}
      </ul>}
      <button ref={triggerRef} type="button" aria-expanded={open} aria-controls={id} onClick={() => { setOpen((currentlyOpen) => !currentlyOpen); setQuery(""); }} className="mt-2 flex min-h-12 w-full items-center gap-2 border border-[#a58b55]/40 bg-[#11110f] px-3 py-2 text-left text-[#eee6d5]">
        <span className="min-w-0 flex-1 truncate">{normalizedIds.length ? `${normalizedIds.length} unidad(es) seleccionada(s)` : "Selecciona unidades"}</span>
        <span aria-hidden className="text-[#d5b875]">{open ? "▴" : "▾"}</span>
      </button>
      {open && <div id={id} className="absolute left-0 right-0 z-40 mt-1 max-h-80 overflow-auto border border-[#a58b55]/50 bg-[#11110f] p-2 shadow-xl">
        <label htmlFor={`${id}-search`} className="sr-only">Buscar unidad o ejército</label>
        <input ref={searchRef} id={`${id}-search`} type="search" autoComplete="off" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar por unidad o ejército..." className="mb-2 w-full border border-[#a58b55]/35 bg-[#1a1915] px-3 py-2 text-sm text-[#eee6d5] outline-none focus:border-[#d5b875]" />
        {normalizedIds.length > 0 && <button type="button" onClick={() => onChange([])} className="mb-2 px-3 py-1 text-xs text-[#d5b875] hover:bg-[#29261f]">Quitar todas las unidades</button>}
        <ul aria-label="Unidades disponibles">
          {filteredUnits.map((unit) => {
            const selected = normalizedIds.includes(unit.id);
            const armies = factionNames(unit);
            return <li key={unit.id}><button type="button" aria-pressed={selected} onClick={() => toggle(unit.id)} className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-[#29261f]">
              <span className="min-w-0 flex-1">
                <span className="block truncate">{unit.nombre}</span>
                <span className="block truncate text-xs text-[#817967]">{armies.join(", ") || "Común"}</span>
              </span>
              <span aria-hidden className={`flex h-5 w-5 shrink-0 items-center justify-center border ${selected ? "border-[#c5a96b] bg-[#c5a96b] text-[#11110f]" : "border-[#a58b55]/40"}`}>{selected ? "✓" : ""}</span>
            </button></li>;
          })}
          {!filteredUnits.length && <li className="px-3 py-2 text-[#817967]">No se encontraron unidades o ejércitos.</li>}
        </ul>
      </div>}
    </div>
  );
}

function MandatoryEquipmentEditor({ value, cards, onChange }: {
  value: MandatoryEquipment | null;
  cards: Card[];
  onChange: (requirement: MandatoryEquipment | null) => void;
}) {
  const groupName = useId();
  const slots = [
    ...UPGRADE_CATEGORIES,
    ...(value?.modo === "ranura" ? value.valores.filter((slug) => !UPGRADE_CATEGORIES.some((slot) => slot.slug === slug)).map((slug) => ({ slug, label: slug.replaceAll("-", " ") })) : []),
  ];

  function setMode(modo: MandatoryEquipment["modo"]) {
    onChange({ modo, valores: [] });
  }

  function toggleSlot(slug: string) {
    if (value?.modo !== "ranura") return;
    const valores = value.valores.includes(slug)
      ? value.valores.filter((item) => item !== slug)
      : [...value.valores, slug];
    onChange({ modo: "ranura", valores });
  }

  return (
    <section className="space-y-3 border-t border-[#a58b55]/20 pt-4">
      <h3 className="font-serif text-lg text-[#d5b875]">Equipo obligatorio</h3>
      <p className="text-xs text-[#817967]">Selecciona un modo. Los requisitos de las mejoras equipadas también se aplican a la unidad.</p>
      <div role="radiogroup" aria-label="Modo de equipo obligatorio" className="grid gap-2 sm:grid-cols-2">
        {([
          ["mejora_concreta", "Mejora concreta"],
          ["ranura", "Ranura"],
        ] as const).map(([modo, label]) => <label key={modo} className="flex items-center gap-2 border border-[#a58b55]/25 bg-[#11110f] px-3 py-3 text-sm text-[#c8bea9]">
          <input type="radio" name={`mandatory-equipment-mode-${groupName}`} checked={value?.modo === modo} onChange={() => setMode(modo)} />
          {label}
        </label>)}
      </div>
      {value?.modo === "mejora_concreta" && <SearchableCardMultiSelect
        cards={cards}
        selectedIds={value.valores}
        onChange={(valores) => onChange({ modo: "mejora_concreta", valores })}
        label="Mejoras obligatorias"
        description="La unidad debe llevar equipadas todas las mejoras seleccionadas."
        searchPlaceholder="Buscar mejora obligatoria..."
        emptyLabel="Selecciona las mejoras requeridas"
        clearLabel="Quitar todas las mejoras obligatorias"
      />}
      {value?.modo === "ranura" && <fieldset className="space-y-2">
        <legend className="text-sm text-[#c8bea9]">Ranuras que deben estar cubiertas</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {slots.map(({ slug, label }) => <label key={slug} className="flex items-center gap-3 border border-[#a58b55]/20 bg-[#11110f] p-2 text-sm text-[#c8bea9]">
            <FallbackIcon src={`/iconos/mejoras/${slug}.png`} fallback={label.slice(0, 1)} className="h-9 w-9" />
            <span className="min-w-0 flex-1">{label}</span>
            <input type="checkbox" checked={value.valores.includes(slug)} onChange={() => toggleSlot(slug)} />
          </label>)}
        </div>
      </fieldset>}
    </section>
  );
}

function SpecialRulesPicker({ selectedIds, onChange, title = "Reglas especiales" }: { selectedIds: string[]; onChange: (values: string[]) => void; title?: string }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const searchId = useId();
  const selectedRules = selectedIds
    .map((id) => SPECIAL_RULES.find((rule) => rule.id === id))
    .filter((rule): rule is SpecialRule => Boolean(rule));
  const unknownIds = selectedIds.filter((id) => !SPECIAL_RULES.some((rule) => rule.id === id));
  const filteredRules = SPECIAL_RULES.filter((rule) =>
    `${rule.name} ${rule.id} ${rule.text}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
  );

  function toggleRule(ruleId: string) {
    onChange(selectedIds.includes(ruleId)
      ? selectedIds.filter((id) => id !== ruleId)
      : [...selectedIds, ruleId]);
  }

  return (
    <section className="space-y-3 border-t border-[#a58b55]/20 pt-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="font-serif text-lg text-[#d5b875]">{title}</h3>
          <p className="text-xs text-[#817967]">Seleccionadas: {selectedIds.length}</p>
        </div>
        <button type="button" aria-expanded={open} onClick={() => setOpen((currentlyOpen) => !currentlyOpen)} className="border border-[#a58b55]/40 px-3 py-2 text-sm text-[#d5b875]">
          {open ? "Cerrar catálogo" : "Buscar reglas"}
        </button>
      </div>
      {selectedRules.length > 0 && <ul className="space-y-2">
        {selectedRules.map((rule) => <li key={rule.id} className="flex items-start gap-3 border border-[#a58b55]/30 bg-[#11110f] p-3 text-xs text-[#c8bea9]">
          <div className="min-w-0 flex-1"><p className="text-[#e5d4ad]">{rule.name}</p><p className="mt-1 whitespace-pre-wrap leading-5 text-[#aaa18e]">{rule.text}</p></div>
          <button type="button" aria-label={`Quitar ${rule.name}`} onClick={() => toggleRule(rule.id)} className="text-red-300">×</button>
        </li>)}
      </ul>}
      {unknownIds.length > 0 && <p className="text-xs text-amber-200">{unknownIds.length} ID(s) desconocido(s) se conservarán al guardar.</p>}
      {open && <>
        <label htmlFor={searchId} className="sr-only">Buscar {title.toLowerCase()}</label>
        <input id={searchId} type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar por nombre, texto o ID..." className="w-full border border-[#a58b55]/35 bg-[#11110f] px-3 py-2 text-sm text-[#eee6d5] outline-none focus:border-[#d5b875]" />
        <ul className="max-h-96 space-y-2 overflow-y-auto pr-1">
          {filteredRules.map((rule) => {
            const selected = selectedIds.includes(rule.id);
            return <li key={rule.id}>
              <button type="button" aria-pressed={selected} onClick={() => toggleRule(rule.id)} className={`w-full border p-3 text-left transition ${selected ? "border-[#d5b875]/70 bg-[#29261f]" : "border-[#a58b55]/20 bg-[#11110f] hover:border-[#a58b55]/60"}`}>
                <span className="flex items-start gap-3">
                  <span aria-hidden className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center border text-[10px] ${selected ? "border-[#c5a96b] bg-[#c5a96b] text-[#11110f]" : "border-[#a58b55]/50"}`}>{selected ? "✓" : ""}</span>
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-baseline gap-x-2">
                      <span className="text-sm text-[#e5d4ad]">{rule.name}</span>
                      <span className="text-[10px] uppercase tracking-wider text-[#a58b55]">Especial</span>
                    </span>
                    <span className="mt-1 block whitespace-pre-wrap text-xs leading-5 text-[#aaa18e]">{rule.text}</span>
                  </span>
                </span>
              </button>
            </li>;
          })}
          {!filteredRules.length && <li className="px-3 py-4 text-sm text-[#817967]">No se encontraron reglas.</li>}
        </ul>
      </>}
    </section>
  );
}

function KeywordPicker({ values, onChange, title = "Palabras clave" }: { values: string[]; onChange: (values: string[]) => void; title?: string }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const searchId = useId();
  const selectedValues = normalizeKeywordValues(values);
  const selectedIds = selectedValues.map(getKeywordId).filter((id): id is string => Boolean(id));
  const unknownValues = selectedValues.filter((value) => !getKeywordId(value));
  const filteredKeywords = KEYWORDS.filter((keyword) =>
    `${keyword.name} ${keyword.id}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
  );

  function toggleKeyword(keywordId: string) {
    const nextValues = selectedIds.includes(keywordId)
      ? selectedValues.filter((value) => getKeywordId(value) !== keywordId)
      : [...selectedValues, keywordId];
    onChange(normalizeKeywordValues(nextValues));
  }

  return (
    <section className="space-y-3 border-t border-[#a58b55]/20 pt-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="font-serif text-lg text-[#d5b875]">{title}</h3>
          <p className="text-xs text-[#817967]">Seleccionadas: {selectedValues.length}</p>
        </div>
        <button type="button" aria-expanded={open} onClick={() => setOpen((currentlyOpen) => !currentlyOpen)} className="border border-[#a58b55]/40 px-3 py-2 text-sm text-[#d5b875]">
          {open ? "Cerrar catálogo" : "Buscar palabras"}
        </button>
      </div>
      {selectedIds.length > 0 && <ul className="flex flex-wrap gap-2">
        {selectedIds.map((keywordId) => {
          const keyword = KEYWORDS.find((item) => item.id === keywordId);
          if (!keyword) return null;
          return <li key={keyword.id} className="flex items-center gap-2 border border-[#a58b55]/30 bg-[#11110f] px-2 py-1 text-xs text-[#c8bea9]">
            <span>{keyword.name}</span>
            <button type="button" aria-label={`Quitar palabra clave ${keyword.name}`} onClick={() => toggleKeyword(keyword.id)} className="text-red-300">×</button>
          </li>;
        })}
      </ul>}
      {unknownValues.length > 0 && <ul className="flex flex-wrap gap-2" aria-label="Palabras clave heredadas">
        {unknownValues.map((value) => <li key={value} className="flex items-center gap-2 border border-amber-500/30 bg-[#11110f] px-2 py-1 text-xs text-amber-200">
          <span>{value}</span>
          <button type="button" aria-label={`Quitar palabra clave heredada ${value}`} onClick={() => onChange(selectedValues.filter((item) => item !== value))} className="text-red-300">×</button>
        </li>)}
      </ul>}
      {open && <>
        <label htmlFor={searchId} className="sr-only">Buscar palabras clave</label>
        <input id={searchId} type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar palabra clave..." className="w-full border border-[#a58b55]/35 bg-[#11110f] px-3 py-2 text-sm text-[#eee6d5] outline-none focus:border-[#d5b875]" />
        <ul className="max-h-72 space-y-1 overflow-y-auto pr-1">
          {filteredKeywords.map((keyword) => {
            const selected = selectedIds.includes(keyword.id);
            return <li key={keyword.id}>
              <button type="button" aria-pressed={selected} onClick={() => toggleKeyword(keyword.id)} className={`flex w-full items-center gap-3 border px-3 py-2 text-left transition ${selected ? "border-[#d5b875]/70 bg-[#29261f]" : "border-[#a58b55]/20 bg-[#11110f] hover:border-[#a58b55]/60"}`}>
                <span aria-hidden className={`flex h-4 w-4 shrink-0 items-center justify-center border text-[10px] ${selected ? "border-[#c5a96b] bg-[#c5a96b] text-[#11110f]" : "border-[#a58b55]/50"}`}>{selected ? "✓" : ""}</span>
                <span className="min-w-0 flex-1 text-sm text-[#e5d4ad]">{keyword.name}</span>
              </button>
            </li>;
          })}
          {!filteredKeywords.length && <li className="px-3 py-4 text-sm text-[#817967]">No se encontraron palabras clave.</li>}
        </ul>
      </>}
    </section>
  );
}

type ArmyForm = Pick<
  Army,
  "nombre" | "slug" | "bando" | "icono_url" | "imagen_portada_url" | "descripcion"
>;
const emptyArmy: ArmyForm = {
  nombre: "",
  slug: "",
  bando: "luz",
  icono_url: "",
  imagen_portada_url: "",
  descripcion: "",
};

function uniqueArmySlug(nombre: string, armies: Army[]) {
  const base = slugify(nombre);
  if (!base) throw new Error("El nombre debe contener letras o números para generar el slug.");
  let slug = base;
  let suffix = 2;
  while (armies.some((army) => army.slug === slug)) {
    slug = `${base}-${suffix}`;
    suffix += 1;
  }
  return slug;
}

export function ArmiesTab({ supabase }: Props) {
  const [factions, setFactions] = useState<Army[]>([]);
  const [form, setForm] = useState<ArmyForm>(emptyArmy);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [iconFile, setIconFile] = useState<File | null>(null);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [busy, setBusy] = useState(false);
  const iconPreview = useObjectUrl();
  const coverPreview = useObjectUrl();

  const load = useCallback(async () => {
    try {
      const { data, error: loadError } = await supabase.from("facciones").select("*").order("nombre");
      if (loadError) setError(`No se pudieron cargar los ejércitos: ${loadError.message}`);
      else setFactions((data ?? []) as Army[]);
    } catch (loadError) {
      setError(`No se pudieron cargar los ejércitos: ${messageOf(loadError)}`);
    }
  }, [supabase]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  function edit(army: Army) {
    setEditingId(army.id);
    setForm({
      nombre: army.nombre,
      slug: army.slug,
      bando: army.bando,
      icono_url: army.icono_url ?? "",
      imagen_portada_url: army.imagen_portada_url ?? "",
      descripcion: army.descripcion ?? "",
    });
    setIconFile(null);
    setCoverFile(null);
    iconPreview.choose(null);
    coverPreview.choose(null);
    setError("");
    setSuccess("");
  }

  function reset() {
    setEditingId(null);
    setForm(emptyArmy);
    setIconFile(null);
    setCoverFile(null);
    iconPreview.choose(null);
    coverPreview.choose(null);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      const iconUrl = iconFile ? await uploadImage(supabase, iconFile, "facciones/iconos") : form.icono_url || null;
      const coverUrl = coverFile ? await uploadImage(supabase, coverFile, "facciones/portadas") : form.imagen_portada_url || null;
      const currentArmy = factions.find((army) => army.id === editingId);
      const payload = {
        nombre: form.nombre.trim(),
        slug: currentArmy?.slug ?? uniqueArmySlug(form.nombre, factions),
        bando: form.bando,
        icono_url: iconUrl,
        imagen_portada_url: coverUrl,
        descripcion: form.descripcion || null,
      };
      const result = editingId
        ? await supabase.from("facciones").update(payload).eq("id", editingId)
        : await supabase.from("facciones").insert(payload);
      if (result.error) throw new Error(result.error.message);
      reset();
      setSuccess(editingId ? "Ejército actualizado." : "Ejército creado.");
      await load();
    } catch (saveError) {
      setError(`No se pudo guardar el ejército: ${messageOf(saveError)}`);
    } finally {
      setBusy(false);
    }
  }

  async function remove(army: Army) {
    if (!window.confirm(`¿Borrar el ejército ${army.nombre}?`)) return;
    setError("");
    try {
      const { error: deleteError } = await supabase.from("facciones").delete().eq("id", army.id);
      if (deleteError) setError(`No se pudo borrar: ${deleteError.message}`);
      else {
        if (editingId === army.id) reset();
        setSuccess("Ejército borrado.");
        await load();
      }
    } catch (deleteError) {
      setError(`No se pudo borrar el ejército: ${messageOf(deleteError)}`);
    }
  }

  return (
    <div className="grid items-start gap-8 lg:grid-cols-[minmax(300px,0.8fr)_minmax(0,1.2fr)]">
      <section className="border border-[#a58b55]/30 bg-[#1a1915] p-6">
        <h2 className="font-serif text-2xl text-[#e5d4ad]">{editingId ? "Editar ejército" : "Nuevo ejército"}</h2>
        <form className="mt-5 space-y-4" onSubmit={save}>
          <label className="block text-sm text-[#c8bea9]">Nombre<input required value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} className={fieldClass} /></label>
          <label className="block text-sm text-[#c8bea9]">Bando<select value={form.bando} onChange={(e) => setForm({ ...form, bando: e.target.value as Army["bando"] })} className={fieldClass}><option value="luz">Luz</option><option value="oscuridad">Oscuridad</option></select></label>
          <label className="block text-sm text-[#c8bea9]">Icono · URL<input type="url" value={form.icono_url ?? ""} onChange={(e) => setForm({ ...form, icono_url: e.target.value })} className={fieldClass} /></label>
          <label className="block text-sm text-[#c8bea9]">Icono · subir archivo<input type="file" accept="image/*" onChange={(e) => { const file = e.target.files?.[0] ?? null; setIconFile(file); iconPreview.choose(file); }} className={fieldClass} /></label>
          <div className="flex items-center gap-3"><IconPreview src={iconPreview.url ?? form.icono_url} alt="Previsualización circular del icono" /><span className="text-sm text-[#aaa18e]">Previsualización del icono circular</span></div>
          <label className="block text-sm text-[#c8bea9]">Imagen de portada · URL<input type="url" value={form.imagen_portada_url ?? ""} onChange={(e) => setForm({ ...form, imagen_portada_url: e.target.value })} className={fieldClass} /></label>
          <label className="block text-sm text-[#c8bea9]">Imagen de portada · subir archivo<input type="file" accept="image/*" onChange={(e) => { const file = e.target.files?.[0] ?? null; setCoverFile(file); coverPreview.choose(file); }} className={fieldClass} /></label>
          <div className="relative flex h-40 items-center justify-center overflow-hidden border border-[#a58b55]/30 bg-[#11110f]">
            {(coverPreview.url || form.imagen_portada_url) ? <Image src={coverPreview.url ?? form.imagen_portada_url ?? ""} alt="Previsualización panorámica de la portada" fill unoptimized className="object-cover" /> : <IconPreview src={iconPreview.url ?? form.icono_url} alt="" />}
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-transparent" />
            <span className="absolute bottom-3 left-4 font-serif text-xl text-[#f0dfb8] drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]">{form.nombre || "Nombre del ejército"}</span>
          </div>
          <label className="block text-sm text-[#c8bea9]">Descripción<textarea rows={3} value={form.descripcion ?? ""} onChange={(e) => setForm({ ...form, descripcion: e.target.value })} className={fieldClass} /></label>
          <div className="flex gap-3"><button disabled={busy} className={buttonClass}>{busy ? "Guardando..." : editingId ? "Guardar cambios" : "Crear ejército"}</button>{editingId && <button type="button" onClick={reset} className="border border-[#a58b55]/50 px-4">Cancelar</button>}</div>
        </form>
        <Status error={error} success={success} />
      </section>
      <section className="space-y-3">
        <h2 className="mb-4 font-serif text-2xl text-[#e5d4ad]">Ejércitos ({factions.length})</h2>
        {factions.map((faction) => <article key={faction.id} className="flex flex-wrap items-center gap-4 border border-[#a58b55]/25 bg-[#1a1915] p-4"><IconPreview src={faction.icono_url} alt="" />{faction.imagen_portada_url && <Image src={faction.imagen_portada_url} alt="" width={128} height={72} unoptimized className="h-[72px] w-32 object-cover" />}<div className="min-w-0 flex-1"><h3 className="text-[#e5d4ad]">{faction.nombre}</h3><p className="text-xs text-[#a58b55]">{faction.bando}</p><p className="mt-1 text-sm text-[#aaa18e]">{faction.descripcion}</p></div><button onClick={() => edit(faction)} className="text-[#d5b875]">Editar</button><button onClick={() => void remove(faction)} className="text-red-300">Borrar</button></article>)}
      </section>
    </div>
  );
}

type FieldKind = "text" | "number" | "boolean" | "select" | "textarea" | "list" | "json";
type DataField = { key: string; label: string; kind: FieldKind; optional?: boolean; options?: string[] };
const cardDataFields: Record<CardType, DataField[]> = {
  unidad: [
    { key: "categoria", label: "Categoría", kind: "select", options: ["comandante", "basica", "especial", "apoyo", "pesada"] },
    { key: "tipo_unidad", label: "Tipo de unidad", kind: "select", options: ["Infantería", "Bestia", "Caballería", "Monstruo", "Máquina de asedio", "Carro de guerra"] },
    { key: "integrantes", label: "Integrantes", kind: "number" },
    { key: "heridas", label: "Heridas", kind: "number" },
    { key: "valor", label: "Valor", kind: "number" },
    { key: "velocidad", label: "Velocidad", kind: "number" },
    { key: "incrementos_ataque", label: "Incremento en ataque", kind: "select", options: ["", "Incremento a impacto", "Incremento a crítico"], optional: true },
    { key: "incrementos_defensa", label: "Incremento en defensa", kind: "select", options: ["", "Incremento a bloqueo"], optional: true },
  ],
  mejora: [
    { key: "tipo_mejora", label: "Tipo de mejora", kind: "text" },
    { key: "puede_agotar", label: "Puede agotar", kind: "boolean" },
    { key: "tiene_ciclo", label: "Tiene ciclo", kind: "boolean" },
    { key: "heridas_extra", label: "Heridas extra", kind: "number", optional: true },
  ],
  mando: [
    { key: "prioridad", label: "Prioridad", kind: "select", options: ["1", "2", "3", "4"] },
    { key: "ambito", label: "Ámbito", kind: "select", options: ["comun", "ejercito", "comandante", "acompanante"] },
    { key: "comandante_asociado", label: "Comandante asociado", kind: "text", optional: true },
    { key: "vuelve_a_mano", label: "Vuelve a la mano", kind: "boolean" },
  ],
  batalla_escaramuza: [
    { key: "modo", label: "Modo", kind: "select", options: ["escaramuza", "batalla", "ambos"] },
    { key: "subtipo", label: "Subtipo", kind: "select", options: ["mision", "condicion", "despliegue"] },
  ],
  [BATTLE_DECK_ASSOCIATED_CARD_TYPE]: [],
  defecto: [{ key: "unidad_asociada", label: "Unidad asociada", kind: "text" }],
};

function emptyCardData(type: CardType) {
  const data: Record<string, unknown> = Object.fromEntries(cardDataFields[type].filter((field) => !field.optional).map((field) => [
    field.key,
    field.kind === "boolean" ? false : field.kind === "list" ? [] : field.kind === "json" ? [] : field.kind === "number" ? 0 : field.options?.[0] ?? "",
  ]));
  if (type === "unidad") {
    data.palabras_clave = [];
    data.reglas_especiales = [];
    data.mejoras_slots = Object.fromEntries(UPGRADE_CATEGORIES.map(({ slug }) => [slug, 0]));
    data.armas = [];
    data.icono_url = "";
    data.tipo_dado_defensa = "blanco";
    data.depende_de = "";
    data.imposible_si = "";
    data.sequito = [];
    data.aliados_conveniencia = [];
    data.es_aliado = false;
    data.es_contrapartida = false;
    data.tiene_defecto = false;
    data.es_comandante_campo = false;
    data.solitario = false;
    data.mejoras_permitidas = [];
    data.equipo_obligatorio = null;
  }
  if (type === "mejora") {
    data.cambios_ranuras = {};
    data.aliados_conveniencia = [];
    data.incompatible_con = [];
    data.es_comandante_campo = false;
    data.sequito = [];
    data.icono_url = "";
    data.reglas_especiales = [];
    data.palabras_clave_que_anade = [];
    data.palabras_clave_que_pierde = [];
    data.reserva_ataque = [];
    data.descartable = false;
    data.equipo_obligatorio = null;
  }
  if (type === "mando") {
    data.reglas_especiales = [];
    data.icono_url = "";
  }
  if (type === "batalla_escaramuza") {
    data.icono_url = "";
    data.cartas_vinculadas = [];
  }
  if (type === BATTLE_DECK_ASSOCIATED_CARD_TYPE) data.icono_url = "";
  return data;
}

function dataText(field: DataField, value: unknown) {
  if (field.kind === "list") return Array.isArray(value) ? value.join("\n") : "";
  if (field.kind === "json") return JSON.stringify(value ?? [], null, 2);
  return value == null ? "" : String(value);
}

type CardForm = {
  nombre: string;
  es_unica: boolean;
  tipo_carta: CardType;
  faccion: string[];
  puntos: number;
  imagen_url: string;
  reglas_texto: string;
  datos: Record<string, unknown>;
};
const emptyCard: CardForm = {
  nombre: "",
  es_unica: false,
  tipo_carta: "unidad",
  faccion: [],
  puntos: 0,
  imagen_url: "",
  reglas_texto: "",
  datos: emptyCardData("unidad"),
};

function emptyCardForm(type: CardType): CardForm {
  return { ...emptyCard, tipo_carta: type, datos: emptyCardData(type) };
}

export function CardsTab({ supabase, fixedType }: Props & { fixedType?: CardType }) {
  const [cards, setCards] = useState<Card[]>([]);
  const [factions, setFactions] = useState<Army[]>([]);
  const [form, setForm] = useState<CardForm>(() => emptyCardForm(fixedType ?? "unidad"));
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [cardIconFile, setCardIconFile] = useState<File | null>(null);
  const [backImageFile, setBackImageFile] = useState<File | null>(null);
  const [upgradeSlotDrafts, setUpgradeSlotDrafts] = useState<Record<string, string>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [cardsLoaded, setCardsLoaded] = useState(false);
  const linkedEditId = useRef<string | null>(null);
  const { url: imagePreviewUrl, choose: chooseImagePreview } = useObjectUrl();
  const { url: cardIconPreviewUrl, choose: chooseCardIconPreview } = useObjectUrl();
  const { url: backImagePreviewUrl, choose: chooseBackImagePreview } = useObjectUrl();

  const load = useCallback(async () => {
    try {
      const [cardResult, factionResult] = await Promise.all([
        supabase.from("cartas").select("id,nombre,es_unica,tipo_carta,faccion,puntos,imagen_url,reglas_texto,datos").order("nombre"),
        supabase.from("facciones").select("id,nombre,slug,bando,icono_url,color_hex,descripcion,aliados").order("nombre"),
      ]);
      if (cardResult.error) setError(`No se pudieron cargar las cartas: ${getCardsPermissionHint(cardResult.error) ?? cardResult.error.message}`);
      else {
        setCards((cardResult.data ?? []) as Card[]);
        setCardsLoaded(true);
      }
      if (factionResult.error) setError(`No se pudieron cargar los ejércitos: ${factionResult.error.message}`);
      else setFactions((factionResult.data ?? []) as Army[]);
    } catch (loadError) {
      setError(`No se pudieron cargar las cartas: ${messageOf(loadError)}`);
    }
  }, [supabase]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const edit = useCallback((card: Card) => {
    const type = CARD_TYPES.includes(card.tipo_carta) ? card.tipo_carta : "unidad";
    if (fixedType && type !== fixedType) {
      setError(`Esta sección solo permite editar cartas de tipo «${CARD_TYPE_LABELS[fixedType]}».`);
      return;
    }
    const datos = { ...emptyCardData(type), ...card.datos };
    if (type === "unidad") {
      const savedSlots = getUpgradeSlotCounts(card.datos);
      if (Object.keys(savedSlots).length) datos.mejoras_slots = { ...getUpgradeSlotCounts(datos), ...savedSlots };
      datos.armas = parseUnitWeapons(card.datos.armas);
      datos.icono_url = Object.hasOwn(card.datos, "icono_url")
        ? typeof card.datos.icono_url === "string" ? card.datos.icono_url : ""
        : card.imagen_url ?? "";
      datos.tipo_dado_defensa = getDefenseDieColor(datos.tipo_dado_defensa);
      if (typeof datos.tipo_unidad !== "string" || !datos.tipo_unidad.trim()) datos.tipo_unidad = "Infantería";
    }
    if (type === "mejora") {
      datos.icono_url = typeof card.datos.icono_url === "string" ? card.datos.icono_url : "";
      datos.cambios_ranuras = getUpgradeSlotChanges(card.datos);
      datos.reserva_ataque = parseUnitWeapons(card.datos.reserva_ataque);
      const keywordChanges = getUpgradeKeywordChanges(card.datos);
      datos.palabras_clave_que_anade = keywordChanges.added;
      datos.palabras_clave_que_pierde = keywordChanges.lost;
    }
    if (type === "mando") {
      datos.icono_url = typeof card.datos.icono_url === "string" ? card.datos.icono_url : "";
      const associatedCommander = getAssociatedCommanderCard(
        card.datos,
        cards.filter(isCommanderUnit),
        card.faccion,
      );
      if (associatedCommander) {
        datos.comandante_asociado_id = associatedCommander.id;
        datos.comandante_asociado = associatedCommander.nombre;
      } else if (typeof datos.comandante_asociado_id !== "string") {
        datos.comandante_asociado_id = "";
      }
    }
    if (type === "unidad" || type === "mejora") datos.tiene_reverso = hasCardBack(card.datos);
    if (type === "mejora" && typeof datos.tipo_mejora === "string") {
      datos.tipo_mejora = findUpgradeCategory(datos.tipo_mejora)?.slug ?? datos.tipo_mejora;
    }
    setEditingId(card.id);
    setForm({ nombre: card.nombre, es_unica: card.es_unica, tipo_carta: type, faccion: getCardFactionSlugs(card.faccion), puntos: card.puntos, imagen_url: card.imagen_url ?? "", reglas_texto: card.reglas_texto ?? "", datos });
    setDrafts(Object.fromEntries(cardDataFields[type].map((field) => [field.key, dataText(field, card.datos?.[field.key])])));
    setImageFile(null);
    setCardIconFile(null);
    setBackImageFile(null);
    setUpgradeSlotDrafts({});
    chooseImagePreview(null);
    chooseCardIconPreview(null);
    chooseBackImagePreview(null);
    setError("");
    setSuccess("");
  }, [cards, chooseBackImagePreview, chooseCardIconPreview, chooseImagePreview, fixedType]);

  useEffect(() => {
    if (!cardsLoaded) return;
    const id = new URLSearchParams(window.location.search).get("edit");
    if (!id || linkedEditId.current === id) return;
    linkedEditId.current = id;
    const card = cards.find((item) => item.id === id);
    if (!card) {
      void Promise.resolve().then(() => setError("No se encontró la carta solicitada para editar."));
      return;
    }
    void Promise.resolve().then(() => edit(card));
  }, [cards, cardsLoaded, edit]);

  const visibleCards = useMemo(() => cards.filter((card) => {
    if (fixedType && card.tipo_carta !== fixedType) return false;
    const factionNames = getCardFactionSlugs(card.faccion)
      .map((slug) => factions.find((faction) => faction.slug === slug)?.nombre ?? slug);
    return `${card.nombre} ${card.tipo_carta} ${factionNames.join(" ")}`.toLowerCase().includes(query.toLowerCase());
  }), [cards, factions, fixedType, query]);
  const unitCards = useMemo(() => cards.filter((card) => card.tipo_carta === "unidad" && card.id !== editingId), [cards, editingId]);
  const battleCardChoices = useMemo(() => cards.filter((card) => card.tipo_carta === "batalla_escaramuza" && card.id !== editingId), [cards, editingId]);
  const commanderCards = useMemo(() => cards.filter(isCommanderUnit), [cards]);
  const conflictCards = useMemo(() => cards.filter((card) => card.id !== editingId), [cards, editingId]);
  const upgradeCards = useMemo(() => cards.filter((card) => card.tipo_carta === "mejora"), [cards]);
  const mandatoryUpgradeCards = upgradeCards.filter((card) => card.id !== editingId);
  const improvementRelationCards = useMemo(
    () => cards.filter((card) => (card.tipo_carta === "unidad" || card.tipo_carta === "mejora") && card.id !== editingId),
    [cards, editingId],
  );
  const permittedUpgradeIds = Array.isArray(form.datos.mejoras_permitidas)
    ? form.datos.mejoras_permitidas.filter((value): value is string => typeof value === "string")
    : [];
  const entourageIds = Array.isArray(form.datos.sequito)
    ? [...new Set(form.datos.sequito.filter((value): value is string => typeof value === "string"))]
    : typeof form.datos.sequito === "string" && form.datos.sequito.trim()
      ? [form.datos.sequito.trim()]
      : [];
  const entourageCards = cards.filter((card) => card.tipo_carta === "unidad" || card.tipo_carta === "mejora");
  const convenienceAllyUnitIds = [...new Set(getConvenienceAllyUnitIds(form.datos.aliados_conveniencia)
    .filter((unitId) => unitId !== editingId)
    .filter((unitId) => !cards.some((card) => card.id === unitId) || cards.some((card) => card.id === unitId && card.tipo_carta === "unidad")))];
  const hasLegacyConvenienceAllies = form.datos.aliados_conveniencia === true ||
    form.datos.aliados_conveniencia_legacy === true;
  const specialRuleIds = Array.isArray(form.datos.reglas_especiales)
    ? form.datos.reglas_especiales.filter((value): value is string => typeof value === "string")
    : typeof form.datos.reglas_especiales === "string" && form.datos.reglas_especiales.trim()
      ? [form.datos.reglas_especiales.trim()]
      : [];
  const reverseSpecialRuleIds = Array.isArray(form.datos.reglas_especiales_reverso)
    ? form.datos.reglas_especiales_reverso.filter((value): value is string => typeof value === "string")
    : [];
  const incompatibleCardIds = Array.isArray(form.datos.incompatible_con)
    ? [...new Set(form.datos.incompatible_con.filter((value): value is string => typeof value === "string"))]
    : [];
  const upgradeSlotChanges = getUpgradeSlotChanges(form.datos);
  const upgradeSlotCategories = [
    ...UPGRADE_CATEGORIES,
    ...Object.keys(upgradeSlotChanges)
      .filter((slug) => !UPGRADE_CATEGORIES.some((category) => category.slug === slug))
      .map((slug) => ({ slug, label: slug.replaceAll("-", " ") })),
  ];
  const keywordValues = normalizeKeywordValues(form.datos.palabras_clave);
  const improvementKeywordChanges = getUpgradeKeywordChanges(form.datos);
  const savedCardIconUrl = typeof form.datos.icono_url === "string" ? form.datos.icono_url : "";
  const linkedBattleCardIds = Array.isArray(form.datos.cartas_vinculadas)
    ? [...new Set(form.datos.cartas_vinculadas.filter((value): value is string => typeof value === "string"))]
    : [];
  const savedBackImageUrl = typeof form.datos.reverso_url === "string" ? form.datos.reverso_url : "";
  const improvementType = typeof form.datos.tipo_mejora === "string" ? form.datos.tipo_mejora : "";
  const improvementTypeCategory = findUpgradeCategory(improvementType);
  const defaultImprovementIconUrl = improvementTypeCategory ? `/iconos/mejoras/${improvementTypeCategory.slug}.png` : null;

  function reset() {
    setEditingId(null);
    setForm(emptyCardForm(fixedType ?? "unidad"));
    setDrafts({});
    setImageFile(null);
    setCardIconFile(null);
    setBackImageFile(null);
    setUpgradeSlotDrafts({});
    chooseImagePreview(null);
    chooseCardIconPreview(null);
    chooseBackImagePreview(null);
  }

  function toggleFaction(slug: string) {
    setForm((current) => ({
      ...current,
      faccion: current.faccion.includes(slug)
        ? current.faccion.filter((selected) => selected !== slug)
        : [...current.faccion, slug],
    }));
  }

  function changeType(type: CardType) {
    setForm({ ...form, tipo_carta: type, datos: emptyCardData(type) });
    setDrafts({});
    setUpgradeSlotDrafts({});
    setCardIconFile(null);
    chooseCardIconPreview(null);
    setBackImageFile(null);
    chooseBackImagePreview(null);
  }

  function updateField(field: DataField, value: unknown) {
    setForm({ ...form, datos: { ...form.datos, [field.key]: value } });
  }

  function updateDataValue(key: string, value: unknown) {
    setForm((current) => ({ ...current, datos: { ...current.datos, [key]: value } }));
  }

  function updateConvenienceAllyUnits(values: string[]) {
    const next = [...new Set(values.filter((unitId) =>
      unitId !== editingId &&
      (!cards.some((card) => card.id === unitId) || cards.some((card) => card.id === unitId && card.tipo_carta === "unidad")),
    ))];
    setForm((current) => ({
      ...current,
      datos: { ...current.datos, aliados_conveniencia: next, aliados_conveniencia_legacy: false },
    }));
  }

  function setHasBack(enabled: boolean) {
    setForm((current) => {
      const datos: Record<string, unknown> = { ...current.datos, tiene_reverso: enabled };
      if (!enabled) {
        for (const key of ["reverso_url", "armas_reverso", "reglas_especiales_reverso", "reverso_texto", "texto_reverso", "reglas_reverso", "reverso_reglas"]) {
          delete datos[key];
        }
      }
      return { ...current, datos };
    });
    if (!enabled) {
      setBackImageFile(null);
      chooseBackImagePreview(null);
    }
  }

  function updateUpgradeSlots(slug: string, value: number) {
    const counts = { ...getUpgradeSlotCounts(form.datos), [slug]: Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0 };
    const legacySlots = Object.entries(counts).flatMap(([slotSlug, count]) => Array.from({ length: count }, () => slotSlug));
    setForm({ ...form, datos: { ...form.datos, mejoras_slots: counts, ranuras_mejora: legacySlots } });
  }

  function updateUpgradeSlotChange(slug: string, value: number) {
    setForm((current) => {
      const changes = getUpgradeSlotChanges(current.datos);
      if (value === 0) delete changes[slug];
      else changes[slug] = Number.isFinite(value) ? Math.trunc(value) : 0;
      return { ...current, datos: { ...current.datos, cambios_ranuras: changes } };
    });
  }

  function updateUpgradeSlotDraft(slug: string, value: string) {
    if (!/^-?\d*$/.test(value)) return;
    setUpgradeSlotDrafts((current) => ({ ...current, [slug]: value }));
    if (value !== "-") updateUpgradeSlotChange(slug, Number(value) || 0);
  }

  function commitUpgradeSlotDraft(slug: string) {
    if (upgradeSlotDrafts[slug] === "-") updateUpgradeSlotChange(slug, 0);
    setUpgradeSlotDrafts((current) => {
      const next = { ...current };
      delete next[slug];
      return next;
    });
  }

  function parseData() {
    const parsed: Record<string, unknown> = form.tipo_carta === BATTLE_DECK_ASSOCIATED_CARD_TYPE
      ? {}
      : { ...form.datos };
    const weaponValues = form.tipo_carta === "unidad"
      ? [form.datos.armas, ...(form.datos.tiene_reverso === true ? [form.datos.armas_reverso] : [])]
      : form.tipo_carta === "mejora" ? [form.datos.reserva_ataque] : [];
    if (weaponValues.some((value) =>
      parseUnitWeapons(value).some((weapon) => weapon.tipo_ataque === "Ataque a distancia" && weapon.alcance_min > weapon.alcance_max),
    )) {
      throw new Error("El alcance mínimo de un ataque a distancia no puede superar al máximo.");
    }
    if (form.tipo_carta === "unidad") {
      const slotCounts = getUpgradeSlotCounts(form.datos);
      parsed.mejoras_slots = slotCounts;
      parsed.ranuras_mejora = Object.entries(slotCounts).flatMap(([slug, count]) => Array.from({ length: count }, () => slug));
      parsed.armas = serializeUnitWeapons(form.datos.armas);
      parsed.icono_url = typeof form.datos.icono_url === "string" && form.datos.icono_url.trim() ? form.datos.icono_url.trim() : null;
      parsed.defensa = null;
      parsed.depende_de = typeof form.datos.depende_de === "string" && form.datos.depende_de ? form.datos.depende_de : null;
      parsed.imposible_si = typeof form.datos.imposible_si === "string" && form.datos.imposible_si ? form.datos.imposible_si : null;
      parsed.sequito = entourageIds;
      parsed.aliados_conveniencia = convenienceAllyUnitIds;
      if (hasLegacyConvenienceAllies) parsed.aliados_conveniencia_legacy = true;
      else delete parsed.aliados_conveniencia_legacy;
      parsed.es_aliado = Boolean(form.datos.es_aliado);
      parsed.es_contrapartida = Boolean(form.datos.es_contrapartida);
      parsed.tiene_defecto = Boolean(form.datos.tiene_defecto);
      parsed.es_comandante_campo = Boolean(form.datos.es_comandante_campo);
      parsed.solitario = form.datos.solitario === true;
      if (form.es_unica) {
        const limit = Number(form.datos.max_copias);
        parsed.max_copias = Number.isFinite(limit) && limit >= 1 ? Math.floor(limit) : 1;
      } else {
        delete parsed.max_copias;
      }
      parsed.mejoras_permitidas = Array.isArray(form.datos.mejoras_permitidas)
        ? form.datos.mejoras_permitidas.filter((value): value is string => typeof value === "string")
        : [];
      parsed.palabras_clave = keywordValues;
      const mandatoryEquipment = getMandatoryEquipment({ equipo_obligatorio: form.datos.equipo_obligatorio });
      parsed.equipo_obligatorio = mandatoryEquipment?.valores.length ? mandatoryEquipment : null;
      if (Array.isArray(form.datos.reglas_especiales)) {
        parsed.reglas_especiales = [...new Set(specialRuleIds)];
      }
    }
    if (form.tipo_carta === "mejora") {
      const slotChanges = getUpgradeSlotChanges(form.datos);
      parsed.icono_url = typeof form.datos.icono_url === "string" && form.datos.icono_url.trim() ? form.datos.icono_url.trim() : null;
      parsed.cambios_ranuras = slotChanges;
      parsed.otorga_ranuras = Object.entries(slotChanges).flatMap(([slug, count]) =>
        Array.from({ length: Math.max(0, count) }, () => slug),
      );
      parsed.aliados_conveniencia = convenienceAllyUnitIds;
      if (hasLegacyConvenienceAllies) parsed.aliados_conveniencia_legacy = true;
      else delete parsed.aliados_conveniencia_legacy;
      parsed.incompatible_con = incompatibleCardIds;
      parsed.es_comandante_campo = form.datos.es_comandante_campo === true;
      parsed.sequito = entourageIds;
      parsed.reglas_especiales = [...new Set(specialRuleIds)];
      parsed.palabras_clave_que_anade = improvementKeywordChanges.added;
      parsed.palabras_clave_que_pierde = improvementKeywordChanges.lost;
      parsed.palabras_clave = improvementKeywordChanges.added;
      parsed.reserva_ataque = serializeUnitWeapons(form.datos.reserva_ataque);
      parsed.descartable = form.datos.descartable === true;
      const mandatoryEquipment = getMandatoryEquipment({ equipo_obligatorio: form.datos.equipo_obligatorio });
      parsed.equipo_obligatorio = mandatoryEquipment?.valores.length ? mandatoryEquipment : null;
    }
    if (form.tipo_carta === "mando") {
      parsed.icono_url = typeof form.datos.icono_url === "string" && form.datos.icono_url.trim() ? form.datos.icono_url.trim() : null;
      parsed.reglas_especiales = [...new Set(specialRuleIds)];
      const associatedCommanderId = typeof form.datos.comandante_asociado_id === "string"
        ? form.datos.comandante_asociado_id.trim()
        : "";
      if (associatedCommanderId) parsed.comandante_asociado_id = associatedCommanderId;
      else delete parsed.comandante_asociado_id;
    }
    if (form.tipo_carta === "batalla_escaramuza") {
      parsed.icono_url = typeof form.datos.icono_url === "string" && form.datos.icono_url.trim() ? form.datos.icono_url.trim() : null;
      parsed.cartas_vinculadas = linkedBattleCardIds;
      for (const legacyField of ["puntos", "faccion", "bando", "reglas", "reglas_texto", "reglas_preparacion"]) {
        delete parsed[legacyField];
      }
    }
    if (form.tipo_carta === BATTLE_DECK_ASSOCIATED_CARD_TYPE) {
      parsed.icono_url = typeof form.datos.icono_url === "string" && form.datos.icono_url.trim()
        ? form.datos.icono_url.trim()
        : null;
    }
    if (form.tipo_carta === "unidad" || form.tipo_carta === "mejora") {
      if (form.datos.tiene_reverso === true) {
        parsed.tiene_reverso = true;
        if (form.tipo_carta === "unidad") {
          parsed.armas_reverso = serializeUnitWeapons(form.datos.armas_reverso);
          parsed.reglas_especiales_reverso = [...new Set(reverseSpecialRuleIds)];
        }
      } else {
        parsed.tiene_reverso = false;
        for (const key of ["reverso_url", "armas_reverso", "reglas_especiales_reverso", "reverso_texto", "texto_reverso", "reglas_reverso", "reverso_reglas"]) {
          delete parsed[key];
        }
      }
    }
    for (const field of cardDataFields[form.tipo_carta]) {
      const draft = drafts[field.key];
      if (field.kind === "list") {
        const values = (draft ?? dataText(field, form.datos[field.key])).split("\n").map((item) => item.trim()).filter(Boolean);
        if (values.length || !field.optional) parsed[field.key] = values;
        else delete parsed[field.key];
      } else if (field.kind === "json") {
        const text = draft ?? dataText(field, form.datos[field.key]);
        if (!text.trim() && field.optional) {
          delete parsed[field.key];
          continue;
        }
        try {
          parsed[field.key] = JSON.parse(text || "[]");
        } catch {
          throw new Error(`El campo «${field.label}» debe ser JSON válido.`);
        }
      } else {
        const value = form.datos[field.key];
        if (field.optional && (value === "" || value == null)) {
          delete parsed[field.key];
          continue;
        }
        parsed[field.key] = field.kind === "number" ? Number(value || 0) : value;
      }
    }
    return parsed;
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setSuccess("");
    const uploadedPaths: string[] = [];
    try {
      const datos = parseData();
      if (form.tipo_carta === "mejora" && (typeof datos.tipo_mejora !== "string" || !datos.tipo_mejora.trim())) {
        throw new Error("Selecciona un tipo de mejora.");
      }
      let imagen_url = form.imagen_url || null;
      if (form.tipo_carta === "unidad" || form.tipo_carta === "mejora") {
        if (datos.tiene_reverso === true) {
          let reverso_url = typeof datos.reverso_url === "string" && datos.reverso_url.trim() ? datos.reverso_url.trim() : null;
          if (backImageFile) {
            reverso_url = await uploadImage(supabase, backImageFile, "cartas/reversos");
            const backImagePath = new URL(reverso_url).pathname.split(`/${bucketName}/`)[1];
            if (backImagePath) uploadedPaths.push(decodeURIComponent(backImagePath));
          }
          datos.reverso_url = reverso_url;
        }
      }
      if ((form.tipo_carta === "unidad" || form.tipo_carta === "mejora" || form.tipo_carta === "mando" || form.tipo_carta === "batalla_escaramuza" || form.tipo_carta === BATTLE_DECK_ASSOCIATED_CARD_TYPE) && cardIconFile) {
        const iconUrl = await uploadImage(supabase, cardIconFile, "cartas/iconos");
        const iconPath = new URL(iconUrl).pathname.split(`/${bucketName}/`)[1];
        if (iconPath) uploadedPaths.push(decodeURIComponent(iconPath));
        datos.icono_url = iconUrl;
      }
      if (imageFile) {
        imagen_url = await uploadImage(supabase, imageFile, "cartas");
        const imagePath = new URL(imagen_url).pathname.split(`/${bucketName}/`)[1];
        if (imagePath) uploadedPaths.push(decodeURIComponent(imagePath));
      }
      const isScenarioCard = form.tipo_carta === "batalla_escaramuza";
      const isBattleDeckAssociatedCard = form.tipo_carta === BATTLE_DECK_ASSOCIATED_CARD_TYPE;
      const payload = {
        nombre: form.nombre.trim(),
        es_unica: isScenarioCard || isBattleDeckAssociatedCard ? false : form.es_unica,
        tipo_carta: form.tipo_carta,
        faccion: isScenarioCard || isBattleDeckAssociatedCard || !form.faccion.length ? null : JSON.stringify(form.faccion),
        puntos: form.tipo_carta === "mando" || isScenarioCard || isBattleDeckAssociatedCard ? 0 : Number(form.puntos),
        imagen_url,
        reglas_texto: isScenarioCard || isBattleDeckAssociatedCard ? null : form.reglas_texto || null,
        datos,
      };
      const result = editingId
        ? await supabase.from("cartas").update(payload).eq("id", editingId)
        : await supabase.from("cartas").insert(payload);
      if (result.error) throw new Error(getCardsPermissionHint(result.error) ?? result.error.message);
      const wasEditing = Boolean(editingId);
      reset();
      setSuccess(wasEditing ? "Carta actualizada." : "Carta creada.");
      await load();
    } catch (saveError) {
      let saveMessage = messageOf(saveError);
      if (uploadedPaths.length) {
        try {
          const { error: cleanupError } = await supabase.storage.from(bucketName).remove(uploadedPaths);
          if (cleanupError) saveMessage += ` Tampoco se pudieron limpiar las imágenes subidas: ${cleanupError.message}`;
        } catch (cleanupError) {
          saveMessage += ` Tampoco se pudieron limpiar las imágenes subidas: ${messageOf(cleanupError)}`;
        }
      }
      setError(`No se pudo guardar la carta: ${saveMessage}`);
    } finally {
      setBusy(false);
    }
  }

  async function remove(card: Card) {
    if (!window.confirm(`¿Borrar la carta ${card.nombre}?`)) return;
    try {
      const { error: deleteError } = await supabase.from("cartas").delete().eq("id", card.id);
      if (deleteError) setError(`No se pudo borrar: ${getCardsPermissionHint(deleteError) ?? deleteError.message}`);
      else {
        if (editingId === card.id) reset();
        setSuccess("Carta borrada.");
        await load();
      }
    } catch (deleteError) {
      setError(`No se pudo borrar la carta: ${messageOf(deleteError)}`);
    }
  }

  return (
    <div className="grid items-start gap-8 xl:grid-cols-[minmax(340px,0.9fr)_minmax(0,1.1fr)]">
      <section className="border border-[#a58b55]/30 bg-[#1a1915] p-6">
        <h2 className="font-serif text-2xl text-[#e5d4ad]">{editingId ? "Editar carta" : "Crear carta"}</h2>
        <form onSubmit={save} className="mt-5 space-y-4">
          <label className="block text-sm text-[#c8bea9]">Nombre<input required value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} className={fieldClass} /></label>
          {form.tipo_carta !== "batalla_escaramuza" && form.tipo_carta !== BATTLE_DECK_ASSOCIATED_CARD_TYPE && <div className="flex flex-wrap items-end gap-4">
            <label className="flex items-center gap-3 py-3 text-sm text-[#c8bea9]"><input type="checkbox" checked={form.es_unica} onChange={(event) => {
              const checked = event.target.checked;
              setForm((current) => ({
                ...current,
                es_unica: checked,
                datos: checked && !(Number(current.datos.max_copias) >= 1)
                  ? { ...current.datos, max_copias: 1 }
                  : current.datos,
              }));
            }} />Carta única (*).</label>
            {form.tipo_carta === "unidad" && form.es_unica && <label className="block min-w-36 text-sm text-[#c8bea9]">Máximo de copias<input type="number" min="1" step="1" value={Math.max(1, Math.floor(Number(form.datos.max_copias) || 1))} onChange={(event) => updateDataValue("max_copias", Math.max(1, Math.floor(Number(event.target.value) || 1)))} className={fieldClass} /></label>}
          </div>}
          {fixedType
            ? <p className="text-sm text-[#c8bea9]">Tipo de carta: <span className="text-[#d5b875]">{CARD_TYPE_LABELS[fixedType]}</span></p>
            : <label className="block text-sm text-[#c8bea9]">Tipo de carta<select value={form.tipo_carta} onChange={(e) => changeType(e.target.value as CardType)} className={fieldClass}>{CARD_TYPES.map((type) => <option key={type} value={type}>{CARD_TYPE_LABELS[type]}</option>)}</select></label>}
          {form.tipo_carta !== "batalla_escaramuza" && form.tipo_carta !== BATTLE_DECK_ASSOCIATED_CARD_TYPE && <div className="flex items-end gap-3">
            <fieldset className="min-w-0 flex-1 text-sm text-[#c8bea9]">
              <legend>Ejércitos</legend>
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="button" aria-pressed={form.faccion.length === 0} onClick={() => setForm((current) => ({ ...current, faccion: [] }))} className={`border px-3 py-2 text-left ${form.faccion.length === 0 ? "border-[#d5b875] bg-[#29261f] text-[#e2c47e]" : "border-[#a58b55]/30 hover:border-[#d5b875]"}`}>Común / Sin ejército</button>
                {factions.map((faction) => <button key={faction.id} type="button" aria-pressed={form.faccion.includes(faction.slug)} onClick={() => toggleFaction(faction.slug)} className={`border px-3 py-2 text-left ${form.faccion.includes(faction.slug) ? "border-[#d5b875] bg-[#29261f] text-[#e2c47e]" : "border-[#a58b55]/30 hover:border-[#d5b875]"}`}>{faction.nombre}</button>)}
              </div>
              <span className="mt-1 block text-xs text-[#817967]">Selecciona uno o varios ejércitos; elige común para quitar la adscripción.</span>
            </fieldset>
          </div>}
          {form.tipo_carta !== "mando" && form.tipo_carta !== "batalla_escaramuza" && form.tipo_carta !== BATTLE_DECK_ASSOCIATED_CARD_TYPE && <label className="block text-sm text-[#c8bea9]">Puntos<input type="number" min="0" step="1" value={form.puntos} onChange={(e) => setForm({ ...form, puntos: Number(e.target.value) })} className={fieldClass} /></label>}
          {(form.tipo_carta === "unidad" || form.tipo_carta === "mejora" || form.tipo_carta === "mando" || form.tipo_carta === "batalla_escaramuza" || form.tipo_carta === BATTLE_DECK_ASSOCIATED_CARD_TYPE) && <CardIconEditor
            label={form.tipo_carta === "unidad" ? "Icono de unidad" : form.tipo_carta === "mejora" ? "Icono de mejora" : form.tipo_carta === "mando" ? "Icono de mando" : form.tipo_carta === BATTLE_DECK_ASSOCIATED_CARD_TYPE ? "Icono circular" : "Icono de escenario"}
            value={savedCardIconUrl}
            previewUrl={cardIconPreviewUrl}
            fallbackUrl={form.tipo_carta === "mejora" ? defaultImprovementIconUrl : null}
            sourceUrl={imagePreviewUrl ?? (form.imagen_url || null)}
            onUrlChange={(url) => { setCardIconFile(null); chooseCardIconPreview(null); updateDataValue("icono_url", url); }}
            onFileChange={(file) => { setCardIconFile(file); chooseCardIconPreview(file); }}
          />}
          {form.tipo_carta === BATTLE_DECK_ASSOCIATED_CARD_TYPE ? <>
            <label className="block text-sm text-[#c8bea9]">Imagen de carta · URL<input value={form.imagen_url} onChange={(e) => { setImageFile(null); chooseImagePreview(null); setForm({ ...form, imagen_url: e.target.value }); }} className={fieldClass} /></label>
            <label className="block text-sm text-[#c8bea9]">Imagen de carta · Subir archivo<input type="file" accept="image/*" onChange={(e) => { const file = e.target.files?.[0] ?? null; setImageFile(file); chooseImagePreview(file); }} className={fieldClass} /></label>
            {(imagePreviewUrl || form.imagen_url) && <div className="flex justify-center border border-[#a58b55]/25 bg-[#1a1915] p-3"><CardImageViewer frontUrl={imagePreviewUrl ?? form.imagen_url} cardName={form.nombre || "Carta"} cardType={form.tipo_carta} cardData={form.datos} className="h-48 w-auto max-w-full" /></div>}
          </> : form.tipo_carta === "unidad" ? <>
            <section className="space-y-3 border-t border-[#a58b55]/20 pt-4">
              <h3 className="font-serif text-lg text-[#d5b875]">Imagen de carta</h3>
              <label className="block text-sm text-[#c8bea9]">URL de la carta<input value={form.imagen_url} onChange={(e) => { setImageFile(null); chooseImagePreview(null); setForm({ ...form, imagen_url: e.target.value }); }} className={fieldClass} /></label>
              <label className="block text-sm text-[#c8bea9]">Subir imagen de carta<input type="file" accept="image/*" onChange={(e) => { const file = e.target.files?.[0] ?? null; setImageFile(file); chooseImagePreview(file); }} className={fieldClass} /></label>
              {(imagePreviewUrl || form.imagen_url) && <div className="flex justify-center border border-[#a58b55]/25 bg-[#1a1915] p-3"><CardImageViewer frontUrl={imagePreviewUrl ?? form.imagen_url} cardName={form.nombre || "Carta"} cardType={form.tipo_carta} cardData={form.datos} className="h-48 w-auto max-w-full" /></div>}
            </section>
          </> : <>
            <label className="block text-sm text-[#c8bea9]">Imagen URL<input value={form.imagen_url} onChange={(e) => { setImageFile(null); chooseImagePreview(null); setForm({ ...form, imagen_url: e.target.value }); }} className={fieldClass} /></label>
            <label className="block text-sm text-[#c8bea9]">Subir imagen<input type="file" accept="image/*" onChange={(e) => { const file = e.target.files?.[0] ?? null; setImageFile(file); chooseImagePreview(file); }} className={fieldClass} /></label>
            {(imagePreviewUrl || form.imagen_url) && <div className="flex justify-center border border-[#a58b55]/25 bg-[#1a1915] p-3"><CardImageViewer frontUrl={imagePreviewUrl ?? form.imagen_url} cardName={form.nombre || "Carta"} cardType={form.tipo_carta} cardData={form.datos} className="h-48 w-auto max-w-full" /></div>}
          </>}
          {(form.tipo_carta === "unidad" || form.tipo_carta === "mejora") && <section className="space-y-3 border-t border-[#a58b55]/20 pt-4">
            <label className="flex items-center gap-3 text-sm text-[#c8bea9]">
              <input type="checkbox" checked={form.datos.tiene_reverso === true} onChange={(event) => setHasBack(event.target.checked)} />
              <span className="font-serif text-lg text-[#d5b875]">Tiene parte trasera</span>
            </label>
            {form.datos.tiene_reverso === true && <>
              <label className="block text-sm text-[#c8bea9]">URL del reverso<input value={savedBackImageUrl} onChange={(e) => { setBackImageFile(null); chooseBackImagePreview(null); updateDataValue("reverso_url", e.target.value); }} className={fieldClass} /></label>
              <label className="block text-sm text-[#c8bea9]">Subir reverso<input type="file" accept="image/*" onChange={(e) => { const file = e.target.files?.[0] ?? null; setBackImageFile(file); chooseBackImagePreview(file); }} className={fieldClass} /></label>
              {(backImagePreviewUrl || savedBackImageUrl) && <div className="flex justify-center border border-[#a58b55]/25 bg-[#1a1915] p-3"><CardImageViewer frontUrl={backImagePreviewUrl ?? savedBackImageUrl} cardName={`${form.nombre || "Carta"} (reverso)`} cardType={form.tipo_carta} cardData={form.datos} className="h-48 w-auto max-w-full" /></div>}
              {form.tipo_carta === "unidad" && <>
                <UnitWeaponsEditor title="Armas del reverso" value={form.datos.armas_reverso} onChange={(weapons) => updateDataValue("armas_reverso", weapons)} />
                <SpecialRulesPicker selectedIds={reverseSpecialRuleIds} onChange={(ruleIds) => updateDataValue("reglas_especiales_reverso", ruleIds)} title="Reglas especiales del reverso" />
              </>}
            </>}
          </section>}
          {form.tipo_carta !== "mando" && form.tipo_carta !== "batalla_escaramuza" && form.tipo_carta !== BATTLE_DECK_ASSOCIATED_CARD_TYPE && <label className="block text-sm text-[#c8bea9]">Reglas<textarea rows={3} value={form.reglas_texto} onChange={(e) => setForm({ ...form, reglas_texto: e.target.value })} className={fieldClass} /></label>}
          {form.tipo_carta !== BATTLE_DECK_ASSOCIATED_CARD_TYPE && <fieldset className="space-y-4 border-t border-[#a58b55]/20 pt-4"><legend className="px-2 font-serif text-lg text-[#d5b875]">Datos de {CARD_TYPE_LABELS[form.tipo_carta]}</legend>
            {cardDataFields[form.tipo_carta].map((field) => field.key === "categoria" ? (
              <div key={field.key} className="text-sm text-[#c8bea9]">
                <p>{field.label}</p>
                <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {UNIT_CATEGORIES.map((category) => <button key={category.id} type="button" aria-pressed={form.datos.categoria === category.id} onClick={() => updateField(field, category.id)} className={`flex items-center gap-3 border p-3 text-left transition ${form.datos.categoria === category.id ? "border-[#d5b875] bg-[#29261f] text-[#e2c47e]" : "border-[#a58b55]/30 text-[#c8bea9] hover:border-[#a58b55]"}`}><FallbackIcon src={`/iconos/categorias/${CATEGORY_ICON_SLUGS[category.id]}.png`} fallback={category.label.slice(0, 1)} className="h-11 w-11" /><span>{category.label}</span></button>)}
                </div>
              </div>
            ) : field.key === "tipo_mejora" ? (
              <div key={field.key} className="text-sm text-[#c8bea9]"><span>{field.label}</span><UpgradeTypeDropdown value={String(form.datos.tipo_mejora ?? "")} onChange={(value) => updateField(field, value)} /></div>
            ) : field.key === "comandante_asociado" ? (() => {
              const associatedCommander = getAssociatedCommanderCard(form.datos, commanderCards, form.faccion);
              const savedCommanderId = typeof form.datos.comandante_asociado_id === "string" ? form.datos.comandante_asociado_id : "";
              const savedCommanderName = typeof form.datos.comandante_asociado === "string" ? form.datos.comandante_asociado : "";
              const legacyValue = !associatedCommander && (savedCommanderName || savedCommanderId)
                ? `legacy:${savedCommanderId || savedCommanderName}`
                : "";
              const selectedValue = associatedCommander?.id ?? legacyValue;
              return <label key={field.key} className="block text-sm text-[#c8bea9]">{field.label}
                <select value={selectedValue} onChange={(event) => {
                  const commander = commanderCards.find((candidate) => candidate.id === event.target.value);
                  if (commander) {
                    updateDataValue("comandante_asociado_id", commander.id);
                    updateDataValue("comandante_asociado", commander.nombre);
                  } else if (!event.target.value) {
                    updateDataValue("comandante_asociado_id", "");
                    updateDataValue("comandante_asociado", "");
                  }
                }} className={fieldClass}>
                  <option value="">Ninguno / Genérico</option>
                  {legacyValue && <option value={legacyValue}>Mantener valor actual: {savedCommanderName || `ID ${savedCommanderId}`}</option>}
                  {commanderCards.map((commander) => {
                    const commanderFactions = getCardFactionSlugs(commander.faccion)
                      .map((slug) => factions.find((faction) => faction.slug === slug)?.nombre ?? slug);
                    return <option key={commander.id} value={commander.id}>{commander.nombre}{commanderFactions.length ? ` · ${commanderFactions.join(", ")}` : ""}</option>;
                  })}
                </select>
                <span className="mt-1 block text-xs text-[#817967]">Solo aparecen unidades de categoría comandante. Los valores antiguos sin coincidencia se conservan hasta que elijas otro.</span>
              </label>;
            })(            ) : <label key={field.key} className="block text-sm text-[#c8bea9]">{field.key === "valor" && form.tipo_carta === "unidad" ? getUnitValueLabel(form.datos) : field.label}{field.kind === "boolean" ? <input type="checkbox" checked={Boolean(form.datos[field.key])} onChange={(e) => updateField(field, e.target.checked)} className="ml-3" /> : field.kind === "select" ? <select required={!field.optional} value={String(form.datos[field.key] ?? field.options?.[0] ?? "")} onChange={(e) => updateField(field, field.key === "prioridad" ? Number(e.target.value) : e.target.value)} className={fieldClass}>{typeof form.datos[field.key] === "string" && String(form.datos[field.key]).length > 0 && !field.options?.includes(String(form.datos[field.key])) && <option value={String(form.datos[field.key])}>Mantener valor existente: {String(form.datos[field.key])}</option>}{field.options?.map((option) => <option key={option} value={option}>{option || "Vacío"}</option>)}</select> : field.kind === "textarea" || field.kind === "list" || field.kind === "json" ? <textarea rows={field.kind === "json" ? 6 : 3} required={!field.optional && field.kind !== "list" && field.kind !== "json"} value={drafts[field.key] ?? dataText(field, form.datos[field.key])} onChange={(e) => setDrafts({ ...drafts, [field.key]: e.target.value })} className={fieldClass} placeholder={field.kind === "list" ? "Una entrada por línea" : field.kind === "json" ? "[]" : undefined} /> : <input type={field.kind} min={field.kind === "number" ? 0 : undefined} required={!field.optional} value={String(form.datos[field.key] ?? "")} onChange={(e) => updateField(field, field.kind === "number" ? (e.target.value === "" ? "" : Number(e.target.value)) : e.target.value)} className={fieldClass} />}</label>)}
            {form.tipo_carta === "batalla_escaramuza" && <SearchableCardMultiSelect
              cards={battleCardChoices}
              selectedIds={linkedBattleCardIds}
              onChange={(values) => updateDataValue("cartas_vinculadas", values)}
              label="Cartas de escenario vinculadas"
              description="Vincula otras cartas de objetivo, despliegue o condición relacionadas con esta carta."
              searchPlaceholder="Buscar cartas de escenario..."
              emptyLabel="Sin cartas vinculadas"
              clearLabel="Quitar todos los vínculos"
            />}
            {form.tipo_carta === "unidad" && <>
              <section className="space-y-2 border-t border-[#a58b55]/20 pt-4">
                <h3 className="font-serif text-lg text-[#d5b875]">Dado de defensa</h3>
                <div role="group" aria-label="Tipo de dado de defensa" className="flex flex-wrap gap-3">
                  {(["blanco", "rojo"] as const).map((color) => <button key={color} type="button" aria-label={`Dado ${color}`} aria-pressed={getDefenseDieColor(form.datos.tipo_dado_defensa) === color} onClick={() => updateDataValue("tipo_dado_defensa", color)} className={`inline-flex items-center gap-2 border px-3 py-2 text-sm ${getDefenseDieColor(form.datos.tipo_dado_defensa) === color ? "border-[#d5b875] bg-[#29261f] text-[#e2c47e]" : "border-[#a58b55]/30 text-[#c8bea9]"}`}>
                    <DieMarker color={color} shape="cuadrado" decorative />
                    {color === "blanco" ? "Blanco" : "Rojo"}
                  </button>)}
                </div>
              </section>
              <UnitWeaponsEditor title="Armas" value={form.datos.armas} onChange={(weapons) => updateDataValue("armas", weapons)} />
              <section className="space-y-4 border-t border-[#a58b55]/20 pt-4">
                <h3 className="font-serif text-lg text-[#d5b875]">Reglas de inclusión</h3>
                <div className="grid gap-4 md:grid-cols-2">
                  <SearchableCardDropdown label="Depende de" value={String(form.datos.depende_de ?? "")} cards={unitCards} placeholder="No depende de otra unidad" onChange={(value) => updateDataValue("depende_de", value)} />
                  <SearchableCardDropdown label="Imposible si" value={String(form.datos.imposible_si ?? "")} cards={conflictCards} placeholder="Sin incompatibilidad" onChange={(value) => updateDataValue("imposible_si", value)} />
                </div>
                <SearchableCardMultiSelect
                  cards={entourageCards}
                  selectedIds={entourageIds}
                  onChange={(values) => updateDataValue("sequito", values)}
                  label="Séquito"
                  description="Selecciona las cartas de unidad o mejora que forman parte de este séquito."
                  searchPlaceholder="Buscar unidades y mejoras..."
                  emptyLabel="Sin cartas seleccionadas"
                  clearLabel="Quitar todas las cartas del séquito"
                />
                <SearchableUnitMultiSelect
                  units={unitCards}
                  factions={factions}
                  selectedIds={convenienceAllyUnitIds}
                  onChange={updateConvenienceAllyUnits}
                  excludeId={form.tipo_carta === "unidad" ? editingId : null}
                  label="Aliados de conveniencia"
                  description="Selecciona una o varias unidades aliadas de conveniencia."
                  legacySelected={hasLegacyConvenienceAllies}
                  onClearLegacy={() => updateConvenienceAllyUnits(convenienceAllyUnitIds)}
                />
                <p className="text-xs text-[#817967]">La dependencia requiere que la unidad elegida ya esté en la lista. La incompatibilidad también comprueba mejoras y cartas del mazo de mando.</p>
              </section>
              <SpecialRulesPicker selectedIds={specialRuleIds} onChange={(ruleIds) => updateDataValue("reglas_especiales", ruleIds)} />
              <KeywordPicker values={keywordValues} onChange={(values) => updateDataValue("palabras_clave", values)} />
              <MandatoryEquipmentEditor
                value={getMandatoryEquipment(form.datos)}
                cards={mandatoryUpgradeCards}
                onChange={(value) => updateDataValue("equipo_obligatorio", value)}
              />
              <section className="border-t border-[#a58b55]/20 pt-4">
                <h3 className="font-serif text-lg text-[#d5b875]">Reglas de unidad</h3>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {[
                    ["es_aliado", "Aliados"],
                    ["es_contrapartida", "¿Es contrapartida?"],
                    ["tiene_defecto", "¿Tiene defecto?"],
                    ["es_comandante_campo", "¿Comandante de campo?"],
                    ["solitario", "Solitario"],
                  ].map(([key, label]) => <label key={key} className="flex items-center justify-between gap-3 border border-[#a58b55]/20 bg-[#11110f] px-3 py-3 text-sm text-[#c8bea9]">
                    <span>{label}</span>
                    <span className="flex items-center gap-2"><span className="text-xs text-[#a58b55]">{form.datos[key] ? "Sí" : "No"}</span><input type="checkbox" checked={Boolean(form.datos[key])} onChange={(event) => updateDataValue(key, event.target.checked)} /></span>
                  </label>)}
                </div>
              </section>
              <SearchableCardMultiSelect cards={upgradeCards} selectedIds={permittedUpgradeIds} onChange={(values) => updateDataValue("mejoras_permitidas", values)} />
              <section className="border-t border-[#a58b55]/20 pt-4"><h3 className="font-serif text-lg text-[#d5b875]">Categorías de Mejora</h3><div className="mt-3 grid gap-3 sm:grid-cols-2">{UPGRADE_CATEGORIES.map(({ slug, label }) => {
              const count = getUpgradeSlotCounts(form.datos)[slug] ?? 0;
              return <label key={slug} className="flex items-center gap-3 border border-[#a58b55]/20 bg-[#11110f] p-3 text-sm text-[#c8bea9]"><FallbackIcon src={`/iconos/mejoras/${slug}.png`} fallback={label.slice(0, 1)} className="h-10 w-10" /><span className="min-w-0 flex-1">{label}</span><input type="number" min="0" step="1" value={count} aria-label={`Huecos de mejora: ${label}`} onChange={(e) => updateUpgradeSlots(slug, Number(e.target.value) || 0)} className="w-16 border border-[#a58b55]/40 bg-[#1a1915] px-2 py-2 text-center" /></label>;
              })}</div></section>
            </>}
            {form.tipo_carta === "mando" && <SpecialRulesPicker selectedIds={specialRuleIds} onChange={(ruleIds) => updateDataValue("reglas_especiales", ruleIds)} />}
            {form.tipo_carta === "mejora" && <>
              <MandatoryEquipmentEditor
                value={getMandatoryEquipment(form.datos)}
                cards={mandatoryUpgradeCards}
                onChange={(value) => updateDataValue("equipo_obligatorio", value)}
              />
              <SpecialRulesPicker selectedIds={specialRuleIds} onChange={(ruleIds) => updateDataValue("reglas_especiales", ruleIds)} />
              <KeywordPicker
                title="Palabras clave que añade"
                values={improvementKeywordChanges.added}
                onChange={(values) => {
                  const selectedKeys = new Set(values.map((value) => getKeywordId(value) ?? value.toLocaleLowerCase()));
                  updateDataValue("palabras_clave_que_anade", values);
                  updateDataValue("palabras_clave", values);
                  updateDataValue("palabras_clave_que_pierde", improvementKeywordChanges.lost.filter((value) => !selectedKeys.has(getKeywordId(value) ?? value.toLocaleLowerCase())));
                }}
              />
              <KeywordPicker
                title="Palabras clave que pierde"
                values={improvementKeywordChanges.lost}
                onChange={(values) => {
                  const selectedKeys = new Set(values.map((value) => getKeywordId(value) ?? value.toLocaleLowerCase()));
                  updateDataValue("palabras_clave_que_pierde", values);
                  updateDataValue("palabras_clave_que_anade", improvementKeywordChanges.added.filter((value) => !selectedKeys.has(getKeywordId(value) ?? value.toLocaleLowerCase())));
                  updateDataValue("palabras_clave", improvementKeywordChanges.added.filter((value) => !selectedKeys.has(getKeywordId(value) ?? value.toLocaleLowerCase())));
                }}
              />
              <UnitWeaponsEditor title="Reserva de ataque" value={form.datos.reserva_ataque} onChange={(weapons) => updateDataValue("reserva_ataque", weapons)} />
              <label className="flex items-center justify-between gap-3 border border-[#a58b55]/20 bg-[#11110f] px-3 py-3 text-sm text-[#c8bea9]">
                <span>Descartable</span>
                <input type="checkbox" checked={form.datos.descartable === true} onChange={(event) => updateDataValue("descartable", event.target.checked)} />
              </label>
              <section className="space-y-4 border-t border-[#a58b55]/20 pt-4">
                <h3 className="font-serif text-lg text-[#d5b875]">Reglas de mejora</h3>
                <SearchableUnitMultiSelect
                  units={unitCards}
                  factions={factions}
                  selectedIds={convenienceAllyUnitIds}
                  onChange={updateConvenienceAllyUnits}
                  label="Aliados de conveniencia"
                  description="Selecciona una o varias unidades aliadas de conveniencia."
                  legacySelected={hasLegacyConvenienceAllies}
                  onClearLegacy={() => updateConvenienceAllyUnits(convenienceAllyUnitIds)}
                />
                <label className="flex items-center justify-between gap-3 border border-[#a58b55]/20 bg-[#11110f] px-3 py-3 text-sm text-[#c8bea9]">
                  <span>Comandante de campo</span>
                  <input type="checkbox" checked={form.datos.es_comandante_campo === true} onChange={(event) => updateDataValue("es_comandante_campo", event.target.checked)} />
                </label>
                <SearchableCardMultiSelect
                  cards={improvementRelationCards}
                  selectedIds={incompatibleCardIds}
                  onChange={(values) => updateDataValue("incompatible_con", values)}
                  label="Incompatible con"
                  description="Selecciona las unidades o mejoras incompatibles con esta mejora."
                  searchPlaceholder="Buscar unidades y mejoras..."
                  emptyLabel="Sin incompatibilidades"
                  clearLabel="Quitar todas las incompatibilidades"
                />
                <SearchableCardMultiSelect
                  cards={entourageCards}
                  selectedIds={entourageIds}
                  onChange={(values) => updateDataValue("sequito", values)}
                  label="Séquito"
                  description="Selecciona las cartas de unidad o mejora que forman parte de este séquito."
                  searchPlaceholder="Buscar unidades y mejoras..."
                  emptyLabel="Sin cartas seleccionadas"
                  clearLabel="Quitar todas las cartas del séquito"
                />
              </section>
              <section className="space-y-3 border-t border-[#a58b55]/20 pt-4">
                <div>
                  <h3 className="font-serif text-lg text-[#d5b875]">Ranuras que añade o quita</h3>
                  <p className="text-xs text-[#817967]">Usa valores positivos para añadir ranuras y negativos para quitarlas.</p>
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {upgradeSlotCategories.map(({ slug, label }) => <label key={slug} className="flex items-center gap-3 border border-[#a58b55]/20 bg-[#11110f] p-2 text-sm text-[#c8bea9]">
                    <FallbackIcon src={`/iconos/mejoras/${slug}.png`} fallback={label.slice(0, 1)} className="h-10 w-10" />
                    <span className="min-w-0 flex-1">{label}</span>
                    <input type="text" inputMode="numeric" pattern="-?[0-9]*" value={upgradeSlotDrafts[slug] ?? String(upgradeSlotChanges[slug] ?? 0)} aria-label={`Cambio de ranuras: ${label}`} onChange={(event) => updateUpgradeSlotDraft(slug, event.target.value)} onBlur={() => commitUpgradeSlotDraft(slug)} className="w-16 border border-[#a58b55]/40 bg-[#1a1915] px-2 py-2 text-center" />
                  </label>)}
                </div>
              </section>
            </>}
          </fieldset>}
          <div className="flex gap-3"><button disabled={busy} className={buttonClass}>{busy ? "Guardando..." : editingId ? "Guardar cambios" : "Crear carta"}</button>{editingId && <button type="button" onClick={reset} className="border border-[#a58b55]/50 px-4">Cancelar</button>}</div>
        </form>
        <Status error={error} success={success} />
      </section>
      <section>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><h2 className="font-serif text-2xl text-[#e5d4ad]">{fixedType ? CARD_TYPE_LABELS[fixedType] : "Cartas"} ({visibleCards.length})</h2><input placeholder="Buscar cartas..." value={query} onChange={(e) => setQuery(e.target.value)} className="border border-[#a58b55]/40 bg-[#11110f] px-3 py-2" /></div>
        <div className="space-y-3">{visibleCards.map((card) => {
          const unitPortrait = card.tipo_carta === "unidad" ? getUnitPortraitUrl(card) : null;
          const separatePortrait = unitPortrait && unitPortrait !== card.imagen_url ? unitPortrait : null;
          const isBattleDeckAssociatedCard = card.tipo_carta === BATTLE_DECK_ASSOCIATED_CARD_TYPE;
          const isMinimalCard = card.tipo_carta === "batalla_escaramuza" || isBattleDeckAssociatedCard;
          const cardIcon = card.tipo_carta === "mejora" || card.tipo_carta === "mando" || isMinimalCard ? getCardIconUrl(card) : null;
          const cardFactions = getCardFactionSlugs(card.faccion);
          const cardFactionNames = cardFactions.map((slug) => factions.find((faction) => faction.slug === slug)?.nombre ?? slug);
          const convenienceAllyNames = getConvenienceAllyUnitNames(card.datos, cards);
          const factionIcon = factions.find((f) => cardFactions.includes(f.slug));
          return <article key={card.id} className="flex flex-wrap items-center gap-3 border border-[#a58b55]/25 bg-[#1a1915] p-4">
            {separatePortrait ? <Image src={separatePortrait} alt={`Icono de ${card.nombre}`} width={56} height={56} unoptimized className="h-14 w-14 rounded-full object-cover" /> : !isBattleDeckAssociatedCard && !card.imagen_url && !cardIcon && card.tipo_carta !== "mando" && <IconPreview src={factionIcon?.icono_url} alt="" color={factionIcon?.color_hex} />}
            {(cardIcon || card.tipo_carta === "mando" || card.tipo_carta === "batalla_escaramuza" || isBattleDeckAssociatedCard) && <FallbackIcon src={cardIcon} fallback={card.nombre.slice(0, 1)} variant={card.tipo_carta === "mejora" || card.tipo_carta === "mando" || isBattleDeckAssociatedCard ? "portrait" : "default"} className="h-14 w-14" />}
            {card.imagen_url && <CardImageViewer frontUrl={card.imagen_url} backUrl={typeof card.datos.reverso_url === "string" ? card.datos.reverso_url : null} cardName={card.nombre} cardType={card.tipo_carta} cardData={card.datos} className="h-16 w-auto max-w-full shrink-0" />}
            <div className="min-w-0 flex-1"><h3 className="text-[#e5d4ad]">{card.nombre}{!isMinimalCard && card.es_unica ? " *" : ""}</h3><p className="text-xs text-[#a58b55]">{CARD_TYPE_LABELS[card.tipo_carta]}{card.tipo_carta === "batalla_escaramuza" ? ` · ${String(card.datos.subtipo ?? "escenario")} · ${String(card.datos.modo ?? "ambos")}` : isBattleDeckAssociatedCard ? "" : ` · ${cardFactionNames.join(", ") || "Común"}${card.tipo_carta !== "mando" ? ` · ${card.puntos} pt` : ""}`}{card.tipo_carta === "unidad" && getUnitMaxCopies(card) !== null && ` · Máx. ${getUnitMaxCopies(card)} ${getUnitMaxCopies(card) === 1 ? "copia" : "copias"}`}</p>{card.tipo_carta === "batalla_escaramuza" ? <CardEscortList values={card.datos.cartas_vinculadas} cards={cards} label="Vinculadas" className="mt-2" /> : card.tipo_carta === "mejora" ? <UpgradeKeywordChanges data={card.datos} className="mt-2" /> : !isBattleDeckAssociatedCard && <KeywordChips values={card.datos.palabras_clave} className="mt-2" />}{card.tipo_carta !== "batalla_escaramuza" && !isBattleDeckAssociatedCard && (card.tipo_carta === "mando" || card.tipo_carta === "mejora") && <SpecialRulesSummary values={card.datos.reglas_especiales} className="mt-2" />}{(card.tipo_carta === "unidad" || card.tipo_carta === "mejora") && hasConvenienceAllies(card.datos) && <p className="mt-2 text-xs text-[#d5b875]">Aliados de conveniencia: {convenienceAllyNames.join(", ") || "configuración anterior sin unidades específicas"}</p>}{card.tipo_carta === "mejora" && <><AttackReserveSummary value={card.datos.reserva_ataque} className="mt-2" />{card.datos.descartable === true && <p className="mt-2 text-xs text-[#d5b875]">Descartable</p>}<UpgradeSlotSummary data={card.datos} className="mt-2" /><CardEscortList values={card.datos.sequito} cards={cards} className="mt-2" /><CardEscortList values={card.datos.incompatible_con} cards={cards} label="Incompatible con" className="mt-2" />{card.datos.es_comandante_campo === true && <p className="mt-2 text-xs text-[#d5b875]">Comandante de campo</p>}</>}</div><button onClick={() => edit(card)} className="text-[#d5b875]">Editar</button><button onClick={() => void remove(card)} className="text-red-300">Borrar</button>
          </article>;
        })}</div>
        <Status error={error} success={success} />
      </section>
    </div>
  );
}

type BlogPost = { id: string; titulo: string; slug: string; resumen: string | null; contenido: string; imagen_url: string | null; publicado: boolean };
const emptyPost: Omit<BlogPost, "id"> = { titulo: "", slug: "", resumen: "", contenido: "", imagen_url: "", publicado: false };

export function BlogTab({ supabase }: Props) {
  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [form, setForm] = useState(emptyPost);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [busy, setBusy] = useState(false);
  const imagePreview = useObjectUrl();
  const load = useCallback(async () => {
    try {
      const { data, error: loadError } = await supabase.from("entradas_blog").select("*").order("created_at", { ascending: false });
      if (loadError) setError(`No se pudieron cargar las entradas: ${loadError.message}`);
      else setPosts((data ?? []) as BlogPost[]);
    } catch (loadError) {
      setError(`No se pudieron cargar las entradas: ${messageOf(loadError)}`);
    }
  }, [supabase]);
  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  function edit(post: BlogPost) {
    setEditingId(post.id);
    setForm({ titulo: post.titulo, slug: post.slug, resumen: post.resumen ?? "", contenido: post.contenido, imagen_url: post.imagen_url ?? "", publicado: post.publicado });
    setImageFile(null);
    imagePreview.choose(null);
    setError("");
    setSuccess("");
  }
  function reset() { setEditingId(null); setForm(emptyPost); setImageFile(null); imagePreview.choose(null); }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError(""); setSuccess("");
    try {
      const imagen_url = imageFile ? await uploadImage(supabase, imageFile, "blog") : form.imagen_url || null;
      const payload = { ...form, titulo: form.titulo.trim(), slug: slugify(form.slug || form.titulo), resumen: form.resumen || null, contenido: form.contenido.trim(), imagen_url };
      const result = editingId ? await supabase.from("entradas_blog").update(payload).eq("id", editingId) : await supabase.from("entradas_blog").insert(payload);
      if (result.error) throw new Error(result.error.message);
      const edited = Boolean(editingId); reset(); setSuccess(edited ? "Entrada actualizada." : "Entrada creada."); await load();
    } catch (saveError) { setError(`No se pudo guardar la entrada: ${messageOf(saveError)}`); }
    finally { setBusy(false); }
  }
  async function remove(post: BlogPost) {
    if (!window.confirm(`¿Borrar la entrada «${post.titulo}»?`)) return;
    try {
      const { error: deleteError } = await supabase.from("entradas_blog").delete().eq("id", post.id);
      if (deleteError) setError(`No se pudo borrar: ${deleteError.message}`);
      else { if (editingId === post.id) reset(); setSuccess("Entrada borrada."); await load(); }
    } catch (deleteError) {
      setError(`No se pudo borrar la entrada: ${messageOf(deleteError)}`);
    }
  }

  return (
    <div className="grid items-start gap-8 lg:grid-cols-[minmax(300px,0.8fr)_minmax(0,1.2fr)]">
      <section className="border border-[#a58b55]/30 bg-[#1a1915] p-6"><h2 className="font-serif text-2xl text-[#e5d4ad]">{editingId ? "Editar entrada" : "Nueva entrada"}</h2><form onSubmit={save} className="mt-5 space-y-4">
        <label className="block text-sm text-[#c8bea9]">Título<input required value={form.titulo} onChange={(e) => setForm({ ...form, titulo: e.target.value, slug: editingId ? form.slug : slugify(e.target.value) })} className={fieldClass} /></label>
        <label className="block text-sm text-[#c8bea9]">Slug<input required value={form.slug} onChange={(e) => setForm({ ...form, slug: slugify(e.target.value) })} className={fieldClass} /></label>
        <label className="block text-sm text-[#c8bea9]">Resumen<textarea rows={2} value={form.resumen ?? ""} onChange={(e) => setForm({ ...form, resumen: e.target.value })} className={fieldClass} /></label>
        <label className="block text-sm text-[#c8bea9]">Contenido<textarea required rows={10} value={form.contenido} onChange={(e) => setForm({ ...form, contenido: e.target.value })} className={fieldClass} /></label>
        <label className="block text-sm text-[#c8bea9]">Imagen URL<input value={form.imagen_url ?? ""} onChange={(e) => setForm({ ...form, imagen_url: e.target.value })} className={fieldClass} /></label>
        <label className="block text-sm text-[#c8bea9]">Subir imagen<input type="file" accept="image/*" onChange={(e) => { const file = e.target.files?.[0] ?? null; setImageFile(file); imagePreview.choose(file); }} className={fieldClass} /></label>
        {(imagePreview.url || form.imagen_url) && <Image src={imagePreview.url ?? form.imagen_url!} alt="Previsualización de portada" width={560} height={240} unoptimized className="max-h-48 w-full object-cover" />}
        <label className="flex items-center gap-3 text-sm text-[#c8bea9]"><input type="checkbox" checked={form.publicado} onChange={(e) => setForm({ ...form, publicado: e.target.checked })} />Publicada</label>
        <div className="flex gap-3"><button disabled={busy} className={buttonClass}>{busy ? "Guardando..." : editingId ? "Guardar cambios" : "Crear entrada"}</button>{editingId && <button type="button" onClick={reset} className="border border-[#a58b55]/50 px-4">Cancelar</button>}</div>
      </form><Status error={error} success={success} /></section>
      <section><h2 className="mb-4 font-serif text-2xl text-[#e5d4ad]">Blog ({posts.length})</h2><div className="space-y-3">{posts.map((post) => <article key={post.id} className="flex flex-wrap items-center gap-4 border border-[#a58b55]/25 bg-[#1a1915] p-4">{post.imagen_url && <Image src={post.imagen_url} alt="" width={96} height={64} unoptimized className="h-16 w-24 object-cover" />}<div className="min-w-0 flex-1"><h3 className="text-[#e5d4ad]">{post.titulo}</h3><p className="text-xs text-[#a58b55]">/blog/{post.slug} · {post.publicado ? "Publicada" : "Borrador"}</p></div><button onClick={() => edit(post)} className="text-[#d5b875]">Editar</button><button onClick={() => void remove(post)} className="text-red-300">Borrar</button></article>)}</div><Status error={error} success={success} /></section>
    </div>
  );
}

type SavedArmy = { id: string; nombre: string; modo: string; faccion: string; limite_puntos: number; contenido: ListContent; created_at: string };
export function SavedListsTab({ supabase }: Props) {
  const [armies, setArmies] = useState<SavedArmy[]>([]);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const load = useCallback(async () => {
    try {
      const { data, error: loadError } = await supabase.from("ejercitos").select("id,nombre,modo,faccion,limite_puntos,contenido,created_at").order("created_at", { ascending: false });
      if (loadError) setError(`No se pudieron cargar las listas: ${loadError.message}`);
      else setArmies((data ?? []) as SavedArmy[]);
    } catch (loadError) {
      setError(`No se pudieron cargar las listas: ${messageOf(loadError)}`);
    }
  }, [supabase]);
  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  async function toggle(army: SavedArmy, key: "es_oficial" | "es_destacada") {
    const contenido = { ...army.contenido, [key]: !army.contenido?.[key] };
    try {
      const { error: updateError } = await supabase.from("ejercitos").update({ contenido }).eq("id", army.id);
      if (updateError) setError(`No se pudo actualizar la lista: ${updateError.message}`);
      else { setSuccess(`Marca ${key === "es_oficial" ? "oficial" : "destacada"} actualizada.`); await load(); }
    } catch (updateError) {
      setError(`No se pudo actualizar la lista: ${messageOf(updateError)}`);
    }
  }
  async function remove(army: SavedArmy) {
    if (!window.confirm(`¿Borrar la lista «${army.nombre}»?`)) return;
    try {
      const { error: deleteError } = await supabase.from("ejercitos").delete().eq("id", army.id);
      if (deleteError) setError(`No se pudo borrar: ${deleteError.message}`);
      else { setSuccess("Lista borrada."); await load(); }
    } catch (deleteError) {
      setError(`No se pudo borrar la lista: ${messageOf(deleteError)}`);
    }
  }

  return <section><h2 className="mb-4 font-serif text-2xl text-[#e5d4ad]">Listas guardadas ({armies.length})</h2><p className="mb-5 text-sm text-[#aaa18e]">Las marcas oficial y destacada se guardan en `contenido` (JSONB), sin requerir columnas adicionales.</p><Status error={error} success={success} /><div className="space-y-3">{armies.map((army) => <article key={army.id} className="flex flex-wrap items-center gap-4 border border-[#a58b55]/25 bg-[#1a1915] p-4"><div className="min-w-0 flex-1"><h3 className="text-[#e5d4ad]">{army.nombre}</h3><p className="text-xs text-[#a58b55]">{army.faccion} · {army.modo} · {army.limite_puntos} pt · {army.contenido?.unidades?.length ?? 0} unidades</p><p className="mt-1 text-xs text-[#aaa18e]">{army.contenido?.es_oficial ? "Oficial" : "No oficial"} · {army.contenido?.es_destacada ? "Destacada" : "No destacada"}</p></div><button onClick={() => void toggle(army, "es_oficial")} className="border border-[#a58b55]/40 px-3 py-2 text-sm text-[#d5b875]">{army.contenido?.es_oficial ? "Quitar oficial" : "Marcar oficial"}</button><button onClick={() => void toggle(army, "es_destacada")} className="border border-[#a58b55]/40 px-3 py-2 text-sm text-[#d5b875]">{army.contenido?.es_destacada ? "Quitar destacada" : "Destacar"}</button><button onClick={() => void remove(army)} className="text-sm text-red-300">Borrar</button></article>)}</div></section>;
}
