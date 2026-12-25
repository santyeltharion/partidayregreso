import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let supabase: SupabaseClient | null = null;

export function getSupabaseClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    throw new Error(
      "Configura NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_ANON_KEY.",
    );
  }

  if (!supabase) {
    supabase = createClient(url, anonKey);
  }

  return supabase;
}

export function getCardsPermissionHint(error: { code?: string; message: string }) {
  if (
    error.code !== "42501" &&
    !/permission denied for table cartas|row.level security|row-level security/i.test(error.message)
  ) {
    return null;
  }

  return "Supabase denegó la lectura de public.cartas. /listas consulta desde el navegador con NEXT_PUBLIC_SUPABASE_ANON_KEY (o el JWT authenticated si hay sesión); no consulta desde servidor ni usa service_role. Comprueba GRANT SELECT para los roles previstos y una política RLS SELECT. Para una lista pública, anon necesita acceso; si no debe ser pública, exige sesión y limita el acceso a authenticated. «permission denied for table» suele indicar un GRANT ausente; RLS sin política SELECT normalmente devuelve cero filas.";
}
