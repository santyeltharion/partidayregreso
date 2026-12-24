"use client";

import Image from "next/image";
import { useEffect, useMemo, useState } from "react";
import { SiteShell } from "@/components/site-shell";
import { CARD_TYPE_LABELS, CARD_TYPES, type Card, type Faction } from "@/lib/game-data";
import { getSupabaseClient } from "@/lib/supabase";

export default function CardsCatalogPage() {
  const [cards, setCards] = useState<Card[]>([]);
  const [factions, setFactions] = useState<Faction[]>([]);
  const [type, setType] = useState("");
  const [factionSlug, setFactionSlug] = useState("");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(async () => {
      try {
        const supabase = getSupabaseClient();
        const [cardsResult, factionResult] = await Promise.all([
          supabase.from("cartas").select("id,nombre,es_unica,tipo_carta,faccion,puntos,imagen_url,reglas_texto,datos").order("nombre"),
          supabase.from("facciones").select("id,nombre,slug,bando,icono_url,color_hex,descripcion,aliados").order("nombre"),
        ]);
        if (!active) return;
        if (cardsResult.error) setError(`No se pudieron cargar las cartas: ${cardsResult.error.message}`);
        else setCards(((cardsResult.data ?? []) as Card[]).filter((card) => CARD_TYPES.includes(card.tipo_carta)));
        if (factionResult.error) setError(`No se pudieron cargar los ejércitos: ${factionResult.error.message}`);
        else setFactions((factionResult.data ?? []) as Faction[]);
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "No se pudo conectar con Supabase.");
      } finally {
        if (active) setLoading(false);
      }
    });
    return () => { active = false; };
  }, []);

  const visibleCards = useMemo(() => cards.filter((card) => {
    const matchesType = !type || card.tipo_carta === type;
    const matchesFaction = !factionSlug || (factionSlug === "__common" ? !card.faccion : card.faccion === factionSlug);
    const searchText = `${card.nombre} ${card.reglas_texto ?? ""} ${card.faccion ?? ""} ${JSON.stringify(card.datos)}`.toLowerCase();
    return matchesType && matchesFaction && searchText.includes(query.toLowerCase());
  }), [cards, factionSlug, query, type]);

  return (
    <SiteShell>
      <main className="mx-auto max-w-7xl px-5 py-12 sm:px-8">
        <p className="text-xs uppercase tracking-[0.3em] text-[#b69a61]">Archivo de la Tierra Media</p>
        <h1 className="mt-3 font-serif text-4xl text-[#f0dfb8]">Catálogo de cartas</h1>
        <p className="mt-3 max-w-2xl text-[#aaa18e]">Explora unidades, mejoras, cartas de mando y escenarios.</p>

        <section aria-label="Filtros de cartas" className="mt-8 grid gap-4 border border-[#a58b55]/25 bg-[#1a1915] p-5 md:grid-cols-3">
          <label className="text-sm text-[#c8bea9]">Buscar<input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Nombre, reglas..." className="mt-2 w-full border border-[#a58b55]/40 bg-[#11110f] px-3 py-3 outline-none focus:border-[#d5b875]" /></label>
          <label className="text-sm text-[#c8bea9]">Tipo<select value={type} onChange={(e) => setType(e.target.value)} className="mt-2 w-full border border-[#a58b55]/40 bg-[#11110f] px-3 py-3"><option value="">Todos los tipos</option>{CARD_TYPES.map((cardType) => <option key={cardType} value={cardType}>{CARD_TYPE_LABELS[cardType]}</option>)}</select></label>
          <div className="text-sm text-[#c8bea9] md:col-span-2"><p>Ejército</p><div className="mt-2 flex flex-wrap gap-2"><button type="button" onClick={() => setFactionSlug("")} aria-pressed={!factionSlug} className={`flex items-center gap-2 border px-3 py-2 ${!factionSlug ? "border-[#c5a96b] text-[#e2c47e]" : "border-[#a58b55]/30 text-[#aaa18e]"}`}>Todos</button><button type="button" onClick={() => setFactionSlug("__common")} aria-pressed={factionSlug === "__common"} className={`border px-3 py-2 ${factionSlug === "__common" ? "border-[#c5a96b] text-[#e2c47e]" : "border-[#a58b55]/30 text-[#aaa18e]"}`}>Común / Sin ejército</button>{factions.map((faction) => <button key={faction.id} type="button" onClick={() => setFactionSlug(faction.slug)} aria-pressed={factionSlug === faction.slug} className={`flex items-center gap-2 border px-3 py-2 ${factionSlug === faction.slug ? "border-[#c5a96b] text-[#e2c47e]" : "border-[#a58b55]/30 text-[#aaa18e]"}`}>{faction.icono_url && <Image src={faction.icono_url} alt="" width={24} height={24} unoptimized className="h-6 w-6 object-contain" />}{faction.nombre}</button>)}</div></div>
        </section>

        {error && <p role="alert" className="mt-6 border border-red-400/40 bg-red-950/30 px-4 py-3 text-red-200">{error}</p>}
        {loading ? <p className="mt-8 text-[#aaa18e]">Cargando catálogo...</p> : (
          <>
            <p className="mt-7 text-sm text-[#817967]">{visibleCards.length} cartas</p>
            {visibleCards.length ? <ul className="mt-4 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {visibleCards.map((card) => {
                const faction = factions.find((item) => item.slug === card.faccion);
                return <li key={card.id} className="overflow-hidden border border-[#a58b55]/25 bg-[#1a1915]">
                  {card.imagen_url && <div className="flex h-64 items-center justify-center bg-[#11110f] p-3"><Image src={card.imagen_url} alt={`Ilustración de ${card.nombre}`} width={400} height={300} unoptimized className="h-full w-full object-contain" /></div>}
                  <div className="p-5">
                    <div className="flex items-start justify-between gap-3"><div><p className="text-[11px] uppercase tracking-[0.2em] text-[#a58b55]">{CARD_TYPE_LABELS[card.tipo_carta]}</p><h2 className="mt-1 font-serif text-xl text-[#e5d4ad]">{card.nombre}{card.es_unica ? " *" : ""}</h2></div><span className="whitespace-nowrap border border-[#a58b55]/40 px-2 py-1 text-sm text-[#d5b875]">{card.puntos} pt</span></div>
                    <div className="mt-3 flex items-center gap-2 text-sm text-[#aaa18e]">{faction?.icono_url && <Image src={faction.icono_url} alt="" width={24} height={24} unoptimized className="h-6 w-6 object-contain" />}<span>{faction?.nombre ?? "Común / Sin ejército"}</span></div>
                    {card.reglas_texto && <p className="mt-4 whitespace-pre-wrap text-sm leading-6 text-[#aaa18e]">{card.reglas_texto}</p>}
                    {Object.keys(card.datos ?? {}).length > 0 && <dl className="mt-4 grid grid-cols-2 gap-2 border-t border-[#a58b55]/20 pt-4 text-xs">{Object.entries(card.datos).filter(([key, value]) => value != null && value !== "" && !["armas", "palabras_clave"].includes(key)).slice(0, 8).map(([key, value]) => <div key={key}><dt className="text-[#817967]">{key.replaceAll("_", " ")}</dt><dd className="mt-1 text-[#d1c5aa]">{Array.isArray(value) ? value.join(", ") : typeof value === "boolean" ? value ? "Sí" : "No" : String(value)}</dd></div>)}</dl>}
                  </div>
                </li>;
              })}
            </ul> : <p className="mt-8 border border-[#a58b55]/20 bg-[#1a1915] p-6 text-[#aaa18e]">No hay cartas que coincidan con esos filtros.</p>}
          </>
        )}
      </main>
    </SiteShell>
  );
}
