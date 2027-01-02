"use client";

import { useEffect, useState, type FormEvent } from "react";
import type { User } from "@supabase/supabase-js";
import { getSupabaseClient } from "@/lib/supabase";
import { BATTLE_DECK_ASSOCIATED_CARD_TYPE } from "@/lib/game-data";
import { ArmiesTab, BlogTab, CardsTab, SavedListsTab } from "./_components";

type Tab = "ejercitos" | "cartas" | "cartas_mazo_batalla" | "blog" | "listas";
const tabs: Array<{ id: Tab; label: string }> = [
  { id: "ejercitos", label: "Ejércitos" },
  { id: "cartas", label: "Cartas" },
  { id: "cartas_mazo_batalla", label: "Cartas asociadas al mazo de batalla" },
  { id: "blog", label: "Blog" },
  { id: "listas", label: "Listas" },
];

function messageOf(error: unknown) {
  return error instanceof Error ? error.message : "Ha ocurrido un error inesperado.";
}

export default function AdminPage() {
  const [user, setUser] = useState<User | null>(null);
  const [{ supabase, configurationError }] = useState(() => {
    try {
      return { supabase: getSupabaseClient(), configurationError: "" };
    } catch (error) {
      return { supabase: null, configurationError: messageOf(error) };
    }
  });
  const [authReady, setAuthReady] = useState(!supabase);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState<Tab>("ejercitos");

  useEffect(() => {
    void Promise.resolve().then(() => {
      const requestedTab = new URLSearchParams(window.location.search).get("tab");
      if (requestedTab === "cartas") setActiveTab("cartas");
      if (requestedTab === "cartas_mazo_batalla") setActiveTab("cartas_mazo_batalla");
    });
  }, []);

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active) setUser(session?.user ?? null);
    });
    void supabase.auth.getSession().then(({ data, error: sessionError }) => {
      if (!active) return;
      if (sessionError) setError(sessionError.message);
      else setUser(data.session?.user ?? null);
      setAuthReady(true);
    }).catch((sessionError: unknown) => {
      if (active) {
        setError(messageOf(sessionError));
        setAuthReady(true);
      }
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [supabase]);

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    setError("");
    try {
      const { error: loginError } = await supabase.auth.signInWithPassword({ email, password });
      if (loginError) setError(`No se pudo iniciar sesión: ${loginError.message}`);
    } catch (loginError) {
      setError(`No se pudo iniciar sesión: ${messageOf(loginError)}`);
    }
  }

  async function logout() {
    if (!supabase) return;
    try {
      const { error: logoutError } = await supabase.auth.signOut();
      if (logoutError) setError(`No se pudo cerrar sesión: ${logoutError.message}`);
    } catch (logoutError) {
      setError(`No se pudo cerrar sesión: ${messageOf(logoutError)}`);
    }
  }

  return (
    <main className="min-h-screen bg-[#11110f] px-5 py-10 text-[#eee6d5] sm:px-8">
      <div className="mx-auto max-w-7xl">
        <header className="mb-8 flex flex-wrap items-center justify-between gap-4 border-b border-[#a58b55]/30 pb-6">
          <div>
            <p className="text-xs uppercase tracking-[0.3em] text-[#b69a61]">Partida y Regreso</p>
            <h1 className="mt-2 font-serif text-3xl text-[#f0dfb8]">Panel de administración</h1>
          </div>
          {user && <div className="flex items-center gap-4 text-sm text-[#c8bea9]"><span>{user.email}</span><button type="button" onClick={() => void logout()} className="border border-[#a58b55]/50 px-4 py-2 hover:border-[#d5b875]">Cerrar sesión</button></div>}
        </header>

        {(error || configurationError) && <p role="alert" className="mb-6 border border-red-400/40 bg-red-950/30 px-4 py-3 text-red-200">{error || configurationError}</p>}
        {!authReady ? <p className="text-[#aaa18e]">Comprobando sesión...</p> : !user ? (
          <section className="mx-auto max-w-md border border-[#a58b55]/30 bg-[#1a1915] p-8">
            <h2 className="font-serif text-2xl text-[#e5d4ad]">Acceso de administración</h2>
            <p className="mt-2 text-sm text-[#aaa18e]">Inicia sesión con tu cuenta de Supabase Auth.</p>
            <form onSubmit={login} className="mt-6 space-y-5">
              <label className="block text-sm text-[#c8bea9]">Correo electrónico<input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="mt-2 w-full border border-[#a58b55]/40 bg-[#11110f] px-4 py-3 outline-none focus:border-[#d5b875]" /></label>
              <label className="block text-sm text-[#c8bea9]">Contraseña<input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className="mt-2 w-full border border-[#a58b55]/40 bg-[#11110f] px-4 py-3 outline-none focus:border-[#d5b875]" /></label>
              <button type="submit" disabled={!supabase} className="w-full bg-[#c5a96b] px-5 py-3 text-sm font-semibold uppercase tracking-widest text-[#11110f] hover:bg-[#d5b875] disabled:opacity-50">Iniciar sesión</button>
            </form>
          </section>
        ) : supabase ? (
          <>
            <nav aria-label="Secciones de administración" className="mb-8 flex flex-wrap gap-2 border-b border-[#a58b55]/25 pb-3">
              {tabs.map((tab) => <button key={tab.id} type="button" aria-current={activeTab === tab.id ? "page" : undefined} onClick={() => setActiveTab(tab.id)} className={`border px-5 py-3 text-sm uppercase tracking-wider transition ${activeTab === tab.id ? "border-[#c5a96b] bg-[#c5a96b] text-[#11110f]" : "border-[#a58b55]/30 text-[#c8bea9] hover:border-[#c5a96b]"}`}>{tab.label}</button>)}
            </nav>
            {activeTab === "ejercitos" && <ArmiesTab supabase={supabase} />}
            {activeTab === "cartas" && <CardsTab supabase={supabase} />}
            {activeTab === "cartas_mazo_batalla" && <CardsTab supabase={supabase} fixedType={BATTLE_DECK_ASSOCIATED_CARD_TYPE} />}
            {activeTab === "blog" && <BlogTab supabase={supabase} />}
            {activeTab === "listas" && <SavedListsTab supabase={supabase} />}
          </>
        ) : null}
      </div>
    </main>
  );
}
