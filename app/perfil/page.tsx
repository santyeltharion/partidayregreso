"use client";

import { useEffect, useState, type FormEvent } from "react";
import type { User } from "@supabase/supabase-js";
import { SiteShell } from "@/components/site-shell";
import type { ListContent } from "@/lib/game-data";
import { getSupabaseClient } from "@/lib/supabase";

type TransferArmy = {
  sourceId: string;
  nombre: string;
  modo: string;
  faccion: string;
  limite_puntos: number;
  contenido: ListContent;
};
type TransferBackup = {
  sourceUserId: string;
  targetEmail: string;
  armies: TransferArmy[];
};

const transferStorageKey = "partida-y-regreso-anonymous-army-transfer-v1";
const fieldClass = "mt-2 w-full border border-[#a58b55]/40 bg-[#11110f] px-4 py-3 text-[#eee6d5] outline-none focus:border-[#d5b875]";

function messageOf(error: unknown) {
  return error instanceof Error ? error.message : "Ha ocurrido un error inesperado.";
}

function readTransferBackup(raw: string): TransferBackup {
  const parsed: unknown = JSON.parse(raw);
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error("El respaldo pendiente de listas no tiene un formato válido.");
  }
  const backup = parsed as Partial<TransferBackup>;
  if (typeof backup.sourceUserId !== "string" || typeof backup.targetEmail !== "string" || !Array.isArray(backup.armies)) {
    throw new Error("El respaldo pendiente de listas está incompleto.");
  }
  return backup as TransferBackup;
}

