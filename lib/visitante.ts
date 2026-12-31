import { createClient } from "@supabase/supabase-js";

// Los formularios públicos usan su propia conexión, sin cuenta. Aunque alguien de la escuela los abra
// con su sesión iniciada, aquí siempre es un visitante: solo puede enviar.
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const clave = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
export const visitante = url && clave ? createClient(url, clave, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: "formulario" } }) : null;

export async function pedir<T>(funcion: string, datos?: Record<string, unknown>): Promise<T> {
  if (!visitante) throw new Error("SIN_CONEXION");
  const { data, error } = await visitante.rpc(funcion, datos);
  if (error) throw new Error(error.message);
  return data as T;
}
