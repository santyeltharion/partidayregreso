"use client";

import { Suspense } from "react";
import { useParams } from "next/navigation";
import { BlogArticle } from "../_article";

function BlogPostRoute() {
  const { slug } = useParams<{ slug: string }>();
  return <BlogArticle slug={slug} />;
}

export default function BlogPostPage() {
  return (
    <Suspense fallback={<main className="min-h-screen bg-[#11110f] px-6 py-12 text-[#aaa18e]">Cargando entrada...</main>}>
      <BlogPostRoute />
    </Suspense>
  );
}