export default function ProfilePage() {
  const [{ supabase, configurationError }] = useState(() => {
    try {
      return { supabase: getSupabaseClient(), configurationError: "" };
    } catch (error) {
      return { supabase: null, configurationError: messageOf(error) };
    }
  });
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(!supabase);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pendingTransfer, setPendingTransfer] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active) setUser(session?.user ?? null);
    });
    void supabase.auth.getSession().then(({ data, error: sessionError }) => {
      if (!active) return;
      if (sessionError) setError(`No se pudo comprobar la sesión: ${sessionError.message}`);
      else setUser(data.session?.user ?? null);
      setAuthReady(true);
      setPendingTransfer(Boolean(window.localStorage.getItem(transferStorageKey)));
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

  async function saveAnonymousListsForTransfer(targetEmail: string) {
    if (!supabase || !user?.is_anonymous) return;
    const { data, error: loadError } = await supabase
      .from("ejercitos")
      .select("id,nombre,modo,faccion,limite_puntos,contenido")
      .eq("user_id", user.id);
    if (loadError) throw new Error(`No se pudieron leer las listas de esta sesión: ${loadError.message}`);
    const armies = ((data ?? []) as Array<Omit<TransferArmy, "sourceId"> & { id: string }>).map(({ id, ...army }) => ({
      ...army,
      sourceId: id,
    }));
    if (!armies.length) {
      window.localStorage.removeItem(transferStorageKey);
      setPendingTransfer(false);
      return;
    }
    const backup: TransferBackup = { sourceUserId: user.id, targetEmail, armies };
    window.localStorage.setItem(transferStorageKey, JSON.stringify(backup));
    setPendingTransfer(true);
  }

  async function transferSavedLists(targetUser: User) {
    if (!supabase) throw new Error("Supabase no está configurado.");
    const raw = window.localStorage.getItem(transferStorageKey);
    if (!raw) return "";
    const backup = readTransferBackup(raw);
    if (backup.targetEmail.toLocaleLowerCase() !== (targetUser.email ?? "").toLocaleLowerCase()) {
      throw new Error(`El respaldo pertenece a ${backup.targetEmail}. Inicia sesión con ese correo para transferir sus listas.`);
    }
    if (!backup.armies.length) {
      window.localStorage.removeItem(transferStorageKey);
      setPendingTransfer(false);
      return "";
    }
    const { data: existingData, error: existingError } = await supabase.from("ejercitos")
      .select("contenido")
      .eq("user_id", targetUser.id);
    if (existingError) throw new Error(`No se pudo comprobar la transferencia de listas: ${existingError.message}`);
    const transferredKeys = new Set((existingData ?? [])
      .map((army) => army.contenido)
      .filter((content): content is Record<string, unknown> => typeof content === "object" && content !== null && !Array.isArray(content))
      .map((content) => content.__transferencia_sesion_anonima)
      .filter((key): key is string => typeof key === "string"));
    const armiesToTransfer = backup.armies.filter((army) =>
      !transferredKeys.has(`${backup.sourceUserId}:${army.sourceId}`),
    );
    if (!armiesToTransfer.length) {
      window.localStorage.removeItem(transferStorageKey);
      setPendingTransfer(false);
      return "";
    }
    const { error: transferError } = await supabase.from("ejercitos").insert(
      armiesToTransfer.map((army) => ({
        ...army,
        user_id: targetUser.id,
        contenido: {
          ...army.contenido,
          __transferencia_sesion_anonima: `${backup.sourceUserId}:${army.sourceId}`,
        },
      })),
    );
    if (transferError) throw new Error(`La sesión se inició, pero no se pudieron vincular las listas: ${transferError.message}`);
    window.localStorage.removeItem(transferStorageKey);
    setPendingTransfer(false);
    return `Se vincularon ${armiesToTransfer.length} lista(s) guardada(s) con esta cuenta.`;
  }

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await saveAnonymousListsForTransfer(email.trim());
      const { data, error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (signInError) throw new Error(`No se pudo iniciar sesión: ${signInError.message}`);
      setUser(data.user);
      const transferNotice = await transferSavedLists(data.user);
      setNotice(transferNotice || "Sesión iniciada.");
    } catch (signInError) {
      setError(messageOf(signInError));
      setPendingTransfer(Boolean(window.localStorage.getItem(transferStorageKey)));
    } finally {
      setBusy(false);
    }
  }

  async function signUp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (user?.is_anonymous) {
        const { data, error: updateError } = await supabase.auth.updateUser({ email: email.trim(), password });
        if (updateError) throw new Error(`No se pudo vincular esta sesión: ${updateError.message}`);
        if (data.user) setUser(data.user);
        window.localStorage.removeItem(transferStorageKey);
        setPendingTransfer(false);
        setNotice("Cuenta vinculada a esta sesión. Tus listas conservan el mismo propietario; confirma el correo si Supabase te lo solicita.");
      } else {
        const { data, error: signUpError } = await supabase.auth.signUp({ email: email.trim(), password });
        if (signUpError) throw new Error(`No se pudo crear la cuenta: ${signUpError.message}`);
        setUser(data.user);
        setNotice(data.session ? "Cuenta creada y sesión iniciada." : "Cuenta creada. Revisa tu correo para confirmar el registro.");
      }
    } catch (signUpError) {
      setError(messageOf(signUpError));
    } finally {
      setBusy(false);
    }
  }

  async function retryTransfer() {
    if (!user) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      setNotice(await transferSavedLists(user) || "No hay listas pendientes de vincular.");
    } catch (transferError) {
      setError(messageOf(transferError));
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    if (!supabase) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { error: signOutError } = await supabase.auth.signOut();
      if (signOutError) throw new Error(`No se pudo cerrar sesión: ${signOutError.message}`);
      setUser(null);
    } catch (signOutError) {
      setError(messageOf(signOutError));
    } finally {
      setBusy(false);
    }
  }

  return (
    <SiteShell>
      <main className="mx-auto max-w-3xl px-5 py-12 sm:px-8">
        <p className="text-xs uppercase tracking-[0.3em] text-[#b69a61]">Tu cuenta</p>
        <h1 className="mt-3 font-serif text-4xl text-[#f0dfb8]">Perfil</h1>
        <p className="mt-3 text-[#aaa18e]">Inicia sesión o crea una cuenta para conservar tus listas entre sesiones.</p>
        {(error || configurationError) && <p role="alert" className="mt-6 border border-red-400/40 bg-red-950/30 px-4 py-3 text-red-200">{error || configurationError}</p>}
        {notice && <p role="status" className="mt-6 border border-green-500/30 bg-green-950/20 px-4 py-3 text-green-200">{notice}</p>}
        {!authReady ? <p className="mt-6 text-[#aaa18e]">Comprobando sesión...</p> : user && !user.is_anonymous ? (
          <section className="mt-7 border border-[#a58b55]/30 bg-[#1a1915] p-6">
            <p className="text-sm text-[#c8bea9]">Sesión iniciada como <strong className="text-[#e5d4ad]">{user.email ?? user.id}</strong></p>
            {pendingTransfer && <div className="mt-5 border border-amber-400/40 bg-amber-950/20 p-4 text-sm text-amber-100">
              <p>Hay un respaldo de listas de una sesión anónima pendiente de vincular a {email || user.email || "esta cuenta"}.</p>
              <button type="button" disabled={busy} onClick={() => void retryTransfer()} className="mt-3 border border-amber-300/50 px-4 py-2 disabled:opacity-50">{busy ? "Vinculando..." : "Reintentar vinculación"}</button>
            </div>}
            <button type="button" disabled={busy} onClick={() => void signOut()} className="mt-6 border border-[#a58b55]/50 px-4 py-2 text-sm text-[#d5b875] disabled:opacity-50">Cerrar sesión</button>
          </section>
        ) : (
          <>
            {user?.is_anonymous && <aside className="mt-6 border border-[#a58b55]/35 bg-[#1a1915] p-5 text-sm leading-6 text-[#c8bea9]">
              <p><strong className="text-[#e5d4ad]">Tus listas están guardadas en esta sesión anónima.</strong> Para conservarlas con una cuenta nueva, usa «Crear cuenta»: se vincularán sin cambiar su propietario. Si ya tienes cuenta, inicia sesión y copiaremos las listas a esa cuenta antes de dejar esta sesión.</p>
            </aside>}
            <div className="mt-6 grid gap-6 md:grid-cols-2">
              <form onSubmit={signIn} className="space-y-4 border border-[#a58b55]/30 bg-[#1a1915] p-6">
                <h2 className="font-serif text-2xl text-[#e5d4ad]">Iniciar sesión</h2>
                <label className="block text-sm text-[#c8bea9]">Correo electrónico<input type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} className={fieldClass} /></label>
                <label className="block text-sm text-[#c8bea9]">Contraseña<input type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} className={fieldClass} /></label>
                <button type="submit" disabled={!supabase || busy} className="w-full bg-[#c5a96b] px-4 py-3 text-sm font-semibold uppercase tracking-widest text-[#11110f] disabled:opacity-50">{busy ? "Procesando..." : "Iniciar sesión"}</button>
              </form>
              <form onSubmit={signUp} className="space-y-4 border border-[#a58b55]/30 bg-[#1a1915] p-6">
                <h2 className="font-serif text-2xl text-[#e5d4ad]">{user?.is_anonymous ? "Conservar y vincular" : "Crear cuenta"}</h2>
                <p className="text-sm text-[#aaa18e]">{user?.is_anonymous ? "Añade un correo y una contraseña a esta sesión para mantener las listas existentes." : "Crea una cuenta para guardar tus listas y partidas."}</p>
                <label className="block text-sm text-[#c8bea9]">Correo electrónico<input type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} className={fieldClass} /></label>
                <label className="block text-sm text-[#c8bea9]">Contraseña<input type="password" autoComplete="new-password" minLength={8} required value={password} onChange={(event) => setPassword(event.target.value)} className={fieldClass} /></label>
                <button type="submit" disabled={!supabase || busy} className="w-full border border-[#a58b55]/50 px-4 py-3 text-sm font-semibold uppercase tracking-widest text-[#d5b875] disabled:opacity-50">{busy ? "Procesando..." : user?.is_anonymous ? "Conservar listas y vincular cuenta" : "Crear cuenta"}</button>
              </form>
            </div>
          </>
        )}
      </main>
    </SiteShell>
  );
}
