"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { SiteShell } from "@/components/site-shell";
import type { Army } from "@/lib/game-data";
import { getSupabaseClient } from "@/lib/supabase";

export default function ArmiesPage() {
  const [armies, setArmies] = useState<Army[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(async () => {
      try {
        const { data, error: queryError } = await getSupabaseClient()
          .from("facciones")
          .select("id,nombre,slug,bando,icono_url,imagen_portada_url,color_hex,descripcion,aliados")
          .order("nombre");
        if (!active) return;
        if (queryError) setError(`No se pudieron cargar los ejércitos: ${queryError.message}`);
        else setArmies((data ?? []) as Army[]);
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "No se pudo conectar con Supabase.");
      } finally {
        if (active) setLoading(false);
      }
    });
    return () => { active = false; };
  }, []);

  return (
    <SiteShell>
      <main className="mx-auto max-w-7xl px-5 py-12 sm:px-8">
        <p className="text-xs uppercase tracking-[0.3em] text-[#b69a61]">Pueblos y huestes</p>
        <h1 className="mt-3 font-serif text-4xl text-[#f0dfb8]">Ejércitos</h1>
        <p className="mt-3 max-w-2xl text-[#aaa18e]">Conoce los ejércitos que marchan hacia la batalla.</p>

        {error && <p role="alert" className="mt-6 border border-red-400/40 bg-red-950/30 px-4 py-3 text-red-200">{error}</p>}
        {loading ? <p className="mt-8 text-[#aaa18e]">Cargando ejércitos...</p> : armies.length ? (
          <ul className="mt-8 grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
            {armies.map((army) => (
              <li key={army.id}>
                <article
                  className="group relative isolate flex min-h-[360px] flex-col justify-end overflow-hidden border border-[#a58b55]/35 bg-[#1a1915] transition hover:-translate-y-1 hover:border-[#d5b875]"
                  style={{ backgroundColor: army.color_hex ?? "#1a1915" }}
                >
                  {army.imagen_portada_url ? (
                    <Image
                      src={army.imagen_portada_url}
                      alt=""
                      fill
                      unoptimized
                      sizes="(max-width: 640px) 100vw, (max-width: 1280px) 50vw, 33vw"
                      className="-z-20 object-cover transition duration-700 group-hover:scale-105"
                    />
                  ) : army.icono_url ? (
                    <Image
                      src={army.icono_url}
                      alt=""
                      width={240}
                      height={240}
                      unoptimized
                      className="absolute left-1/2 top-1/4 -z-10 h-48 w-48 -translate-x-1/2 -translate-y-1/2 object-contain opacity-20"
                    />
                  ) : null}
                  <div className="absolute inset-0 -z-10 bg-gradient-to-b from-black/10 via-black/20 to-black/95" />
                  <div className="relative p-6 sm:p-7">
                    <div className="mb-3 flex items-center gap-3">
                      {army.icono_url && <Image src={army.icono_url} alt="" width={42} height={42} unoptimized className="h-[42px] w-[42px] rounded-full border border-[#d5b875]/70 bg-black/50 object-contain p-1" />}
                      <p className="text-xs uppercase tracking-[0.25em] text-[#e2c47e]">{army.bando}</p>
                    </div>
                    <h2 className="font-serif text-3xl font-semibold tracking-wide text-[#f0dfb8] drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)] sm:text-4xl">
                      {army.nombre}
                    </h2>
                    {army.descripcion && <p className="mt-3 line-clamp-3 text-sm leading-6 text-[#eee6d5]/85">{army.descripcion}</p>}
                  </div>
                </article>
              </li>
            ))}
          </ul>
        ) : !error ? <p className="mt-8 border border-[#a58b55]/20 bg-[#1a1915] p-6 text-[#aaa18e]">Todavía no hay ejércitos publicados.</p> : null}
      </main>
    </SiteShell>
  );
}
