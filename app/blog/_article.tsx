"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { SiteShell } from "@/components/site-shell";
import { getSupabaseClient } from "@/lib/supabase";

type BlogPost = { titulo: string; slug: string; resumen: string | null; contenido: string; imagen_url: string | null; created_at: string };

export function BlogArticle({ slug }: { slug: string }) {
  const [post, setPost] = useState<BlogPost | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    void Promise.resolve().then(async () => {
      try {
        const { data, error: queryError } = await getSupabaseClient().from("entradas_blog").select("titulo,slug,resumen,contenido,imagen_url,created_at").eq("slug", slug).eq("publicado", true).maybeSingle();
        if (!active) return;
        if (queryError) setError(`No se pudo cargar la entrada: ${queryError.message}`);
        else setPost(data as BlogPost | null);
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "No se pudo conectar con Supabase.");
      } finally {
        if (active) setLoading(false);
      }
    });
    return () => { active = false; };
  }, [slug]);

  return <SiteShell><main className="mx-auto max-w-4xl px-5 py-12 sm:px-8">
    <Link href="/blog" className="text-sm text-[#d5b875] hover:text-[#f0dfb8]">← Volver al blog</Link>
    {error && <p role="alert" className="mt-6 border border-red-400/40 bg-red-950/30 px-4 py-3 text-red-200">{error}</p>}
    {loading ? <p className="mt-8 text-[#aaa18e]">Cargando entrada...</p> : post ? <article className="mt-8">{post.imagen_url && <Image src={post.imagen_url} alt="" width={1200} height={600} unoptimized className="mb-8 max-h-[480px] w-full object-cover" />}<p className="text-xs uppercase tracking-widest text-[#a58b55]">{new Date(post.created_at).toLocaleDateString("es-ES")}</p><h1 className="mt-3 font-serif text-4xl text-[#f0dfb8]">{post.titulo}</h1>{post.resumen && <p className="mt-5 border-l-2 border-[#c5a96b] pl-4 text-lg leading-8 text-[#c8bea9]">{post.resumen}</p>}<div className="mt-8 whitespace-pre-wrap text-base leading-8 text-[#d1c5aa]">{post.contenido}</div></article> : !error ? <p className="mt-8 border border-[#a58b55]/20 bg-[#1a1915] p-6 text-[#aaa18e]">No encontramos esa entrada publicada.</p> : null}
  </main></SiteShell>;
}
