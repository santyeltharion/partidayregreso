"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Image from "next/image";
import type { User } from "@supabase/supabase-js";
import { getSupabaseClient } from "@/lib/supabase";

const STORAGE_BUCKET = "imagenes-cartas";

type Carta = {
  id: string;
  nombre: string;
  tipo: string;
  faccion: string;
  puntos: number;
  reglas: string;
  imagen_url: string;
};

type CartaForm = Omit<Carta, "id" | "imagen_url">;

const emptyForm: CartaForm = {
  nombre: "",
  tipo: "",
  faccion: "",
  puntos: 0,
  reglas: "",
};

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Ha ocurrido un error inesperado.";
}

export default function AdminPage() {
  const [user, setUser] = useState<User | null>(null);
  const [{ supabase, configurationError }] = useState(() => {
    try {
      return { supabase: getSupabaseClient(), configurationError: "" };
    } catch (error) {
      return { supabase: null, configurationError: getErrorMessage(error) };
    }
  });
  const [authReady, setAuthReady] = useState(!supabase);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [form, setForm] = useState<CartaForm>(emptyForm);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [editing, setEditing] = useState<Carta | null>(null);
  const [cartas, setCartas] = useState<Carta[]>([]);
  const [loadingCartas, setLoadingCartas] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  useEffect(() => {
    if (!supabase) return;

    let active = true;
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active) {
        setUser(session?.user ?? null);
        if (!session) setCartas([]);
      }
    });

    void supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setErrorMessage(error.message);
        } else {
          setUser(data.session?.user ?? null);
        }
        setAuthReady(true);
      })
      .catch((error: unknown) => {
        if (active) {
          setErrorMessage(getErrorMessage(error));
          setAuthReady(true);
        }
      });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [supabase]);

  const loadCartas = useCallback(async () => {
    if (!supabase) return;

    setLoadingCartas(true);
    setErrorMessage("");
    try {
      const { data, error } = await supabase
        .from("cartas")
        .select("id, nombre, tipo, faccion, puntos, reglas, imagen_url")
        .order("nombre");

      if (error) {
        setErrorMessage(`No se pudieron cargar las cartas: ${error.message}`);
      } else {
        setCartas(data as Carta[]);
      }
    } catch (error) {
      setErrorMessage(`No se pudieron cargar las cartas: ${getErrorMessage(error)}`);
    } finally {
      setLoadingCartas(false);
    }
  }, [supabase]);

  useEffect(() => {
    if (user && supabase) {
      void Promise.resolve().then(loadCartas);
    }
  }, [user, supabase, loadCartas]);

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;

    setErrorMessage("");
    setSuccessMessage("");
    try {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) setErrorMessage(`No se pudo iniciar sesión: ${error.message}`);
    } catch (error) {
      setErrorMessage(`No se pudo iniciar sesión: ${getErrorMessage(error)}`);
    }
  }

  async function handleLogout() {
    if (!supabase) return;

    try {
      const { error } = await supabase.auth.signOut();
      if (error) setErrorMessage(`No se pudo cerrar sesión: ${error.message}`);
      else {
        setEditing(null);
        setForm(emptyForm);
        setImageFile(null);
        setSuccessMessage("");
      }
    } catch (error) {
      setErrorMessage(`No se pudo cerrar sesión: ${getErrorMessage(error)}`);
    }
  }

  function startEditing(carta: Carta) {
    setEditing(carta);
    setForm({
      nombre: carta.nombre,
      tipo: carta.tipo,
      faccion: carta.faccion,
      puntos: carta.puntos,
      reglas: carta.reglas,
    });
    setImageFile(null);
    setErrorMessage("");
    setSuccessMessage("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function resetForm() {
    setEditing(null);
    setForm(emptyForm);
    setImageFile(null);
  }

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;

    if (!form.nombre.trim() || !form.tipo.trim() || !form.faccion.trim()) {
      setErrorMessage("Completa el nombre, el tipo y la facción.");
      return;
    }
    if (!editing && !imageFile) {
      setErrorMessage("Selecciona una imagen para crear la carta.");
      return;
    }
    if (imageFile && !imageFile.type.startsWith("image/")) {
      setErrorMessage("El archivo seleccionado no es una imagen válida.");
      return;
    }
    if (imageFile && imageFile.size > 10 * 1024 * 1024) {
      setErrorMessage("La imagen no puede superar los 10 MB.");
      return;
    }

    setSaving(true);
    setErrorMessage("");
    setSuccessMessage("");

    let uploadedPath: string | null = null;
    try {
      let imageUrl = editing?.imagen_url ?? "";
      if (imageFile) {
        const extension = imageFile.name.split(".").pop()?.replace(/[^a-zA-Z0-9]/g, "") || "img";
        uploadedPath = `${crypto.randomUUID()}.${extension}`;
        const { error: uploadError } = await supabase.storage
          .from(STORAGE_BUCKET)
          .upload(uploadedPath, imageFile, { contentType: imageFile.type });
        if (uploadError) {
          throw new Error(`No se pudo subir la imagen: ${uploadError.message}`);
        }
        imageUrl = supabase.storage.from(STORAGE_BUCKET).getPublicUrl(uploadedPath).data.publicUrl;
      }

      const cartaData = {
        ...form,
        nombre: form.nombre.trim(),
        tipo: form.tipo.trim(),
        faccion: form.faccion.trim(),
        puntos: Number(form.puntos),
        reglas: form.reglas.trim(),
        imagen_url: imageUrl,
      };

      const { error } = editing
        ? await supabase.from("cartas").update(cartaData).eq("id", editing.id)
        : await supabase.from("cartas").insert(cartaData);

      if (error) {
        if (uploadedPath) {
          const { error: cleanupError } = await supabase.storage
            .from(STORAGE_BUCKET)
            .remove([uploadedPath]);
          if (cleanupError) {
            throw new Error(
              `No se pudo guardar la carta: ${error.message}. Tampoco se pudo limpiar la imagen subida: ${cleanupError.message}`,
            );
          }
        }
        throw new Error(`No se pudo guardar la carta: ${error.message}`);
      }

      setSuccessMessage(editing ? "Carta actualizada correctamente." : "Carta creada correctamente.");
      resetForm();
      await loadCartas();
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(carta: Carta) {
    if (!supabase || !window.confirm(`¿Seguro que quieres borrar «${carta.nombre}»?`)) return;

    setErrorMessage("");
    setSuccessMessage("");
    try {
      const { error } = await supabase.from("cartas").delete().eq("id", carta.id);
      if (error) {
        setErrorMessage(`No se pudo borrar la carta: ${error.message}`);
        return;
      }
      if (editing?.id === carta.id) resetForm();
      setSuccessMessage("Carta borrada correctamente.");
      await loadCartas();
    } catch (error) {
      setErrorMessage(`No se pudo borrar la carta: ${getErrorMessage(error)}`);
    }
  }

  const inputClass =
    "mt-2 w-full border border-[#a58b55]/40 bg-[#11110f] px-4 py-3 text-[#eee6d5] outline-none transition focus:border-[#d5b875]";

  return (
    <main className="min-h-screen bg-[#11110f] px-5 py-10 text-[#eee6d5] sm:px-8">
      <div className="mx-auto max-w-6xl">
        <header className="mb-10 flex flex-wrap items-center justify-between gap-4 border-b border-[#a58b55]/30 pb-6">
          <div>
            <p className="text-xs uppercase tracking-[0.3em] text-[#b69a61]">Partida y Regreso</p>
            <h1 className="mt-2 font-serif text-3xl text-[#f0dfb8]">Administrar cartas</h1>
          </div>
          {user && (
            <div className="flex items-center gap-4 text-sm text-[#c8bea9]">
              <span>{user.email}</span>
              <button
                type="button"
                onClick={handleLogout}
                className="border border-[#a58b55]/50 px-4 py-2 transition hover:border-[#d5b875] hover:text-[#f0dfb8]"
              >
                Cerrar sesión
              </button>
            </div>
          )}
        </header>

        {(errorMessage || configurationError) && (
          <p role="alert" className="mb-6 border border-red-400/40 bg-red-950/30 px-4 py-3 text-red-200">
            {errorMessage || configurationError}
          </p>
        )}
        {successMessage && (
          <p role="status" className="mb-6 border border-green-500/30 bg-green-950/20 px-4 py-3 text-green-200">
            {successMessage}
          </p>
        )}

        {!authReady ? (
          <p className="text-[#c8bea9]">Comprobando sesión...</p>
        ) : !user ? (
          <section className="mx-auto max-w-md border border-[#a58b55]/30 bg-[#1a1915] p-7 sm:p-9">
            <h2 className="font-serif text-2xl text-[#e5d4ad]">Acceso de administración</h2>
            <p className="mt-2 text-sm text-[#aaa18e]">Inicia sesión con tu cuenta de Supabase Auth.</p>
            <form onSubmit={handleLogin} className="mt-7 space-y-5">
              <label className="block text-sm text-[#c8bea9]" htmlFor="email">
                Correo electrónico
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  className={inputClass}
                />
              </label>
              <label className="block text-sm text-[#c8bea9]" htmlFor="password">
                Contraseña
                <input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  className={inputClass}
                />
              </label>
              <button
                type="submit"
                disabled={!supabase}
                className="w-full bg-[#c5a96b] px-5 py-3 text-sm font-semibold uppercase tracking-widest text-[#11110f] transition hover:bg-[#d5b875] disabled:cursor-not-allowed disabled:opacity-50"
              >
                Iniciar sesión
              </button>
            </form>
          </section>
        ) : (
          <div className="grid items-start gap-8 lg:grid-cols-[minmax(300px,0.8fr)_minmax(0,1.2fr)]">
            <section className="border border-[#a58b55]/30 bg-[#1a1915] p-6 sm:p-8">
              <h2 className="font-serif text-2xl text-[#e5d4ad]">
                {editing ? "Editar carta" : "Crear carta"}
              </h2>
              <form onSubmit={handleSave} className="mt-6 space-y-5">
                <label className="block text-sm text-[#c8bea9]" htmlFor="nombre">
                  Nombre
                  <input id="nombre" required value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} className={inputClass} />
                </label>
                <label className="block text-sm text-[#c8bea9]" htmlFor="tipo">
                  Tipo
                  <input id="tipo" required value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value })} className={inputClass} />
                </label>
                <label className="block text-sm text-[#c8bea9]" htmlFor="faccion">
                  Facción
                  <input id="faccion" required value={form.faccion} onChange={(e) => setForm({ ...form, faccion: e.target.value })} className={inputClass} />
                </label>
                <label className="block text-sm text-[#c8bea9]" htmlFor="puntos">
                  Puntos
                  <input
                    id="puntos"
                    type="number"
                    min="0"
                    step="1"
                    required
                    value={form.puntos}
                    onChange={(e) => setForm({ ...form, puntos: Number(e.target.value) })}
                    className={inputClass}
                  />
                </label>
                <label className="block text-sm text-[#c8bea9]" htmlFor="reglas">
                  Reglas
                  <textarea id="reglas" rows={4} value={form.reglas} onChange={(e) => setForm({ ...form, reglas: e.target.value })} className={inputClass} />
                </label>
                <label className="block text-sm text-[#c8bea9]" htmlFor="imagen">
                  Imagen {editing && <span className="text-[#817967]">(opcional si conservas la actual)</span>}
                  <input
                    id="imagen"
                    type="file"
                    accept="image/*"
                    required={!editing}
                    onChange={(e) => setImageFile(e.target.files?.[0] ?? null)}
                    className={`${inputClass} file:mr-4 file:border-0 file:bg-[#c5a96b] file:px-3 file:py-2 file:text-[#11110f]`}
                  />
                </label>
                {editing?.imagen_url && !imageFile && (
                  <Image src={editing.imagen_url} alt={`Imagen actual de ${editing.nombre}`} width={320} height={144} unoptimized className="h-36 w-full object-contain bg-[#11110f] p-2" />
                )}
                <div className="flex flex-wrap gap-3 pt-2">
                  <button
                    type="submit"
                    disabled={saving}
                    className="bg-[#c5a96b] px-5 py-3 text-sm font-semibold uppercase tracking-widest text-[#11110f] transition hover:bg-[#d5b875] disabled:opacity-50"
                  >
                    {saving ? "Guardando..." : editing ? "Guardar cambios" : "Crear carta"}
                  </button>
                  {editing && (
                    <button type="button" onClick={resetForm} className="border border-[#a58b55]/50 px-5 py-3 text-sm text-[#c8bea9] hover:border-[#d5b875]">
                      Cancelar
                    </button>
                  )}
                </div>
              </form>
            </section>

            <section>
              <div className="mb-5 flex items-center justify-between">
                <h2 className="font-serif text-2xl text-[#e5d4ad]">Cartas</h2>
                <span className="text-sm text-[#817967]">{cartas.length} en total</span>
              </div>
              {loadingCartas ? (
                <p className="text-[#aaa18e]">Cargando cartas...</p>
              ) : cartas.length === 0 ? (
                <p className="border border-[#a58b55]/20 bg-[#1a1915] p-6 text-[#aaa18e]">Todavía no hay cartas.</p>
              ) : (
                <ul className="space-y-3">
                  {cartas.map((carta) => (
                    <li key={carta.id} className="flex gap-4 border border-[#a58b55]/25 bg-[#1a1915] p-4">
                      {carta.imagen_url && (
                        <Image src={carta.imagen_url} alt="" width={80} height={96} unoptimized className="h-24 w-20 shrink-0 bg-[#11110f] object-contain p-1" />
                      )}
                      <div className="min-w-0 flex-1">
                        <h3 className="font-serif text-lg text-[#e5d4ad]">{carta.nombre}</h3>
                        <p className="mt-1 text-xs uppercase tracking-wider text-[#a58b55]">
                          {carta.tipo} · {carta.faccion} · {carta.puntos} puntos
                        </p>
                        {carta.reglas && <p className="mt-2 line-clamp-2 text-sm text-[#aaa18e]">{carta.reglas}</p>}
                        <div className="mt-3 flex gap-4 text-sm">
                          <button type="button" onClick={() => startEditing(carta)} className="text-[#d5b875] hover:text-[#f0dfb8]">
                            Editar
                          </button>
                          <button type="button" onClick={() => void handleDelete(carta)} className="text-red-300 hover:text-red-200">
                            Borrar
                          </button>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}
      </div>
    </main>
  );
}
