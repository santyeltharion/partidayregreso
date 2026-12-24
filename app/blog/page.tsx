"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { SiteShell } from "@/components/site-shell";
import { getSupabaseClient } from "@/lib/supabase";

type BlogPost = { id: string; titulo: string; slug: string; resumen: string | null; contenido: string; imagen_url: string | null; publicado: boolean; created_at: string };

export default function BlogPage() {
  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    void Promise.resolve().then(async () => {
      try {
        const { data, error: queryError } = await getSupabaseClient().from("entradas_blog").select("id,titulo,slug,resumen,contenido,imagen_url,publicado,created_at").eq("publicado", true).order("created_at", { ascending: false });
        if (!active) return;
        if (queryError) setError(`No se pudieron cargar las entradas: ${queryError.message}`);
        else setPosts((data ?? []) as BlogPost[]);
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "No se pudo conectar con Supabase.");
      } finally {
        if (active) setLoading(false);
      }
    });
    return () => { active = false; };
  }, []);

  return <SiteShell><main className="mx-auto max-w-6xl px-5 py-12 sm:px-8">
    <p className="text-xs uppercase tracking-[0.3em] text-[#b69a61]">Historias y estrategias</p><h1 className="mt-3 font-serif text-4xl text-[#f0dfb8]">Blog</h1>
    {error && <p role="alert" className="mt-6 border border-red-400/40 bg-red-950/30 px-4 py-3 text-red-200">{error}</p>}
    {loading ? <p className="mt-8 text-[#aaa18e]">Cargando entradas...</p> : posts.length ? <div className="mt-8 grid gap-6 md:grid-cols-2">{posts.map((post) => <article key={post.id} className="overflow-hidden border border-[#a58b55]/25 bg-[#1a1915]">{post.imagen_url && <Link href={`/blog/${post.slug}`}><Image src={post.imagen_url} alt="" width={760} height={360} unoptimized className="h-56 w-full object-cover" /></Link>}<div className="p-6"><p className="text-xs uppercase tracking-widest text-[#a58b55]">{new Date(post.created_at).toLocaleDateString("es-ES")}</p><h2 className="mt-2 font-serif text-2xl text-[#e5d4ad]"><Link href={`/blog/${post.slug}`} className="hover:text-[#d5b875]">{post.titulo}</Link></h2>{post.resumen && <p className="mt-3 leading-7 text-[#aaa18e]">{post.resumen}</p>}<Link href={`/blog/${post.slug}`} className="mt-5 inline-block text-xs uppercase tracking-widest text-[#d5b875]">Leer entrada →</Link></div></article>)}</div> : <p className="mt-8 border border-[#a58b55]/20 bg-[#1a1915] p-6 text-[#aaa18e]">Todavía no hay entradas publicadas.</p>}
  </main></SiteShell>;
}
